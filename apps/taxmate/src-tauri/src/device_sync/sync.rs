//! The sync journal, application rows and review inbox share a SQLite transaction.
use super::{
    filing,
    reconcile::{hash, Graph, Node, Plan, Review, INVALID, STALE},
    records, DeviceSync, Phase,
};
use crate::app_data;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde_json::{json, Value};
use std::{collections::BTreeMap as Map, path::Path};
use tauri::Manager;
pub(super) fn sql(e: rusqlite::Error) -> String {
    e.to_string()
}
pub(super) fn enabled(db: &Connection) -> Result<bool, String> {
    app_data::has_table(db, "sync_log").map_err(sql)
}

// Delivery is local bookkeeping only. Legacy installations had one unscoped
// receipt, which cannot establish delivery to any particular device. Rebuild
// just that cache at the next authenticated catch-up, retaining the journal.
fn init_delivery(db: &Connection) -> Result<(), String> {
    let legacy: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('sync_delivery') WHERE name='id' AND type='INTEGER')",
        [], |row| row.get(0),
    ).map_err(sql)?;
    if legacy {
        db.execute_batch("DROP TABLE sync_delivery").map_err(sql)?;
    }
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS sync_delivery(
        id TEXT PRIMARY KEY NOT NULL, ack INTEGER NOT NULL, completed INTEGER);",
    )
    .map_err(sql)
}

pub(super) fn delivery_id(remote: &str) -> String {
    hash(&json!(["delivery", remote]))
}

pub(super) fn forget_delivery(root: &Path, remote: &str) -> Result<(), String> {
    let _lease = app_data::lease(root, false)?;
    let db = app_data::open_database(root)?;
    if enabled(&db)? {
        db.execute(
            "DELETE FROM sync_delivery WHERE id=?1",
            [delivery_id(remote)],
        )
        .map_err(sql)?;
    }
    Ok(())
}

pub(super) fn init(db: &Connection) -> Result<(), String> {
    init_delivery(db)?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS sync_log(
       seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, label TEXT NOT NULL);
       CREATE INDEX IF NOT EXISTS sync_keys ON sync_log(key);
       CREATE TABLE IF NOT EXISTS sync_seen(key TEXT PRIMARY KEY, head TEXT NOT NULL, fingerprint TEXT NOT NULL);
       CREATE TABLE IF NOT EXISTS sync_merge_base(key TEXT PRIMARY KEY, body TEXT NOT NULL);
       CREATE TABLE IF NOT EXISTS sync_inbox(id TEXT PRIMARY KEY, body TEXT NOT NULL);
       CREATE TABLE IF NOT EXISTS sync_jobs(id TEXT PRIMARY KEY, body TEXT NOT NULL);
       CREATE TABLE IF NOT EXISTS sync_manual(id TEXT PRIMARY KEY, body TEXT NOT NULL);
       CREATE TABLE IF NOT EXISTS sync_shared(key TEXT PRIMARY KEY);
       CREATE TABLE IF NOT EXISTS sync_dirty(id INTEGER PRIMARY KEY);
       ").map_err(sql)?;
    crate::return_history::create_filing_tables(db)?;
    crate::working_returns::ensure_snapshot_table(db).map_err(sql)?;
    db.execute_batch("CREATE TRIGGER IF NOT EXISTS sync_payment_change AFTER UPDATE ON working_return_snapshot
        WHEN json_extract(NEW.data,'$.nativePaymentReceipts') IS NOT json_extract(OLD.data,'$.nativePaymentReceipts')
          OR json_extract(NEW.data,'$.externalFilings') IS NOT json_extract(OLD.data,'$.externalFilings')
        BEGIN INSERT OR IGNORE INTO sync_dirty VALUES(1); END;
        CREATE TRIGGER IF NOT EXISTS sync_payment_seed AFTER INSERT ON working_return_snapshot
        BEGIN INSERT OR IGNORE INTO sync_dirty VALUES(1); END;").map_err(sql)?;
    super::evidence::setup(db)?;
    db.execute_batch("CREATE TRIGGER IF NOT EXISTS sync_attempt_added AFTER INSERT ON filing_attempts BEGIN INSERT OR IGNORE INTO sync_dirty VALUES(1); END;
       CREATE TRIGGER IF NOT EXISTS sync_artifact_added AFTER INSERT ON filing_artifacts BEGIN INSERT OR IGNORE INTO sync_dirty VALUES(1); END;
       CREATE TRIGGER IF NOT EXISTS sync_history_added AFTER INSERT ON filing_history BEGIN INSERT OR IGNORE INTO sync_dirty VALUES(1); END;").map_err(sql)?;
    db.execute("INSERT OR IGNORE INTO sync_dirty VALUES(1)", [])
        .map_err(sql)?;
    capture(db)?;
    capture_records(db, true)?;
    rebuild(db, &mut load(db)?)?;
    Ok(())
}

pub(super) fn watermark(db: &Connection) -> Result<i64, String> {
    db.query_row("SELECT coalesce(max(seq),0) FROM sync_log", [], |r| {
        r.get(0)
    })
    .map_err(sql)
}
pub(super) fn load(db: &Connection) -> Result<Graph, String> {
    let mut g = Graph::default();
    let mut q = db
        .prepare("SELECT id,body,label FROM sync_log WHERE key NOT GLOB 'evidence:*' ORDER BY seq")
        .map_err(sql)?;
    let mut rows = q.query([]).map_err(sql)?;
    while let Some(row) = rows.next().map_err(sql)? {
        let id: String = row.get(0).map_err(sql)?;
        let body: String = row.get(1).map_err(sql)?;
        let node: Node = serde_json::from_str(&body).map_err(|_| INVALID)?;
        if node.id() != id || node.parents.iter().any(|p| !g.nodes.contains_key(p)) {
            return Err(INVALID.into());
        }
        g.insert(id, node, row.get(2).map_err(sql)?);
    }
    g.fold_joins(false);
    Ok(g)
}
fn persist(db: &Connection, node: &Node, label: &str) -> Result<bool, String> {
    let body = serde_json::to_string(node).map_err(|_| INVALID)?;
    Ok(db
        .execute(
            "INSERT OR IGNORE INTO sync_log(id,key,body,label) VALUES(?1,?2,?3,?4)",
            params![node.id(), node.key, body, label],
        )
        .map_err(sql)?
        == 1)
}

fn remember(db: &Connection, key: &str, id: &str, value: &Value) -> Result<(), String> {
    db.execute(
        "INSERT OR REPLACE INTO sync_seen VALUES(?1,?2,?3)",
        params![key, id, hash(value)],
    )
    .map_err(sql)?;
    Ok(())
}
fn observed(db: &Connection) -> Result<Map<String, (String, String)>, String> {
    let mut q = db
        .prepare("SELECT key,head,fingerprint FROM sync_seen")
        .map_err(sql)?;
    let rows = q
        .query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

fn capture(db: &Connection) -> Result<(), String> {
    for event in filing::events(db)? {
        persist(db, &event, "This device")?;
    }
    capture_records(db, false)?;
    if db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_dirty WHERE id=1)",
            [],
            |r| r.get::<_, bool>(0),
        )
        .map_err(sql)?
    {
        for (key, value) in super::evidence::snapshot(db)? {
            persist(db, &Node::edit(&key, vec![], value), "This device")?;
        }
    }
    db.execute("DELETE FROM sync_dirty", []).map_err(sql)?;
    Ok(())
}

fn capture_records(db: &Connection, suite: bool) -> Result<(), String> {
    let mut saved = if suite {
        super::suite::snapshot(db)?
    } else {
        records::snapshot(db)?
    };
    let previous = observed(db)?;
    for (key, (_, fingerprint)) in &previous {
        if key.starts_with("suite:") != suite {
            continue;
        }
        if !saved.contains_key(key)
            && *fingerprint != hash(&Value::Null)
            && !(if suite {
                super::suite::protected(db, key)?
            } else {
                records::protected(db, key)?
            })
        {
            saved.insert(key.clone(), Value::Null);
        }
    }
    for (key, value) in saved {
        if previous.get(&key).is_some_and(|(_, h)| *h == hash(&value)) {
            continue;
        }
        let mut parents = previous
            .get(&key)
            .map(|(head, _)| vec![head.clone()])
            .unwrap_or_default();
        if key.starts_with("draft:") {
            // Publish the exact projected base just before its first local child.
            // A peer still editing the pre-merge draft has a different parent.
            let raw: Option<String> = db
                .query_row(
                    "SELECT body FROM sync_merge_base WHERE key=?1",
                    [&key],
                    |r| r.get(0),
                )
                .optional()
                .map_err(sql)?;
            if let Some(raw) = raw {
                let base: Node = serde_json::from_str(&raw).map_err(|_| INVALID)?;
                if base.key != key || base.parents != parents || base.op != "materialize" {
                    return Err(INVALID.into());
                }
                persist(db, &base, "Merged drafts")?;
                parents = vec![base.id()];
                db.execute("DELETE FROM sync_merge_base WHERE key=?1", [&key])
                    .map_err(sql)?;
            }
        }
        let node = Node::edit(&key, parents, value);
        persist(db, &node, "This device")?;
        remember(db, &key, &node.id(), &node.value)?;
    }
    Ok(())
}
pub(crate) fn capture_suite_if_enabled(db: &Connection) -> Result<(), String> {
    if enabled(db)? {
        capture_records(db, true)?;
        db.execute("INSERT OR IGNORE INTO sync_dirty VALUES(2)", [])
            .map_err(sql)?;
    }
    Ok(())
}
pub(crate) fn capture_if_enabled(db: &Connection) -> Result<(), String> {
    if !enabled(db)? {
        return Ok(());
    }
    capture(db)?;
    // Never apply remote rows inside a local editor save. A later sync transaction
    // rebuilds the inbox even when the peer is currently disconnected.
    db.execute("INSERT OR IGNORE INTO sync_dirty VALUES(2)", [])
        .map_err(sql)?;
    Ok(())
}
pub(super) fn flush(db: &Connection) -> Result<(), String> {
    if db
        .query_row("SELECT EXISTS(SELECT 1 FROM sync_dirty)", [], |r| {
            r.get::<_, bool>(0)
        })
        .map_err(sql)?
    {
        capture(db)?;
        rebuild(db, &mut load(db)?)?;
    }
    Ok(())
}
pub(crate) fn save_stale(
    db: &Connection,
    key: &str,
    base: Option<&Value>,
    input: &Value,
) -> Result<bool, String> {
    if !enabled(db)? || records::protected(db, key)? {
        return Ok(false);
    }
    let mut g = load(db)?;
    let parents = if let Some(base) = base {
        let Some((id, _)) = g
            .nodes
            .iter()
            .find(|(_, n)| n.key == key && n.value == *base)
        else {
            return Ok(false);
        };
        vec![id.clone()]
    } else {
        vec![]
    };
    if !g.heads.contains_key(key) {
        return Ok(false);
    }
    let node = Node::edit(key, parents, input.clone());
    g.put(node.clone(), "This editor")?;
    persist(db, &node, "This editor")?;
    rebuild(db, &mut g)?;
    Ok(true)
}
pub(super) fn receive(db: &Connection, nodes: Vec<Node>, peer: &str) -> Result<(), String> {
    if nodes.is_empty() {
        return Ok(());
    }
    let mut g = load(db)?;
    for node in nodes {
        g.put(node.clone(), peer)?;
        if persist(db, &node, peer)? && node.key.starts_with("evidence:") {
            super::evidence::apply(db, &node.key, &node.value)?;
        }
        db.execute("INSERT OR IGNORE INTO sync_shared VALUES(?1)", [&node.key])
            .map_err(sql)?;
    }
    rebuild(db, &mut g)?;
    Ok(())
}

fn plan_with_choices(db: &Connection, g: &Graph) -> Result<Plan, String> {
    let mut plan = g.plan()?;
    let mut q = db
        .prepare("SELECT m.id,m.body,j.body FROM sync_manual m LEFT JOIN sync_jobs j ON j.id=m.id")
        .map_err(sql)?;
    let mut rows = q.query([]).map_err(sql)?;
    while let Some(r) = rows.next().map_err(sql)? {
        let id: String = r.get(0).map_err(sql)?;
        let raw: String = r.get(1).map_err(sql)?;
        let mut review = plan.reviews.remove(&id);
        if review.is_none() {
            if let Some(body) = r.get::<_, Option<String>>(2).map_err(sql)? {
                let job: Node = serde_json::from_str(&body).map_err(|_| INVALID)?;
                let equivalent = plan.reviews.iter().find_map(|(key, current)| {
                    g.original_review(current, &id, &job)
                        .map(|old| (key.clone(), old))
                });
                if let Some((key, original)) = equivalent {
                    plan.reviews.remove(&key);
                    review = Some(original);
                }
            }
        }
        if let Some(review) = review {
            let choices: Value = serde_json::from_str(&raw).map_err(|_| INVALID)?;
            let node = g.choose(&review, &choices)?.remove(0);
            plan.jobs.insert(id, node);
        }
    }
    Ok(plan)
}
fn update_merge_base(db: &Connection, key: &str, base: Option<&Node>) -> Result<(), String> {
    if !key.starts_with("draft:") {
        return Ok(());
    }
    if let Some(base) = base {
        db.execute(
            "INSERT OR REPLACE INTO sync_merge_base VALUES(?1,?2)",
            params![key, serde_json::to_string(base).map_err(|_| INVALID)?],
        )
        .map_err(sql)?;
    } else {
        db.execute("DELETE FROM sync_merge_base WHERE key=?1", [key])
            .map_err(sql)?;
    }
    Ok(())
}

fn rebuild(db: &Connection, g: &mut Graph) -> Result<(), String> {
    for node in g.fold_joins(true) {
        persist(db, &node, super::reconcile::JOIN_LABEL)?;
    }
    let mut plan = plan_with_choices(db, g)?;
    db.execute_batch("DELETE FROM sync_inbox; DELETE FROM sync_jobs;")
        .map_err(sql)?;
    let seen = observed(db)?;
    let mut targets: Vec<_> = plan.targets.into_iter().collect();
    targets.sort_by_key(|(key, (_, value))| {
        if key.starts_with("archive:") {
            if value["archived"] == false {
                0
            } else {
                3
            }
        } else if key.starts_with("suite:relief-owner:") {
            if value.is_null() {
                4
            } else {
                1
            }
        } else if key.starts_with("profile:") {
            1
        } else {
            2
        }
    });
    let mut attempts = filing::attempts(g);
    filing::reconcile_local(db, &mut attempts)?;
    // The survivor sorts first by canonical key. Keep its source intact if
    // a filing or profile dependency prevented applying the merged result.
    let mut applied = std::collections::BTreeSet::new();
    for (key, (head, value)) in targets {
        if plan
            .absorbed
            .get(&key)
            .is_some_and(|survivor| !applied.contains(survivor))
        {
            continue;
        }
        let same = seen
            .get(&key)
            .is_some_and(|(id, f)| *id == head && *f == hash(&value));
        if !value.is_null() && key.starts_with("draft:") {
            if let Some(hold) = filing::review(&attempts, &key, &value) {
                // Acknowledging a filing clears the warning, but never permits
                // a synced draft to replace a filed return.
                if filing::pending(&hold) {
                    plan.reviews.insert(hold.id.clone(), hold);
                }
                continue;
            }
            let owner = format!("profile:{}", value["taxpayerId"].as_str().ok_or(INVALID)?);
            if g.heads.get(&owner).is_some_and(|h| h.len() > 1)
                || !seen.contains_key(&key)
                    && (!g.heads.contains_key(&owner)
                        || g.heads[&owner].len() != 1
                        || g.nodes[g.heads[&owner].first().unwrap()].value.is_null())
            {
                let hold = Review::dependency(
                    &key,
                    "Waiting for a verified taxpayer profile".into(),
                    json!(owner),
                );
                plan.reviews.insert(hold.id.clone(), hold);
                continue;
            }
        }
        if same {
            applied.insert(key.clone());
            update_merge_base(db, &key, plan.merge_bases.get(&key))?;
            continue;
        }
        if let Some(id) = key.strip_prefix("checklist:") {
            // A checklist may arrive in a different batch from its profile. Wait
            // for the profile to be applied, including any conflict resolution.
            let owner = format!("profile:{id}");
            if !applied.contains(&owner) || records::protected(db, &key)? {
                let hold = Review::dependency(
                    &key,
                    format!("Review the taxpayer profile or local filing checklist · {id}"),
                    json!(owner),
                );
                plan.reviews.insert(hold.id.clone(), hold);
                continue;
            }
        }
        if key.starts_with("suite:") {
            let row = (!value.is_null()).then_some(&value);
            let conflict = super::suite::owner_key_for(&key)
                .is_some_and(|k| g.heads.get(&k).is_some_and(|h| h.len() > 1));
            if conflict
                || super::suite::protected(db, &key)?
                || !super::suite::ready(db, &key, row)?
            {
                let hold =
                    Review::dependency(&key, "Workspace dependency needs review".into(), value);
                plan.reviews.insert(hold.id.clone(), hold);
                continue;
            }
            super::suite::apply(db, &key, row)?;
            remember(db, &key, &head, &value)?;
            continue;
        }
        if let Some(reason) = records::blocked(db, &key, &value)? {
            let hold = Review::dependency(&key, reason.into(), value);
            plan.reviews.insert(hold.id.clone(), hold);
            continue;
        }
        if !key.starts_with("checklist:") && records::protected(db, &key)? {
            let hold = Review::hold(
                &key,
                "A local filing or archive protects this record".into(),
                value,
            );
            plan.reviews.insert(hold.id.clone(), hold);
            continue;
        }
        if seen.get(&key).is_none_or(|(_, f)| *f != hash(&value)) {
            records::apply(db, &key, (!value.is_null()).then_some(&value))?;
        }
        update_merge_base(db, &key, plan.merge_bases.get(&key))?;
        remember(db, &key, &head, &value)?;
        applied.insert(key);
    }
    for conflict in super::evidence::conflicts(db)? {
        let r = Review::hold(
            &format!("history:{conflict}"),
            "Conflicting filing evidence".into(),
            json!(conflict),
        );
        plan.reviews.insert(r.id.clone(), r);
    }
    for (id, r) in plan.reviews {
        db.execute(
            "INSERT INTO sync_inbox VALUES(?1,?2)",
            params![id, json!(r).to_string()],
        )
        .map_err(sql)?;
    }
    for (id, n) in plan.jobs {
        db.execute(
            "INSERT INTO sync_jobs VALUES(?1,?2)",
            params![id, json!(n).to_string()],
        )
        .map_err(sql)?;
    }
    db.execute(
        "DELETE FROM sync_manual WHERE id NOT IN (SELECT id FROM sync_jobs)",
        [],
    )
    .map_err(sql)?;
    Ok(())
}
pub(super) fn decide(
    db: &Connection,
    action: &str,
    id: &str,
    choices: &Value,
    value: &Value,
) -> Result<(), String> {
    let mut g = load(db)?;
    let plan = plan_with_choices(db, &g)?;
    let nodes = if action == "resolve" && choices["$action"] == "filing" {
        let body: String = db
            .query_row("SELECT body FROM sync_inbox WHERE id=?1", [id], |r| {
                r.get(0)
            })
            .optional()
            .map_err(sql)?
            .ok_or(STALE)?;
        let review: Review = serde_json::from_str(&body).map_err(|_| INVALID)?;
        let key = review.keys.first().ok_or(STALE)?;
        let (_, draft) = plan.targets.get(key).ok_or(STALE)?;
        let mut attempts = filing::attempts(&g);
        filing::reconcile_local(db, &mut attempts)?;
        let current = filing::review(&attempts, key, draft)
            .filter(|r| r.id == id)
            .ok_or(STALE)?;
        filing::resolve(&current, choices)?
    } else if action == "project" {
        let mut job = plan.jobs.get(id).ok_or(STALE)?.clone();
        job.project(value)?;
        vec![job]
    } else {
        let review = plan.reviews.get(id).ok_or(STALE)?;
        let nodes = g.choose(review, choices)?;
        if nodes[0].projection() {
            db.execute(
                "INSERT OR REPLACE INTO sync_manual VALUES(?1,?2)",
                params![id, choices.to_string()],
            )
            .map_err(sql)?;
            return rebuild(db, &mut g);
        }
        nodes
    };
    for n in nodes {
        g.put(n.clone(), "This device")?;
        persist(db, &n, "This device")?;
    }
    rebuild(db, &mut g)
}

pub(super) fn summary(
    root: &Path,
    service: &DeviceSync,
    action: &str,
    id: &str,
    choices: &Value,
    value: &Value,
) -> Result<Value, String> {
    let (connected, progress, all_present, error, show_counts, ui) = {
        let s = service.lock()?;
        let mut progress = super::transfer::Progress::default();
        let mut established = s
            .sessions
            .iter()
            .filter(|peer| peer.established())
            .peekable();
        let mut connected = false;
        let has_links = established.peek().is_some();
        progress.ready = has_links;
        progress.ack = if has_links { i64::MAX } else { 0 };
        for peer in established {
            connected |= peer.phase == Phase::Connected;
            progress.ready &= peer.phase == Phase::Connected && peer.progress.ready;
            progress.ack = progress.ack.min(peer.progress.ack);
            progress.sent += peer.progress.sent;
            progress.received += peer.progress.received;
        }
        // A disconnected trusted device can have newer filing evidence even
        // when every live link has caught up.
        let all_present = action != "filing"
            || s.identity.as_ref().is_some_and(|identity| {
                identity.peers().keys().all(|id| {
                    s.sessions.iter().any(|peer| {
                        peer.phase == Phase::Connected && peer.remote.as_ref() == Some(id)
                    })
                })
            });
        (
            connected,
            progress,
            all_present,
            s.error.clone(),
            s.discovery.is_some() || (!s.sessions.is_empty() && !connected),
            s.ui.clone(),
        )
    };
    // An unanswered local reservation may still be sending under a shared lease.
    let reviewing = action == "resolve" && choices["$action"] == "filing";
    let _lease = app_data::lease(root, reviewing)?;
    let mut db = app_data::open_database(root)?;
    // Commit notifications can precede SQLite releasing the write lock. Wait
    // for that writer before reading, even for offline and first-sync saves.
    if action == "summary" && ui.is_some_and(|updates| updates.take_write()) {
        db.transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(sql)?
            .commit()
            .map_err(sql)?;
    }
    let active = enabled(&db)?;
    let mut jobs = vec![];
    let mut reviews = vec![];
    let mut revision = 0;
    let mut ack = 0;
    let mut last = None::<i64>;
    let mut shared = false;
    if active {
        // Upgrade cached warnings from builds that did not include attempts,
        // including when the user opens Settings while disconnected.
        let legacy = action == "summary" && db.query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_inbox WHERE json_extract(body,'$.kind')='filing'
             AND json_type(body,'$.attempts') IS NULL)", [], |r| r.get::<_,bool>(0)).map_err(sql)?;
        if legacy
            || matches!(action, "resolve" | "project")
            || db
                .query_row("SELECT EXISTS(SELECT 1 FROM sync_dirty)", [], |r| {
                    r.get::<_, bool>(0)
                })
                .map_err(sql)?
        {
            let tx = db
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(sql)?;
            if legacy {
                tx.execute("INSERT OR IGNORE INTO sync_dirty VALUES(2)", [])
                    .map_err(sql)?;
            }
            flush(&tx)?;
            if matches!(action, "resolve" | "project") {
                decide(&tx, action, id, choices, value)?;
            }
            tx.commit().map_err(sql)?;
        }
        revision = watermark(&db)?;
        (ack, last) = db
            .query_row(
                "SELECT coalesce(min(ack),0),
                CASE WHEN count(completed)=count(*) THEN min(completed) END FROM sync_delivery",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(sql)?;
        let mut q = db
            .prepare("SELECT body FROM sync_inbox ORDER BY id")
            .map_err(sql)?;
        for item in q.query_map([], |r| r.get::<_, String>(0)).map_err(sql)? {
            let mut review: Review =
                serde_json::from_str(&item.map_err(sql)?).map_err(|_| INVALID)?;
            if action != "review" || review.id != id {
                review.attempts.clear();
            }
            if action == "summary" || action == "filing" {
                review.fields.clear();
                review.proposal = Value::Null;
            }
            reviews.push(review);
        }
        if action == "filing" {
            shared = db
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sync_shared WHERE key=?1)",
                    [format!("draft:{id}")],
                    |r| r.get(0),
                )
                .map_err(sql)?;
        }
        let mut q = db
            .prepare("SELECT id,body FROM sync_jobs LIMIT 8")
            .map_err(sql)?;
        let mut rows = q.query([]).map_err(sql)?;
        while let Some(r) = rows.next().map_err(sql)? {
            let n: Node =
                serde_json::from_str(&r.get::<_, String>(1).map_err(sql)?).map_err(|_| INVALID)?;
            jobs.push(json!({"id":r.get::<_,String>(0).map_err(sql)?,"value":n.projected_value()}));
        }
    } else if matches!(action, "resolve" | "project") {
        return Err(STALE.into());
    }
    // Background summary events should not rescan every taxpayer and draft.
    let counts = if show_counts && action == "summary" {
        Some(records::counts(&db)?)
    } else {
        None
    };
    let error = if action == "summary" { error } else { None };
    let synced = connected && progress.ready && progress.ack >= revision && jobs.is_empty();
    Ok(
        json!({"connected":connected,"synced":synced,"sent":progress.sent,"received":progress.received,
        "profiles":counts.map(|c|c.0),"drafts":counts.map(|c|c.1),"skipped":counts.map(|c|c.2).unwrap_or_default(),"revision":revision,
        "pending":(revision-if connected{progress.ack}else{ack}).max(0) as usize+jobs.len(),
        "lastSyncAt":last,"reviews":reviews,"jobs":jobs,"warn":shared&&(!synced || !all_present),"error":error}),
    )
}

#[tauri::command]
pub(crate) async fn device_sync_records(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, DeviceSync>,
    action: String,
    id: Option<String>,
    choices: Option<Value>,
    value: Option<Value>,
) -> Result<Value, String> {
    if window.label() != "main"
        || !matches!(
            action.as_str(),
            "summary" | "review" | "resolve" | "project" | "filing"
        )
    {
        return Err(INVALID.into());
    }
    let root = window.path().app_data_dir().map_err(|e| e.to_string())?;
    let service = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        service.watch_ui(&root, window.app_handle())?;
        summary(
            &root,
            &service,
            &action,
            id.as_deref().unwrap_or_default(),
            &choices.unwrap_or_default(),
            &value.unwrap_or_default(),
        )
    })
    .await
    .map_err(|_| "Could not complete record sync.")?
}

// Backups retain portable ancestry and unresolved heads. Delivery receipts
// describe a particular installed channel and are invalid after a restore.
pub(crate) fn prepare_backup(db: &Connection) -> Result<(), String> {
    if enabled(db)? {
        db.execute_batch("DELETE FROM sync_delivery;")
            .map_err(sql)?;
    }
    Ok(())
}
pub(crate) fn restore(candidate: &Connection, current: Option<&Connection>) -> Result<(), String> {
    let current = match current {
        Some(c) if enabled(c)? => Some(c),
        _ => None,
    };
    if !enabled(candidate)? && current.is_none() {
        return Ok(());
    }
    init(candidate)?;
    prepare_backup(candidate)?;
    let Some(old) = current else { return Ok(()) };
    let previous = load(old)?;
    let mut restored = load(candidate)?;
    // Do not revive edits from the replaced database. Preserve only local
    // tombstones with their ancestry and filing controls needed for safety.
    let mut required = std::collections::BTreeSet::new();
    for (key, heads) in &previous.heads {
        if key.starts_with("event:") {
            required.extend(heads.iter().cloned());
            continue;
        }
        if !key.starts_with("draft:")
            && !key.starts_with("profile:")
            && !key.starts_with("checklist:")
        {
            continue;
        }
        for head in heads {
            if previous.nodes[head].value.is_null() && !restored.nodes.contains_key(head) {
                required.extend(previous.ancestors(head));
                if let Some(saved) = restored.heads.get(key).and_then(|s| s.first()).cloned() {
                    let value = restored.nodes[&saved].value.clone();
                    if !value.is_null() {
                        // Restoring an ancestor is a choice separate from the prior deletion.
                        let mut recovery = Node::edit(key, vec![saved], value);
                        recovery.op = "restore".into();
                        restored.put(recovery.clone(), "Restored backup")?;
                        persist(candidate, &recovery, "Restored backup")?;
                        remember(candidate, key, &recovery.id(), &recovery.value)?;
                    }
                }
            }
        }
    }
    let mut q = old
        .prepare("SELECT id FROM sync_log ORDER BY seq")
        .map_err(sql)?;
    for row in q.query_map([], |r| r.get::<_, String>(0)).map_err(sql)? {
        let id = row.map_err(sql)?;
        if required.contains(&id) {
            let node = &previous.nodes[&id];
            restored.put(node.clone(), "Before restore")?;
            persist(candidate, node, "Before restore")?;
            candidate
                .execute("INSERT OR IGNORE INTO sync_shared VALUES(?1)", [&node.key])
                .map_err(sql)?;
        }
    }
    rebuild(candidate, &mut restored)
}

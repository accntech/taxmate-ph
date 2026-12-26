//! Minimal immutable filing facts. Never copy request XML, credentials, local
//! paths, or executable submission work into the shared journal.
use super::{
    reconcile::{hash, Graph, Node, Review, INVALID, STALE},
    sync::{self, sql},
};
use crate::{
    app_data,
    submission::{restoration::identity, SubmissionRequest},
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

fn event(attempt: &str, filing: &str, state: &str, copy: Option<&str>) -> Node {
    let body = json!({"attempt":attempt,"identity":filing,"state":state,"draft":copy});
    Node::edit(&format!("event:{}", hash(&body)), vec![], body)
}

// Native attempt IDs come from return_history::unique_id. Share the time
// of reservation without disclosing the process ID or local sequence.
fn started_at(id: &str) -> Option<u64> {
    let mut parts = id.split('-');
    let nanos = parts.next()?.parse::<u64>().ok()?;
    parts.next()?.parse::<u32>().ok()?;
    parts.next()?.parse::<u64>().ok()?;
    (parts.next().is_none() && nanos >= 1_000_000).then_some(nanos / 1_000_000)
}

fn timed(mut node: Node, millis: Option<u64>) -> Node {
    if let Some(time) = millis.filter(|t| (1..=253_402_300_799_999).contains(t)) {
        node.value["recordedAt"] = json!(time);
        node.key = format!("event:{}", hash(&node.value));
    }
    node
}

fn valid_reference(text: &str) -> bool {
    !text.is_empty()
        && text.trim() == text
        && text.chars().count() <= 240
        && !text.chars().any(char::is_control)
}
pub(super) fn validate(key: &str, v: &Value) -> Result<(), String> {
    let id = v["attempt"].as_str().ok_or(INVALID)?;
    let filing = v["identity"].as_str().ok_or(INVALID)?;
    let state = v["state"].as_str().ok_or(INVALID)?;
    let copy = v["draft"].as_str();
    let mut expected = event(id, filing, state, copy);
    if matches!(state, "reserved" | "history" | "external") {
        expected = timed(expected, v["recordedAt"].as_u64());
    }
    if let Some(reference) = v.get("reference") {
        let reference = reference.as_str().ok_or(INVALID)?;
        let basis = v["basis"].as_str().ok_or(INVALID)?;
        if !matches!(state, "review_filed" | "review_not_filed")
            || !valid_reference(reference)
            || basis.len() != 64
            || !basis.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err(INVALID.into());
        }
        expected = reviewed(expected, reference, basis);
    }
    if expected.key != key
        || expected.value != *v
        || id.len() > 256
        || filing.len() > 768
        || copy.is_some_and(|s| s.len() > 256)
        || !matches!(
            state,
            "reserved"
                | "failed_before_send"
                | "uncertain"
                | "uploaded"
                | "review_filed"
                | "review_not_filed"
                | "external"
                | "history"
        )
    {
        return Err(INVALID.into());
    }
    Ok(())
}
pub(super) fn events(db: &Connection) -> Result<Vec<Node>, String> {
    let mut out = vec![];
    let mut stmt = db
        .prepare(
            "SELECT a.id,a.identity,a.state,json_extract(p.body,'$.workingCopyId')
      FROM filing_attempts a LEFT JOIN filing_attempt_inputs p ON p.attempt_id=a.id
      WHERE state IN ('reserved','uploaded','failed_before_send','uncertain','review_filed','review_not_filed')",
        )
        .map_err(sql)?;
    let mut rows = stmt.query([]).map_err(sql)?;
    while let Some(r) = rows.next().map_err(sql)? {
        let id: String = r.get(0).map_err(sql)?;
        let key: String = r.get(1).map_err(sql)?;
        let state: String = r.get(2).map_err(sql)?;
        let draft: Option<String> = r.get(3).map_err(sql)?;
        let node = event(&hash(&json!(id)), &key, &state, draft.as_deref());
        out.push(if state == "reserved" {
            timed(node, started_at(&id))
        } else {
            node
        });
    }
    let mut stmt = db
        .prepare(
            "SELECT id,json_extract(body,'$.savePath'),json_extract(body,'$.submittedAt') FROM filing_history h
      WHERE NOT EXISTS(SELECT 1 FROM filing_attempts a WHERE a.id=h.id AND a.state='uploaded') AND NOT EXISTS(SELECT 1 FROM sync_filing_evidence e WHERE e.id=h.id AND e.history_digest=h.digest)",
        )
        .map_err(sql)?;
    let mut rows = stmt.query([]).map_err(sql)?;
    while let Some(r) = rows.next().map_err(sql)? {
        let path: Option<String> = r.get(1).map_err(sql)?;
        if let Some(key) = path.as_deref().and_then(identity) {
            let id: String = r.get(0).map_err(sql)?;
            let recorded_at = r.get::<_, u64>(2).ok();
            out.push(timed(
                event(&hash(&json!(id)), &key, "history", None),
                recorded_at,
            ));
        }
    }
    if app_data::has_table(db, "working_return_snapshot").map_err(sql)? {
        let mut stmt=db.prepare("SELECT j.value FROM working_return_snapshot s,json_each(s.data,'$.externalFilings') j").map_err(sql)?;
        for row in stmt.query_map([], |r| r.get::<_, String>(0)).map_err(sql)? {
            let v: Value = serde_json::from_str(&row.map_err(sql)?).map_err(|_| INVALID)?;
            let text = |k: &str| v[k].as_str().unwrap_or("");
            if let Some(key) = identity(&format!(
                "{}{}-{}-{}.xml",
                text("tin"),
                text("branch"),
                text("formCode"),
                text("returnPeriod")
            )) {
                out.push(timed(
                    event(
                        &hash(
                            v.get("workingCopyId")
                                .filter(|x| x.is_string())
                                .unwrap_or(&v["id"]),
                        ),
                        &key,
                        "external",
                        v["workingCopyId"].as_str(),
                    ),
                    v["submittedAt"].as_u64(),
                ));
            }
        }
    }
    Ok(out)
}
fn reviewed(mut node: Node, reference: &str, basis: &str) -> Node {
    node.value["reference"] = json!(reference);
    node.value["basis"] = json!(basis);
    node.key = format!("event:{}", hash(&node.value));
    node
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(super) struct Attempt {
    identity: String,
    attempt: String,
    draft: Option<String>,
    recorded_at: Option<u64>,
    states: BTreeSet<String>,
    decisions: Vec<Decision>,
    confirmed: bool,
    pending: bool,
    remote_reservation: bool,
}

#[derive(Clone, Serialize, Deserialize)]
struct Decision {
    state: String,
    reference: String,
    basis: String,
}

impl Attempt {
    // Local review rows are also captured as ordinary events. Exclude those
    // echoes, but require a new confirmation after a conflicting negative review.
    fn basis(&self, filed: bool) -> String {
        let facts: Vec<_> = self
            .states
            .iter()
            .filter(|s| !s.starts_with("review_"))
            .collect();
        hash(&json!([
            self.identity,
            self.attempt,
            facts,
            filed && self.states.contains("review_not_filed")
        ]))
    }

    fn blocks(&self) -> bool {
        self.pending || self.confirmed
    }
}

pub(super) fn attempts(g: &Graph) -> Vec<Attempt> {
    let mut grouped = BTreeMap::new();
    for node in g.nodes.values().filter(|n| n.key.starts_with("event:")) {
        let v = &node.value;
        let identity = v["identity"].as_str().unwrap_or("");
        let attempt = v["attempt"].as_str().unwrap_or("");
        let item = grouped
            .entry((identity, attempt))
            .or_insert_with(|| Attempt {
                identity: identity.into(),
                attempt: attempt.into(),
                ..Default::default()
            });
        let state = v["state"].as_str().unwrap_or("");
        item.states.insert(state.into());
        if let Some(time) = v["recordedAt"].as_u64() {
            item.recorded_at = Some(item.recorded_at.unwrap_or(0).max(time));
        }
        if let Some(id) = v["draft"].as_str() {
            item.draft = Some(id.into());
        }
        if let Some(reference) = v["reference"].as_str() {
            item.decisions.push(Decision {
                state: state.into(),
                reference: reference.into(),
                basis: v["basis"].as_str().unwrap_or("").into(),
            });
        }
    }
    grouped
        .into_values()
        .map(|mut item| {
            let states = &item.states;
            item.confirmed = states.iter().any(|s| {
                matches!(
                    s.as_str(),
                    "uploaded" | "history" | "review_filed" | "external"
                )
            });
            let released = !item.confirmed
                && ((states.contains("failed_before_send") && !states.contains("uncertain"))
                    || (states.contains("review_not_filed") && item.decisions.is_empty()));
            let basis = item.basis(item.confirmed);
            item.pending = !released
                && !item
                    .decisions
                    .iter()
                    .any(|d| d.basis == basis && (d.state == "review_filed") == item.confirmed);
            item.remote_reservation = states.len() == 1 && states.contains("reserved");
            item
        })
        .collect()
}

// Match only the originating installation's existing reservations. Never create
// a submission or copy its inputs onto another device.
pub(super) fn reconcile_local(db: &Connection, attempts: &mut [Attempt]) -> Result<(), String> {
    if attempts.is_empty() {
        return Ok(());
    }
    let mut query = db
        .prepare("SELECT id,identity FROM filing_attempts WHERE state='reserved'")
        .map_err(sql)?;
    let mut rows = query.query([]).map_err(sql)?;
    while let Some(row) = rows.next().map_err(sql)? {
        let id: String = row.get(0).map_err(sql)?;
        let identity: String = row.get(1).map_err(sql)?;
        let digest = hash(&json!(id));
        let Ok(index) =
            attempts.binary_search_by(|a| (&a.identity, &a.attempt).cmp(&(&identity, &digest)))
        else {
            continue;
        };
        let item = &mut attempts[index];
        item.remote_reservation = false;
        if item.pending || item.decisions.is_empty() || item.states.contains("uploaded") {
            continue;
        }
        let state = if item.confirmed {
            "review_filed"
        } else {
            "review_not_filed"
        };
        db.execute(
            "INSERT OR IGNORE INTO filing_attempts SELECT id,?3,identity,family,version
            FROM filing_attempts WHERE id=?1 AND identity=?2 AND state='reserved'",
            [&id, &identity, state],
        )
        .map_err(sql)?;
    }
    Ok(())
}

fn draft_identity(v: &Value) -> Option<String> {
    identity(&format!(
        "{}-{}-{}.xml",
        v["taxpayerId"].as_str()?,
        v["formCode"].as_str()?,
        v["returnPeriod"].as_str()?
    ))
}
pub(super) fn review(attempts: &[Attempt], key: &str, v: &Value) -> Option<Review> {
    let identity = draft_identity(v);
    let relevant: Vec<_> = attempts
        .iter()
        .filter(|a| {
            a.draft
                .as_deref()
                .is_some_and(|d| Some(d) == key.strip_prefix("draft:"))
                || (Some(&a.identity) == identity.as_ref()
                    && v["values"]["frm1601EQ:optAmendedReturn"] != "Y")
        })
        .collect();
    if !relevant.iter().any(|a| a.blocks()) {
        return None;
    }
    let title = format!(
        "{} · {} · {}",
        v["taxpayerId"].as_str().unwrap_or(""),
        v["formCode"].as_str().unwrap_or(""),
        v["returnPeriod"].as_str().unwrap_or("")
    );
    let mut r = Review::hold(key, title, json!(relevant));
    r.fields.clear();
    r.attempts = relevant.into_iter().cloned().collect();
    Some(r)
}

pub(super) fn pending(review: &Review) -> bool {
    review.attempts.iter().any(|a| a.pending)
}

pub(super) fn resolve(review: &Review, choices: &Value) -> Result<Vec<Node>, String> {
    if !pending(review) {
        return Err(STALE.into());
    }
    let reference = choices["reference"].as_str().unwrap_or("").trim();
    if !valid_reference(reference) {
        return Err("Enter an evidence reference of up to 240 characters.".into());
    }
    let mut nodes = vec![];
    for (i, a) in review
        .attempts
        .iter()
        .enumerate()
        .filter(|(_, a)| a.pending)
    {
        if a.remote_reservation {
            continue;
        }
        let filed = match choices[i.to_string()].as_str() {
            Some("filed") => true,
            Some("not_filed") if !a.confirmed => false,
            _ => {
                return Err(
                    "Choose an outcome consistent with the recorded filing evidence.".into(),
                )
            }
        };
        let state = if filed {
            "review_filed"
        } else {
            "review_not_filed"
        };
        let node = event(&a.attempt, &a.identity, state, a.draft.as_deref());
        nodes.push(reviewed(node, reference, &a.basis(filed)));
    }
    if nodes.is_empty() {
        return Err("Wait for the sending device to finish or review the attempt there.".into());
    }
    Ok(nodes)
}

pub(crate) fn guard(
    db: &Connection,
    request: &SubmissionRequest,
    filing: &str,
    amended: bool,
) -> Result<(), String> {
    if !sync::enabled(db)? {
        return Ok(());
    }
    let g = sync::load(db)?;
    let key = request
        .working_copy_id
        .as_ref()
        .map(|id| format!("draft:{id}"));
    let review = "Review this return in Sync devices before submitting it.";
    for hold in attempts(&g).into_iter().filter(Attempt::blocks) {
        if (hold.identity == filing
            || (hold.draft.is_some() && hold.draft == request.working_copy_id))
            && (!amended || !hold.confirmed)
        {
            return Err("A filing or unresolved submission already exists. Review filing history before sending.".into());
        }
    }
    let plan = g.plan()?;
    if let Some(id) = request.working_copy_id.as_deref() {
        let local = super::records::get_working(db, id)?.ok_or(review)?;
        let expected = request.working_copy_updated_at.ok_or(review)?;
        if local["updatedAt"] != expected || local["formCode"] != request.form_code {
            return Err("This saved return changed. Reopen it before sending.".into());
        }
        let key = format!("draft:{id}");
        // Local-only records (for example a prepared XML snapshot) may have
        // no sync head. A previously shared record must always have one.
        if !g.heads.contains_key(&key)
            && db
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sync_shared WHERE key=?1)",
                    [&key],
                    |r| r.get::<_, bool>(0),
                )
                .map_err(sql)?
        {
            return Err(review.into());
        }
    }
    let exact = key.as_ref().filter(|k| g.heads.contains_key(*k));
    for (candidate, heads) in &g.heads {
        if !candidate.starts_with("draft:") {
            continue;
        }
        let matches = exact == Some(candidate)
            || exact.is_none()
                && heads.iter().any(|id| {
                    let v = &g.nodes[id].value;
                    draft_identity(v).as_deref() == Some(filing.split('|').next().unwrap_or(filing))
                });
        if !matches {
            continue;
        }
        if heads.len() > 1
            || plan
                .reviews
                .values()
                .any(|r| r.kind != "match" && r.keys.contains(candidate))
            || exact.is_some()
                && plan
                    .targets
                    .get(candidate)
                    .is_some_and(|(_, v)| v.is_null())
        {
            return Err(review.into());
        }
        let row = &g.nodes[heads.first().ok_or(INVALID)?].value;
        let owner = format!("profile:{}", row["taxpayerId"].as_str().unwrap_or(""));
        if g.heads.get(&owner).is_some_and(|h| h.len() > 1) {
            return Err(review.into());
        }
    }
    Ok(())
}

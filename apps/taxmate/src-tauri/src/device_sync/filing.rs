//! Minimal immutable filing facts. Never copy request XML, credentials, local
//! paths, or executable submission work into the shared journal.
use super::{
    reconcile::{hash, Graph, Node, INVALID},
    sync::{self, sql},
};
use crate::{
    app_data,
    submission::{restoration::identity, SubmissionRequest},
};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

fn event(attempt: &str, filing: &str, state: &str, copy: Option<&str>) -> Node {
    let body = json!({"attempt":attempt,"identity":filing,"state":state,"draft":copy});
    Node::edit(&format!("event:{}", hash(&body)), vec![], body)
}
pub(super) fn validate(key: &str, v: &Value) -> Result<(), String> {
    let id = v["attempt"].as_str().ok_or(INVALID)?;
    let filing = v["identity"].as_str().ok_or(INVALID)?;
    let state = v["state"].as_str().ok_or(INVALID)?;
    let copy = v["draft"].as_str();
    let expected = event(id, filing, state, copy);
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
        out.push(event(&hash(&json!(id)), &key, &state, draft.as_deref()));
    }
    let mut stmt = db
        .prepare(
            "SELECT id,json_extract(body,'$.savePath') FROM filing_history h
      WHERE NOT EXISTS(SELECT 1 FROM filing_attempts a WHERE a.id=h.id AND a.state='uploaded') AND NOT EXISTS(SELECT 1 FROM sync_filing_evidence e WHERE e.id=h.id AND e.history_digest=h.digest)",
        )
        .map_err(sql)?;
    let mut rows = stmt.query([]).map_err(sql)?;
    while let Some(r) = rows.next().map_err(sql)? {
        let path: Option<String> = r.get(1).map_err(sql)?;
        if let Some(key) = path.as_deref().and_then(identity) {
            let id: String = r.get(0).map_err(sql)?;
            out.push(event(&hash(&json!(id)), &key, "history", None));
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
                out.push(event(
                    &hash(
                        v.get("workingCopyId")
                            .filter(|x| x.is_string())
                            .unwrap_or(&v["id"]),
                    ),
                    &key,
                    "external",
                    v["workingCopyId"].as_str(),
                ));
            }
        }
    }
    Ok(out)
}
pub(super) struct Hold {
    identity: String,
    draft: Option<String>,
    confirmed: bool,
}
pub(super) fn holds(g: &Graph) -> Vec<Hold> {
    let mut grouped: BTreeMap<(&str, &str), BTreeSet<&str>> = BTreeMap::new();
    let mut copies = BTreeMap::new();
    for node in g.nodes.values().filter(|n| n.key.starts_with("event:")) {
        let v = &node.value;
        let key = (
            v["identity"].as_str().unwrap_or(""),
            v["attempt"].as_str().unwrap_or(""),
        );
        grouped
            .entry(key)
            .or_default()
            .insert(v["state"].as_str().unwrap_or(""));
        if let Some(id) = v["draft"].as_str() {
            copies.insert(key, format!("draft:{id}"));
        }
    }
    grouped
        .into_iter()
        .filter_map(|(k, states)| {
            let confirmed = states
                .iter()
                .any(|s| matches!(*s, "uploaded" | "history" | "review_filed" | "external"));
            if !confirmed
                && (states.contains("review_not_filed")
                    || (states.contains("failed_before_send") && !states.contains("uncertain")))
            {
                return None;
            }
            Some(Hold {
                identity: k.0.into(),
                draft: copies.remove(&k),
                confirmed,
            })
        })
        .collect()
}
fn draft_identity(v: &Value) -> Option<String> {
    identity(&format!(
        "{}-{}-{}.xml",
        v["taxpayerId"].as_str()?,
        v["formCode"].as_str()?,
        v["returnPeriod"].as_str()?
    ))
}
pub(super) fn reason(holds: &[Hold], key: &str, v: &Value) -> Option<String> {
    let identity = draft_identity(v);
    let relevant: Vec<_> = holds
        .iter()
        .filter(|h| {
            h.draft.as_deref() == Some(key)
                || (Some(&h.identity) == identity.as_ref()
                    && v["values"]["frm1601EQ:optAmendedReturn"] != "Y")
        })
        .collect();
    if relevant.is_empty() {
        return None;
    }
    let message = if relevant.len() > 1 {
        "Possible duplicate filings"
    } else if relevant[0].confirmed {
        "A filing has been recorded"
    } else {
        "Filing in progress or outcome unknown"
    };
    Some(format!(
        "{} · {} · {message}",
        v["formCode"].as_str().unwrap_or(""),
        v["returnPeriod"].as_str().unwrap_or("")
    ))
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
    for hold in holds(&g) {
        if (hold.identity == filing || (hold.draft.is_some() && hold.draft == key))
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

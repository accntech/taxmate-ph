//! A prior restore could reorder corrections by serialized JSON. Reconstruct
//! each working copy's chain from its links, including evidence retained only
//! in the recovered filings table by older backups.
use super::has_table;
use rusqlite::Connection;
use serde_json::Value;
use std::collections::{HashMap, HashSet};

const CONFLICT: &str = "Conflicting external filing history in the backup and this installation.";
const INVALID: &str = "Invalid external filing history.";

pub(super) fn order_snapshot(db: &Connection) -> Result<(), String> {
    let mut records: Vec<Value> = if has_table(db, "working_return_snapshot")? {
        let body: String = db.query_row(
            "SELECT COALESCE((SELECT data -> '$.externalFilings' FROM working_return_snapshot WHERE id=1), '[]')",
            [], |row| row.get(0),
        ).map_err(|e| e.to_string())?;
        serde_json::from_str(&body).map_err(|e| e.to_string())?
    } else {
        Vec::new()
    };
    if has_table(db, "recovered_external_filings")? {
        let mut query = db
            .prepare("SELECT body FROM recovered_external_filings ORDER BY rowid")
            .map_err(|e| e.to_string())?;
        let rows = query
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        for row in rows {
            records.push(
                serde_json::from_str(&row.map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string())?,
            );
        }
    }
    if records.is_empty() {
        return Ok(());
    }

    let ordered = order_events(&records)?;
    crate::working_returns::ensure_snapshot_table(db).map_err(|e| e.to_string())?;
    db.execute_batch(r#"INSERT OR IGNORE INTO working_return_snapshot VALUES(1, '{"version":1,"returns":[],"archivedTaxpayerIds":[]}')"#)
        .map_err(|e| e.to_string())?;
    db.execute("UPDATE working_return_snapshot SET data=json_set(data,'$.externalFilings',json(?1)) WHERE id=1",
        [serde_json::to_string(&ordered).map_err(|e| e.to_string())?]).map_err(|e| e.to_string())?;
    Ok(())
}

fn order_events(records: &[Value]) -> Result<Vec<&Value>, String> {
    let mut by_id = HashMap::new();
    let mut successor = HashMap::new();
    let mut copies = Vec::new();
    for event in records {
        let id = event["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or(INVALID)?;
        let copy = event["workingCopyId"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or(INVALID)?;
        if let Some(previous) = by_id.insert(id, event) {
            if previous != event {
                return Err(CONFLICT.into());
            }
            continue;
        }
        let parent = event
            .get("supersedesId")
            .map(|p| p.as_str().ok_or(INVALID))
            .transpose()?;
        if successor.insert((copy, parent), id).is_some() {
            return Err(CONFLICT.into());
        }
        copies.push(copy);
    }
    // Keep the interleaving of independent working copies. Each slot for a
    // given copy receives its next linked event, regardless of UUID ordering.
    let mut last = HashMap::new();
    let mut seen = HashSet::new();
    let mut ordered = Vec::with_capacity(copies.len());
    for copy in copies {
        let next = successor
            .get(&(copy, last.get(copy).copied()))
            .ok_or(CONFLICT)?;
        if !seen.insert(next) {
            return Err(CONFLICT.into());
        }
        ordered.push(by_id[next]);
        last.insert(copy, *next);
    }
    Ok(ordered)
}

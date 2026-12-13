//! The local primary key can use a three-, four- or five-digit branch. Keep it
//! stable for linked checklists, filings and suite workspaces.
use super::{canonical_profile, has, sql};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

pub(super) fn verified(value: &Value) -> Option<String> {
    let parts = ["tin1", "tin2", "tin3"].map(|key| value[key].as_str().unwrap_or(""));
    let branch = value["branchCode"].as_str()?;
    if !parts
        .iter()
        .all(|part| part.len() == 3 && part.bytes().all(|b| b.is_ascii_digit()))
        || !(3..=5).contains(&branch.len())
        || !branch.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }
    let canonical = format!("{}{:0>5}", parts.concat(), branch);
    (canonical_profile(value["id"].as_str()?) == canonical).then_some(canonical)
}

pub(super) fn profile(value: &Value) -> Value {
    let mut doc = value.clone();
    if let Some(id) = verified(value) {
        doc["branchCode"] = id[9..].into();
        doc["id"] = id.into();
    }
    doc
}

pub(super) fn remember(db: &Connection, value: &Value) -> Result<(), String> {
    let Some(wire) = verified(value) else {
        return Ok(());
    };
    let local = value["id"].as_str().unwrap_or_default();
    let branch = value["branchCode"].as_str().unwrap_or_default();
    if local == wire && branch == &wire[9..] {
        return Ok(());
    }
    db.execute_batch("CREATE TABLE IF NOT EXISTS sync_profile_alias(local TEXT PRIMARY KEY, wire TEXT NOT NULL, branch TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS sync_profile_by_wire ON sync_profile_alias(wire);").map_err(sql)?;
    db.execute(
        "INSERT INTO sync_profile_alias(local,wire,branch) VALUES(?1,?2,?3)
        ON CONFLICT(local) DO UPDATE SET wire=excluded.wire,branch=excluded.branch
        WHERE wire!=excluded.wire OR branch!=excluded.branch",
        params![local, wire, branch],
    )
    .map_err(sql)?;
    Ok(())
}

pub(super) fn local_doc(db: &Connection, id: &str) -> Result<Option<Value>, String> {
    if !has(db, "taxpayer_profile")? {
        return Ok(None);
    }
    let raw: Option<String> = db
        .query_row(
            "SELECT document FROM taxpayer_profile WHERE id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(sql)?;
    raw.map(|s| serde_json::from_str(&s).map_err(|_| "Invalid local taxpayer profile.".into()))
        .transpose()
}

pub(super) fn wire(db: &Connection, local: &str) -> Result<String, String> {
    if let Some(doc) = local_doc(db, local)? {
        return Ok(verified(&doc).unwrap_or_else(|| local.into()));
    }
    if has(db, "sync_profile_alias")? {
        let wire: Option<String> = db
            .query_row(
                "SELECT wire FROM sync_profile_alias WHERE local=?1",
                [local],
                |r| r.get(0),
            )
            .optional()
            .map_err(sql)?;
        if let Some(wire) = wire {
            return Ok(wire);
        }
    }
    Ok(local.into())
}

pub(super) enum Destination {
    Existing(String, String),
    Available(String, Option<String>),
    Ambiguous,
}

pub(super) fn destination(db: &Connection, id: &str) -> Result<Destination, String> {
    let mut choices = vec![id.to_owned()];
    if id.len() == 14 && id.bytes().all(|b| b.is_ascii_digit()) {
        let branch = &id[9..];
        for suffix in [1, 2] {
            if branch[..suffix].bytes().all(|b| b == b'0') {
                choices.push(format!("{}{}", &id[..9], &branch[suffix..]));
            }
        }
    }
    let mut found = None;
    for local in choices {
        let Some(profile) = local_doc(db, &local)? else {
            continue;
        };
        let wire = verified(&profile).unwrap_or_else(|| local.clone());
        if wire != id {
            if local == id {
                return Ok(Destination::Ambiguous);
            }
            continue;
        }
        if found.is_some() {
            return Ok(Destination::Ambiguous);
        }
        found = Some((
            local,
            profile["branchCode"].as_str().unwrap_or("").to_owned(),
        ));
    }
    if let Some((local, branch)) = found {
        return Ok(Destination::Existing(local, branch));
    }
    if has(db, "sync_profile_alias")? {
        let mut stmt = db
            .prepare("SELECT local,branch FROM sync_profile_alias WHERE wire=?1 LIMIT 2")
            .map_err(sql)?;
        let mut rows = stmt.query([id]).map_err(sql)?;
        if let Some(row) = rows.next().map_err(sql)? {
            let (local, branch): (String, String) =
                (row.get(0).map_err(sql)?, row.get(1).map_err(sql)?);
            if rows.next().map_err(sql)?.is_some() || local_doc(db, &local)?.is_some() {
                return Ok(Destination::Ambiguous);
            }
            return Ok(Destination::Available(local, Some(branch)));
        }
    }
    Ok(Destination::Available(id.into(), None))
}

pub(super) fn local(db: &Connection, wire: &str) -> Result<String, String> {
    match destination(db,wire)? {
        Destination::Existing(id,_)|Destination::Available(id,_)=>Ok(id),
        Destination::Ambiguous=>Err("Several taxpayer profiles match this TIN and branch. Resolve the taxpayer identity first.".into())
    }
}

//! Eligible application records and their durable representations. The caller
//! holds a database transaction spanning journal capture or remote application.
#[path = "profile_ids.rs"]
mod profile_ids;
use crate::{
    app_data,
    profile_store::{self, TaxpayerProfile},
    working_returns,
};
use profile_ids::Destination;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{SystemTime, UNIX_EPOCH},
};

const BAD: &str = "This record is outside the supported sync scope.";
const READ_ONLY: &str = "This record is protected by its local filing or archive state.";
const MAX_RECORD: usize = 2 * 1024 * 1024;
const DRAFT_KEYS: &[&str] = &[
    "id",
    "taxpayerId",
    "formCode",
    "returnPeriod",
    "values",
    "status",
    "finalFlag",
    "qapSource",
    "carryForward",
];

fn sql(error: rusqlite::Error) -> String {
    error.to_string()
}

fn has(db: &Connection, name: &str) -> Result<bool, String> {
    app_data::has_table(db, name).map_err(sql)
}

// Legacy identifiers stored three or four branch digits. Keep the complete
// original ID for storage and use this value only to suggest identity matches.
pub(crate) fn canonical_profile(id: &str) -> String {
    if (12..=14).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit()) {
        return format!("{}{:0>5}", &id[..9], &id[9..]);
    }
    id.to_owned()
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 256 && !id.chars().any(char::is_control)
}

fn split_key(key: &str) -> Result<(&str, &str), String> {
    let (kind, id) = key.split_once(':').ok_or(BAD)?;
    if !(matches!(kind, "profile" | "draft" | "checklist") && valid_id(id)
        || kind == "archive"
            && id
                .split_once(':')
                .is_some_and(|(k, i)| matches!(k, "profile" | "draft") && valid_id(i)))
    {
        return Err(BAD.into());
    }
    Ok((kind, id))
}

fn safe_property(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 256
        && !name.chars().any(char::is_control)
        && !matches!(name, "__proto__" | "prototype" | "constructor")
}

fn string_fields(value: &Value) -> bool {
    value.as_object().is_some_and(|fields| {
        fields.len() <= 20_000
            && fields.iter().all(|(key, value)| {
                safe_property(key) && value.as_str().is_some_and(|s| s.len() <= 256 * 1024)
            })
    })
}

fn validate_meta(draft: &Value) -> bool {
    if let Some(qap) = draft.get("qapSource") {
        let Some(fields) = qap.as_object() else {
            return false;
        };
        if !fields
            .keys()
            .all(|k| matches!(k.as_str(), "tin" | "period" | "amended" | "fields"))
            || !qap["tin"].is_string()
            || !qap["period"].is_string()
            || !qap["amended"].is_boolean()
            || !string_fields(&qap["fields"])
        {
            return false;
        }
    }
    if let Some(carry) = draft.get("carryForward") {
        let Some(fields) = carry.as_object() else {
            return false;
        };
        if !fields.iter().all(|(field, item)| {
            safe_property(field)
                && item.as_object().is_some_and(|o| {
                    o.keys().all(|k| {
                        matches!(
                            k.as_str(),
                            "context"
                                | "amount"
                                | "ruleRevision"
                                | "sourceIds"
                                | "manual"
                                | "paymentConfirmed"
                        )
                    })
                })
                && ["context", "amount", "ruleRevision"]
                    .iter()
                    .all(|k| item[*k].is_string())
                && item["sourceIds"]
                    .as_array()
                    .is_some_and(|a| a.iter().all(|v| v.as_str().is_some_and(valid_id)))
                && ["manual", "paymentConfirmed"]
                    .iter()
                    .all(|k| item.get(*k).is_none_or(Value::is_boolean))
        }) {
            return false;
        }
    }
    true
}

fn profile_document(value: &Value) -> Result<Value, String> {
    let profile: TaxpayerProfile = serde_json::from_value(value.clone()).map_err(|_| BAD)?;
    profile_store::validate_profile(&profile).map_err(|_| BAD)?;
    serde_json::to_value(profile).map_err(|_| BAD.into())
}

pub(crate) fn validate(key: &str, value: &Value) -> Result<(), String> {
    let (kind, id) = split_key(key)?;
    if value.to_string().len() > MAX_RECORD {
        return Err(BAD.into());
    }
    if kind == "checklist" {
        return super::checklist::valid(value)
            .then_some(())
            .ok_or_else(|| BAD.into());
    }
    if value["id"].as_str() != Some(id) {
        return Err(BAD.into());
    }
    if kind == "archive" {
        return if value.as_object().is_some_and(|v| v.len() == 2) && value["archived"].is_boolean()
        {
            Ok(())
        } else {
            Err(BAD.into())
        };
    }
    if kind == "profile" {
        if profile_document(value)? != *value
            || profile_ids::verified(value).is_some_and(|wire| {
                value["id"] != wire.as_str() || value["branchCode"] != wire[9..]
            })
        {
            return Err(BAD.into());
        }
        return Ok(());
    }
    let lifecycle = (value["status"].as_str(), value["finalFlag"].as_str());
    if !matches!(
        lifecycle,
        (Some("Draft"), Some("0")) | (Some("Final"), Some("1"))
    ) || !value["taxpayerId"].as_str().is_some_and(valid_id)
        || !value["formCode"]
            .as_str()
            .is_some_and(|s| crate::submission::legacy_remote_folder(s).is_some())
        || !value["returnPeriod"]
            .as_str()
            .is_some_and(|s| s.len() <= 256)
        || !value
            .as_object()
            .is_some_and(|v| v.keys().all(|k| DRAFT_KEYS.contains(&k.as_str())))
        || !string_fields(&value["values"])
        || !validate_meta(value)
    {
        return Err(BAD.into());
    }
    Ok(())
}

pub(crate) fn draft_document(row: &Value, archives: &Value) -> Option<Value> {
    if row["archived"] == true
        || !row["submittedAt"].is_null()
        || !row["submissionHistoryId"].is_null()
        || !row["submissionChannel"].is_null()
        || row["preparedXml"].as_array().is_some_and(|a| !a.is_empty())
        || archives
            .as_array()
            .is_some_and(|ids| ids.contains(&row["taxpayerId"]))
    {
        return None;
    }
    let doc = Value::Object(
        row.as_object()?
            .iter()
            .filter(|(k, _)| DRAFT_KEYS.contains(&k.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect::<Map<_, _>>(),
    );
    validate(&format!("draft:{}", row["id"].as_str()?), &doc)
        .ok()
        .map(|_| doc)
}

fn working(db: &Connection) -> Result<Option<Value>, String> {
    if !has(db, "working_return_snapshot")? {
        return Ok(None);
    }
    working_returns::load_snapshot(db)
}

fn archive_history(db: &Connection) -> Result<(BTreeSet<String>, BTreeSet<String>), String> {
    if !has(db, "sync_shared")? {
        return Ok(Default::default());
    }
    fn keys(db: &Connection, sql_text: &str) -> Result<BTreeSet<String>, String> {
        let mut query = db.prepare(sql_text).map_err(sql)?;
        let keys = query.query_map([], |r| r.get(0)).map_err(sql)?;
        keys.collect::<rusqlite::Result<_>>().map_err(sql)
    }
    Ok((
        keys(db, "SELECT key FROM sync_shared")?,
        keys(db, "SELECT key FROM sync_seen WHERE key GLOB 'archive:*'")?,
    ))
}

pub(crate) fn canonical_payload(
    db: &Connection,
    key: &str,
    value: &Value,
) -> Result<(String, Value), String> {
    let (kind, _) = split_key(key)?;
    if kind == "profile" {
        let doc = profile_ids::profile(&profile_document(value)?);
        return Ok((format!("profile:{}", doc["id"].as_str().ok_or(BAD)?), doc));
    }
    let mut doc = value.clone();
    if kind == "draft" {
        doc["taxpayerId"] = profile_ids::wire(db, value["taxpayerId"].as_str().ok_or(BAD)?)?.into();
    }
    Ok((key.into(), doc))
}

pub(crate) fn ambiguous_owner(db: &Connection, id: &str) -> Result<bool, String> {
    Ok(matches!(
        profile_ids::destination(db, id)?,
        Destination::Ambiguous
    ))
}

fn inventory(db: &Connection, remember: bool) -> Result<(BTreeMap<String, Value>, usize), String> {
    let mut records = BTreeMap::new();
    let mut skipped = 0;
    let (shared, archives_seen) = archive_history(db)?;
    let data = working(db)?;
    let archived_owners: BTreeSet<&str> = data
        .as_ref()
        .and_then(|v| v["archivedTaxpayerIds"].as_array())
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let mut archive_markers = BTreeMap::new();
    let mut mark = |key: &str, archived: bool| {
        let marker = format!("archive:{key}");
        if (archived && shared.contains(key)) || archives_seen.contains(&marker) {
            archive_markers.insert(marker, json!({"id":key,"archived":archived}));
        }
    };
    if has(db, "taxpayer_profile")? {
        let query = if has(db, "suite_snapshot")? {
            "SELECT p.id, p.document, s.document FROM taxpayer_profile p
             LEFT JOIN suite_snapshot s ON s.source = 'filing-checklist/' || p.id ORDER BY p.id"
        } else {
            "SELECT id, document, NULL FROM taxpayer_profile ORDER BY id"
        };
        let mut stmt = db.prepare(query).map_err(sql)?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                ))
            })
            .map_err(sql)?;
        for entry in rows {
            let (id, raw, checklist) = entry.map_err(sql)?;
            let value =
                serde_json::from_str(&raw).map_err(|_| "Invalid local taxpayer profile.")?;
            if remember {
                profile_ids::remember(db, &value)?;
            }
            let verified = profile_ids::verified(&value).unwrap_or_else(|| id.clone());
            if ambiguous_owner(db, &verified)? {
                skipped += 1;
                continue;
            }
            let key = format!("profile:{verified}");
            let archived = archived_owners.contains(id.as_str());
            mark(&key, archived);
            if archived {
                skipped += 1;
                continue;
            }
            match profile_document(&value).map(|doc| profile_ids::profile(&doc)) {
                Ok(doc) if validate(&key, &doc).is_ok() => {
                    records.insert(key, doc);
                    if let Some(raw) = checklist {
                        let key = format!("checklist:{verified}");
                        match serde_json::from_str(&raw) {
                            Ok(data) if validate(&key, &data).is_ok() => {
                                records.insert(key, data);
                            }
                            _ => skipped += 1,
                        }
                    }
                }
                _ => skipped += 1,
            }
        }
    }
    if let Some(data) = working(db)? {
        for row in data["returns"].as_array().ok_or("Invalid saved forms.")? {
            let key = format!("draft:{}", row["id"].as_str().ok_or(BAD)?);
            mark(&key, row["archived"] == true);
            if let Some(doc) = draft_document(row, &data["archivedTaxpayerIds"]) {
                let (_, canonical) = canonical_payload(db, &key, &doc)?;
                if ambiguous_owner(db, canonical["taxpayerId"].as_str().ok_or(BAD)?)? {
                    skipped += 1;
                    continue;
                }
                records.insert(key, canonical);
            } else {
                skipped += 1;
            }
        }
    }
    records.extend(archive_markers);
    Ok((records, skipped))
}

pub(crate) fn snapshot(db: &Connection) -> Result<BTreeMap<String, Value>, String> {
    Ok(inventory(db, has(db, "sync_seen")?)?.0)
}
pub(crate) fn counts(db: &Connection) -> Result<(usize, usize, usize), String> {
    let (rows, skipped) = inventory(db, false)?;
    let profiles = rows
        .keys()
        .filter(|key| key.starts_with("profile:"))
        .count();
    let drafts = rows.keys().filter(|key| key.starts_with("draft:")).count();
    Ok((profiles, drafts, skipped))
}

pub(crate) fn protected(db: &Connection, key: &str) -> Result<bool, String> {
    let (kind, id) = split_key(key)?;
    if kind == "archive" {
        if let Some(draft) = id.strip_prefix("draft:") {
            let Some(row) = get_working(db, draft)? else {
                return Ok(false);
            };
            // Archiving itself is reversible, independent of filing lifecycle.
            return Ok(!matches!(row["status"].as_str(), Some("Draft" | "Final"))
                || !row["submittedAt"].is_null()
                || !row["submissionHistoryId"].is_null()
                || !row["submissionChannel"].is_null());
        }
        return Ok(false);
    }
    if kind == "checklist" {
        // A hidden or unreadable local copy must never become a deletion.
        if protected(db, &format!("profile:{id}"))? {
            return Ok(true);
        }
        let local = profile_ids::local(db, id)?;
        if !has(db, "suite_snapshot")? {
            return Ok(false);
        }
        let raw: Option<String> = db
            .query_row(
                "SELECT document FROM suite_snapshot WHERE source=?1",
                [profile_store::checklist_key(&local)],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?;
        return Ok(raw.is_some_and(|raw| {
            serde_json::from_str(&raw).map_or(true, |data| validate(key, &data).is_err())
        }));
    }
    if kind == "profile" {
        match profile_ids::destination(db, id)? {
            Destination::Ambiguous => return Ok(true),
            Destination::Available(_, _) => return Ok(false),
            Destination::Existing(local, _) => {
                if has(db, "working_return_snapshot")? && owner_archived(db, &local)? {
                    return Ok(true);
                }
                return Ok(profile_ids::local_doc(db, &local)?.is_some_and(|v| {
                    profile_document(&v)
                        .map(|d| profile_ids::profile(&d))
                        .map_or(true, |value| validate(key, &value).is_err())
                }));
            }
        }
    }
    let Some(local) = get_working(db, id)? else {
        return Ok(false);
    };
    let owner = local["taxpayerId"].as_str().ok_or(BAD)?;
    Ok(ambiguous_owner(db, &profile_ids::wire(db, owner)?)?
        || owner_archived(db, owner)?
        || local["status"] == "Final"
        || draft_document(&local, &Value::Null).is_none())
}

pub(super) fn get_working(db: &Connection, id: &str) -> Result<Option<Value>, String> {
    if has(db, "working_return_record")? {
        let row: Option<String> = db
            .query_row(
                "SELECT data FROM working_return_record WHERE id=?1",
                [id],
                |r| r.get(0),
            )
            .optional()
            .map_err(sql)?;
        return row
            .map(|raw| serde_json::from_str(&raw).map_err(|_| BAD.into()))
            .transpose();
    }
    Ok(working(db)?.and_then(|data| {
        data["returns"]
            .as_array()?
            .iter()
            .find(|row| row["id"] == id)
            .cloned()
    }))
}

fn apply_archive(db: &Connection, target: &str, archived: bool) -> Result<(), String> {
    let (kind, wire) = split_key(target)?;
    let local = if kind == "profile" {
        profile_ids::local(db, wire)?
    } else {
        wire.into()
    };
    let id = local.as_str();
    if kind == "draft" {
        let mut row = get_working(db, id)?.ok_or("The archived draft must arrive first.")?;
        if (row["archived"] == true) == archived {
            return Ok(());
        }
        row["archived"] = archived.into();
        row["updatedAt"] = row["updatedAt"]
            .as_u64()
            .unwrap_or(0)
            .saturating_add(1)
            .into();
        working_returns::migrate_working_records(db)?;
        db.execute(
            "UPDATE working_return_record SET data=?1 WHERE id=?2",
            params![row.to_string(), id],
        )
        .map_err(sql)?;
    } else {
        let has_profile = has(db, "taxpayer_profile")?
            && db
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM taxpayer_profile WHERE id=?1)",
                    [id],
                    |r| r.get::<_, bool>(0),
                )
                .map_err(sql)?;
        if !has_profile {
            return Err("The archived taxpayer profile must arrive first.".into());
        }
        working_returns::ensure_snapshot_table(db).map_err(sql)?;
        let raw: Option<String> = db
            .query_row(
                "SELECT data FROM working_return_snapshot WHERE id=1",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(sql)?;
        let mut data = match raw {
            Some(raw) => serde_json::from_str(&raw).map_err(|_| BAD)?,
            None => json!({"version":1,"returns":[],"archivedTaxpayerIds":[]}),
        };
        let ids = data["archivedTaxpayerIds"].as_array_mut().ok_or(BAD)?;
        ids.retain(|v| v != id);
        if archived {
            ids.push(id.into());
        }
        db.execute("INSERT INTO working_return_snapshot(id,data) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",[data.to_string()]).map_err(sql)?;
    }
    Ok(())
}

fn owner_archived(db: &Connection, id: &str) -> Result<bool, String> {
    db.query_row("SELECT EXISTS(SELECT 1 FROM working_return_snapshot,json_each(data,'$.archivedTaxpayerIds') WHERE value=?1)", [id], |r| r.get(0)).map_err(sql)
}

/// Defer incompatible records in the inbox so unrelated records still sync.
pub(crate) fn blocked(
    db: &Connection,
    key: &str,
    row: &Value,
) -> Result<Option<&'static str>, String> {
    let (kind, id) = split_key(key)?;
    if kind == "archive" && !row.is_null() {
        if let Some(draft) = id.strip_prefix("draft:") {
            if get_working(db, draft)?.is_none() {
                return Ok(Some("Waiting for the saved return to archive"));
            }
        }
        if let Some(owner) = id.strip_prefix("profile:") {
            if !matches!(
                profile_ids::destination(db, owner)?,
                Destination::Existing(_, _)
            ) {
                return Ok(Some("Waiting for a verified taxpayer profile to archive"));
            }
        }
        return Ok(None);
    }
    if row.is_null() {
        return Ok(None);
    }
    if kind == "checklist"
        && !matches!(profile_ids::destination(db, id)?, Destination::Existing(..))
    {
        return Ok(Some("Waiting for the filing checklist’s taxpayer profile"));
    }
    if kind == "profile" {
        match profile_ids::destination(db, id)? {
            Destination::Ambiguous => {
                return Ok(Some(
                    "Several local profiles match the same taxpayer and branch",
                ))
            }
            Destination::Existing(local, _) => {
                let current = profile_ids::local_doc(db, &local)?.ok_or(BAD)?;
                let registered = |profile: &Value| -> Option<String> {
                    let branch = profile["branchCode"].as_str()?;
                    if !(3..=5).contains(&branch.len())
                        || !branch.bytes().all(|c| c.is_ascii_digit())
                    {
                        return None;
                    }
                    let mut tin = String::new();
                    for name in ["tin1", "tin2", "tin3"] {
                        let part = profile[name].as_str()?;
                        if part.len() != 3 || !part.bytes().all(|c| c.is_ascii_digit()) {
                            return None;
                        }
                        tin.push_str(part);
                    }
                    Some(format!("{tin}{branch:0>5}"))
                };
                if registered(&current).is_some() && registered(&current) != registered(row) {
                    return Ok(Some("The record belongs to a different taxpayer or branch"));
                }
            }
            Destination::Available(_, _) => (),
        }
    }
    if kind == "draft" {
        let owner = row["taxpayerId"].as_str().ok_or(BAD)?;
        let local = match profile_ids::destination(db, owner)? {
            Destination::Ambiguous => {
                return Ok(Some(
                    "Several local profiles match this return's taxpayer and branch",
                ))
            }
            Destination::Existing(local, _) => Some(local),
            Destination::Available(_, _) => None,
        };
        let before = get_working(db, id)?;
        if before.is_none() && local.is_none() {
            return Ok(Some(
                "Waiting for the taxpayer profile before saving its return",
            ));
        }
        if let Some(local) = local {
            if has(db, "working_return_snapshot")? && owner_archived(db, &local)? {
                return Ok(Some("This taxpayer is archived on this device"));
            }
        }
        if let Some(before) = before {
            if before["formCode"] != row["formCode"]
                || profile_ids::wire(db, before["taxpayerId"].as_str().ok_or(BAD)?)? != owner
            {
                return Ok(Some(
                    "The two revisions have different taxpayers or form revisions",
                ));
            }
        }
    }
    Ok(None)
}

pub(crate) fn apply(db: &Connection, key: &str, record: Option<&Value>) -> Result<(), String> {
    let (kind, id) = split_key(key)?;
    if let Some(row) = record {
        validate(key, row)?;
        if let Some(reason) = blocked(db, key, row)? {
            return Err(reason.into());
        }
    }
    if kind == "archive" && record.is_none() {
        return Ok(());
    }
    if protected(db, key)? {
        if kind == "draft" && record.is_some_and(|r| r["status"] == "Final") {
            if let Some(local) = get_working(db, id)? {
                if let Some(doc) = draft_document(&local, &Value::Null) {
                    if Some(&canonical_payload(db, key, &doc)?.1) == record {
                        return Ok(());
                    }
                }
            }
        }
        return Err(READ_ONLY.into());
    }
    if kind == "archive" {
        return apply_archive(
            db,
            id,
            record.and_then(|r| r["archived"].as_bool()).ok_or(BAD)?,
        );
    }
    if kind == "checklist" {
        let source = profile_store::checklist_key(&profile_ids::local(db, id)?);
        super::suite::setup(db)?;
        if let Some(data) = record {
            crate::alphalist::store::save(db, &source, data)?;
        } else {
            db.execute("DELETE FROM suite_snapshot WHERE source=?1", [source])
                .map_err(sql)?;
        }
        return Ok(());
    }
    if kind == "profile" {
        let wire = id;
        let (local, branch) = match profile_ids::destination(db, wire)? {
            Destination::Existing(id, branch) => (id, Some(branch)),
            Destination::Available(id, branch) => (id, branch),
            Destination::Ambiguous => {
                return Err("Several taxpayer profiles match this identity.".into())
            }
        };
        let id = local.as_str();
        db.execute_batch("CREATE TABLE IF NOT EXISTS taxpayer_profile(id TEXT PRIMARY KEY,document TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS record_store_edits(source TEXT PRIMARY KEY);
            INSERT OR IGNORE INTO record_store_edits(source) VALUES('profile/');").map_err(sql)?;
        if let Some(row) = record {
            let mut row = row.clone();
            row["id"] = id.into();
            if let Some(branch) = branch {
                // Only restore a branch spelling when it expresses this wire identity.
                let mut physical = row.clone();
                physical["branchCode"] = branch.into();
                if profile_ids::verified(&physical).as_deref() == Some(wire) {
                    row = physical;
                }
            }
            profile_ids::remember(db, &row)?;
            db.execute("INSERT INTO taxpayer_profile(id,document) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET document=excluded.document",params![id,row.to_string()]).map_err(sql)?;
        } else {
            db.execute("DELETE FROM taxpayer_profile WHERE id=?1", [id])
                .map_err(sql)?;
            if has(db, "suite_snapshot")? {
                db.execute(
                    "DELETE FROM suite_snapshot WHERE source=?1",
                    [profile_store::checklist_key(id)],
                )
                .map_err(sql)?;
            }
        }
        return Ok(());
    }
    working_returns::ensure_snapshot_table(db).map_err(sql)?;
    if !db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM working_return_snapshot WHERE id=1)",
            [],
            |r| r.get::<_, bool>(0),
        )
        .map_err(sql)?
    {
        working_returns::write_snapshot(
            db,
            &json!({"version":1,"returns":[],"archivedTaxpayerIds":[]}),
        )?;
    }
    working_returns::migrate_working_records(db)?;
    let Some(row) = record else {
        db.execute("DELETE FROM working_return_record WHERE id=?1", [id])
            .map_err(sql)?;
        return Ok(());
    };
    let owner_local = profile_ids::local(db, row["taxpayerId"].as_str().ok_or(BAD)?)?;
    let owner = owner_local.as_str();
    let archived: bool = db.query_row("SELECT EXISTS(SELECT 1 FROM working_return_snapshot,json_each(data,'$.archivedTaxpayerIds') WHERE value=?1)",[owner],|r|r.get(0)).map_err(sql)?;
    if archived {
        return Err(READ_ONLY.into());
    }
    let before: Option<String> = db
        .query_row(
            "SELECT data FROM working_return_record WHERE id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(sql)?;
    let mut body = row.clone();
    body["taxpayerId"] = owner.into();
    let mut next_time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "Invalid system time.")?
        .as_millis() as u64;
    if let Some(raw) = before {
        let local: Value = serde_json::from_str(&raw).map_err(|_| BAD)?;
        if local["taxpayerId"] != owner || local["formCode"] != row["formCode"] {
            return Err("A return's taxpayer and form revision cannot change.".into());
        }
        if draft_document(&local, &Value::Null).as_ref() == Some(&body) {
            return Ok(());
        }
        next_time = next_time.max(local["updatedAt"].as_u64().unwrap_or(0).saturating_add(1));
    } else {
        let has_owner = has(db, "taxpayer_profile")?
            && db
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM taxpayer_profile WHERE id=?1)",
                    [owner],
                    |r| r.get::<_, bool>(0),
                )
                .map_err(sql)?;
        if !has_owner {
            return Err("The taxpayer profile must be received before its draft.".into());
        }
    }
    body["updatedAt"] = next_time.into();
    db.execute("INSERT INTO working_return_record(id,data) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET data=excluded.data",params![id,body.to_string()]).map_err(sql)?;
    Ok(())
}

#[cfg(test)]
pub(crate) fn initialize_test_sync(db: &Connection) -> Result<(), String> {
    super::sync::init(db)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile() -> Value {
        profile_document(&json!({
            "id":"12345678900000", "tin1":"123", "tin2":"456", "tin3":"789", "branchCode":"00000",
            "rdoCode":"040", "taxpayerName":"Sample", "address":"", "address2":"", "zipCode":"",
            "contactNumber":"", "category":"P", "email":""
        }))
        .unwrap()
    }
    fn draft() -> Value {
        json!({"id":"ret-1","taxpayerId":"12345678900000","formCode":"1601EQ","returnPeriod":"2026Q1",
            "status":"Draft","finalFlag":"0","values":{"frm1601EQ:txtInterest":"12.00"}})
    }
    fn seed(db: &Connection) {
        apply(db, "profile:12345678900000", Some(&profile())).unwrap();
        apply(db, "draft:ret-1", Some(&draft())).unwrap();
    }
    #[test]
    fn materializes_only_eligible_application_rows_and_replays_idempotently() {
        let db = Connection::open_in_memory().unwrap();
        assert!(apply(&db, "draft:ret-1", Some(&draft())).is_err());
        seed(&db);
        assert_eq!(snapshot(&db).unwrap()["draft:ret-1"], draft());
        let before = get_working(&db, "ret-1").unwrap().unwrap();
        apply(&db, "draft:ret-1", Some(&draft())).unwrap();
        assert_eq!(get_working(&db, "ret-1").unwrap().unwrap(), before);
        let mut edited = draft();
        edited["values"]["frm1601EQ:txtInterest"] = "400".into();
        db.execute(
            "UPDATE working_return_record SET data=json_set(data,'$.filingReview',json(?))",
            [json!({"historyUnavailableConfirmed":true}).to_string()],
        )
        .unwrap();
        apply(&db, "draft:ret-1", Some(&edited)).unwrap();
        let after = get_working(&db, "ret-1").unwrap().unwrap();
        assert!(after["filingReview"].is_null());
        assert!(after["updatedAt"].as_u64() > before["updatedAt"].as_u64());
        let mut wrong = edited.clone();
        wrong["taxpayerId"] = "wrong-owner".into();
        assert!(apply(&db, "draft:ret-1", Some(&wrong)).is_err());
        db.execute(
            "UPDATE working_return_record SET data=json_set(data,'$.status','Submitted')",
            [],
        )
        .unwrap();
        assert!(protected(&db, "draft:ret-1").unwrap());
        assert!(!protected(&db, "draft:missing").unwrap());
        assert!(apply(&db, "draft:ret-1", None).is_err());
        assert_eq!(counts(&db).unwrap(), (1, 0, 1));
        apply(&db, "profile:12345678900000", None).unwrap();
        assert!(get_working(&db, "ret-1").unwrap().is_some());
    }

    #[test]
    fn unfiled_final_copies_can_arrive_once_and_survive_remote_reopens_deletes_or_edits() {
        let db = Connection::open_in_memory().unwrap();
        seed(&db);
        let mut final_copy = draft();
        final_copy["status"] = "Final".into();
        final_copy["finalFlag"] = "1".into();
        apply(&db, "draft:ret-1", Some(&final_copy)).unwrap();
        assert_eq!(snapshot(&db).unwrap()["draft:ret-1"], final_copy);
        apply(&db, "draft:ret-1", Some(&final_copy)).unwrap();
        assert!(apply(&db, "draft:ret-1", Some(&draft())).is_err());
        let mut modified = final_copy.clone();
        modified["values"]["frm1601EQ:txtInterest"] = "999.00".into();
        assert!(apply(&db, "draft:ret-1", Some(&modified)).is_err());
        assert!(apply(&db, "draft:ret-1", None).is_err());
        assert_eq!(snapshot(&db).unwrap()["draft:ret-1"], final_copy);
    }

    #[test]
    fn canonical_wire_ids_update_legacy_rows_and_owner_links_in_place() {
        let db = Connection::open_in_memory().unwrap();
        let wire = "12345678900000";
        let local = "1234567890000";
        let mut legacy = profile();
        legacy["id"] = local.into();
        legacy["branchCode"] = "0000".into();
        db.execute_batch(
            "CREATE TABLE taxpayer_profile(id TEXT PRIMARY KEY,document TEXT NOT NULL);
            CREATE TABLE sync_seen(key TEXT PRIMARY KEY);
            CREATE TABLE sync_shared(key TEXT PRIMARY KEY);",
        )
        .unwrap();
        db.execute(
            "INSERT INTO taxpayer_profile VALUES(?1,?2)",
            params![local, legacy.to_string()],
        )
        .unwrap();
        let mut stored = draft();
        stored["taxpayerId"] = local.into();
        stored["updatedAt"] = 100.into();
        working_returns::ensure_snapshot_table(&db).unwrap();
        working_returns::write_snapshot(
            &db,
            &json!({"version":1,"returns":[stored],"archivedTaxpayerIds":[]}),
        )
        .unwrap();
        let rows = snapshot(&db).unwrap();
        assert_eq!(rows["profile:12345678900000"], profile());
        assert_eq!(rows["draft:ret-1"], draft());
        let mut updated = profile();
        updated["taxpayerName"] = "Corrected".into();
        apply(&db, "profile:12345678900000", Some(&updated)).unwrap();
        let actual = profile_ids::local_doc(&db, local).unwrap().unwrap();
        assert_eq!(actual["taxpayerName"], "Corrected");
        assert_eq!(actual["branchCode"], "0000");
        assert_eq!(actual["id"], local);
        assert!(profile_ids::local_doc(&db, wire).unwrap().is_none());
        let key = "checklist:12345678900000";
        let checklist = json!({"version":1,"years":{"2026":[{"code":"1601EQ","months":{}}]}});
        apply(&db, key, Some(&checklist)).unwrap();
        assert_eq!(snapshot(&db).unwrap()[key], checklist);
        assert_eq!(
            crate::alphalist::store::load(&db, &profile_store::checklist_key(local)).unwrap(),
            Some(checklist.clone())
        );
        assert!(
            crate::alphalist::store::load(&db, &profile_store::checklist_key(wire))
                .unwrap()
                .is_none()
        );
        let mut edited = draft();
        edited["values"]["frm1601EQ:txtInterest"] = "25.00".into();
        apply(&db, "draft:ret-1", Some(&edited)).unwrap();
        assert_eq!(
            get_working(&db, "ret-1").unwrap().unwrap()["taxpayerId"],
            local
        );
        apply(&db, "profile:12345678900000", None).unwrap();
        assert_eq!(snapshot(&db).unwrap()["draft:ret-1"], edited);
        apply(&db, "profile:12345678900000", Some(&updated)).unwrap();
        assert_eq!(
            profile_ids::local_doc(&db, local).unwrap().unwrap()["branchCode"],
            "0000"
        );

        // Two independently edited local rows need an explicit identity decision.
        db.execute(
            "INSERT INTO taxpayer_profile VALUES(?1,?2)",
            params![wire, profile().to_string()],
        )
        .unwrap();
        assert!(ambiguous_owner(&db, wire).unwrap());
        assert!(apply(&db, key, Some(&checklist)).is_err());
        assert_eq!(counts(&db).unwrap(), (0, 0, 3));
        assert!(apply(&db, "profile:12345678900000", Some(&updated)).is_err());
        assert!(apply(&db, "draft:ret-1", Some(&edited)).is_err());
        assert!(protected(&db, "draft:ret-1").unwrap());
    }

    #[test]
    fn control_properties_and_foreign_record_kinds_cannot_be_materialized() {
        let db = Connection::open_in_memory().unwrap();
        for key in ["settings:app", "draft:", "draft:other"] {
            assert!(apply(&db, key, Some(&draft())).is_err());
        }
        for (name, value) in [
            ("submittedAt", json!(123)),
            ("preparedXml", json!([])),
            ("credential", json!("x")),
            ("filingReview", json!({})),
        ] {
            let mut row = draft();
            row[name] = value;
            assert!(validate("draft:ret-1", &row).is_err());
        }
        let mut row = draft();
        row["values"]["__proto__"] = "x".into();
        assert!(validate("draft:ret-1", &row).is_err());
        let mut payer = profile();
        payer["password"] = "fixture".into();
        assert!(validate("profile:12345678900000", &payer).is_err());
    }

    #[test]
    fn archives_preserve_data_and_history_and_only_emit_previously_shared_markers() {
        let db = Connection::open_in_memory().unwrap();
        seed(&db);
        let yes = json!({"id":"draft:ret-1","archived":true});
        let no = json!({"id":"draft:ret-1","archived":false});
        apply(&db, "archive:draft:ret-1", Some(&yes)).unwrap();
        assert!(!snapshot(&db).unwrap().contains_key("archive:draft:ret-1"));
        assert!(protected(&db, "draft:ret-1").unwrap());
        db.execute_batch("CREATE TABLE sync_shared(key TEXT PRIMARY KEY); CREATE TABLE sync_seen(key TEXT PRIMARY KEY);
            INSERT INTO sync_shared VALUES('draft:ret-1');").unwrap();
        assert_eq!(snapshot(&db).unwrap()["archive:draft:ret-1"], yes);
        db.execute("INSERT INTO sync_seen VALUES('archive:draft:ret-1')", [])
            .unwrap();
        apply(&db, "archive:draft:ret-1", Some(&no)).unwrap();
        let docs = snapshot(&db).unwrap();
        assert_eq!(docs["archive:draft:ret-1"], no);
        assert_eq!(docs["draft:ret-1"], draft());
        apply(&db, "archive:draft:ret-1", None).unwrap();
        assert!(get_working(&db, "ret-1").unwrap().is_some());
        let checklist = "checklist:12345678900000";
        apply(&db, checklist, Some(&json!({"version":1,"years":{}}))).unwrap();
        let profile_archive = json!({"id":"profile:12345678900000","archived":true});
        apply(
            &db,
            "archive:profile:12345678900000",
            Some(&profile_archive),
        )
        .unwrap();
        assert!(protected(&db, "profile:12345678900000").unwrap());
        assert!(protected(&db, checklist).unwrap());
        assert!(!snapshot(&db).unwrap().contains_key(checklist));
        assert!(!snapshot(&db).unwrap().contains_key("draft:ret-1"));
        assert_eq!(canonical_profile("1234567890000"), "12345678900000");
        assert_ne!(
            canonical_profile("1234567890001"),
            canonical_profile("12345678900000")
        );
        assert_eq!(canonical_profile("legacy-id"), "legacy-id");
    }

    #[test]
    fn application_rows_rollback_with_caller_transaction() {
        let mut db = Connection::open_in_memory().unwrap();
        let tx = db.transaction().unwrap();
        seed(&tx);
        assert_eq!(counts(&tx).unwrap(), (1, 1, 0));
        tx.rollback().unwrap();
        assert!(snapshot(&db).unwrap().is_empty());
    }
}

#[cfg(test)]
mod write_tests {
    use super::*;
    use crate::device_sync::sync;

    fn sample_draft() -> Value {
        json!({"id":"r","taxpayerId":"1234567890000","formCode":"1601EQ","returnPeriod":"2026Q1","status":"Draft","finalFlag":"0","updatedAt":10,"values":{"frm1601EQ:txtInterest":"0.00"}})
    }

    #[test]
    fn saves_journal_only_semantic_changes_and_retain_a_stale_editor_revision() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let profile: TaxpayerProfile=serde_json::from_value(json!({
            "id":"1234567890000", "tin1":"123", "tin2":"456", "tin3":"789", "branchCode":"0000", "rdoCode":"040",
            "taxpayerName":"Sample", "address":"", "address2":"", "zipCode":"", "contactNumber":"", "category":"P", "email":""
        })).unwrap();
        profile_store::save_taxpayer_profile_to_root(root, profile).unwrap();
        let original = sample_draft();
        working_returns::save_to_root(
            root,
            json!({"version":1,"returns":[original],"archivedTaxpayerIds":[]}),
        )
        .unwrap();
        let mut db = app_data::open_database(root).unwrap();
        let tx = db.transaction().unwrap();
        sync::init(&tx).unwrap();
        tx.commit().unwrap();
        let initial = sync::watermark(&db).unwrap();
        let mut touched = original.clone();
        touched["updatedAt"] = 11.into();
        working_returns::save_one_to_root(root, touched.clone(), Some(original.clone())).unwrap();
        assert_eq!(sync::watermark(&db).unwrap(), initial);
        let mut first = touched.clone();
        first["values"]["frm1601EQ:txtInterest"] = "100.00".into();
        first["updatedAt"] = 12.into();
        working_returns::save_one_to_root(root, first.clone(), Some(touched.clone())).unwrap();
        assert_eq!(sync::watermark(&db).unwrap(), initial + 1);
        let mut stale = touched.clone();
        stale["values"]["frm1601EQ:txtInterest"] = "200.00".into();
        stale["updatedAt"] = 13.into();
        working_returns::save_one_to_root(root, stale, Some(touched)).unwrap();
        assert_eq!(sync::watermark(&db).unwrap(), initial + 2);
        assert_eq!(get_working(&db, "r").unwrap(), Some(first));
        let count: i64 = db
            .query_row("SELECT count(*) FROM sync_inbox", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn shared_record_save_rolls_back_if_journal_commit_fails() {
        let root = tempfile::tempdir().unwrap();
        let old = sample_draft();
        working_returns::save_to_root(
            root.path(),
            json!({"version":1,"returns":[old],"archivedTaxpayerIds":[]}),
        )
        .unwrap();
        let mut db = app_data::open_database(root.path()).unwrap();
        let tx = db.transaction().unwrap();
        sync::init(&tx).unwrap();
        tx.execute_batch("CREATE TRIGGER fail_journal BEFORE INSERT ON sync_log BEGIN SELECT RAISE(ABORT,'fixture failure'); END;").unwrap();
        tx.commit().unwrap();
        let mut edited = old.clone();
        edited["values"]["frm1601EQ:txtInterest"] = "50.00".into();
        assert!(working_returns::save_one_to_root(root.path(), edited, Some(old.clone())).is_err());
        assert_eq!(get_working(&db, "r").unwrap(), Some(old));
    }
}

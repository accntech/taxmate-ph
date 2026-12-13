//! Portable copies of immutable filing history and the associated saved XML.
//! The enclosing sync transaction validates the complete record before applying it.
use super::reconcile::hash;
use crate::return_history::{FilingSnapshot, SubmittedReturn};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

const INVALID: &str = "Invalid or unsupported filing evidence.";
const MAX_BYTES: usize = 3 * 1024 * 1024;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct OriginalXml {
    sha256: String,
    xml: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct PortableFiling {
    history: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    artifact: Option<OriginalXml>,
}

fn sql(error: rusqlite::Error) -> String {
    error.to_string()
}

pub(super) fn setup(db: &Connection) -> Result<(), String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS sync_filing_evidence(
            key TEXT PRIMARY KEY,
            id TEXT NOT NULL,
            history_digest BLOB NOT NULL,
            artifact_digest BLOB,
            body TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS sync_filing_evidence_id ON sync_filing_evidence(id,history_digest);
         CREATE TABLE IF NOT EXISTS sync_correction_evidence(
            key TEXT PRIMARY KEY, list TEXT NOT NULL, scope TEXT NOT NULL, body TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('waiting','applied','conflict'))
         );
         CREATE INDEX IF NOT EXISTS sync_correction_pending ON sync_correction_evidence(status);",
    )
    .map_err(sql)
}

fn identifier(text: &str, max: usize, punctuation: &[u8]) -> bool {
    !text.is_empty()
        && text.len() <= max
        && text
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || punctuation.contains(&byte))
}

fn portable_history(id: &str, value: &Value) -> Result<Value, String> {
    let mut record: SubmittedReturn = serde_json::from_value(value.clone()).map_err(|_| INVALID)?;
    let target = record.save_path.rsplit(['/', '\\']).next().ok_or(INVALID)?;
    let stem = target.strip_suffix(".xml").ok_or(INVALID)?;
    let (tin, filing) = stem.split_once('-').ok_or(INVALID)?;
    let (form, period) = filing.split_once('-').ok_or(INVALID)?;
    if id != record.id
        || !identifier(id, 120, b"-")
        || !matches!(tin.len(), 13 | 14)
        || !tin.bytes().all(|byte| byte.is_ascii_digit())
        || tin != record.tin
        || form != record.form_code
        || !identifier(form, 20, b"")
        || !identifier(period, 80, b"-_")
        || !identifier(&record.return_period, 80, b"-_")
        || record.taxpayer_name.len() > 4096
        || record.amount_due.len() > 128
        || record.taxpayer_name.chars().any(char::is_control)
        || record.amount_due.chars().any(char::is_control)
        || record.submitted_at == 0
        || record.submitted_at > 253_402_300_799_999
    {
        return Err(INVALID.into());
    }

    record.save_path = target.into();
    let mut history = serde_json::to_value(record).map_err(|_| INVALID)?;
    if let Some(snapshot) = value.get("snapshot").filter(|v| !v.is_null()) {
        let projection: FilingSnapshot =
            serde_json::from_value(snapshot.clone()).map_err(|_| INVALID)?;
        projection.validate().map_err(|_| INVALID)?;
        history["snapshot"] = serde_json::to_value(projection).map_err(|_| INVALID)?;
    }
    Ok(history)
}

// The saved legacy format is a declaration, escaped field records, and a
// BIR footer. Accept canonical records only so received files cannot contain
// active markup, processing instructions or external entity declarations.
fn saved_xml(xml: &str) -> bool {
    let xml = xml.trim_start_matches('\u{feff}').trim();
    let Some(mut remainder) = xml
        .strip_prefix("<?xml version='1.0'?>")
        .or_else(|| xml.strip_prefix("<?xml version=\"1.0\"?>"))
    else {
        return false;
    };
    let mut submitted = false;
    while let Some(record) = remainder.trim_start().strip_prefix("<div>") {
        let Some((record, next)) = record.split_once("</div>") else {
            return false;
        };
        let Some((field, framed)) = record.split_once('=') else {
            return false;
        };
        let Some(value) = framed.strip_suffix(&format!("{field}=")) else {
            return false;
        };
        if !identifier(field, 256, b"._:-[]") || value.contains(['<', '>']) {
            return false;
        }
        if field == "txtFinalFlag" {
            if submitted || value != "1" {
                return false;
            }
            submitted = true;
        }
        remainder = next;
    }
    submitted
        && matches!(
            remainder.trim(),
            "All Rights Reserved BIR 2012.0" | "All Rights Reserved BIR 2014.0"
        )
}

fn artifact_source(id: &str, filename: &str) -> String {
    let origin = if id.starts_with("legacy-") {
        "legacy"
    } else {
        "native"
    };
    format!("{origin}/{id}/{filename}")
}

fn artifact_valid(item: &OriginalXml) -> bool {
    hex::encode(Sha256::digest(item.xml.as_bytes())) == item.sha256 && saved_xml(&item.xml)
}

fn evidence_key(row: &Value) -> String {
    format!("evidence:{}", hash(row))
}

fn check(key: &str, row: &Value) -> Result<PortableFiling, String> {
    if row.to_string().len() > MAX_BYTES || evidence_key(row) != key {
        return Err(INVALID.into());
    }
    let filing: PortableFiling = serde_json::from_value(row.clone()).map_err(|_| INVALID)?;
    let id = filing.history["id"].as_str().ok_or(INVALID)?;
    if portable_history(id, &filing.history)? != filing.history
        || filing
            .artifact
            .as_ref()
            .is_some_and(|item| !artifact_valid(item))
        || serde_json::to_value(&filing).map_err(|_| INVALID)? != *row
    {
        return Err(INVALID.into());
    }
    Ok(filing)
}

pub(super) fn validate(key: &str, row: &Value) -> Result<(), String> {
    if row.get("list").is_some() {
        if row.to_string().len() > MAX_BYTES || evidence_key(row) != key {
            return Err(INVALID.into());
        }
        check_corrections(row).map(|_| ())
    } else {
        check(key, row).map(|_| ())
    }
}

fn encoded(filing: PortableFiling) -> Result<Option<(String, Value)>, String> {
    let row = serde_json::to_value(filing).map_err(|_| INVALID)?;
    if row.to_string().len() > MAX_BYTES {
        return Ok(None);
    }
    Ok(Some((evidence_key(&row), row)))
}

pub(super) fn snapshot(db: &Connection) -> Result<BTreeMap<String, Value>, String> {
    let mut result = BTreeMap::new();
    let mut imported = db
        .prepare("SELECT key, body FROM sync_filing_evidence WHERE length(CAST(body AS BLOB))<=?1 ORDER BY key")
        .map_err(sql)?;
    let mut imports = imported.query([MAX_BYTES]).map_err(sql)?;
    while let Some(row) = imports.next().map_err(sql)? {
        let key: String = row.get(0).map_err(sql)?;
        let body: String = row.get(1).map_err(sql)?;
        if let Ok(value) = serde_json::from_str(&body) {
            if validate(&key, &value).is_ok() {
                result.insert(key, value);
            }
        }
    }

    let mut filings = db
        .prepare(
            "SELECT h.id,h.digest,h.body,EXISTS (
                SELECT 1 FROM sync_filing_evidence e WHERE e.id=h.id AND e.history_digest=h.digest
             ) FROM filing_history h WHERE length(CAST(h.body AS BLOB)) <= ?1
             ORDER BY h.id,h.digest",
        )
        .map_err(sql)?;
    let mut originals = db
        .prepare(
            "SELECT a.digest,a.bytes FROM filing_artifacts a
             WHERE a.source=?1 AND length(a.bytes)<=?2 AND NOT EXISTS (
                SELECT 1 FROM sync_filing_evidence e WHERE e.id=?3 AND e.artifact_digest=a.digest
             ) ORDER BY a.digest",
        )
        .map_err(sql)?;
    let mut rows = filings.query([MAX_BYTES]).map_err(sql)?;
    while let Some(row) = rows.next().map_err(sql)? {
        let id: String = row.get(0).map_err(sql)?;
        let digest: Vec<u8> = row.get(1).map_err(sql)?;
        let original: String = row.get(2).map_err(sql)?;
        let imported_metadata: bool = row.get(3).map_err(sql)?;
        if Sha256::digest(original.as_bytes()).as_slice() != digest {
            continue;
        }
        let Ok(original) = serde_json::from_str(&original) else {
            continue;
        };
        let Ok(history) = portable_history(&id, &original) else {
            continue;
        };
        let filename = history["savePath"].as_str().ok_or(INVALID)?;
        let source = artifact_source(&id, filename);
        let mut candidates = originals
            .query(params![source, MAX_BYTES, id])
            .map_err(sql)?;
        let mut included = false;
        while let Some(candidate) = candidates.next().map_err(sql)? {
            let digest: Vec<u8> = candidate.get(0).map_err(sql)?;
            let bytes: Vec<u8> = candidate.get(1).map_err(sql)?;
            let Ok(xml) = String::from_utf8(bytes) else {
                continue;
            };
            let artifact = OriginalXml {
                sha256: hex::encode(digest),
                xml,
            };
            if !artifact_valid(&artifact) {
                continue;
            }
            if let Some((key, value)) = encoded(PortableFiling {
                history: history.clone(),
                artifact: Some(artifact),
            })? {
                result.insert(key, value);
                included = true;
            }
        }
        if !included && !imported_metadata {
            if let Some((key, value)) = encoded(PortableFiling {
                history,
                artifact: None,
            })? {
                result.insert(key, value);
            }
        }
    }
    snapshot_corrections(db, &mut result)?;
    Ok(result)
}

pub(super) fn apply(db: &Connection, key: &str, row: &Value) -> Result<(), String> {
    if row.get("list").is_some() {
        return apply_corrections(db, key, row);
    }
    let filing = check(key, row)?;
    let id = filing.history["id"].as_str().ok_or(INVALID)?;
    let filename = filing.history["savePath"].as_str().ok_or(INVALID)?;
    let recorded: Option<String> = db
        .query_row(
            "SELECT body FROM sync_filing_evidence WHERE key=?1",
            [key],
            |entry| entry.get(0),
        )
        .optional()
        .map_err(sql)?;
    if let Some(body) = recorded {
        let previous: Value = serde_json::from_str(&body).map_err(|_| INVALID)?;
        return if previous == *row {
            Ok(())
        } else {
            Err(INVALID.into())
        };
    }

    // Compare portable bodies, since an existing legacy row may store a local
    // path for the very same filing.
    let mut query = db
        .prepare(
            "SELECT digest,body FROM filing_history WHERE id=?1
           AND length(CAST(body AS BLOB))<=?2 ORDER BY digest",
        )
        .map_err(sql)?;
    let mut versions = query.query(params![id, MAX_BYTES]).map_err(sql)?;
    let mut existing = None;
    while let Some(version) = versions.next().map_err(sql)? {
        let body: String = version.get(1).map_err(sql)?;
        let digest: Vec<u8> = version.get(0).map_err(sql)?;
        if Sha256::digest(body.as_bytes()).as_slice() != digest {
            continue;
        }
        let equivalent = serde_json::from_str(&body)
            .ok()
            .and_then(|previous| portable_history(id, &previous).ok())
            .is_some_and(|previous| previous == filing.history);
        if equivalent {
            existing = Some(digest);
            break;
        }
    }
    let history_digest = match existing {
        Some(digest) => digest,
        None => {
            let body = filing.history.to_string();
            let digest = Sha256::digest(body.as_bytes()).to_vec();
            db.execute(
                "INSERT INTO filing_history(id,digest,body) VALUES (?1,?2,?3)",
                params![id, digest, body],
            )
            .map_err(sql)?;
            digest
        }
    };

    let artifact_digest = if let Some(artifact) = filing.artifact {
        let source = artifact_source(id, filename);
        let digest = hex::decode(artifact.sha256).map_err(|_| INVALID)?;
        db.execute(
            "INSERT OR IGNORE INTO filing_artifacts(source,digest,bytes) VALUES (?1,?2,?3)",
            params![source, digest, artifact.xml.as_bytes()],
        )
        .map_err(sql)?;
        Some(digest)
    } else {
        None
    };
    db.execute(
        "INSERT INTO sync_filing_evidence(key,id,history_digest,artifact_digest,body) VALUES(?1,?2,?3,?4,?5)",
        params![key, id, history_digest, artifact_digest, row.to_string()]
    ).map_err(sql)?;
    resolve_corrections(db)
}

pub(super) fn conflicts(db: &Connection) -> Result<Vec<String>, String> {
    let ids = db
        .prepare("SELECT id FROM filing_history GROUP BY id HAVING count(*)>1")
        .map_err(sql)?
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(sql)?
        .collect::<Result<BTreeSet<_>, _>>()
        .map_err(sql)?;
    let sources = db
        .prepare(
            "SELECT source FROM filing_artifacts
         WHERE source GLOB 'native/*' OR source GLOB 'legacy/*' GROUP BY source HAVING count(*)>1",
        )
        .map_err(sql)?
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(sql)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql)?;
    let artifact_ids = sources
        .iter()
        .filter_map(|source| source.split('/').nth(1))
        .map(str::to_owned);
    let corrections = db.prepare(
        "SELECT DISTINCT list || '/' || scope FROM sync_correction_evidence WHERE status != 'applied'",
    ).map_err(sql)?
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(sql)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql)?;
    Ok(ids
        .into_iter()
        .chain(artifact_ids)
        .chain(corrections)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect())
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Corrections {
    list: String,
    scope: String,
    events: Vec<Value>,
}

const EXTERNAL: &str = "externalFilings";
const RECEIPTS: &str = "nativePaymentReceipts";

fn scope_field(list: &str) -> Result<&'static str, String> {
    match list {
        EXTERNAL => Ok("workingCopyId"),
        RECEIPTS => Ok("historyId"),
        _ => Err(INVALID.into()),
    }
}

fn valid_money(value: &Value) -> bool {
    let Some(text) = value.as_str() else {
        return false;
    };
    let Some((whole, cents)) = text.split_once('.') else {
        return false;
    };
    (1..=13).contains(&whole.len())
        && cents.len() == 2
        && whole
            .bytes()
            .chain(cents.bytes())
            .all(|byte| byte.is_ascii_digit())
        && (whole.len() == 1 || !whole.starts_with('0'))
}

fn valid_payment(payment: &Value) -> bool {
    payment.as_object().is_some_and(|fields| {
        fields.keys().all(|key| {
            matches!(
                key.as_str(),
                "taxPaid" | "penaltiesPaid" | "paidOn" | "bank" | "reference"
            )
        })
    }) && valid_money(&payment["taxPaid"])
        && valid_money(&payment["penaltiesPaid"])
        && payment["paidOn"]
            .as_str()
            .is_some_and(crate::return_history::is_valid_iso_date)
        && ["bank", "reference"].iter().all(|key| {
            payment.get(key).is_none_or(|value| {
                value.as_str().is_some_and(|text| {
                    text.chars().count() <= 120 && !text.chars().any(char::is_control)
                })
            })
        })
}

fn portable_correction(list: &str, event: &Value) -> Result<Value, String> {
    let fields = event.as_object().ok_or(INVALID)?;
    let text = |key: &str| event[key].as_str().unwrap_or("");
    if !["id", "workingCopyId"]
        .iter()
        .all(|key| identifier(text(key), 120, b"-_"))
        || event
            .get("supersedesId")
            .is_some_and(|v| !v.as_str().is_some_and(|id| identifier(id, 120, b"-_")))
    {
        return Err(INVALID.into());
    }
    match list {
        RECEIPTS => {
            if !identifier(text("historyId"), 120, b"-")
                || !matches!(text("formCode"), "1601C" | "1601Cv2018")
                || !fields.keys().all(|key| {
                    matches!(
                        key.as_str(),
                        "id" | "workingCopyId"
                            | "historyId"
                            | "supersedesId"
                            | "formCode"
                            | "payment"
                    )
                })
                || !event
                    .get("payment")
                    .is_some_and(|p| p.is_null() || valid_payment(p))
            {
                return Err(INVALID.into());
            }
        }
        EXTERNAL => {
            if event["source"] != "external"
                || !matches!(text("channel"), "efps" | "legacy-ebirforms")
                || text("tin").len() != 9
                || !matches!(text("branch").len(), 4 | 5)
                || !text("tin")
                    .bytes()
                    .chain(text("branch").bytes())
                    .all(|byte| byte.is_ascii_digit())
                || !identifier(text("formCode"), 20, b"")
                || !identifier(text("returnPeriod"), 80, b"-_")
                || !event["amended"].is_boolean()
                || !event["submittedAt"]
                    .as_u64()
                    .is_some_and(|time| (1..=253_402_300_799_999).contains(&time))
                || !fields.keys().all(|key| {
                    matches!(
                        key.as_str(),
                        "id" | "workingCopyId"
                            | "previousUpdatedAt"
                            | "supersedesId"
                            | "formCode"
                            | "returnPeriod"
                            | "submittedAt"
                            | "channel"
                            | "source"
                            | "tin"
                            | "branch"
                            | "amended"
                            | "snapshot"
                            | "payment"
                    )
                })
                || event.get("payment").is_some_and(|p| {
                    !matches!(
                        text("formCode"),
                        "0619E" | "1601EQ" | "1601C" | "1601Cv2018"
                    ) || !valid_payment(p)
                })
            {
                return Err(INVALID.into());
            }
            if let Some(snapshot) = event.get("snapshot") {
                let projection: FilingSnapshot =
                    serde_json::from_value(snapshot.clone()).map_err(|_| INVALID)?;
                projection.validate().map_err(|_| INVALID)?;
                if serde_json::to_value(projection).map_err(|_| INVALID)? != *snapshot {
                    return Err(INVALID.into());
                }
            }
        }
        _ => return Err(INVALID.into()),
    }
    let mut portable = fields.clone();
    // The source editor's concurrency token is machine-local. The canonical
    // adjustment retains only its durable identity and predecessor.
    portable.remove("previousUpdatedAt");
    Ok(Value::Object(portable))
}

fn check_corrections(row: &Value) -> Result<Corrections, String> {
    let group: Corrections = serde_json::from_value(row.clone()).map_err(|_| INVALID)?;
    let scope = scope_field(&group.list)?;
    let first = group.events.first().ok_or(INVALID)?;
    if group.events.len() > 2048 || !identifier(&group.scope, 120, b"-_") {
        return Err(INVALID.into());
    }
    let mut ids = BTreeSet::new();
    let mut previous = None;
    for event in &group.events {
        let id = event["id"].as_str().ok_or(INVALID)?;
        if event[scope].as_str() != Some(&group.scope)
            || event["supersedesId"].as_str() != previous
            || !ids.insert(id)
            || portable_correction(&group.list, event)? != *event
            || [
                "formCode",
                "workingCopyId",
                "tin",
                "branch",
                "returnPeriod",
                "amended",
            ]
            .iter()
            .any(|field| first[*field] != event[*field])
        {
            return Err(INVALID.into());
        }
        previous = Some(id);
    }
    Ok(group)
}

fn captured_corrections(db: &Connection, list: &str) -> Result<Vec<Value>, String> {
    if !crate::app_data::has_table(db, "working_return_snapshot").map_err(sql)? {
        return Ok(Vec::new());
    }
    let mut statement = db
        .prepare(
            "SELECT item.value FROM working_return_snapshot s,
           json_each(s.data, ?1) item WHERE s.id=1 ORDER BY cast(item.key as integer)",
        )
        .map_err(sql)?;
    let mut rows = statement.query([format!("$.{list}")]).map_err(sql)?;
    let mut records = Vec::new();
    while let Some(row) = rows.next().map_err(sql)? {
        let raw: String = row.get(0).map_err(sql)?;
        records.push(serde_json::from_str(&raw).map_err(|_| INVALID)?);
    }
    Ok(records)
}

fn snapshot_corrections(
    db: &Connection,
    result: &mut BTreeMap<String, Value>,
) -> Result<(), String> {
    let mut imported = db
        .prepare("SELECT key,body FROM sync_correction_evidence WHERE length(CAST(body AS BLOB))<=?1 ORDER BY key")
        .map_err(sql)?;
    let mut imports = imported.query([MAX_BYTES]).map_err(sql)?;
    while let Some(row) = imports.next().map_err(sql)? {
        let key: String = row.get(0).map_err(sql)?;
        let body: String = row.get(1).map_err(sql)?;
        if let Ok(value) = serde_json::from_str(&body) {
            if validate(&key, &value).is_ok() {
                result.insert(key, value);
            }
        }
    }

    for list in [EXTERNAL, RECEIPTS] {
        let field = scope_field(list)?;
        let mut groups: BTreeMap<String, Vec<Value>> = BTreeMap::new();
        let mut rejected = BTreeSet::new();
        for event in captured_corrections(db, list)? {
            let Some(scope) = event[field].as_str() else {
                continue;
            };
            match portable_correction(list, &event) {
                Ok(portable) => groups.entry(scope.to_owned()).or_default().push(portable),
                Err(_) => {
                    rejected.insert(scope.to_owned());
                }
            }
        }
        for (scope, events) in groups {
            if rejected.contains(&scope) {
                continue;
            }
            let value = serde_json::to_value(Corrections {
                list: list.into(),
                scope,
                events,
            })
            .map_err(|_| INVALID)?;
            if value.to_string().len() <= MAX_BYTES && check_corrections(&value).is_ok() {
                result.insert(evidence_key(&value), value);
            }
        }
    }
    Ok(())
}

#[derive(Clone, Copy)]
enum CorrectionStatus {
    Applied,
    Waiting,
    Conflict,
}

fn resolution(db: &Connection, group: &Corrections) -> Result<CorrectionStatus, String> {
    let field = scope_field(&group.list)?;
    let local = captured_corrections(db, &group.list)?;
    let existing: Vec<_> = local
        .iter()
        .filter(|v| v[field].as_str() == Some(&group.scope))
        .collect();
    for event in &group.events {
        if local
            .iter()
            .any(|v| v[field].as_str() != Some(&group.scope) && v["id"] == event["id"])
        {
            return Ok(CorrectionStatus::Conflict);
        }
    }
    for (old, incoming) in existing.iter().zip(&group.events) {
        if !portable_correction(&group.list, old).is_ok_and(|v| v == *incoming) {
            return Ok(CorrectionStatus::Conflict);
        }
    }
    if existing.len() >= group.events.len() {
        return Ok(CorrectionStatus::Applied);
    }

    if group.list == RECEIPTS {
        let count: usize = db
            .query_row(
                "SELECT count(*) FROM filing_history WHERE id=?1",
                [&group.scope],
                |row| row.get(0),
            )
            .map_err(sql)?;
        if count == 0 {
            return Ok(CorrectionStatus::Waiting);
        }
        let matches: usize = db.query_row(
            "SELECT count(*) FROM filing_history WHERE id=?1 AND json_extract(body,'$.formCode')=?2",
            params![group.scope,group.events[0]["formCode"].as_str()],
            |row| row.get(0),
        ).map_err(sql)?;
        if count != 1 || matches != 1 {
            return Ok(CorrectionStatus::Conflict);
        }
    }

    crate::working_returns::ensure_snapshot_table(db).map_err(sql)?;
    db.execute_batch(
        r#"INSERT OR IGNORE INTO working_return_snapshot VALUES(1, '{"version":1,"returns":[],"archivedTaxpayerIds":[]}');"#
    ).map_err(sql)?;
    let previous_count = existing.len();
    let mut merged = local;
    merged.extend(group.events.iter().skip(previous_count).cloned());
    db.execute(
        "UPDATE working_return_snapshot SET data=json_set(data,?1,json(?2)) WHERE id=1",
        params![
            format!("$.{}", group.list),
            serde_json::to_string(&merged).map_err(|_| INVALID)?
        ],
    )
    .map_err(sql)?;
    Ok(CorrectionStatus::Applied)
}

fn resolve_corrections(db: &Connection) -> Result<(), String> {
    let mut statement = db
        .prepare("SELECT key,body FROM sync_correction_evidence WHERE status IN ('waiting','conflict') ORDER BY key")
        .map_err(sql)?;
    let pending = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(sql)?
        .map(|row| {
            let (key, body) = row.map_err(sql)?;
            let value = serde_json::from_str(&body).map_err(|_| INVALID)?;
            Ok((key, check_corrections(&value)?))
        })
        .collect::<Result<Vec<_>, String>>()?;
    for (key, group) in &pending {
        // A missing filing could be holding back two incompatible receipts.
        // Record their ambiguity before either can become the active receipt.
        let field = scope_field(&group.list)?;
        let has_local = captured_corrections(db, &group.list)?
            .iter()
            .any(|event| event[field].as_str() == Some(&group.scope));
        let opposed = !has_local
            && pending.iter().any(|(_, other)| {
                group.list == other.list
                    && group.scope == other.scope
                    && group
                        .events
                        .iter()
                        .zip(&other.events)
                        .any(|(left, right)| left != right)
            });
        let status = match if opposed {
            CorrectionStatus::Conflict
        } else {
            resolution(db, group)?
        } {
            CorrectionStatus::Applied => "applied",
            CorrectionStatus::Waiting => continue,
            CorrectionStatus::Conflict => "conflict",
        };
        db.execute(
            "UPDATE sync_correction_evidence SET status=?1 WHERE key=?2",
            params![status, key],
        )
        .map_err(sql)?;
    }
    Ok(())
}

fn apply_corrections(db: &Connection, key: &str, row: &Value) -> Result<(), String> {
    if row.to_string().len() > MAX_BYTES || evidence_key(row) != key {
        return Err(INVALID.into());
    }
    let group = check_corrections(row)?;
    db.execute(
        "INSERT OR IGNORE INTO sync_correction_evidence VALUES (?1,?2,?3,?4,'waiting')",
        params![key, group.list, group.scope, row.to_string()],
    )
    .map_err(sql)?;
    resolve_corrections(db)
}

#[cfg(test)]
mod tests {
    use super::{apply, conflicts, setup, snapshot, validate};
    use crate::device_sync::reconcile::hash;
    use crate::return_history::create_filing_tables;
    use rusqlite::{params, Connection};
    use serde_json::{json, Value};
    use sha2::{Digest, Sha256};

    const IDENTIFIER: &str = "legacy-source-1";
    const NAME: &str = "00011122200000-1601EQ-2025Q1.xml";
    const ORIGINAL: &str =
        "<?xml version='1.0'?><div>txtFinalFlag=1txtFinalFlag=</div>All Rights Reserved BIR 2012.0";
    const OTHER: &str = "<?xml version='1.0'?><div>txtEmail=a@example.testtxtEmail=</div><div>txtFinalFlag=1txtFinalFlag=</div>All Rights Reserved BIR 2012.0";

    fn db() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        create_filing_tables(&db).unwrap();
        setup(&db).unwrap();
        db
    }

    fn seed(db: &Connection, path: &str, amount: &str, xml: &str) {
        let history = json!({
            "id": IDENTIFIER, "submittedAt": 1_800_000_000_000u64,
            "formCode": "1601EQ", "returnPeriod": "2025Q1",
            "taxpayerName": "Synthetic Taxpayer", "tin": "00011122200000",
            "amountDue": amount, "amended": false, "savePath": path
        })
        .to_string();
        db.execute(
            "INSERT INTO filing_history VALUES(?1,?2,?3)",
            params![
                IDENTIFIER,
                Sha256::digest(history.as_bytes()).as_slice(),
                history
            ],
        )
        .unwrap();
        db.execute(
            "INSERT INTO filing_artifacts VALUES(?1,?2,?3)",
            params![
                format!("legacy/{IDENTIFIER}/{NAME}"),
                Sha256::digest(xml.as_bytes()).as_slice(),
                xml.as_bytes()
            ],
        )
        .unwrap();
        db.execute("INSERT INTO filing_artifacts VALUES('transport/local/private@example.test.xml',X'00',X'64')", []).unwrap();
    }

    fn count(db: &Connection, query: &str) -> u64 {
        db.query_row(query, [], |row| row.get(0)).unwrap()
    }

    #[test]
    fn materializes_exact_received_xml_and_never_replays_filing_work() {
        let source = db();
        seed(
            &source,
            &format!("/private/TaxMate/savefile/{NAME}"),
            "100.00",
            ORIGINAL,
        );
        let outgoing = snapshot(&source).unwrap();
        assert_eq!(outgoing.len(), 1);
        let (key, row) = outgoing.first_key_value().unwrap();
        assert!(!row.to_string().contains("/private/"));
        assert!(!row.to_string().contains("transport/"));
        let mut target = db();
        let transaction = target.transaction().unwrap();
        apply(&transaction, key, row).unwrap();
        apply(&transaction, key, row).unwrap();
        transaction.commit().unwrap();
        assert_eq!(count(&target, "SELECT COUNT(*) FROM filing_history"), 1);
        assert_eq!(count(&target, "SELECT COUNT(*) FROM filing_attempts"), 0);
        assert_eq!(
            count(&target, "SELECT COUNT(*) FROM filing_attempt_inputs"),
            0
        );
        let artifacts: Vec<u8> = target
            .query_row("SELECT bytes FROM filing_artifacts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(artifacts, ORIGINAL.as_bytes());
        assert_eq!(snapshot(&target).unwrap(), outgoing);
    }

    #[test]
    fn keeps_conflicting_versions_and_deduplicates_machine_paths() {
        let mut target = db();
        seed(&target, &format!("C:\\private\\{NAME}"), "100.00", ORIGINAL);
        let same = db();
        seed(&same, &format!("/another/{NAME}"), "100.00", ORIGINAL);
        let other = db();
        seed(&other, NAME, "200.00", OTHER);
        let transaction = target.transaction().unwrap();
        for (key, row) in snapshot(&same).unwrap() {
            apply(&transaction, &key, &row).unwrap();
        }
        assert_eq!(
            count(&transaction, "SELECT COUNT(*) FROM filing_history"),
            1
        );
        for (key, row) in snapshot(&other).unwrap() {
            apply(&transaction, &key, &row).unwrap();
        }
        transaction.commit().unwrap();
        assert_eq!(count(&target, "SELECT COUNT(*) FROM filing_history"), 2);
        assert_eq!(
            count(
                &target,
                "SELECT COUNT(*) FROM filing_artifacts WHERE source LIKE 'legacy/%'"
            ),
            2
        );
        assert_eq!(conflicts(&target).unwrap(), [IDENTIFIER]);
    }

    #[test]
    fn rejects_unstructured_or_tampered_evidence_before_writing() {
        let source = db();
        seed(&source, NAME, "100.00", ORIGINAL);
        let outgoing = snapshot(&source).unwrap();
        let (key, row) = outgoing.first_key_value().unwrap();
        let corruptions: Vec<(&[&str], Value)> = vec![
            (&["artifact", "sha256"], json!("0".repeat(64))),
            (&["history", "savePath"], json!("../outside.xml")),
            (&["history", "password"], json!("unknown field")),
            (&["artifact", "xml"], json!("<script>bad markup</script>")),
        ];
        for (parts, value) in corruptions {
            let mut invalid = row.clone();
            let entry = parts
                .iter()
                .fold(&mut invalid, |entry, part| &mut entry[*part]);
            *entry = value;
            assert!(validate(key, &invalid).is_err());
            assert!(validate(&format!("evidence:{}", hash(&invalid)), &invalid).is_err());
        }
        assert!(validate(key, &Value::Null).is_err());

        let mut active_markup = row.clone();
        let xml = ORIGINAL.replace(
            "txtFinalFlag=1",
            "<script>bad markup</script>txtFinalFlag=1",
        );
        active_markup["artifact"]["sha256"] = json!(hex::encode(Sha256::digest(xml.as_bytes())));
        active_markup["artifact"]["xml"] = json!(xml);
        assert!(validate(
            &format!("evidence:{}", hash(&active_markup)),
            &active_markup
        )
        .is_err());
    }

    #[test]
    fn retains_history_when_large_or_unstructured_xml_is_unavailable() {
        let db = db();
        let oversized = format!(
            "<?xml version='1.0'?><div>txtEmail={}txtEmail=</div><div>txtFinalFlag=1txtFinalFlag=</div>All Rights Reserved BIR 2012.0",
            "x".repeat(super::MAX_BYTES)
        );
        seed(&db, NAME, "100.00", &oversized);
        let outgoing = snapshot(&db).unwrap();
        let (key, row) = outgoing.first_key_value().unwrap();
        assert!(row.get("artifact").is_none());
        assert_eq!(outgoing.len(), 1);
        validate(key, row).unwrap();
    }

    fn external(id: &str, prior: Option<&str>, tax: &str) -> Value {
        let mut event = json!({
            "id": id, "workingCopyId": "return-1", "previousUpdatedAt": 42,
            "formCode": "1601EQ", "returnPeriod": "2025Q1",
            "submittedAt": 1_800_000_000_000u64, "channel": "efps", "source": "external",
            "tin": "000111222", "branch": "00000", "amended": false,
            "payment": {"taxPaid":tax,"penaltiesPaid":"0.00","paidOn":"2025-04-25"}
        });
        if let Some(parent) = prior {
            event["supersedesId"] = json!(parent);
        }
        event
    }

    fn stored_events(db: &Connection, list: &str, data: &[Value]) {
        let mut snapshot = json!({"version":1,"returns":[],"archivedTaxpayerIds":[]});
        snapshot[list] = json!(data);
        crate::working_returns::ensure_snapshot_table(db).unwrap();
        db.execute(
            "INSERT OR REPLACE INTO working_return_snapshot VALUES(1,?1)",
            [snapshot.to_string()],
        )
        .unwrap();
    }

    #[test]
    fn applies_linked_external_payment_corrections_and_sets_aside_a_fork() {
        let source = db();
        let mut target = db();
        let first = external("external-first", None, "100.00");
        let second = external("external-second", Some("external-first"), "200.00");
        stored_events(&source, "externalFilings", &[first.clone(), second.clone()]);
        let outgoing = snapshot(&source).unwrap();
        assert_eq!(outgoing.len(), 1);
        assert!(!outgoing
            .first_key_value()
            .unwrap()
            .1
            .to_string()
            .contains("previousUpdatedAt"));
        let tx = target.transaction().unwrap();
        for (key, row) in &outgoing {
            apply(&tx, key, row).unwrap();
            apply(&tx, key, row).unwrap();
        }
        tx.commit().unwrap();
        assert_eq!(snapshot(&target).unwrap(), outgoing);

        let fork = external("external-fork", Some("external-first"), "300.00");
        stored_events(&source, "externalFilings", &[first, fork]);
        let tx = target.transaction().unwrap();
        for (key, row) in snapshot(&source).unwrap() {
            apply(&tx, &key, &row).unwrap();
        }
        tx.commit().unwrap();
        assert_eq!(conflicts(&target).unwrap(), ["externalFilings/return-1"]);
        let retained = crate::working_returns::load_snapshot(&target)
            .unwrap()
            .unwrap();
        assert_eq!(retained["externalFilings"][1]["id"], second["id"]);
        assert_eq!(snapshot(&target).unwrap().len(), 2);
    }

    #[test]
    fn waits_for_native_filing_history_before_attaching_a_receipt() {
        let source = db();
        let mut target = db();
        let receipt = json!({
            "id":"receipt-1","historyId":"filing-1","workingCopyId":"return-1","formCode":"1601C",
            "payment":{"taxPaid":"100.00","penaltiesPaid":"0.00","paidOn":"2025-04-25"}
        });
        stored_events(
            &source,
            "nativePaymentReceipts",
            std::slice::from_ref(&receipt),
        );
        let tx = target.transaction().unwrap();
        let outgoing = snapshot(&source).unwrap();
        assert_eq!(outgoing.len(), 1);
        for (key, row) in outgoing {
            apply(&tx, &key, &row).unwrap();
        }
        assert_eq!(conflicts(&tx).unwrap(), ["nativePaymentReceipts/filing-1"]);

        let history = json!({
            "id":"filing-1","submittedAt":1_800_000_000_000u64,"formCode":"1601C",
            "returnPeriod":"2025-04","taxpayerName":"Synthetic Taxpayer","tin":"00011122200000",
            "amountDue":"100.00","amended":false,"savePath":"00011122200000-1601C-2025-04.xml"
        });
        let row = json!({"history":history});
        apply(&tx, &format!("evidence:{}", hash(&row)), &row).unwrap();
        tx.commit().unwrap();
        assert!(conflicts(&target).unwrap().is_empty());
        let retained = crate::working_returns::load_snapshot(&target)
            .unwrap()
            .unwrap();
        assert_eq!(retained["nativePaymentReceipts"][0], receipt);
        assert_eq!(count(&target, "SELECT COUNT(*) FROM filing_attempts"), 0);
    }

    #[test]
    fn refuses_correction_with_missing_or_different_parent() {
        for prior in ["missing", "external-second"] {
            let corrected = external("external-second", Some(prior), "100.00");
            let row = json!({"list":"externalFilings","scope":"return-1","events":[corrected]});
            assert!(validate(&format!("evidence:{}", hash(&row)), &row).is_err());
        }
    }

    #[test]
    fn retains_local_original_if_peer_offers_only_metadata() {
        let source = db();
        seed(&source, NAME, "100.00", ORIGINAL);
        source.execute("DELETE FROM filing_artifacts", []).unwrap();
        let mut target = db();
        seed(&target, NAME, "100.00", ORIGINAL);
        let tx = target.transaction().unwrap();
        for (key, row) in snapshot(&source).unwrap() {
            apply(&tx, &key, &row).unwrap();
        }
        tx.commit().unwrap();
        let outgoing = snapshot(&target).unwrap();
        assert_eq!(outgoing.len(), 2);
        assert!(outgoing
            .values()
            .any(|row| row["artifact"]["xml"] == ORIGINAL));
        assert!(conflicts(&target).unwrap().is_empty());
    }
}

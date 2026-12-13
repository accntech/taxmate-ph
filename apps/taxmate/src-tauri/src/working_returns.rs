//! Durable working-copy snapshots. A missing snapshot is distinct from an empty one.
use crate::alphalist::store;
use crate::return_history::{is_valid_iso_date, load_recorded_history, SubmittedReturn};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    path::Path,
};
use tauri::Manager;

const WEBVIEW_SNAPSHOT_SOURCE: &str = "webview/ebirforms-created-returns-v1";

pub(crate) fn ensure_snapshot_table(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS working_return_snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);",
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    version: u32,
    returns: Vec<WorkingReturn>,
    archived_taxpayer_ids: Vec<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkingReturn {
    id: String,
    taxpayer_id: String,
    form_code: String,
    return_period: String,
    status: String,
    updated_at: u64,
    submitted_at: Option<u64>,
    submission_channel: Option<String>,
    values: HashMap<String, String>,
    final_flag: String,
    archived: Option<bool>,
}
fn validate_working_return(row: &WorkingReturn) -> Result<(), String> {
    if row.id.trim().is_empty() || row.taxpayer_id.trim().is_empty() || row.form_code.trim().is_empty() {
        return Err("Saved forms require unique IDs, taxpayer IDs and form codes.".into());
    }
    if !["Draft", "Final", "Submitted", "For resubmission", "Simulated"].contains(&row.status.as_str()) {
        return Err("Invalid saved form status.".into());
    }
    Ok(())
}

fn validate(data: &Value) -> Result<(), String> {
    let parsed = Snapshot::deserialize(data).map_err(|e| format!("Invalid saved form data: {e}"))?;
    if parsed.version != 1 {
        return Err("Unsupported saved form data version.".into());
    }
    let mut ids = HashSet::new();
    for row in &parsed.returns {
        validate_working_return(row)?;
        if !ids.insert(&row.id) {
            return Err("Saved forms require unique IDs, taxpayer IDs and form codes.".into());
        }
    }
    let _ = parsed.archived_taxpayer_ids;
    for event in data["externalFilings"].as_array().into_iter().flatten() {
        if let Some(payment) = event.get("payment") {
            validate_payment(event, payment)?;
        }
    }
    if let Some(receipts) = data.get("nativePaymentReceipts") {
        let receipts = receipts.as_array().ok_or("Invalid native payment receipt history.")?;
        for receipt in receipts {
            let valid_id = |id: &Value| id.as_str().is_some_and(|id| !id.is_empty() && id.chars().count() <= 120);
            if !["id", "historyId", "workingCopyId"].iter().all(|key| valid_id(&receipt[*key]))
                || !receipt.get("supersedesId").is_none_or(valid_id)
                || !matches!(receipt["formCode"].as_str(), Some("1601C" | "1601Cv2018"))
            {
                return Err("Invalid native payment receipt.".into());
            }
            if let Some(payment) = receipt.get("payment").filter(|value| !value.is_null()) {
                validate_payment(receipt, payment)?;
            } else if receipt.get("payment").is_none() {
                return Err("Missing native payment receipt details.".into());
            }
        }
    }
    Ok(())
}

fn validate_payment(event: &Value, payment: &Value) -> Result<(), String> {
    if !matches!(event["formCode"].as_str(), Some("0619E" | "1601EQ" | "1601C" | "1601Cv2018")) {
        return Err("Payment details are only supported for 0619-E, 1601-EQ, and 1601-C.".into());
    }
    let valid_amount = |key| {
        payment[key].as_str().is_some_and(|amount| {
            amount.split_once('.').is_some_and(|(whole, cents)| {
                (1..=13).contains(&whole.len())
                    && cents.len() == 2
                    && whole
                        .bytes()
                        .chain(cents.bytes())
                        .all(|byte| byte.is_ascii_digit())
                    && (whole.len() == 1 || !whole.starts_with('0'))
            })
        })
    };
    let valid_date = payment["paidOn"].as_str().is_some_and(is_valid_iso_date);
    let valid_text = |key| {
        payment.get(key).is_none_or(|value| {
            value.as_str().is_some_and(|text| {
                text.chars().count() <= 120 && !text.chars().any(char::is_control)
            })
        })
    };
    if !valid_amount("taxPaid")
        || !valid_amount("penaltiesPaid")
        || !valid_date
        || !valid_text("bank")
        || !valid_text("reference")
    {
        return Err("Invalid recorded payment details.".into());
    }
    Ok(())
}
fn connect(root: &Path) -> Result<crate::app_data::AppConnection, String> {
    let connection = crate::app_data::connect(root)?;
    ensure_snapshot_table(&connection).map_err(store::sql_error)?;
    Ok(connection)
}

pub(crate) fn import_webview_snapshot(root: &Path, raw: Option<&str>) -> Result<(), String> {
    store::transact(root, |tx| {
        if store::disposition(tx, WEBVIEW_SNAPSHOT_SOURCE)?.is_some() {
            return Ok(());
        }
        let Some(raw) = raw else {
            return store::record_source(tx, WEBVIEW_SNAPSHOT_SOURCE, "absent", None, false, None);
        };
        ensure_snapshot_table(tx).map_err(store::sql_error)?;
        let parsed = serde_json::from_str::<Value>(raw)
            .map_err(|error| error.to_string())
            .and_then(|value| validate(&value).map(|_| value));
        let recovery = match (parsed, load_snapshot(tx)?) {
            (Ok(value), Some(current)) if value == current => None,
            (Ok(_), Some(_)) => {
                Some("A different SQLite working-return snapshot already exists.".to_string())
            }
            (Ok(_), None) => {
                tx.execute(
                    "INSERT INTO working_return_snapshot (id, data) VALUES (1, ?1)",
                    [raw],
                )
                .map_err(store::sql_error)?;
                None
            }
            (Err(error), _) => Some(error),
        };
        crate::device_sync::sync::capture_if_enabled(tx)?;
        store::record_source(
            tx,
            WEBVIEW_SNAPSHOT_SOURCE,
            if recovery.is_some() { "recoverable" } else { "imported" },
            Some(raw.as_bytes()),
            recovery.is_some(),
            recovery.as_deref(),
        )
    })
}

pub fn load_from_root(root: &Path) -> Result<Option<Value>, String> {
    let mut connection = connect(root)?;
    let saved = {
        // Read the metadata and ordered records from the same database snapshot.
        let read = connection.transaction().map_err(store::sql_error)?;
        let data = load_snapshot(&read)?;
        read.commit().map_err(store::sql_error)?;
        data
    };
    if saved.is_none() {
        let has_import_log = crate::app_data::has_table(&connection, "record_import")
            .map_err(store::sql_error)?;
        if has_import_log
            && store::disposition(&connection, WEBVIEW_SNAPSHOT_SOURCE)?.as_deref() == Some("recoverable")
        {
            return Err("The legacy working returns need recovery. The original data is preserved in SQLite.".into());
        }
    }
    let needs_submission_date = saved.as_ref().is_some_and(|data| {
        data["returns"].as_array().is_some_and(|rows| {
            rows.iter().any(|row| {
                row["formCode"] == "1601EQ"
                    && row["submissionChannel"].is_null()
                    && row["status"] == "Submitted"
                    && row["finalFlag"] == "1"
                    && (row["submittedAt"].is_null() || row["submittedAt"] == row["updatedAt"])
            })
        })
    });
    if !needs_submission_date {
        return Ok(saved);
    }
    // History may import into this same database. Finish that transaction before
    // taking the working snapshot's write lock.
    let Ok(history) = load_recorded_history(root) else {
        return Ok(saved);
    };
    if history.is_empty() {
        return Ok(saved);
    }
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    // Read under the write lock so a concurrent save cannot be overwritten.
    let mut saved = load_snapshot(&transaction)?;
    if let Some(data) = saved.as_mut() {
        if reconcile_submission_dates(data, &history)? {
            write_snapshot(&transaction, data)?;
            transaction.commit().map_err(|error| error.to_string())?;
        }
    }
    Ok(saved)
}

fn reconcile_submission_dates(
    data: &mut Value,
    history: &[SubmittedReturn],
) -> Result<bool, String> {
    let snapshot = Snapshot::deserialize(&*data).map_err(|error| error.to_string())?;
    let mut claims = vec![0; history.len()];
    let matches: Vec<_> = snapshot
        .returns
        .iter()
        .map(|row| {
            let candidates = submission_candidates(row, history);
            for &index in &candidates {
                claims[index] += 1;
            }
            candidates
        })
        .collect();

    let mut changed = false;
    for (row_index, candidates) in matches.iter().enumerate() {
        if let [index] = candidates.as_slice() {
            let row = &snapshot.returns[row_index];
            let submitted_at = history[*index].submitted_at;
            // Older versions stored the local save time in both fields on upload.
            let copied_from_save_time = row.status == "Submitted"
                && row.final_flag == "1"
                && row.submitted_at == Some(row.updated_at);
            if claims[*index] == 1
                && (row.submitted_at.is_none() || copied_from_save_time)
                && row.submitted_at != Some(submitted_at)
            {
                data["returns"][row_index]["submittedAt"] = Value::from(submitted_at);
                changed = true;
            }
        }
    }
    Ok(changed)
}

fn submission_candidates(row: &WorkingReturn, history: &[SubmittedReturn]) -> Vec<usize> {
    if row.form_code != "1601EQ"
        || row.submission_channel.is_some()
        || (row.submitted_at.is_none() && (row.status != "Submitted" || row.final_flag != "1"))
    {
        return Vec::new();
    }
    let field = |key: &str| row.values.get(key).map_or("", String::as_str).trim();
    let tin_parts = [
        field("frm1601EQ:txtTIN1"),
        field("frm1601EQ:txtTIN2"),
        field("frm1601EQ:txtTIN3"),
    ];
    let branch = field("frm1601EQ:txtBranchCode");
    let is_digits = |value: &str| value.bytes().all(|byte| byte.is_ascii_digit());
    if !tin_parts
        .iter()
        .all(|part| part.len() == 3 && is_digits(part))
        || !(3..=5).contains(&branch.len())
        || !is_digits(branch)
    {
        return Vec::new();
    }
    let tin = tin_parts.concat();
    let branch = format!("{branch:0>5}");
    let amended = match field("frm1601EQ:optAmendedReturn") {
        "Y" => true,
        "N" => false,
        _ => return Vec::new(),
    };
    let Some(amount) = normalized_amount(field("frm1601EQ:txtTotalAmountDue")) else {
        return Vec::new();
    };
    let filename_suffix = format!("-{}-{}.xml", row.form_code, row.return_period);
    let saved_at = row.submitted_at.unwrap_or(row.updated_at);
    history
        .iter()
        .enumerate()
        .filter_map(|(index, upload)| {
            // The upload was recorded immediately before the working copy was saved.
            // A later archive or edit can make the original upload unverifiable.
            let timestamp_matches = saved_at
                .checked_sub(upload.submitted_at)
                .is_some_and(|lag| lag <= 1_000);
            if upload.id.starts_with("legacy-")
                || upload.submitted_at == 0
                || !timestamp_matches
                || upload.form_code != row.form_code
                || upload.return_period != row.return_period
                || upload.amended != amended
                || normalized_amount(&upload.amount_due).as_ref() != Some(&amount)
            {
                return None;
            }
            let filename = upload.save_path.rsplit(['/', '\\']).next()?;
            let file_tin = filename.strip_suffix(&filename_suffix)?;
            let file_branch = file_tin.strip_prefix(&tin)?;
            ((4..=5).contains(&file_branch.len())
                && format!("{file_branch:0>5}") == branch
                && (upload.tin == tin || upload.tin == file_tin))
                .then_some(index)
        })
        .collect()
}

fn normalized_amount(value: &str) -> Option<String> {
    let cleaned = value.trim().replace(',', "");
    let (sign, unsigned) = cleaned
        .strip_prefix('-')
        .map_or(("", cleaned.as_str()), |rest| ("-", rest));
    let (whole, fraction) = unsigned.split_once('.').unwrap_or((unsigned, ""));
    if whole.is_empty()
        || !whole
            .bytes()
            .chain(fraction.bytes())
            .all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    let whole = whole.trim_start_matches('0');
    let fraction = fraction.trim_end_matches('0');
    let sign = if whole.is_empty() && fraction.is_empty() {
        ""
    } else {
        sign
    };
    Some(format!("{sign}{whole}.{fraction}"))
}
pub(crate) fn load_snapshot(connection: &Connection) -> Result<Option<Value>, String> {
    let text: Option<String> = connection
        .query_row(
            "SELECT data FROM working_return_snapshot WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    text.map(|text| {
        let mut data: Value = serde_json::from_str(&text)
            .map_err(|e| format!("Saved form database is invalid: {e}"))?;
        if data["version"] == 2 {
            if !data["returns"].as_array().is_some_and(Vec::is_empty) {
                return Err("Invalid saved form storage metadata.".into());
            }
            let mut query = connection.prepare("SELECT data FROM working_return_record ORDER BY position")
                .map_err(store::sql_error)?;
            let mut cursor = query.query([]).map_err(store::sql_error)?;
            let mut records = Vec::new();
            while let Some(row) = cursor.next().map_err(store::sql_error)? {
                let body: String = row.get(0).map_err(store::sql_error)?;
                records.push(serde_json::from_str(&body).map_err(|e| format!("Saved form database is invalid: {e}"))?);
            }
            data["returns"] = Value::Array(records);
            data["version"] = Value::from(1);
        }
        validate(&data)?;
        Ok(data)
    })
    .transpose()
}

fn has_record_table(db: &Connection) -> Result<bool, String> {
    crate::app_data::has_table(db, "working_return_record").map_err(store::sql_error)
}

// Called under the caller's write transaction. Legacy full-snapshot APIs still
// accept and return v1 documents; only the on-disk representation changes.
pub(crate) fn write_snapshot(db: &Connection, data: &Value) -> Result<(), String> {
    let document = if has_record_table(db)? {
        let mut metadata = serde_json::Map::new();
        for (key, value) in data.as_object().ok_or("Invalid saved form data.")? {
            if key != "returns" {
                metadata.insert(key.clone(), value.clone());
            }
        }
        // An older binary must reject this header instead of opening an empty collection.
        metadata.insert("version".into(), Value::from(2));
        metadata.insert("returns".into(), Value::Array(Vec::new()));
        db.execute("DELETE FROM working_return_record", [])
            .map_err(store::sql_error)?;
        let mut insert = db
            .prepare("INSERT INTO working_return_record(id, data) VALUES(?1, ?2)")
            .map_err(store::sql_error)?;
        for record in data["returns"].as_array().ok_or("Invalid saved forms.")? {
            insert
                .execute(rusqlite::params![record["id"].as_str(), record.to_string()])
                .map_err(store::sql_error)?;
        }
        Value::Object(metadata).to_string()
    } else {
        data.to_string()
    };
    db.execute(
        "INSERT INTO working_return_snapshot(id, data) VALUES(1, ?1)
         ON CONFLICT(id) DO UPDATE SET data=excluded.data",
        [document],
    )
    .map_err(store::sql_error)?;
    Ok(())
}

pub(crate) fn migrate_working_records(db: &Connection) -> Result<(), String> {
    if has_record_table(db)? {
        return Ok(());
    }
    let data = load_snapshot(db)?.ok_or("Saved forms have not been loaded.")?;
    db.execute_batch(
        "CREATE TABLE working_return_record (
            position INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, data TEXT NOT NULL,
            CHECK(json_extract(data, '$.id') = id)
        );",
    )
    .map_err(store::sql_error)?;
    write_snapshot(db, &data)
}

// Export the original document on the staged copy so backups remain portable.
pub(crate) fn materialize_backup_snapshot(db: &Connection) -> Result<(), String> {
    if !has_record_table(db)? {
        return Ok(());
    }
    let tx = db.unchecked_transaction().map_err(store::sql_error)?;
    let data = load_snapshot(&tx)?.ok_or("Saved form metadata is missing.")?;
    tx.execute(
        "UPDATE working_return_snapshot SET data=?1 WHERE id=1",
        [data.to_string()],
    )
    .map_err(store::sql_error)?;
    tx.execute_batch("DROP TABLE working_return_record")
        .map_err(store::sql_error)?;
    tx.commit().map_err(store::sql_error)?;
    // Reclaim the old record pages: the encrypted backup size limit applies to the file.
    db.execute_batch("VACUUM").map_err(store::sql_error)
}

pub(crate) fn commit_submission(
    db: &Connection,
    id: &str,
    revision: u64,
    form: &str,
    attempt_id: &str,
    time: u64,
) -> Result<bool, String> {
    let changes = serde_json::Map::from_iter([
        ("status".into(), Value::from("Submitted")),
        ("finalFlag".into(), Value::from("1")),
        ("submittedAt".into(), Value::from(time)),
        ("updatedAt".into(), Value::from(time)),
        ("submissionHistoryId".into(), Value::from(attempt_id)),
    ]);
    if has_record_table(db)? {
        let updated = db
            .execute(
                "UPDATE working_return_record SET data=json_patch(data,?4)
                 WHERE id=?1 AND json_extract(data,'$.updatedAt')=?2 AND json_extract(data,'$.formCode')=?3",
                rusqlite::params![id, revision, form, Value::Object(changes).to_string()],
            )
            .map_err(store::sql_error)?;
        if updated == 1 { crate::device_sync::sync::capture_if_enabled(db)?; }
        return Ok(updated == 1);
    }

    let data: Option<String> = db
        .query_row(
            "SELECT data FROM working_return_snapshot WHERE id=1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(store::sql_error)?;
    let Some(data) = data else {
        return Ok(false);
    };
    let mut document: Value = serde_json::from_str(&data).map_err(|error| error.to_string())?;
    let row = document["returns"].as_array_mut().and_then(|rows| {
        rows.iter_mut().filter_map(Value::as_object_mut).find(|row| {
            row.get("id").and_then(Value::as_str) == Some(id)
                && row.get("updatedAt").and_then(Value::as_u64) == Some(revision)
                && row.get("formCode").and_then(Value::as_str) == Some(form)
        })
    });
    let Some(row) = row else {
        return Ok(false);
    };
    row.extend(changes);
    db.execute(
        "UPDATE working_return_snapshot SET data=?1 WHERE id=1",
        [document.to_string()],
    )
    .map_err(store::sql_error)?;
    crate::device_sync::sync::capture_if_enabled(db)?;
    Ok(true)
}

pub fn save_one_to_root(root: &Path, record: Value, previous: Option<Value>) -> Result<(), String> {
    save_one_checked(root,record,previous).map(|_| ())
}

// A stale edit may be retained as a competing revision without overwriting a
// draft that changed on the other device. Tell the editor to open the review.
fn save_one_checked(root: &Path, record: Value, previous: Option<Value>) -> Result<bool, String> {
    let row =
        WorkingReturn::deserialize(&record).map_err(|e| format!("Invalid saved form data: {e}"))?;
    validate_working_return(&row)?;
    if row.archived == Some(true)
        || row.submitted_at.is_some()
        || row.submission_channel.is_some()
        || !matches!(row.status.as_str(), "Draft" | "Final" | "Simulated")
    {
        return Err("A draft save cannot change a filed or archived return.".into());
    }
    let mut db = connect(root)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(store::sql_error)?;
    migrate_working_records(&tx)?;
    let stored: Option<String> = tx
        .query_row(
            "SELECT data FROM working_return_record WHERE id=?1",
            [&row.id],
            |r| r.get(0),
        )
        .optional()
        .map_err(store::sql_error)?;
    let current = stored
        .as_deref()
        .map(serde_json::from_str::<Value>)
        .transpose()
        .map_err(|e| format!("Saved form database is invalid: {e}"))?;
    if current.as_ref() != Some(&record) {
        if current != previous {
            let key = format!("draft:{}",row.id);
            let previous_is_compatible = previous.as_ref().is_none_or(|before|
                before["id"] == record["id"] && before["taxpayerId"] == record["taxpayerId"] && before["formCode"] == record["formCode"]);
            let current_is_compatible = current.as_ref().is_none_or(|saved|
                saved["taxpayerId"] == record["taxpayerId"] && saved["formCode"] == record["formCode"]);
            if previous_is_compatible && current_is_compatible && !crate::device_sync::records::protected(&tx,&key)? {
                if let Some(input) = crate::device_sync::records::draft_document(&record,&Value::Null) {
                    let input = crate::device_sync::records::canonical_payload(&tx,&key,&input)?.1;
                    let base = previous.as_ref().and_then(|before| crate::device_sync::records::draft_document(before,&Value::Null))
                        .map(|v| crate::device_sync::records::canonical_payload(&tx,&key,&v).map(|(_,b)|b)).transpose()?;
                    if (previous.is_none() || base.is_some()) &&
                        crate::device_sync::sync::save_stale(&tx,&key,base.as_ref(),&input)? {
                        tx.commit().map_err(store::sql_error)?;
                        return Ok(true);
                    }
                }
            }
            return Err(
                "The working copy changed. Reload saved forms before saving changes.".into(),
            );
        }
        if let Some(old) = &current {
            if old["archived"] == true
                || !old["submittedAt"].is_null()
                || !old["submissionChannel"].is_null()
                || !matches!(old["status"].as_str(), Some("Draft" | "Simulated"))
                || old["taxpayerId"] != record["taxpayerId"]
                || old["formCode"] != record["formCode"]
            {
                return Err("This return is read-only.".into());
            }
            tx.execute(
                "UPDATE working_return_record SET data=?2 WHERE id=?1",
                rusqlite::params![row.id, record.to_string()],
            )
            .map_err(store::sql_error)?;
        } else {
            let archived: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM working_return_snapshot, json_each(data,'$.archivedTaxpayerIds')
                 WHERE value=?1)", [&row.taxpayer_id], |r| r.get(0),
            ).map_err(store::sql_error)?;
            if archived {
                return Err("This taxpayer is archived. Reload saved forms.".into());
            }
            tx.execute(
                "INSERT INTO working_return_record(id,data) VALUES(?1,?2)",
                rusqlite::params![row.id, record.to_string()],
            )
            .map_err(store::sql_error)?;
        }
    }
    crate::device_sync::sync::capture_if_enabled(&tx)?;
    tx.commit().map_err(store::sql_error)?;
    Ok(false)
}

fn merge_external_filings(current: &Value, incoming: &mut Value) -> Result<(), String> {
    let mut merged = current["externalFilings"].as_array().cloned().unwrap_or_default();
    let mut newly_recorded = HashSet::new();
    if let Some(events) = incoming.get("externalFilings") {
        for event in events.as_array().ok_or("Invalid external filing history.")? {
            let id = event["id"].as_str().filter(|id| !id.is_empty()).ok_or("Invalid external filing ID.")?;
            if let Some(existing) = merged.iter().find(|existing| existing["id"] == id) {
                if existing != event {
                    return Err("Conflicting external filing record. Reload saved forms.".into());
                }
                continue;
            }
            if let Some(previous) = event["previousUpdatedAt"].as_u64() {
                let current_row = current["returns"].as_array().and_then(|rows| {
                    rows.iter().find(|row| row["id"] == event["workingCopyId"])
                });
                let prior_filing = merged.iter().rfind(|filing| filing["workingCopyId"] == event["workingCopyId"]);
                if current_row.and_then(|row| row["updatedAt"].as_u64()) != Some(previous)
                    || prior_filing.and_then(|filing| filing["id"].as_str()) != event["supersedesId"].as_str()
                {
                    return Err("The working copy changed. Reload before recording the filing.".into());
                }
            }
            if let Some(working_copy_id) = event["workingCopyId"].as_str() {
                newly_recorded.insert(working_copy_id.to_owned());
            }
            merged.push(event.clone());
        }
    }
    for record in current["returns"].as_array().into_iter().flatten() {
        let Some(id) = record["id"].as_str() else { continue };
        if record["submissionChannel"].is_null() || record["submittedAt"].is_null()
            || newly_recorded.contains(id) {
            continue;
        }
        let next = incoming["returns"].as_array().and_then(|rows| {
            rows.iter().find(|row| row["id"] == id)
        });
        if !next.is_some_and(|row| row["submittedAt"] == record["submittedAt"]
            && row["submissionChannel"] == record["submissionChannel"])
        {
            return Err("A filing was recorded in another window. Reload saved forms before saving changes.".into());
        }
    }
    if !merged.is_empty() {
        incoming["externalFilings"] = Value::Array(merged);
    }
    Ok(())
}

fn merge_native_payment_receipts(current: &Value, incoming: &mut Value) -> Result<(), String> {
    let mut merged = current["nativePaymentReceipts"].as_array().cloned().unwrap_or_default();
    let previous_count = merged.len();
    for receipt in incoming["nativePaymentReceipts"].as_array().into_iter().flatten() {
        if let Some(existing) = merged.iter().find(|item| item["id"] == receipt["id"]) {
            if existing != receipt {
                return Err("Conflicting receipt record. Reload saved forms.".into());
            }
            continue;
        }
        let record = current["returns"].as_array().into_iter().flatten()
            .find(|item| item["id"] == receipt["workingCopyId"]);
        if !record.is_some_and(|item| {
            item["submissionHistoryId"] == receipt["historyId"]
                && item["formCode"] == receipt["formCode"]
                && item["status"] == "Submitted"
                && item["submittedAt"].as_u64().is_some()
                && item["submissionChannel"].is_null()
                && item["archived"] != true
        }) {
            return Err("The filed return changed. Reload before recording the receipt.".into());
        }
        let prior = merged.iter().rfind(|item| item["historyId"] == receipt["historyId"]);
        if prior.and_then(|item| item["id"].as_str()) != receipt["supersedesId"].as_str() {
            return Err("The receipt changed. Reload before recording the receipt.".into());
        }
        merged.push(receipt.clone());
    }
    if merged.len() > previous_count {
        // Recording a receipt never writes stale copies of working returns.
        incoming["returns"] = current["returns"].clone();
        incoming["archivedTaxpayerIds"] = current["archivedTaxpayerIds"].clone();
    }
    if !merged.is_empty() {
        incoming["nativePaymentReceipts"] = Value::Array(merged);
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkingReturnsBaseline {
    revisions: Vec<(String, u64, Option<String>)>,
    archived_taxpayer_ids: Vec<String>,
}

pub fn save_to_root(root: &Path, data: Value) -> Result<(), String> {
    save_with_baseline(root, data, None)
}

fn save_with_baseline(
    root: &Path,
    mut data: Value,
    baseline: Option<WorkingReturnsBaseline>,
) -> Result<(), String> {
    validate(&data)?;
    let mut connection = connect(root)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    if let Some(current) = load_snapshot(&transaction)? {
        // An ordinary edit in another window must also survive a later bulk/legacy UI action.
        // Receipt-only writes already merge against the current rows inside the transaction.
        if baseline.is_some()
            && data["nativePaymentReceipts"]
                .as_array()
                .is_some_and(|r| !r.is_empty())
            && data.get("externalFilings").is_none()
        {
            data["returns"] = current["returns"].clone();
            data["archivedTaxpayerIds"] = current["archivedTaxpayerIds"].clone();
        } else if let Some(expected) = baseline {
            let records = current["returns"]
                .as_array()
                .ok_or("Invalid saved forms.")?;
            let archives = current["archivedTaxpayerIds"]
                .as_array()
                .ok_or("Invalid archived taxpayer IDs.")?;
            let matches = records.len() == expected.revisions.len()
                && records
                    .iter()
                    .zip(&expected.revisions)
                    .all(|(row, (id, time, prepared_id))| {
                        let prepared = row["preparedXml"]
                            .as_array()
                            .and_then(|entries| entries.last());
                        row["id"].as_str() == Some(id)
                            && row["updatedAt"].as_u64() == Some(*time)
                            && prepared.and_then(|entry| entry["id"].as_str())
                                == prepared_id.as_deref()
                    })
                && archives
                    .iter()
                    .filter_map(Value::as_str)
                    .eq(expected.archived_taxpayer_ids.iter().map(String::as_str));
            if !matches
                && (data["returns"] != current["returns"]
                    || data["archivedTaxpayerIds"] != current["archivedTaxpayerIds"])
            {
                return Err(
                    "The working copies changed. Reload saved forms before saving changes.".into(),
                );
            }
        }
        merge_native_payment_receipts(&current, &mut data)?;
        merge_external_filings(&current, &mut data)?;
    } else if data["nativePaymentReceipts"]
        .as_array()
        .is_some_and(|rows| !rows.is_empty())
    {
        return Err("The filed return could not be found.".into());
    }
    write_snapshot(&transaction, &data)?;
    crate::device_sync::sync::capture_if_enabled(&transaction)?;
    transaction.commit().map_err(|e| e.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftDeletion {
    pub data: Value,
    pub deleted_ids: Vec<String>,
}

pub fn delete_drafts_from_root(
    root: &Path,
    taxpayer_id: &str,
    confirmed_ids: &[String],
) -> Result<DraftDeletion, String> {
    delete_confirmed_drafts(root, taxpayer_id, confirmed_ids, None)
}

fn delete_confirmed_drafts(
    root: &Path,
    taxpayer_id: &str,
    confirmed_ids: &[String],
    revisions: Option<&HashMap<String,u64>>,
) -> Result<DraftDeletion, String> {
    let mut connection = connect(root)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    let mut data = load_snapshot(&transaction)?.ok_or("Saved forms could not be found.")?;
    let returns = data["returns"]
        .as_array_mut()
        .ok_or("Saved form data is invalid.")?;
    let confirmed_ids: HashSet<&str> = confirmed_ids.iter().map(String::as_str).collect();
    if let Some(versions) = revisions {
        if versions.len() != confirmed_ids.len() || returns.iter()
            .filter(|row| row["id"].as_str().is_some_and(|id| confirmed_ids.contains(id)))
            .filter(|row| row["taxpayerId"] == taxpayer_id && row["status"] == "Draft" && row["archived"] != true &&
                row["id"].as_str().and_then(|id| versions.get(id)).copied() == row["updatedAt"].as_u64())
            .count() != confirmed_ids.len() {
            return Err("A selected draft changed. Review the current drafts before deleting.".into());
        }
    }
    let mut deleted_ids = Vec::new();
    returns.retain(|record| {
        if let Some(id) = record["id"].as_str() {
            if confirmed_ids.contains(id)
                && record["taxpayerId"].as_str() == Some(taxpayer_id)
                && record["status"].as_str() == Some("Draft")
                && record["submittedAt"].as_u64().is_none()
                && record["archived"].as_bool() != Some(true)
            {
                deleted_ids.push(id.to_owned());
                return false;
            }
        }
        true
    });
    if !deleted_ids.is_empty() {
        write_snapshot(&transaction, &data)?;
        crate::device_sync::sync::capture_if_enabled(&transaction)?;
    }
    transaction.commit().map_err(|e| e.to_string())?;
    Ok(DraftDeletion { data, deleted_ids })
}

#[tauri::command]
pub async fn delete_draft_working_returns(
    app: tauri::AppHandle,
    taxpayer_id: String,
    confirmed_ids: Vec<String>,
    revisions: Option<HashMap<String,u64>>,
) -> Result<DraftDeletion, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        delete_confirmed_drafts(&root, &taxpayer_id, &confirmed_ids, revisions.as_ref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn load_working_returns(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || load_from_root(&root))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn save_working_returns(app: tauri::AppHandle, data: Value, baseline: Option<WorkingReturnsBaseline>) -> Result<(), String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || save_with_baseline(&root, data, baseline))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_working_return(app: tauri::AppHandle, record: Value, previous: Option<Value>) -> Result<bool, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || save_one_checked(&root, record, previous))
        .await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod webview_migration_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn bulk_delete_requires_every_selected_revision_to_match_the_preview() {
        let root=tempfile::tempdir().unwrap();
        let mut data=fixture();
        let id=data["returns"][0]["id"].as_str().unwrap().to_owned();
        data["returns"][0]["updatedAt"]=101.into();
        save_to_root(root.path(),data.clone()).unwrap();
        let owner=data["returns"][0]["taxpayerId"].as_str().unwrap();
        let stale = HashMap::from([(id.clone(),100)]);
        assert!(delete_confirmed_drafts(root.path(),owner,std::slice::from_ref(&id),Some(&stale)).is_err());
        assert_eq!(load_from_root(root.path()).unwrap().unwrap(),data);
        let current=HashMap::from([(id.clone(),101)]);
        let result=delete_confirmed_drafts(root.path(),owner,std::slice::from_ref(&id),Some(&current)).unwrap();
        assert_eq!(result.deleted_ids,vec![id]);
    }

    fn fixture() -> Value {
        json!({
            "version": 1, "archivedTaxpayerIds": [],
            "returns": [{
                "id": "working-1", "taxpayerId": "legacy-profile", "formCode": "historical",
                "returnPeriod": "2025", "status": "Draft", "updatedAt": 100, "finalFlag": "0",
                "values": { "raw": "000.00" }, "futureField": "preserve"
            }]
        })
    }

    #[test]
    fn captures_the_full_snapshot_before_opening_the_workspace() {
        let data = tempfile::tempdir().unwrap();
        import_webview_snapshot(data.path(), Some(&fixture().to_string())).unwrap();
        assert_eq!(load_from_root(data.path()).unwrap(), Some(fixture()));
        let empty = json!({"version": 1, "returns": [], "archivedTaxpayerIds": []});
        save_to_root(data.path(), empty.clone()).unwrap();
        import_webview_snapshot(data.path(), Some(&fixture().to_string())).unwrap();
        assert_eq!(load_from_root(data.path()).unwrap(), Some(empty));
    }

    #[test]
    fn explicit_empty_sqlite_snapshot_wins_and_retains_different_webview_data() {
        let data = tempfile::tempdir().unwrap();
        let empty = json!({"version": 1, "returns": [], "archivedTaxpayerIds": []});
        save_to_root(data.path(), empty.clone()).unwrap();
        let raw = fixture().to_string();
        import_webview_snapshot(data.path(), Some(&raw)).unwrap();
        assert_eq!(load_from_root(data.path()).unwrap(), Some(empty));
        assert_preserved(data.path(), raw.as_bytes());
    }

    #[test]
    fn malformed_snapshot_is_recoverable_without_opening_as_empty() {
        let data = tempfile::tempdir().unwrap();
        let raw = "{invalid";
        import_webview_snapshot(data.path(), Some(raw)).unwrap();
        assert!(load_from_root(data.path()).unwrap_err().contains("need recovery"));
        assert_preserved(data.path(), raw.as_bytes());
    }

    #[test]
    fn records_1601c_payments_in_the_working_snapshot() {
        for form_code in ["1601C", "1601Cv2018"] {
            let root = tempfile::tempdir().unwrap();
            let mut data = fixture();
            data["returns"][0]["formCode"] = json!(form_code);
            data["returns"][0]["returnPeriod"] = json!("202510");
            save_to_root(root.path(), data.clone()).unwrap();
            data["externalFilings"] = json!([{
                "id": "filing-1", "workingCopyId": "working-1", "previousUpdatedAt": 100,
                "formCode": form_code, "returnPeriod": "202510", "source": "external",
                "channel": "efps", "tin": "001234567", "branch": "00000",
                "submittedAt": 1762743600000_u64, "amended": false,
                "payment": { "taxPaid": "1000.05", "penaltiesPaid": "1.00",
                             "paidOn": "2025-11-10", "reference": "PAY-1" }
            }]);
            data["returns"][0]["status"] = json!("Submitted");
            data["returns"][0]["submittedAt"] = json!(1762743600000_u64);
            data["returns"][0]["updatedAt"] = json!(1762743700000_u64);
            data["returns"][0]["submissionChannel"] = json!("efps");
            data["returns"][0]["finalFlag"] = json!("1");

            save_to_root(root.path(), data.clone()).unwrap();
            assert_eq!(load_from_root(root.path()).unwrap(), Some(data));
        }
    }

    #[test]
    fn preserves_native_receipts_and_rejects_a_competing_correction() {
        let root = tempfile::tempdir().unwrap();
        let mut filed = fixture();
        filed["returns"][0]["formCode"] = json!("1601Cv2018");
        filed["returns"][0]["status"] = json!("Submitted");
        filed["returns"][0]["submittedAt"] = json!(1762743600000_u64);
        filed["returns"][0]["submissionHistoryId"] = json!("native-1");
        save_to_root(root.path(), filed.clone()).unwrap();
        let receipt = json!({
            "id": "receipt-1", "historyId": "native-1", "workingCopyId": "working-1",
            "formCode": "1601Cv2018", "payment": { "taxPaid": "100.00", "penaltiesPaid": "0.00", "paidOn": "2025-11-10" }
        });
        let mut first = filed.clone();
        first["nativePaymentReceipts"] = json!([receipt.clone()]);
        first["returns"][0]["updatedAt"] = json!(200);
        save_to_root(root.path(), first).unwrap();
        let mut corrected = load_from_root(root.path()).unwrap().unwrap();
        assert_eq!(corrected["returns"][0]["updatedAt"], 100);
        corrected["nativePaymentReceipts"].as_array_mut().unwrap().push(json!({
            "id": "receipt-2", "historyId": "native-1", "workingCopyId": "working-1",
            "formCode": "1601Cv2018", "supersedesId": "receipt-1",
            "payment": { "taxPaid": "101.00", "penaltiesPaid": "0.00", "paidOn": "2025-11-10" }
        }));
        save_to_root(root.path(), corrected.clone()).unwrap();
        let mut conflict = corrected.clone();
        conflict["nativePaymentReceipts"][1]["id"] = json!("competing-receipt");
        assert!(save_to_root(root.path(), conflict).unwrap_err().contains("receipt changed"));
        save_to_root(root.path(), filed.clone()).unwrap();
        assert_eq!(load_from_root(root.path()).unwrap(), Some(corrected));
        filed["returns"] = json!([]);
        save_to_root(root.path(), filed).unwrap();
        let remaining = load_from_root(root.path()).unwrap().unwrap();
        assert_eq!(remaining["returns"], json!([]));
        assert_eq!(remaining["nativePaymentReceipts"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn replayed_ui_receipt_and_empty_receipts_preserve_a_concurrent_draft() {
        let root = tempfile::tempdir().unwrap();
        let mut doc = fixture();
        let mut filed = doc["returns"][0].clone();
        filed["id"] = json!("filed");
        filed["formCode"] = json!("1601Cv2018");
        filed["status"] = json!("Submitted");
        filed["submittedAt"] = json!(1762743600000_u64);
        filed["submissionHistoryId"] = json!("native-1");
        doc["returns"].as_array_mut().unwrap().push(filed);
        save_to_root(root.path(), doc.clone()).unwrap();
        doc["nativePaymentReceipts"] = json!([{
            "id": "receipt-1", "historyId": "native-1", "workingCopyId": "filed",
            "formCode": "1601Cv2018", "payment": { "taxPaid": "100.00", "penaltiesPaid": "0.00", "paidOn": "2025-11-10" }
        }]);
        save_to_root(root.path(), doc.clone()).unwrap();
        let mut changed = doc["returns"][0].clone();
        changed["updatedAt"] = json!(105);
        save_one_to_root(root.path(), changed.clone(), Some(doc["returns"][0].clone())).unwrap();
        let stale = || WorkingReturnsBaseline { revisions: vec![], archived_taxpayer_ids: vec![] };
        save_with_baseline(root.path(), doc.clone(), Some(stale())).unwrap();
        assert_eq!(load_from_root(root.path()).unwrap().unwrap()["returns"][0], changed);
        doc["nativePaymentReceipts"] = json!([]);
        assert!(save_with_baseline(root.path(), doc, Some(stale())).is_err());
    }

    #[test]
    fn incremental_drafts_preserve_other_rows_order_and_metadata() {
        let root = tempfile::tempdir().unwrap();
        let mut original = fixture();
        original["futureMetadata"] = json!({"opaque":true});
        original["externalFilings"] = json!([{"id":"retained"}]);
        original["nativePaymentReceipts"] = json!([]);
        save_to_root(root.path(), original.clone()).unwrap();

        let first = original["returns"][0].clone();
        let mut added = first.clone();
        added["id"] = json!("second");
        save_one_to_root(root.path(), added.clone(), None).unwrap();

        // A subsequent edit must succeed even if any rewrite of the snapshot
        // or its unrelated record would abort the transaction.
        let db = connect(root.path()).unwrap();
        db.execute_batch(
            "CREATE TRIGGER protect_metadata BEFORE UPDATE ON working_return_snapshot
             BEGIN SELECT RAISE(ABORT,'metadata rewritten'); END;
             CREATE TRIGGER protect_other BEFORE UPDATE ON working_return_record WHEN OLD.id='working-1'
             BEGIN SELECT RAISE(ABORT,'unrelated record rewritten'); END;
             CREATE TRIGGER prevent_replace BEFORE DELETE ON working_return_record
             BEGIN SELECT RAISE(ABORT,'unrelated record removed'); END;"
        ).unwrap();
        let mut edited = added.clone();
        edited["values"]["raw"] = json!("123.45");
        save_one_to_root(root.path(), edited.clone(), Some(added.clone())).unwrap();
        save_one_to_root(root.path(), edited.clone(), Some(added.clone())).unwrap();
        let mut conflicting = edited.clone();
        conflicting["values"]["raw"] = json!("0.00");
        assert!(save_one_to_root(root.path(), conflicting, Some(added)).unwrap_err().contains("changed"));
        original["returns"] = json!([first, edited]);
        assert_eq!(load_from_root(root.path()).unwrap(), Some(original));
    }

    #[test]
    fn failed_migration_and_stale_creation_leave_the_legacy_snapshot_intact() {
        let root = tempfile::tempdir().unwrap();
        let mut original = fixture();
        original["archivedTaxpayerIds"] = json!(["archived"]);
        save_to_root(root.path(), original.clone()).unwrap();
        let mut record = original["returns"][0].clone();
        record["values"]["raw"] = json!("new draft");
        assert!(save_one_to_root(root.path(), record.clone(), None).unwrap_err().contains("changed"));
        record["id"] = json!("new");
        record["taxpayerId"] = json!("archived");
        assert!(save_one_to_root(root.path(), record, None).unwrap_err().contains("archived"));
        let db = connect(root.path()).unwrap();
        assert!(!has_record_table(&db).unwrap());
        assert_eq!(load_from_root(root.path()).unwrap(), Some(original));
    }

    #[test]
    fn normal_writes_to_different_records_survive_and_a_stale_bulk_action_fails() {
        let root = tempfile::tempdir().unwrap();
        let mut initial = fixture();
        let first = initial["returns"][0].clone();
        let mut second = first.clone();
        second["id"] = json!("second");
        initial["returns"] = json!([first, second]);
        save_to_root(root.path(), initial.clone()).unwrap();
        let mut next = initial.clone();
        next["returns"][0]["updatedAt"] = json!(101);
        next["returns"][1]["updatedAt"] = json!(105);
        save_one_to_root(root.path(), next["returns"][0].clone(), Some(first.clone())).unwrap();
        save_one_to_root(root.path(), next["returns"][1].clone(), Some(second.clone())).unwrap();
        let previous = WorkingReturnsBaseline {
            revisions: vec![("working-1".into(), 100, None), ("second".into(), 100, None)],
            archived_taxpayer_ids: vec![],
        };
        initial["returns"][1]["archived"] = json!(true);
        assert!(save_with_baseline(root.path(), initial, Some(previous)).unwrap_err().contains("changed"));
        assert_eq!(load_from_root(root.path()).unwrap(), Some(next));
    }

    #[test]
    fn a_stale_initializer_or_bulk_edit_cannot_replace_newly_prepared_xml() {
        let root = tempfile::tempdir().unwrap();
        let initial = fixture();
        let mut prepared = initial["returns"][0].clone();
        prepared["preparedXml"] = json!([{"id": "prepared-1"}]);
        save_to_root(root.path(), json!({"version":1,"returns":[],"archivedTaxpayerIds":[]})).unwrap();
        save_one_to_root(root.path(), prepared.clone(), None).unwrap();
        let previous = WorkingReturnsBaseline {
            revisions: vec![("working-1".into(), 100, None)],
            archived_taxpayer_ids: vec![],
        };
        let empty = WorkingReturnsBaseline { revisions: vec![], archived_taxpayer_ids: vec![] };
        assert!(save_with_baseline(root.path(), initial.clone(), Some(previous)).is_err());
        assert!(save_with_baseline(root.path(), initial, Some(empty)).is_err());
        assert_eq!(load_from_root(root.path()).unwrap().unwrap()["returns"][0], prepared);
    }

    #[test]
    fn normalized_rows_follow_native_submission_and_legacy_bulk_lifecycle() {
        let root = tempfile::tempdir().unwrap();
        let mut doc = fixture();
        save_to_root(root.path(), doc.clone()).unwrap();
        let mut record = doc["returns"][0].clone();
        record["status"] = json!("Final");
        record["finalFlag"] = json!("1");
        save_one_to_root(root.path(), record.clone(), Some(doc["returns"][0].clone())).unwrap();
        let db = connect(root.path()).unwrap();
        assert!(!commit_submission(&db, "working-1", 90, "historical", "native", 150).unwrap());
        assert!(commit_submission(&db, "working-1", 100, "historical", "native", 150).unwrap());
        let saved = load_from_root(root.path()).unwrap().unwrap();
        assert_eq!(saved["returns"][0]["status"], "Submitted");
        assert_eq!(saved["returns"][0]["submissionHistoryId"], "native");
        assert_eq!(saved["returns"][0]["futureField"], "preserve");
        doc = saved;
        doc["returns"][0]["archived"] = json!(true);
        save_to_root(root.path(), doc.clone()).unwrap();
        assert_eq!(load_from_root(root.path()).unwrap(), Some(doc));
    }

    fn assert_preserved(root: &Path, raw: &[u8]) {
        let db = connect(root).unwrap();
        let (status, stored): (String, Vec<u8>) = db.query_row(
            "SELECT disposition, recovery_bytes FROM record_import WHERE source = ?1",
            [WEBVIEW_SNAPSHOT_SOURCE],
            |row| Ok((row.get(0)?, row.get(1)?)),
        ).unwrap();
        assert_eq!(status, "recoverable");
        assert_eq!(stored, raw);
    }
}

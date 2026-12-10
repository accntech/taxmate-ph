//! Durable working-copy snapshots. A missing snapshot is distinct from an empty one.
use crate::alphalist::store;
use crate::return_history::{load_recorded_history, SubmittedReturn};
use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    path::Path,
};
use tauri::Manager;

const WEBVIEW_SNAPSHOT_SOURCE: &str = "webview/ebirforms-created-returns-v1";
const SNAPSHOT_SCHEMA: &str =
    "CREATE TABLE IF NOT EXISTS working_return_snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);";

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
fn validate(data: &Value) -> Result<(), String> {
    let parsed: Snapshot = serde_json::from_value(data.clone())
        .map_err(|e| format!("Invalid saved form data: {e}"))?;
    if parsed.version != 1 {
        return Err("Unsupported saved form data version.".into());
    }
    let mut ids = HashSet::new();
    for row in parsed.returns {
        if row.id.trim().is_empty()
            || row.taxpayer_id.trim().is_empty()
            || row.form_code.trim().is_empty()
            || !ids.insert(row.id)
        {
            return Err("Saved forms require unique IDs, taxpayer IDs and form codes.".into());
        }
        if ![
            "Draft",
            "Final",
            "Submitted",
            "For resubmission",
            "Simulated",
        ]
        .contains(&row.status.as_str())
        {
            return Err("Invalid saved form status.".into());
        }
        // Raw draft values and unknown form codes are intentionally retained verbatim.
        let _ = (
            row.return_period,
            row.updated_at,
            row.values,
            row.final_flag,
            row.archived,
        );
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
    let valid_date = payment["paidOn"].as_str().is_some_and(|date| {
        date.len() == 10
            && date >= "0001-01-01"
            && NaiveDate::parse_from_str(date, "%Y-%m-%d")
                .is_ok_and(|parsed| parsed.format("%Y-%m-%d").to_string() == date)
    });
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
    connection
        .execute_batch(SNAPSHOT_SCHEMA)
        .map_err(store::sql_error)?;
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
        tx.execute_batch(SNAPSHOT_SCHEMA).map_err(store::sql_error)?;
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
    let saved = load_snapshot(&connection)?;
    if saved.is_none() {
        let has_import_log: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'record_import')",
                [],
                |row| row.get(0),
            )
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
            transaction
                .execute(
                    "UPDATE working_return_snapshot SET data = ?1 WHERE id = 1",
                    [data.to_string()],
                )
                .map_err(|error| error.to_string())?;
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
fn load_snapshot(connection: &Connection) -> Result<Option<Value>, String> {
    let text: Option<String> = connection
        .query_row(
            "SELECT data FROM working_return_snapshot WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    text.map(|text| {
        let data: Value = serde_json::from_str(&text)
            .map_err(|e| format!("Saved form database is invalid: {e}"))?;
        validate(&data)?;
        Ok(data)
    })
    .transpose()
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

pub fn save_to_root(root: &Path, mut data: Value) -> Result<(), String> {
    validate(&data)?;
    let mut connection = connect(root)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|e| e.to_string())?;
    if let Some(current) = load_snapshot(&transaction)? {
        merge_native_payment_receipts(&current, &mut data)?;
        merge_external_filings(&current, &mut data)?;
    } else if data["nativePaymentReceipts"].as_array().is_some_and(|rows| !rows.is_empty()) {
        return Err("The filed return could not be found.".into());
    }
    transaction.execute("INSERT INTO working_return_snapshot(id, data) VALUES(1, ?1) ON CONFLICT(id) DO UPDATE SET data = excluded.data", [data.to_string()]).map_err(|e| e.to_string())?;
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
    let mut connection = connect(root)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    let mut data = load_snapshot(&transaction)?.ok_or("Saved forms could not be found.")?;
    let returns = data["returns"]
        .as_array_mut()
        .ok_or("Saved form data is invalid.")?;
    let confirmed_ids: HashSet<&str> = confirmed_ids.iter().map(String::as_str).collect();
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
        transaction
            .execute(
                "UPDATE working_return_snapshot SET data = ?1 WHERE id = 1",
                [data.to_string()],
            )
            .map_err(|e| e.to_string())?;
    }
    transaction.commit().map_err(|e| e.to_string())?;
    Ok(DraftDeletion { data, deleted_ids })
}

#[tauri::command]
pub async fn delete_draft_working_returns(
    app: tauri::AppHandle,
    taxpayer_id: String,
    confirmed_ids: Vec<String>,
) -> Result<DraftDeletion, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        delete_drafts_from_root(&root, &taxpayer_id, &confirmed_ids)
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
pub async fn save_working_returns(app: tauri::AppHandle, data: Value) -> Result<(), String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || save_to_root(&root, data))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod webview_migration_tests {
    use super::*;
    use serde_json::json;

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

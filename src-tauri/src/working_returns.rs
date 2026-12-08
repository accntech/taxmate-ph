//! Durable working-copy snapshots. A missing snapshot is distinct from an empty one,
//! allowing the frontend to import its old localStorage data without overwriting it.
use crate::return_history::{load_recorded_history, SubmittedReturn};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    time::Duration,
};
use tauri::Manager;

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
    Ok(())
}
fn connect(root: &Path) -> Result<Connection, String> {
    std::fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let connection = Connection::open(root.join("returns.sqlite3")).map_err(|e| e.to_string())?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|e| e.to_string())?;
    connection.execute_batch("CREATE TABLE IF NOT EXISTS working_return_snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);").map_err(|e| e.to_string())?;
    Ok(connection)
}
pub fn load_from_root(root: &Path) -> Result<Option<Value>, String> {
    let mut connection = connect(root)?;
    let saved = load_snapshot(&connection)?;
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
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    // Read under the write lock so a concurrent save cannot be overwritten.
    let mut saved = load_snapshot(&transaction)?;
    // Unavailable or incomplete history must not prevent opening saved forms.
    let Ok(history) = load_recorded_history(root) else {
        return Ok(saved);
    };
    if history.is_empty() {
        return Ok(saved);
    }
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
pub fn save_to_root(root: &Path, data: Value) -> Result<(), String> {
    validate(&data)?;
    let mut connection = connect(root)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;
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

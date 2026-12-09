use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{self, Write},
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::Manager;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmittedReturn {
    pub id: String,
    /// Unix milliseconds. Imported legacy returns use the saved file's modification time.
    pub submitted_at: u64,
    pub form_code: String,
    pub return_period: String,
    pub taxpayer_name: String,
    pub tin: String,
    pub amount_due: String,
    pub amended: bool,
    pub save_path: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionHistoryDetails {
    pub return_period: String,
    pub taxpayer_name: String,
    pub amount_due: String,
    pub amended: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FilingSnapshot {
    pub version: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub period_start: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub period_end: Option<String>,
    pub identity: HashMap<String, String>,
    pub fields: HashMap<String, String>,
}

impl FilingSnapshot {
    pub(crate) fn validate(&self) -> io::Result<()> {
        let periods_valid = match (&self.period_start, &self.period_end) {
            (Some(from), Some(to)) => valid_date(from) && valid_date(to) && from <= to,
            (None, None) => true,
            _ => false,
        };
        if self.version != 1
            || !periods_valid
            || self.identity.len() > 48
            || self.fields.len() > 512
            || self.identity.iter().any(|(key, value)| {
                !valid_key(key) || value.len() > 128 || value.chars().any(char::is_control)
            })
            || self.fields.iter().any(|(key, value)| {
                !valid_key(key) || value.len() > 128 || value.chars().any(char::is_control)
            })
        {
            return Err(io::Error::other("Invalid filing snapshot."));
        }
        Ok(())
    }
}

// The old history list continues returning SubmittedReturn without these fields.
#[derive(Clone, Debug, Deserialize, Serialize)]
struct StoredReturn {
    #[serde(flatten)]
    record: SubmittedReturn,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    snapshot: Option<FilingSnapshot>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilingHistoryQuery {
    pub tin: String,
    pub branch: String,
    pub form_codes: Vec<String>,
    pub from: String,
    pub to: String,
    pub field_ids: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FilingHistoryEvent {
    pub id: String,
    pub submitted_at: u64,
    pub form_code: String,
    pub return_period: String,
    pub amended: bool,
    pub tin: String,
    pub branch: String,
    pub source: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<FilingSnapshot>,
}

fn valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 160
        && key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b":_-.".contains(&byte))
}

fn valid_date(date: &str) -> bool {
    let bytes = date.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || ![0, 1, 2, 3, 5, 6, 8, 9]
            .into_iter()
            .all(|index| bytes[index].is_ascii_digit())
    {
        return false;
    }
    let year = date[..4].parse::<u16>().unwrap_or_default();
    let month = date[5..7].parse::<u8>().unwrap_or_default();
    let day = date[8..10].parse::<u8>().unwrap_or_default();
    let leap_year = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap_year => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        _ => return false,
    };
    year > 0 && (1..=days).contains(&day)
}

#[tauri::command]
pub async fn query_filing_history(
    app: tauri::AppHandle,
    query: FilingHistoryQuery,
) -> Result<Vec<FilingHistoryEvent>, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        scoped_history(&root, &query).map_err(|_| "Filing history could not be read.".into())
    })
    .await
    .map_err(|_| String::from("Filing history could not be read."))?
}

#[tauri::command]
pub async fn list_submitted_returns(app: tauri::AppHandle) -> Result<Vec<SubmittedReturn>, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        load_history(&root).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

pub(crate) fn milliseconds(time: SystemTime) -> u64 {
    time.duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn fields(xml: &str) -> HashMap<String, String> {
    let mut result = HashMap::new();
    for part in xml.split("<div>").skip(1) {
        let Some((record, _)) = part.split_once("</div>") else {
            continue;
        };
        let Some((key, rest)) = record.split_once('=') else {
            continue;
        };
        let Some(value) = rest.strip_suffix(&format!("{key}=")) else {
            continue;
        };
        result.insert(
            key.to_string(),
            value
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&amp;", "&"),
        );
    }
    result
}

fn metadata(
    path: &Path,
    xml: &str,
    form_code: &str,
    tin: &str,
    id: String,
    submitted_at: u64,
) -> io::Result<SubmittedReturn> {
    let values = fields(xml);
    if values.get("txtFinalFlag").map(String::as_str) != Some("1") {
        return Err(io::Error::other(
            "Only submitted returns belong in history.",
        ));
    }
    let field = |name: &str| {
        values
            .get(&format!("frm{form_code}:{name}"))
            .cloned()
            .unwrap_or_default()
    };
    let mut quarter = field("optQuarter");
    if quarter.is_empty() {
        quarter = (1..=4)
            .find(|number| field(&format!("optQuarter:{number}")) == "true")
            .map(|number| format!("Q{number}"))
            .unwrap_or_default();
    }
    let period = format!("{}{}", field("txtYear"), quarter);
    let filename_period = path
        .file_stem()
        .and_then(|s| s.to_str())
        .and_then(|s| s.split('-').nth(2))
        .unwrap_or_default()
        .split('V')
        .next()
        .unwrap_or_default();
    Ok(SubmittedReturn {
        id,
        submitted_at,
        form_code: form_code.into(),
        return_period: if quarter.is_empty() || field("txtYear").is_empty() {
            filename_period.into()
        } else {
            period
        },
        taxpayer_name: field("txtTaxpayerName"),
        tin: path
            .file_stem()
            .and_then(|s| s.to_str())
            .and_then(|s| s.split('-').next())
            .filter(|value| {
                matches!(value.len(), 13 | 14) && value.bytes().all(|byte| byte.is_ascii_digit())
            })
            .unwrap_or(tin)
            .into(),
        amount_due: if field("txtTotalAmountDue").is_empty() {
            field("txtTax30")
        } else {
            field("txtTotalAmountDue")
        },
        amended: field("optAmendedReturn") == "Y" || field("optAmend:Y") == "true",
        save_path: path.to_string_lossy().into_owned(),
    })
}

fn publish<T: Serialize>(dir: &Path, id: &str, record: &T) -> io::Result<()> {
    if id.is_empty()
        || id.len() > 160
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err(io::Error::other("Invalid filing history identifier."));
    }
    fs::create_dir_all(dir)?;
    let target = dir.join(format!("{id}.json"));
    // Readers never observe a partially written record.
    let staging = dir.join(format!("{id}.{}.tmp", unique_id()));
    let data = serde_json::to_value(record)?;
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&staging)?;
    let result = (|| {
        file.write_all(&serde_json::to_vec(&data)?)?;
        file.sync_all()?;
        match fs::hard_link(&staging, &target) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                let existing: serde_json::Value = serde_json::from_slice(&fs::read(&target)?)?;
                if existing == data {
                    Ok(())
                } else {
                    Err(io::Error::other("Conflicting filing history record."))
                }
            }
            Err(error) => Err(error),
        }
    })();
    let _ = fs::remove_file(staging);
    result
}

fn persist(root: &Path, row: &StoredReturn) -> io::Result<()> {
    publish(&root.join("submitted-returns"), &row.record.id, row)
}

pub(crate) fn unique_id() -> String {
    static SEQUENCE: AtomicU64 = AtomicU64::new(0);
    format!(
        "{}-{}-{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos(),
        std::process::id(),
        SEQUENCE.fetch_add(1, Ordering::Relaxed)
    )
}

pub fn record_submission(
    root: &Path,
    path: &Path,
    xml: &str,
    form_code: &str,
    tin: &str,
) -> io::Result<()> {
    let record = metadata(
        path,
        xml,
        form_code,
        tin,
        unique_id(),
        milliseconds(SystemTime::now()),
    )?;
    persist(
        root,
        &StoredReturn {
            record,
            snapshot: None,
        },
    )
}

pub(crate) fn stage_filing_snapshot(
    root: &Path,
    id: &str,
    snapshot: &FilingSnapshot,
) -> io::Result<()> {
    snapshot.validate()?;
    publish(&root.join("pending-filing-capture"), id, snapshot)
}

pub(crate) fn clear_staged_snapshot(root: &Path, id: &str) {
    let _ = fs::remove_file(
        root.join("pending-filing-capture")
            .join(format!("{id}.json")),
    );
}

pub(crate) fn record_submission_at(
    root: &Path,
    path: &Path,
    xml: &str,
    form_code: &str,
    tin: &str,
    submitted_at: u64,
    details: Option<SubmissionHistoryDetails>,
    id: &str,
    snapshot: Option<FilingSnapshot>,
) -> io::Result<()> {
    let mut record = metadata(path, xml, form_code, tin, id.into(), submitted_at)?;
    if let Some(details) = details {
        record.return_period = details.return_period;
        record.taxpayer_name = details.taxpayer_name;
        record.amount_due = details.amount_due;
        record.amended = details.amended;
    }
    let row = StoredReturn { record, snapshot };
    // Only a successful transport can call this function. A confirmed journal
    // lets a subsequent history read retry publication without another upload.
    let confirmed = root.join("confirmed-filing-capture");
    let recovery_saved = publish(&confirmed, id, &row).is_ok();
    let result = persist(root, &row);
    if recovery_saved && result.is_ok() {
        let _ = fs::remove_file(confirmed.join(format!("{id}.json")));
    }
    result
}

fn read_rows(dir: &Path) -> io::Result<Vec<StoredReturn>> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error),
    };
    let mut rows = Vec::new();
    for entry in entries {
        let path = entry?.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            match fs::read(path) {
                Ok(bytes) => rows.push(serde_json::from_slice(&bytes)?),
                Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
                Err(error) => return Err(error),
            }
        }
    }
    Ok(rows)
}

fn load_stored_history(root: &Path) -> io::Result<Vec<StoredReturn>> {
    let confirmed = root.join("confirmed-filing-capture");
    for row in read_rows(&confirmed)? {
        if persist(root, &row).is_ok() {
            let _ = fs::remove_file(confirmed.join(format!("{}.json", row.record.id)));
        }
    }
    read_rows(&root.join("submitted-returns"))
}

pub(crate) fn load_recorded_history(root: &Path) -> io::Result<Vec<SubmittedReturn>> {
    Ok(load_stored_history(root)?
        .into_iter()
        .map(|row| row.record)
        .collect())
}

fn load_all_rows(root: &Path) -> io::Result<Vec<StoredReturn>> {
    fs::create_dir_all(root.join("submitted-returns"))?;
    let mut rows = load_stored_history(root)?;
    let saved = root.join("savefile");
    if saved.is_dir() {
        for entry in fs::read_dir(saved)? {
            let entry = entry?;
            if !entry.file_type()?.is_file() {
                continue;
            }
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) != Some("xml")
                || rows
                    .iter()
                    .any(|row| row.record.save_path == path.to_string_lossy())
            {
                continue;
            }
            let xml = fs::read_to_string(&path)?;
            let name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or_default();
            let mut parts = name.split('-');
            let tin = parts.next().unwrap_or_default();
            let Some(form_code) = parts.next() else {
                continue;
            };
            let id = format!(
                "legacy-{:x}",
                Sha256::digest(path.to_string_lossy().as_bytes())
            );
            let time = milliseconds(entry.metadata()?.modified()?);
            if let Ok(row) = metadata(&path, &xml, form_code, tin, id, time) {
                let row = StoredReturn {
                    record: row,
                    snapshot: None,
                };
                persist(root, &row)?;
                rows.push(row);
            }
        }
    }
    rows.sort_by(|a, b| {
        b.record
            .submitted_at
            .cmp(&a.record.submitted_at)
            .then_with(|| b.record.id.cmp(&a.record.id))
    });
    Ok(rows)
}

pub fn load_history(root: &Path) -> io::Result<Vec<SubmittedReturn>> {
    Ok(load_all_rows(root)?
        .into_iter()
        .map(|row| row.record)
        .collect())
}

fn split_tin(value: &str) -> Option<(&str, String)> {
    if !matches!(value.len(), 13 | 14) || !value.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let (tin, branch) = value.split_at(9);
    Some((tin, format!("{branch:0>5}")))
}

fn overlaps(row: &StoredReturn, from: &str, to: &str) -> bool {
    if let Some((start, end)) = row.snapshot.as_ref().and_then(|snapshot| {
        Some((
            snapshot.period_start.as_deref()?,
            snapshot.period_end.as_deref()?,
        ))
    }) {
        return start <= to && end >= from;
    }
    let raw_period = &row.record.return_period;
    if valid_date(raw_period) {
        return raw_period.as_str() >= from && raw_period.as_str() <= to;
    }
    // Legacy periods lack reliable boundaries, especially for fiscal returns.
    // Conservatively include the corresponding filing year and adjacent year
    // so the resolver can verify the complete lineage.
    raw_period
        .get(..4)
        .and_then(|year| year.parse::<i32>().ok())
        .is_some_and(|year| {
            let first_year = from[..4].parse::<i32>().unwrap_or_default();
            let last_year = to[..4].parse::<i32>().unwrap_or_default();
            year >= first_year - 1 && year <= last_year + 1
        })
}

pub fn scoped_history(
    root: &Path,
    query: &FilingHistoryQuery,
) -> io::Result<Vec<FilingHistoryEvent>> {
    if query.tin.len() != 9
        || !query.tin.bytes().all(|byte| byte.is_ascii_digit())
        || !matches!(query.branch.len(), 4 | 5)
        || !query.branch.bytes().all(|byte| byte.is_ascii_digit())
        || query.form_codes.is_empty()
        || query.form_codes.len() > 100
        || query.form_codes.iter().any(|code| {
            code.is_empty()
                || code.len() > 20
                || !code.bytes().all(|byte| byte.is_ascii_alphanumeric())
        })
        || !valid_date(&query.from)
        || !valid_date(&query.to)
        || query.from > query.to
        || query.field_ids.len() > 512
        || query.field_ids.iter().any(|key| !valid_key(key))
    {
        return Err(io::Error::other("Invalid filing history query."));
    }
    let branch = format!("{:0>5}", query.branch);
    Ok(load_all_rows(root)?
        .into_iter()
        .filter_map(|mut row| {
            let (taxpayer, row_branch) = split_tin(&row.record.tin)?;
            if taxpayer != query.tin
                || row_branch != branch
                || !query.form_codes.contains(&row.record.form_code)
                || !overlaps(&row, &query.from, &query.to)
            {
                return None;
            }
            if let Some(snapshot) = row.snapshot.as_mut() {
                snapshot.fields.retain(|id, _| query.field_ids.contains(id));
            }
            let source = if row.record.id.starts_with("legacy-") {
                "legacy"
            } else {
                "upload"
            };
            Some(FilingHistoryEvent {
                tin: taxpayer.to_owned(),
                branch: row_branch,
                id: row.record.id,
                submitted_at: row.record.submitted_at,
                form_code: row.record.form_code,
                return_period: row.record.return_period,
                amended: row.record.amended,
                source,
                snapshot: row.snapshot,
            })
        })
        .collect())
}

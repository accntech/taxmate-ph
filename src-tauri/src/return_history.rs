use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub has_creditable_withholding: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sawt_rows: Option<Vec<SawtReturnRow>>,
    pub identity: HashMap<String, String>,
    pub fields: HashMap<String, String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
pub struct SawtReturnRow {
    key: String,
    values: HashMap<String, String>,
}

impl FilingSnapshot {
    pub(crate) fn validate(&self) -> io::Result<()> {
        let periods_valid = match (&self.period_start, &self.period_end) {
            (Some(from), Some(to)) => is_valid_iso_date(from) && is_valid_iso_date(to) && from <= to,
            (None, None) => true,
            _ => false,
        };
        if self.version != 1
            || !periods_valid
            || self.identity.len() > 48
            || self.fields.len() > 512
            || self.sawt_rows.as_ref().is_some_and(|rows| {
                // A legacy VAT return can have two schedules of 999 rows each.
                rows.len() > 1998 || rows.iter().any(|row| {
                    !valid_key(&row.key) || row.values.iter().any(|(key, value)| {
                        !matches!(key.as_str(), "registered_name" | "income_payment" | "actual_amt_wthld")
                            || value.len() > 4096
                    })
                })
            })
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

// Store the full snapshot alongside the public submission metadata.
#[derive(Clone, Debug, Deserialize, Serialize)]
struct StoredReturn {
    #[serde(flatten)]
    record: SubmittedReturn,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    snapshot: Option<FilingSnapshot>,
}

pub(crate) fn create_filing_tables(db: &rusqlite::Connection) -> Result<(), String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS filing_history (
           id TEXT NOT NULL, digest BLOB NOT NULL, body TEXT NOT NULL, PRIMARY KEY(id,digest));
         CREATE INDEX IF NOT EXISTS filing_history_scope
           ON filing_history (json_extract(body,'$.tin'), json_extract(body,'$.formCode'));
         CREATE INDEX IF NOT EXISTS filing_history_latest
           ON filing_history (id, json_extract(body,'$.submittedAt') DESC);
         CREATE TABLE IF NOT EXISTS filing_artifacts (
           source TEXT NOT NULL, digest BLOB NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(source,digest));
         CREATE TABLE IF NOT EXISTS filing_attempts (
           id TEXT NOT NULL, state TEXT NOT NULL, identity TEXT NOT NULL, family TEXT NOT NULL,
           version INTEGER NOT NULL, PRIMARY KEY(id,state,identity,family,version));
         CREATE INDEX IF NOT EXISTS filing_attempts_identity_state ON filing_attempts(identity,state);
         CREATE TABLE IF NOT EXISTS filing_attempt_inputs (
           attempt_id TEXT NOT NULL, identity TEXT NOT NULL, digest BLOB NOT NULL, body TEXT NOT NULL,
           PRIMARY KEY(attempt_id,digest));
         CREATE INDEX IF NOT EXISTS filing_attempt_inputs_identity_digest ON filing_attempt_inputs(identity,digest);
         CREATE TABLE IF NOT EXISTS filing_import (id INTEGER PRIMARY KEY CHECK(id=1));",
    ).map_err(|error| error.to_string())
}

fn store_sqlite_row(db: &rusqlite::Connection, row: &StoredReturn) -> Result<(), String> {
    let body = serde_json::to_string(row).map_err(|error| error.to_string())?;
    let digest = Sha256::digest(body.as_bytes());
    db.execute("INSERT OR IGNORE INTO filing_history VALUES (?1, ?2, ?3)",
        rusqlite::params![row.record.id, &digest[..], body])
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn store_artifact(db: &rusqlite::Connection, source: &str, bytes: &[u8]) -> Result<(), String> {
    let digest = Sha256::digest(bytes);
    db.execute("INSERT OR IGNORE INTO filing_artifacts VALUES (?1, ?2, ?3)",
        rusqlite::params![source, &digest[..], bytes])
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub(crate) fn record_native_filing(
    db: &rusqlite::Connection,
    request: &crate::submission::SubmissionRequest,
    id: &str,
    time: u64,
    xml: &str,
    outgoing: &[u8],
    sent_filename: &str,
) -> Result<(), String> {
    let mut record = metadata(Path::new(&request.return_filename), xml, &request.form_code, &request.tin, id.into(), time)
        .map_err(|error| error.to_string())?;
    if let Some(details) = &request.history {
        record.return_period.clone_from(&details.return_period);
        record.taxpayer_name.clone_from(&details.taxpayer_name);
        record.amount_due.clone_from(&details.amount_due);
        record.amended = details.amended;
    }
    store_sqlite_row(db, &StoredReturn { record, snapshot: request.filing_snapshot.clone() })?;
    store_artifact(db, &format!("native/{id}/{}", request.return_filename), xml.as_bytes())?;
    store_artifact(db, &format!("transport/{id}/{sent_filename}"), outgoing)?;
    Ok(())
}

fn history_db(root: &Path, sqlite_only: bool) -> io::Result<crate::app_data::AppConnection> {
    if !sqlite_only {
        migrate_file_history(root).map_err(io::Error::other)?;
    }
    let db = crate::app_data::connect(root).map_err(io::Error::other)?;
    if sqlite_only {
        create_filing_tables(&db).map_err(io::Error::other)?;
    }
    Ok(db)
}

fn sqlite_rows(root: &Path, sqlite_only: bool) -> io::Result<Vec<StoredReturn>> {
    let db = history_db(root, sqlite_only)?;
    let mut stmt = db.prepare("SELECT body FROM filing_history ORDER BY json_extract(body,'$.submittedAt') DESC, id DESC, rowid")
        .map_err(io::Error::other)?;
    let rows = stmt.query_map([], |row| row.get::<_, String>(0)).map_err(io::Error::other)?;
    let mut records = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for row in rows {
        let row: StoredReturn = serde_json::from_str(&row.map_err(io::Error::other)?)?;
        if seen.insert(row.record.id.clone()) {
            records.push(row);
        }
    }
    Ok(records)
}

fn taxpayer_rows(
    root: &Path,
    tin: &str,
    branch: &str,
    scope: Option<&FilingHistoryQuery>,
    sqlite_only: bool,
) -> io::Result<Vec<StoredReturn>> {
    let db = history_db(root, sqlite_only)?;
    let canonical = format!("{tin}{branch}");
    let legacy = format!("{tin}{}", branch.strip_prefix('0').unwrap_or(branch));
    let form_codes = scope.map(|query| serde_json::to_string(&query.form_codes)).transpose()?;
    let mut params = vec![canonical.as_str(), legacy.as_str()];
    let mut sql = String::from(
        "SELECT candidate.body FROM filing_history AS candidate
         WHERE json_extract(candidate.body,'$.tin') IN (?1, ?2)",
    );
    if let (Some(query), Some(form_codes)) = (scope, form_codes.as_deref()) {
        sql.push_str(
            " AND json_extract(candidate.body,'$.formCode') IN (SELECT value FROM json_each(?3))
              AND (json_type(candidate.body,'$.snapshot.periodStart') IS NOT 'text'
                   OR json_type(candidate.body,'$.snapshot.periodEnd') IS NOT 'text'
                   OR (json_extract(candidate.body,'$.snapshot.periodEnd') >= ?4
                       AND json_extract(candidate.body,'$.snapshot.periodStart') <= ?5))",
        );
        params.extend([form_codes, query.from.as_str(), query.to.as_str()]);
    }
    // A newer version can belong to a different taxpayer, form or period.
    // Compare against all versions of each candidate, preserving the first
    // inserted row when two versions have the same submission timestamp.
    sql.push_str(
        " AND candidate.rowid = (
              SELECT version.rowid FROM filing_history AS version WHERE version.id = candidate.id
              ORDER BY json_extract(version.body,'$.submittedAt') DESC, version.rowid LIMIT 1)
          ORDER BY json_extract(candidate.body,'$.submittedAt') DESC, candidate.id DESC, candidate.rowid",
    );
    let mut stmt = db.prepare(&sql).map_err(io::Error::other)?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(params), |row| row.get::<_, String>(0))
        .map_err(io::Error::other)?;
    rows.map(|row| serde_json::from_str(&row.map_err(io::Error::other)?).map_err(io::Error::other))
        .collect()
}

#[derive(Serialize)]
pub(crate) struct FiledXml {
    filename: String,
    xml: String,
}

#[tauri::command]
pub(crate) async fn read_filed_return_xml(app: tauri::AppHandle, id: String) -> Result<FiledXml, String> {
    let root = app.path().app_data_dir().map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || filed_xml(&root, &id))
        .await.map_err(|error| error.to_string())?
}

fn filed_xml(root: &Path, id: &str) -> Result<FiledXml, String> {
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-') {
        return Err("Invalid filing identifier.".into());
    }
    migrate_file_history(root)?;
    let db = crate::app_data::connect(root)?;
    let kind = if id.starts_with("legacy-") { "legacy" } else { "native" };
    let prefix = format!("{kind}/{id}/");
    // ASCII '0' immediately follows '/'. This half-open range selects exactly
    // the filing prefix and allows SQLite to seek on the source primary key.
    let end = format!("{kind}/{id}0");
    let mut artifacts = db.prepare(
        "SELECT source, bytes FROM filing_artifacts WHERE source >= ?1 AND source < ?2 LIMIT 2",
    ).map_err(|error| error.to_string())?;
    let mut rows = artifacts.query([&prefix, &end]).map_err(|error| error.to_string())?;
    let (source, bytes) = rows.next().map_err(|error| error.to_string())?
        .map(|row| -> rusqlite::Result<(String, Vec<u8>)> { Ok((row.get(0)?, row.get(1)?)) })
        .transpose().map_err(|error| error.to_string())?
        .ok_or("The exact XML for this filing is unavailable.")?;
    if rows.next().map_err(|error| error.to_string())?.is_some() {
        return Err("The exact XML for this filing is ambiguous.".into());
    }
    Ok(FiledXml {
        filename: source.strip_prefix(&prefix).unwrap().to_owned(),
        xml: String::from_utf8(bytes).map_err(|_| "The original XML is not UTF-8.")?,
    })
}

#[cfg(test)]
#[path = "return-history-tests.rs"]
pub(crate) mod tests;

pub(crate) fn migrate_file_history(root: &Path) -> Result<(), String> {
    let mut db = crate::app_data::connect(root)?;
    migrate_file_history_on(root, &mut db)
}

pub(crate) fn migrate_file_history_on(root: &Path, db: &mut rusqlite::Connection) -> Result<(), String> {
    create_filing_tables(db)?;
    let imported = "SELECT EXISTS(SELECT 1 FROM filing_import)";
    if db.query_row(imported, [], |row| row.get::<_, bool>(0))
        .map_err(|error| error.to_string())?
    {
        return Ok(());
    }
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    if tx.query_row(imported, [], |row| row.get::<_, bool>(0))
        .map_err(|error| error.to_string())?
    {
        return Ok(());
    }
    for directory in ["submitted-returns", "pending-filing-capture", "confirmed-filing-capture", "savefile", "IAF_RDO_Copy"] {
        let entries = match fs::read_dir(root.join(directory)) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error.to_string()),
        };
        for entry in entries {
            let entry = entry.map_err(|error| error.to_string())?;
            let path = entry.path();
            let expected_extension = if matches!(directory, "savefile" | "IAF_RDO_Copy") { "xml" } else { "json" };
            if !entry.file_type().map_err(|error| error.to_string())?.is_file()
                || path.extension().and_then(|value| value.to_str()) != Some(expected_extension)
            {
                continue;
            }
            let name = entry.file_name();
            let name = name.to_str().ok_or("A legacy filing artifact has an unsupported filename.")?;
            let bytes = fs::read(&path).map_err(|error| error.to_string())?;
            let digest = Sha256::digest(&bytes);
            tx.execute("INSERT OR IGNORE INTO filing_artifacts VALUES (?1, ?2, ?3)",
                rusqlite::params![format!("{directory}/{name}"), &digest[..], bytes])
                .map_err(|error| error.to_string())?;
            if matches!(directory, "submitted-returns" | "confirmed-filing-capture") {
                if let Ok(row) = serde_json::from_slice::<StoredReturn>(&bytes) {
                    store_sqlite_row(&tx, &row)?;
                }
            } else if directory == "savefile" {
                if let (Some((tin, form)), Ok(xml)) = (
                    name.split('-').next().zip(name.split('-').nth(1)),
                    std::str::from_utf8(&bytes),
                ) {
                    let id = format!(
                        "legacy-{}",
                        hex::encode(Sha256::digest(path.to_string_lossy().as_bytes()))
                    );
                    let submitted = entry.metadata().and_then(|metadata| metadata.modified())
                        .map(milliseconds).map_err(|error| error.to_string())?;
                    let covered: bool = tx.query_row(
                        "SELECT EXISTS(SELECT 1 FROM filing_history WHERE json_extract(body,'$.savePath')=?1)",
                        [path.to_string_lossy().as_ref()], |row| row.get(0))
                        .map_err(|error| error.to_string())?;
                    if !covered {
                        if let Ok(record) = metadata(&path, xml, form, tin, id, submitted) {
                            store_artifact(&tx, &format!("legacy/{}/{}", record.id, name), &bytes)?;
                            store_sqlite_row(&tx, &StoredReturn { record, snapshot: None })?;
                        }
                    }
                }
            }
        }
    }
    tx.execute("INSERT INTO filing_import VALUES (1)", []).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())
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

pub(crate) fn is_valid_iso_date(date: &str) -> bool {
    date.len() == 10
        && date >= "0001-01-01"
        && chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
            .is_ok_and(|parsed| parsed.format("%Y-%m-%d").to_string() == date)
}

#[tauri::command]
pub async fn query_filing_history(
    app: tauri::AppHandle,
    query: FilingHistoryQuery,
    sqlite_only: Option<bool>,
) -> Result<Vec<FilingHistoryEvent>, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        scoped_history(&root, &query, sqlite_only.unwrap_or_default())
            .map_err(|_| "Filing history could not be read.".into())
    })
    .await
    .map_err(|_| String::from("Filing history could not be read."))?
}

#[tauri::command]
pub async fn list_submitted_returns(
    app: tauri::AppHandle,
    tin: Option<String>,
    sqlite_only: Option<bool>,
) -> Result<Vec<ListedSubmittedReturn>, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        listed_returns(&root, tin.as_deref(), sqlite_only.unwrap_or_default())
    })
    .await
    .map_err(|error| error.to_string())?
}

fn listed_returns(root: &Path, tin: Option<&str>, sqlite_only: bool) -> Result<Vec<ListedSubmittedReturn>, String> {
    let rows = match tin {
        Some(tin) => {
            let (taxpayer, branch) = split_tin(tin).ok_or("Invalid filing history taxpayer.")?;
            taxpayer_rows(root, taxpayer, &branch, None, sqlite_only)
        }
        None => sqlite_rows(root, sqlite_only),
    }.map_err(|error| error.to_string())?;
    Ok(rows.into_iter().map(|row| {
        let snapshot = row.snapshot;
        ListedSubmittedReturn {
            record: row.record,
            has_creditable_withholding: snapshot.as_ref().and_then(|snapshot| snapshot.has_creditable_withholding),
            period_end: snapshot.as_ref().and_then(|snapshot| snapshot.period_end.clone()),
            sawt_rows: if sqlite_only { snapshot.and_then(|snapshot| snapshot.sawt_rows) } else { None },
        }
    }).collect())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedSubmittedReturn {
    #[serde(flatten)]
    record: SubmittedReturn,
    #[serde(skip_serializing_if = "Option::is_none")]
    period_end: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    has_creditable_withholding: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sawt_rows: Option<Vec<SawtReturnRow>>,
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

pub(crate) fn load_recorded_history(root: &Path) -> io::Result<Vec<SubmittedReturn>> {
    let rows = sqlite_rows(root, false)?;
    let db = crate::app_data::connect(root).map_err(io::Error::other)?;
    let mut artifacts = db
        .prepare(
            "SELECT bytes FROM filing_artifacts
             WHERE source GLOB 'submitted-returns/*.json'
                OR source GLOB 'confirmed-filing-capture/*.json'",
        )
        .map_err(io::Error::other)?;
    let copies = artifacts
        .query_map([], |row| row.get::<_, Vec<u8>>(0))
        .map_err(io::Error::other)?;
    for copy in copies {
        // A corrupt original may contain another matching event. Keep it for
        // recovery without treating the remaining rows as complete evidence.
        serde_json::from_slice::<StoredReturn>(&copy.map_err(io::Error::other)?)?;
    }
    let conflicting = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM filing_history GROUP BY id HAVING COUNT(*) > 1)",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(io::Error::other)?;
    if conflicting {
        return Err(io::Error::other("Recorded filing history contains conflicting records."));
    }
    Ok(rows.into_iter().map(|row| row.record).collect())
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
    if is_valid_iso_date(raw_period) {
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
    sqlite_only: bool,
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
        || !is_valid_iso_date(&query.from)
        || !is_valid_iso_date(&query.to)
        || query.from > query.to
        || query.field_ids.len() > 512
        || query.field_ids.iter().any(|key| !valid_key(key))
    {
        return Err(io::Error::other("Invalid filing history query."));
    }
    let branch = format!("{:0>5}", query.branch);
    Ok(taxpayer_rows(root, &query.tin, &branch, Some(query), sqlite_only)?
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
                snapshot.sawt_rows = None;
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

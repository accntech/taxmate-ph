use std::{
    fs,
    io,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use aes::{
    cipher::{BlockCipherDecrypt, BlockCipherEncrypt, KeyInit},
    Aes256,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use pbkdf2::pbkdf2_hmac;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use tauri::{Manager, Url};

use crate::submission_passwords::{self, SubmissionPasswords};

#[path = "submission-dispatcher.rs"]
mod dispatcher;

#[path = "submission-transport.rs"]
mod transport;
#[path = "submission-restoration.rs"]
pub(crate) mod restoration;

const SUBMISSION_LOG_TAIL_BYTES: u64 = 128 * 1024;

#[derive(Clone, Debug, Serialize)]
pub struct SubmissionLog {
    pub path: String,
    pub content: String,
    pub truncated: bool,
}

#[tauri::command]
pub async fn read_submission_log(app: tauri::AppHandle) -> Result<SubmissionLog, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || read_submission_log_at(&root))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn clear_submission_log(app: tauri::AppHandle) -> Result<(), String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || clear_submission_log_at(&root))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

fn submission_log_path(root: &Path) -> PathBuf {
    root.join("logfile").join("submission.log")
}

pub(crate) fn migrate_log(root: &Path) -> io::Result<()> {
    let mut db = crate::app_data::connect(root).map_err(io::Error::other)?;
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(io::Error::other)?;
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS submission_log (
            id INTEGER PRIMARY KEY CHECK(id=1), content BLOB NOT NULL, truncated INTEGER NOT NULL DEFAULT 0
        );",
    ).map_err(io::Error::other)?;
    let has_retention: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('submission_log') WHERE name='truncated')",
        [], |row| row.get(0),
    ).map_err(io::Error::other)?;
    if !has_retention {
        tx.execute("ALTER TABLE submission_log ADD COLUMN truncated INTEGER NOT NULL DEFAULT 0", [])
            .map_err(io::Error::other)?;
    }
    let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM submission_log)", [], |row| row.get(0)).map_err(io::Error::other)?;
    if !has_retention || !exists {
        let (truncated, bytes) = if exists {
            tx.query_row(
                "SELECT length(content) > ?1, COALESCE(substr(content, -(?1 + 1)), x'') FROM submission_log WHERE id=1",
                [SUBMISSION_LOG_TAIL_BYTES], |row| Ok((row.get(0)?, row.get(1)?)),
            ).map_err(io::Error::other)?
        } else {
            read_legacy_submission_log(root)?
        };
        tx.execute(
            "INSERT INTO submission_log (id, content, truncated) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET content=excluded.content, truncated=excluded.truncated",
            rusqlite::params![redact_legacy_diagnostics(&bytes, truncated), truncated],
        ).map_err(io::Error::other)?;
    }
    tx.commit().map_err(io::Error::other)
}

fn read_legacy_submission_log(root: &Path) -> io::Result<(bool, Vec<u8>)> {
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NONBLOCK);
    }
    let mut file = match options.open(submission_log_path(root)) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok((false, Vec::new())),
        Err(error) => return Err(error),
    };
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "Expected a regular submission log file."));
    }
    let read_limit = SUBMISSION_LOG_TAIL_BYTES + 1;
    let offset = metadata.len().saturating_sub(read_limit);
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = Vec::new();
    file.take(read_limit).read_to_end(&mut bytes)?;
    Ok((metadata.len() > SUBMISSION_LOG_TAIL_BYTES || bytes.len() as u64 == read_limit, bytes))
}

fn redact_legacy_diagnostics(bytes: &[u8], truncated: bool) -> Vec<u8> {
    // Include one byte before the retained tail so a partial record cannot hide
    // the event name while leaving its sensitive data behind.
    let bytes = if truncated {
        bytes.iter().position(|byte| *byte == b'\n')
            .map_or(&[][..], |newline| &bytes[newline + 1..])
    } else {
        bytes
    };
    let mut sanitized = Vec::with_capacity(bytes.len());
    for line in bytes.split_inclusive(|byte| *byte == b'\n') {
        let event = std::str::from_utf8(line)
            .ok().and_then(|line| line.split_once(' '));
        if let Some((timestamp, event)) = event {
            let event = event.trim_end_matches(['\r', '\n']);
            if let Some(url) = event.strip_prefix("dispatcher_fetch url=") {
                sanitized.extend_from_slice(timestamp.as_bytes());
                sanitized.extend_from_slice(b" dispatcher_fetch url=");
                sanitized.extend_from_slice(dispatcher_url_without_query(url).as_bytes());
                if line.ends_with(b"\n") {
                    sanitized.push(b'\n');
                }
                continue;
            }
            if let Some(stage) = ["dispatcher_fetch_error", "native_sftp_start", "native_sftp_error"]
                .into_iter().find(|stage| event.strip_prefix(stage).is_some_and(|rest| rest.starts_with(' ')))
            {
                sanitized.extend_from_slice(timestamp.as_bytes());
                sanitized.push(b' ');
                sanitized.extend_from_slice(stage.as_bytes());
                if line.ends_with(b"\n") {
                    sanitized.push(b'\n');
                }
                continue;
            }
        }
        sanitized.extend_from_slice(line);
    }
    sanitized
}

pub fn clear_submission_log_at(root: &Path) -> io::Result<()> {
    migrate_log(root)?;
    let db = crate::app_data::connect(root).map_err(io::Error::other)?;
    db.execute("UPDATE submission_log SET content=x'', truncated=0 WHERE id=1", [])
        .map_err(io::Error::other)?;
    Ok(())
}

pub fn read_submission_log_at(root: &Path) -> io::Result<SubmissionLog> {
    migrate_log(root)?;
    let db = crate::app_data::connect(root).map_err(io::Error::other)?;
    let (truncated, bytes): (bool, Vec<u8>) = db.query_row(
        "SELECT truncated OR length(content) > ?1, COALESCE(substr(content, -?1), x'') FROM submission_log WHERE id=1",
        [SUBMISSION_LOG_TAIL_BYTES], |row| Ok((row.get(0)?, row.get(1)?)),
    ).map_err(io::Error::other)?;
    let start = if truncated {
        bytes.iter().position(|byte| byte & 0xc0 != 0x80).unwrap_or(bytes.len())
    } else { 0 };
    let tail = &bytes[start..];
    let end = match std::str::from_utf8(tail) {
        Err(error) if error.error_len().is_none() => error.valid_up_to(),
        _ => tail.len(),
    };
    Ok(SubmissionLog {
        path: "SQLite submission log".into(),
        content: String::from_utf8_lossy(&tail[..end]).into_owned(),
        truncated,
    })
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SubmissionMode {
    DryRun,
    LegacySftp,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionRequest {
    #[serde(default)]
    pub working_copy_id: Option<String>,
    #[serde(default)]
    pub working_copy_updated_at: Option<u64>,
    pub xml: String,
    #[serde(default)]
    pub rdo_xml: Option<String>,
    #[serde(default)]
    pub rdo_filename: Option<String>,
    pub history: Option<crate::return_history::SubmissionHistoryDetails>,
    pub filing_snapshot: Option<crate::return_history::FilingSnapshot>,
    pub return_filename: String,
    pub form_code: String,
    pub tin: String,
    pub email: String,
    pub mode: SubmissionMode,
    pub dispatcher: Option<DispatcherSettings>,
    pub dispatcher_config: Option<BirDispatcherConfig>,
    pub fetch_dispatcher: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BirDispatcherConfig {
    pub primary_address: String,
    pub backup_address: String,
    pub client_version: String,
}

impl Default for BirDispatcherConfig {
    fn default() -> Self {
        Self {
            primary_address: "http://birgovph.com/".into(),
            backup_address: "http://ws1.birgovph.com/".into(),
            client_version: "7.9.6.0".into(),
        }
    }
}

impl BirDispatcherConfig {
    fn urls(&self, tin: &str, form_code: &str) -> Result<(Url, Option<Url>), SubmissionError> {
        let version = self.client_version.trim();
        if !version
            .split('.')
            .all(|part| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit()))
        {
            return Err(SubmissionError::new(
                "Enter a client version such as 7.9.6.0.",
            ));
        }
        let primary_url = build_dispatcher_url(&self.primary_address, tin, form_code, version)?;
        let backup_address = self.backup_address.trim();
        let backup_url = if backup_address.is_empty() {
            None
        } else {
            Some(build_dispatcher_url(
                backup_address,
                tin,
                form_code,
                version,
            )?)
        };
        Ok((primary_url, backup_url))
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct DispatcherSettings {
    pub mode: String,
    #[serde(alias = "server")]
    pub server: String,
    #[serde(rename = "sslPort", alias = "SSLPort")]
    pub ssl_port: String,
    pub port: String,
    #[serde(alias = "username")]
    pub username: String,
    #[serde(alias = "password")]
    pub password: String,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SubmissionStatus {
    Drafted,
    Submitted,
    Failed,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionReceipt {
    pub status: SubmissionStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub submitted_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub working_copy_committed: Option<bool>,
    pub final_flag: String,
    pub save_path: String,
    pub send_path: String,
    pub dispatcher_url: Option<String>,
    pub exit_code: Option<i32>,
    pub log_path: Option<String>,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SftpUploadPlan {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub local_path: PathBuf,
    pub(crate) contents: Option<Vec<u8>>,
    pub remote_path: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionError {
    pub message: String,
    pub log_path: Option<String>,
}

impl From<io::Error> for SubmissionError {
    fn from(error: io::Error) -> Self {
        Self {
            message: error.to_string(),
            log_path: None,
        }
    }
}

#[tauri::command]
pub async fn submit_return(
    app: tauri::AppHandle,
    request: SubmissionRequest,
) -> Result<SubmissionReceipt, SubmissionError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| SubmissionError::new(format!("Could not resolve app data: {error}")))?;

    tauri::async_runtime::spawn_blocking(move || run_submission(&root, request))
        .await
        .map_err(|error| SubmissionError::new(format!("Submission task failed: {error}")))?
}

pub fn run_submission(
    root: &Path,
    request: SubmissionRequest,
) -> Result<SubmissionReceipt, SubmissionError> {
    run_submission_with(
        root,
        request,
        || submission_passwords::load_for_submission(root),
        transport::upload,
    )
}

/// Run the submission engine with caller-supplied passwords for isolated integration testing.
/// The desktop command uses `run_submission` and loads passwords from the credential store.
#[doc(hidden)]
pub fn run_submission_with_passwords(
    root: &Path,
    request: SubmissionRequest,
    dispatcher_secret_password: &str,
    return_copy_password: &str,
) -> Result<SubmissionReceipt, SubmissionError> {
    run_submission_with(
        root,
        request,
        || {
            Ok(SubmissionPasswords {
                dispatcher_secret_password: Some(dispatcher_secret_password.into()),
                return_copy_password: Some(return_copy_password.into()),
            })
        },
        transport::upload,
    )
}

fn run_submission_with(
    root: &Path,
    request: SubmissionRequest,
    load_passwords: impl FnOnce() -> Result<SubmissionPasswords, String>,
    upload: impl FnOnce(&SftpUploadPlan) -> Result<(), SubmissionError>,
) -> Result<SubmissionReceipt, SubmissionError> {
    validate_request(&request)?;
    let _lease = crate::app_data::lease(root, false).map_err(SubmissionError::new)?;
    let save_name = &request.return_filename;
    email_file_name(save_name, &request.email)?;
    let rdo_filename = request.rdo_filename.as_deref().unwrap_or(save_name);
    let plain_send_name = email_file_name(rdo_filename, &request.email)?;
    if request.mode == SubmissionMode::DryRun {
        let logger = SubmissionLogger::new(root)?;
        logger.log("submission_start mode=DryRun");
        logger.log("prepared_without_xml");
        logger.log("dry_run_complete");
        return Ok(SubmissionReceipt {
            status: SubmissionStatus::Drafted, submitted_at: None, history_id: None,
            working_copy_committed: None, final_flag: "2".into(), save_path: save_name.clone(),
            send_path: plain_send_name, dispatcher_url: None, exit_code: None,
            log_path: Some(logger.path_string()), message: "Preparation completed without upload.".into(),
        });
    }

    crate::return_history::migrate_file_history(root).map_err(SubmissionError::new)?;
    {
        let db = crate::app_data::open_database(root).map_err(SubmissionError::new)?;
        restoration::check(&db, &request)?;
    }
    let (dispatcher_password, return_password) = load_passwords()
        .and_then(SubmissionPasswords::into_required).map_err(SubmissionError::new)?;
    if let Some(snapshot) = &request.filing_snapshot {
        snapshot.validate()?;
    }
    let logger = SubmissionLogger::new(root)?;
    logger.log(format!("submission_start mode=LegacySftp form={}", request.form_code));
    let defaults = BirDispatcherConfig::default();
    let config = if request.fetch_dispatcher {
        request.dispatcher_config.as_ref().unwrap_or(&defaults)
    } else { &defaults };
    let (primary, backup) = config.urls(&request.tin, &request.form_code)?;
    let (dispatcher, dispatcher_url) = resolve_dispatcher(
        &request, primary.as_str(), backup.as_ref().map(Url::as_str), &logger,
    )?;
    // A title number can itself end in V1. Use the return amendment state for Form 1706.
    let versioned = request.rdo_filename.is_some()
        && (request.form_code != "1706" || request.history.as_ref().is_some_and(|details| details.amended));
    let stem = rdo_filename.strip_suffix("V1.xml").filter(|_| versioned);
    let family = stem.unwrap_or(rdo_filename);
    let attempt_id = crate::return_history::unique_id();
    let version = restoration::reserve(root, &request, &attempt_id, family, stem.is_some())?;
    let prepared = (|| -> Result<(SftpUploadPlan, Vec<u8>, String), SubmissionError> {
        let send_name = match stem {
            Some(stem) => email_file_name(&format!("{stem}V{version}.xml"), &request.email)?,
            None => plain_send_name,
        };
        let local_path = PathBuf::from(&send_name);
        let rdo = request.rdo_xml.as_deref().ok_or_else(|| SubmissionError::new("A compatible RDO payload is required."))?;
        let rdo = if request.rdo_filename.is_some() {
            std::borrow::Cow::Borrowed(rdo)
        } else {
            std::borrow::Cow::Owned(update_final_flag(rdo, "2"))
        };
        let bytes = encrypt_return_bytes(rdo.as_bytes(), &return_password)?;
        logger.log("native_encrypt_complete");
        let mut plan = build_sftp_upload_plan(&dispatcher, &request.form_code, local_path, &dispatcher_password)?;
        plan.contents = Some(bytes.clone());
        Ok((plan, bytes, send_name))
    })();
    let (plan, outgoing, send_name) = match prepared {
        Ok(prepared) => prepared,
        Err(error) => {
            let db = crate::app_data::open_database(root).map_err(SubmissionError::new)?;
            restoration::outcome(&db, &attempt_id, "failed_before_send")
                .map_err(|error| SubmissionError::new(error.to_string()))?;
            return Err(error);
        }
    };

    let upload = run_native_sftp(&plan, &logger, upload);
    let mut history_id = None;
    let mut warning = String::new();
    let mut working_copy_committed = false;
    let submitted_at = upload.as_ref().ok().copied();
    let final_flag = if submitted_at.is_some() { "1" } else { "2" };
    if let Some(time) = submitted_at {
        let saved = (|| -> Result<bool, String> {
            let mut db = crate::app_data::open_database(root)?;
            let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(|error| error.to_string())?;
            let xml = update_final_flag(&request.xml, "1");
            crate::return_history::record_native_filing(&tx, &request, &attempt_id, time, &xml, &outgoing, &send_name)?;
            restoration::outcome(&tx, &attempt_id, "uploaded").map_err(|error| error.to_string())?;
            let committed = update_working_copy(&tx, &request, &attempt_id, time)?;
            tx.commit().map_err(|error| error.to_string())?;
            Ok(committed)
        })();
        match saved {
            Ok(committed) => {
                history_id = Some(attempt_id.clone());
                working_copy_committed = committed;
            }
            Err(error) => {
                warning = " Upload completed, but the result could not be saved. Review filing history before sending again.".into();
                logger.log(format!("submission_history_write_failed {error}"));
            }
        }
    } else {
        // A transport failure can happen after the remote has accepted bytes.
        let result = crate::app_data::open_database(root).and_then(|db|
            restoration::outcome(&db, &attempt_id, "uncertain").map_err(|error| error.to_string()));
        if let Err(error) = result {
            logger.log(format!("submission_outcome_write_failed {error}"));
        }
    }
    let submitted = submitted_at.is_some();
    logger.log(format!("submission_complete status={} final_flag={final_flag}", if submitted { "submitted" } else { "uncertain" }));
    Ok(SubmissionReceipt {
        status: if submitted { SubmissionStatus::Submitted } else { SubmissionStatus::Failed },
        submitted_at, history_id, working_copy_committed: Some(working_copy_committed),
        final_flag: final_flag.into(), save_path: save_name.clone(), send_path: send_name,
        dispatcher_url: Some(dispatcher_url_without_query(&dispatcher_url).to_owned()), exit_code: Some(if submitted { 0 } else { 1 }),
        log_path: Some(logger.path_string()), message: match upload {
            Ok(_) => format!("Return uploaded by SFTP. BIR acknowledgment is still required.{warning}"),
            Err(error) => format!("Delivery uncertain: {}. Review filing history before sending again.", error.message),
        },
    })
}

fn update_working_copy(
    db: &rusqlite::Connection, request: &SubmissionRequest, attempt_id: &str, time: u64,
) -> Result<bool, String> {
    let (Some(id), Some(revision)) = (&request.working_copy_id, request.working_copy_updated_at) else {
        return Ok(false);
    };
    crate::working_returns::commit_submission(db, id, revision, &request.form_code, attempt_id, time)
}

pub fn email_file_name(file_name: &str, email: &str) -> Result<String, SubmissionError> {
    if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
        return Err(SubmissionError::new(
            "Return filename must not include a path.",
        ));
    }

    if email.trim().is_empty() || email.contains('#') || email.contains('/') || email.contains('\\')
    {
        return Err(SubmissionError::new(
            "Email address is required and cannot contain path characters.",
        ));
    }

    let Some(stem) = file_name.strip_suffix(".xml") else {
        return Err(SubmissionError::new("Return filename must end with .xml."));
    };

    Ok(format!("{stem}#{email}#.xml"))
}

pub fn update_final_flag(xml: &str, flag: &str) -> String {
    const PREFIX: &str = "<div>txtFinalFlag=";
    const SUFFIX: &str = "txtFinalFlag=</div>";
    // Raw RDO text may contain the marker in a taxpayer value. Only change the
    // standalone control record; it is serialized after all taxpayer fields.
    let Some(start) = xml.rfind(PREFIX) else {
        return xml.to_string();
    };
    let value_start = start + PREFIX.len();
    let Some(length) = xml[value_start..].find(SUFFIX) else {
        return xml.to_string();
    };
    let value_end = value_start + length;
    if !matches!(&xml[value_start..value_end], "0" | "1" | "2" | "3") {
        return xml.to_string();
    }
    format!("{}{flag}{}", &xml[..value_start], &xml[value_end..])
}

pub fn build_dispatcher_url(
    base: &str,
    tin: &str,
    form_code: &str,
    version: &str,
) -> Result<Url, SubmissionError> {
    let mut url = dispatcher_endpoint(base)?;
    url.query_pairs_mut()
        .extend_pairs([("t", tin), ("f", form_code), ("v", version)]);
    Ok(url)
}

fn dispatcher_endpoint(base: &str) -> Result<Url, SubmissionError> {
    let invalid_address = || {
        SubmissionError::new(
            "Enter HTTP or HTTPS dispatcher addresses without credentials, queries, or fragments.",
        )
    };
    let base = base.trim();
    let (_, authority) = base.split_once("://").ok_or_else(invalid_address)?;
    let mut url = Url::parse(base).map_err(|_| invalid_address())?;
    if !matches!(url.scheme(), "http" | "https")
        || authority.starts_with(['/', '\\'])
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid_address());
    }
    url.path_segments_mut()
        .map_err(|_| invalid_address())?
        .pop_if_empty()
        .push("tinDispatcherSFTP.php");
    Ok(url)
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum DispatcherConnection {
    Http { status: u16 },
    Unreachable { message: String },
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct DispatcherConnectionTest {
    pub primary: DispatcherConnection,
    pub backup: Option<DispatcherConnection>,
}

#[tauri::command]
pub async fn test_dispatcher_connection(
    primary_address: String,
    backup_address: String,
) -> Result<DispatcherConnectionTest, SubmissionError> {
    let primary = dispatcher_endpoint(&primary_address)?;
    let backup = if backup_address.trim().is_empty() {
        None
    } else {
        Some(dispatcher_endpoint(&backup_address)?)
    };

    tauri::async_runtime::spawn_blocking(move || {
        let timeout = Duration::from_secs(5);
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_connect(Some(timeout))
            .timeout_global(Some(timeout))
            .max_redirects(0)
            .http_status_as_error(false)
            .build()
            .into();
        let probe = |url: Url| match agent.head(url.as_str()).call() {
            Ok(response) => DispatcherConnection::Http {
                status: response.status().as_u16(),
            },
            Err(error) => DispatcherConnection::Unreachable {
                message: dispatcher_http_error(&error),
            },
        };
        DispatcherConnectionTest {
            primary: probe(primary),
            backup: backup.map(probe),
        }
    })
    .await
    .map_err(|error| SubmissionError::new(format!("Dispatcher connection test failed: {error}")))
}

pub fn parse_dispatcher_response(response: &str) -> Result<DispatcherSettings, SubmissionError> {
    dispatcher::parse(response)
}

fn validate_request(request: &SubmissionRequest) -> Result<(), SubmissionError> {
    if request.xml.trim().is_empty() {
        return Err(SubmissionError::new("Generated XML is required."));
    }

    if request.return_filename.trim().is_empty() {
        return Err(SubmissionError::new("Return filename is required."));
    }

    if request.form_code.trim().is_empty() {
        return Err(SubmissionError::new("Form code is required."));
    }

    if request.tin.trim().is_empty() {
        return Err(SubmissionError::new("TIN is required."));
    }

    if request.mode == SubmissionMode::LegacySftp {
        if legacy_remote_folder(&request.form_code).is_none() {
            return Err(SubmissionError::new(
                "This form revision has no legacy submission route.",
            ));
        }
        if request
            .rdo_xml
            .as_deref()
            .is_none_or(|xml| xml.trim().is_empty())
        {
            return Err(SubmissionError::new(
                "A compatible RDO payload is required for live submission.",
            ));
        }
        match &request.rdo_filename {
            Some(filename) => validate_rdo_filename(filename, &request.tin, &request.form_code)?,
            None if request.form_code == "1601EQ" => (),
            None => {
                return Err(SubmissionError::new(
                    "An installer-compatible filename is required for live submission.",
                ))
            }
        }
    }

    Ok(())
}

fn validate_rdo_filename(
    filename: &str,
    tin: &str,
    form_code: &str,
) -> Result<(), SubmissionError> {
    let valid = filename.strip_suffix(".xml").and_then(|stem| {
        let (identity, return_id) = stem.split_once('-')?;
        let (form, period) = return_id.split_once('-')?;
        let branch = identity.strip_prefix(tin)?;
        // The property transfer filenames use MMDDYYYY followed by the certificate or title number.
        let valid_period = if matches!(form_code, "1606" | "1706") {
            period.split_once('_').is_some_and(|(date, certificate)| {
                date.len() == 8
                    && date.bytes().all(|byte| byte.is_ascii_digit())
                    && !certificate.trim().is_empty()
                    && certificate
                        .chars()
                        .all(|ch| ch.is_alphanumeric() || matches!(ch, ' ' | '_' | '.'))
            })
        } else if form_code == "1707" {
            period.split_once('_').is_some_and(|(date, buyer)| {
                let (buyer, version) = buyer
                    .split_once('V')
                    .map_or((buyer, None), |(buyer, version)| (buyer, Some(version)));
                date.len() == 8
                    && date.bytes().all(|byte| byte.is_ascii_digit())
                    && chrono::NaiveDate::parse_from_str(date, "%m%d%Y").is_ok()
                    && buyer.len() == 14
                    && buyer.bytes().all(|byte| byte.is_ascii_digit())
                    && version.is_none_or(|version| {
                        !version.is_empty() && version.bytes().all(|byte| byte.is_ascii_digit())
                    })
            })
        } else if matches!(
            form_code,
            "2000" | "2200A" | "2200AN" | "2200M" | "2200P" | "2200S" | "2200T"
        ) {
            period.len() == 14
                && period.bytes().all(|byte| byte.is_ascii_digit())
                && chrono::NaiveDateTime::parse_from_str(period, "%m%d%Y%H%M%S").is_ok()
        } else if matches!(form_code, "2552" | "2552v2018") {
            let (period, version) = period
                .split_once('V')
                .map_or((period, None), |(date, version)| (date, Some(version)));
            let valid_version = version.is_none_or(|version| {
                !version.is_empty() && version.bytes().all(|byte| byte.is_ascii_digit())
            });
            let date = if form_code == "2552" {
                period
                    .split_once('_')
                    .filter(|(_, kind)| matches!(*kind, "LSE" | "PRI" | "SEC"))
                    .map(|(date, _)| date)
                    .unwrap_or_default()
            } else {
                period
            };
            valid_version && date.len() == 8 && date.bytes().all(|byte| byte.is_ascii_digit())
        } else {
            !period.is_empty() && period.bytes().all(|byte| byte.is_ascii_alphanumeric())
        };
        Some(
            tin.len() == 9
                && tin.bytes().all(|byte| byte.is_ascii_digit())
                && branch.len() == 5
                && branch.bytes().all(|byte| byte.is_ascii_digit())
                && form == form_code
                && valid_period,
        )
    });
    if valid != Some(true) {
        return Err(SubmissionError::new(
            "The installer filename must match the return TIN and form revision.",
        ));
    }
    Ok(())
}

fn resolve_dispatcher(
    request: &SubmissionRequest,
    primary_url: &str,
    backup_url: Option<&str>,
    logger: &SubmissionLogger,
) -> Result<(DispatcherSettings, String), SubmissionError> {
    if !request.fetch_dispatcher {
        if let Some(dispatcher) = &request.dispatcher {
            logger.log("dispatcher_source=manual");
            return Ok((dispatcher.clone(), primary_url.to_string()));
        }
        let message = "Dispatcher settings are required unless dispatcher fetching is enabled.";
        logger.log(format!("dispatcher_missing {message}"));
        return Err(SubmissionError::with_log_path(message, logger));
    }
    dispatcher::resolve_with(primary_url, backup_url, |url| {
        logger.log(format!("dispatcher_fetch url={}", dispatcher_url_without_query(url)));
        let result = fetch_dispatcher(url);
        match &result {
            Ok(_) => logger.log("dispatcher_result"),
            Err(error) => logger.log(format!("dispatcher_fetch_error {}", error.message)),
        }
        result
    })
    .map_err(|error| SubmissionError::with_log_path(error.message, logger))
}

fn dispatcher_url_without_query(url: &str) -> &str {
    url.split_once('?').map_or(url, |(endpoint, _)| endpoint)
}

fn fetch_dispatcher(url: &str) -> Result<DispatcherSettings, SubmissionError> {
    let response = ureq::get(url)
        .config()
        .timeout_global(Some(Duration::from_secs(8)))
        .max_redirects(5)
        .build()
        .call()
        .map_err(|error| {
            SubmissionError::new(format!(
                "Dispatcher request failed: {}",
                dispatcher_http_error(&error)
            ))
        })?;
    read_dispatcher_response(response.into_body().into_reader())
}

fn dispatcher_http_error(error: &ureq::Error) -> String {
    let reason = match error {
        ureq::Error::StatusCode(status) => return format!("HTTP {status}"),
        ureq::Error::BadUri(_) | ureq::Error::Http(_) => "Bad URL",
        ureq::Error::HostNotFound => "DNS lookup failed",
        ureq::Error::Timeout(_) => "Request timed out",
        ureq::Error::TooManyRedirects | ureq::Error::RedirectFailed => "Too many redirects",
        ureq::Error::InvalidProxyUrl => "Malformed proxy",
        ureq::Error::ConnectProxyFailed(_) => "Proxy failed to connect",
        _ => "Network error",
    };
    reason.to_owned()
}

fn read_dispatcher_response(reader: impl Read) -> Result<DispatcherSettings, SubmissionError> {
    let mut response = String::new();
    reader
        .take(16 * 1024 + 1)
        .read_to_string(&mut response)
        .map_err(|_| SubmissionError::new("Could not read dispatcher response."))?;
    parse_dispatcher_response(&response)
}

pub fn decrypt_dispatcher_secret(
    cipher_text: &str,
    password: &str,
) -> Result<String, SubmissionError> {
    let payload = STANDARD.decode(cipher_text.trim()).map_err(|error| {
        SubmissionError::new(format!("Dispatcher secret is not base64: {error}"))
    })?;

    if payload.len() <= 48 || (payload.len() - 48) % 16 != 0 {
        return Err(SubmissionError::new(
            "Dispatcher secret has an invalid encrypted shape.",
        ));
    }

    let salt = &payload[..32];
    let iv = &payload[32..48];
    let cipher_text = &payload[48..];
    let mut key = [0_u8; 32];
    pbkdf2_hmac::<Sha1>(password.as_bytes(), salt, 100_000, &mut key);

    let plain = aes_256_cbc_decrypt_pkcs7(&key, iv, cipher_text)?;

    String::from_utf8(plain)
        .map_err(|error| SubmissionError::new(format!("Dispatcher secret is not UTF-8: {error}")))
}

pub fn encrypt_native_return_copy(path: &Path, password: &str) -> Result<(), SubmissionError> {
    let plain = fs::read(path)?;
    let encrypted = encrypt_return_bytes(&plain, password)?;
    let mut staging =
        tempfile::NamedTempFile::new_in(path.parent().unwrap_or_else(|| Path::new(".")))?;
    staging.write_all(&encrypted)?;
    staging
        .persist(path)
        .map_err(|error| SubmissionError::from(error.error))?;

    Ok(())
}

fn encrypt_return_bytes(plain: &[u8], password: &str) -> Result<Vec<u8>, SubmissionError> {
    dcpcrypt_transform(&zlib_compress(plain)?, password, true)
}

pub fn decrypt_native_return_copy(
    encrypted: &[u8],
    password: &str,
) -> Result<Vec<u8>, SubmissionError> {
    let compressed = dcpcrypt_transform(encrypted, password, false)?;
    zlib_decompress(&compressed)
}

pub fn build_sftp_upload_plan(
    dispatcher: &DispatcherSettings,
    form_code: &str,
    local_path: PathBuf,
    dispatcher_password: &str,
) -> Result<SftpUploadPlan, SubmissionError> {
    if matches!(dispatcher.mode.trim(), "" | "0") {
        return Err(SubmissionError::new(
            "Dispatcher reported that SFTP is disabled.",
        ));
    }
    if dispatcher.mode.trim() == "4"
        && matches!(form_code, "1700" | "1701" | "1702EX" | "1702MX" | "1702RT")
    {
        return Err(SubmissionError::new(
            "The BIR dispatcher requires eFPS for this return.",
        ));
    }

    let file_name = local_path
        .file_name()
        .and_then(|file_name| file_name.to_str())
        .ok_or_else(|| SubmissionError::new("Upload file path must include a valid file name."))?
        .to_string();
    let port =
        dispatcher.port.trim().parse::<u16>().map_err(|error| {
            SubmissionError::new(format!("Dispatcher port is invalid: {error}"))
        })?;
    if port == 0 {
        return Err(SubmissionError::new(
            "Dispatcher port must be greater than zero.",
        ));
    }
    let host = decrypt_dispatcher_secret(&dispatcher.server, dispatcher_password)?;
    let username = decrypt_dispatcher_secret(&dispatcher.username, dispatcher_password)?;
    let password = decrypt_dispatcher_secret(&dispatcher.password, dispatcher_password)?;
    let remote_folder = legacy_remote_folder(form_code).ok_or_else(|| {
        SubmissionError::new("This form revision has no legacy submission route.")
    })?;

    Ok(SftpUploadPlan {
        host,
        port,
        username,
        password,
        local_path,
        contents: None,
        remote_path: format!("/{remote_folder}/{file_name}"),
    })
}

fn run_native_sftp(
    plan: &SftpUploadPlan,
    logger: &SubmissionLogger,
    upload: impl FnOnce(&SftpUploadPlan) -> Result<(), SubmissionError>,
) -> Result<u64, SubmissionError> {
    logger.log("native_sftp_start");

    match upload(plan) {
        Ok(()) => {
            let submitted_at = crate::return_history::milliseconds(SystemTime::now());
            logger.log("native_sftp_complete");
            Ok(submitted_at)
        }
        Err(error) => {
            logger.log("native_sftp_error");
            Err(error)
        }
    }
}

pub(crate) fn legacy_remote_folder(form_code: &str) -> Option<&str> {
    Some(match form_code {
        "1700" => "1700v2013",
        "1701" => "1701v2013",
        "1701Q" => "1701Qv2008",
        "1702EX" => "1702EXv2013",
        "1702MX" => "1702MXv2013",
        "1702Q" => "1702Qv2008",
        "1702RT" => "1702RTv2013",
        "2551" => "2551Q",
        "1707A" => "1707Av2015",
        "2200A" => "2200Av2013",
        "2200T" => "2200Tv2013",
        "1707" | "1707v2018" | "1801" | "2200AN" => form_code,
        "1704" | "1706" | "1707v2021" | "1707Av2021" | "1800" | "1800v2018" | "1801v2018"
        | "2000" | "2000v2018" | "2000OT" | "2000OTv2018" | "2200Cv2018" | "2200M" | "2200P"
        | "2200S" | "2200Tv2020" => form_code,
        "0605" | "0619E" | "0619F" | "1600" | "1600PTv2018" | "1600VTv2018" | "1600WP"
        | "1601C" | "1601Cv2018" | "1601E" | "1601EQ" | "1601F" | "1601FQ" | "1602"
        | "1602Qv2018" | "1603" | "1603Qv2018" | "1604C" | "1604CF" | "1604E" | "1604Ev2018"
        | "1604F" | "1606" | "1700v2018" | "1701v2018" | "1701A" | "1701MS" | "1701Qv2018"
        | "1702EXv2018" | "1702EXv2018C" | "1702MXv2018" | "1702MXv2018C" | "1702Qv2008C"
        | "1702Qv2018C" | "1702RTv2018" | "1702RTv2018C" | "2550M" | "2550Q" | "2550Qv2024"
        | "2551Qv2018" | "2551M" | "2552" | "2552v2018" | "2553" => form_code,
        _ => return None,
    })
}

fn zlib_compress(plain: &[u8]) -> Result<Vec<u8>, SubmissionError> {
    // Encrypt.exe's compression enum 3 maps to zlib's best-compression level 9.
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::best());
    encoder.write_all(plain)?;
    encoder
        .finish()
        .map_err(|error| SubmissionError::new(format!("Return copy compression failed: {error}")))
}

fn zlib_decompress(compressed: &[u8]) -> Result<Vec<u8>, SubmissionError> {
    let mut decoder = ZlibDecoder::new(compressed);
    let mut plain = Vec::new();
    decoder.read_to_end(&mut plain).map_err(|error| {
        SubmissionError::new(format!("Return copy decompression failed: {error}"))
    })?;

    Ok(plain)
}

fn dcpcrypt_transform(
    input: &[u8],
    password: &str,
    encrypt: bool,
) -> Result<Vec<u8>, SubmissionError> {
    let key = Sha256::digest(password.as_bytes());
    let cipher = Aes256::new_from_slice(&key)
        .map_err(|error| SubmissionError::new(format!("Return copy cipher failed: {error}")))?;
    let mut chain = [0_u8; 16];
    // DCPcrypt Init(nil IV) encrypts the zero block before Reset/CBC begins.
    aes_encrypt_block(&cipher, &mut chain);
    let full_len = input.len() / 16 * 16;
    let mut output = Vec::with_capacity(input.len());

    for chunk in input[..full_len].chunks_exact(16) {
        if encrypt {
            let mut block = [0_u8; 16];
            block.copy_from_slice(chunk);
            xor_block(&mut block, &chain);
            aes_encrypt_block(&cipher, &mut block);
            output.extend_from_slice(&block);
            chain = block;
        } else {
            let mut block = [0_u8; 16];
            block.copy_from_slice(chunk);
            let cipher_block = block;
            aes_decrypt_block(&cipher, &mut block);
            xor_block(&mut block, &chain);
            output.extend_from_slice(&block);
            chain = cipher_block;
        }
    }

    let remainder = &input[full_len..];
    if !remainder.is_empty() {
        let mut stream_block = chain;
        aes_encrypt_block(&cipher, &mut stream_block);
        output.extend(
            remainder
                .iter()
                .zip(stream_block.iter())
                .map(|(left, right)| left ^ right),
        );
    }

    Ok(output)
}

fn aes_256_cbc_decrypt_pkcs7(
    key: &[u8; 32],
    iv: &[u8],
    cipher_text: &[u8],
) -> Result<Vec<u8>, SubmissionError> {
    if iv.len() != 16 || cipher_text.is_empty() || cipher_text.len() % 16 != 0 {
        return Err(SubmissionError::new(
            "AES-CBC payload has an invalid shape.",
        ));
    }

    let cipher = Aes256::new_from_slice(key)
        .map_err(|error| SubmissionError::new(format!("Dispatcher cipher failed: {error}")))?;
    let mut chain = [0_u8; 16];
    chain.copy_from_slice(iv);
    let mut plain = Vec::with_capacity(cipher_text.len());

    for chunk in cipher_text.chunks_exact(16) {
        let mut block = [0_u8; 16];
        block.copy_from_slice(chunk);
        let cipher_block = block;
        aes_decrypt_block(&cipher, &mut block);
        xor_block(&mut block, &chain);
        plain.extend_from_slice(&block);
        chain = cipher_block;
    }

    let padding = plain
        .last()
        .copied()
        .ok_or_else(|| SubmissionError::new("AES-CBC payload is empty."))?;

    if padding == 0 || padding as usize > 16 || padding as usize > plain.len() {
        return Err(SubmissionError::new("AES-CBC padding is invalid."));
    }

    let padding_start = plain.len() - padding as usize;
    if plain[padding_start..].iter().any(|byte| *byte != padding) {
        return Err(SubmissionError::new("AES-CBC padding is invalid."));
    }

    plain.truncate(padding_start);
    Ok(plain)
}

fn aes_encrypt_block(cipher: &Aes256, block: &mut [u8; 16]) {
    cipher.encrypt_block(block.into());
}

fn aes_decrypt_block(cipher: &Aes256, block: &mut [u8; 16]) {
    cipher.decrypt_block(block.into());
}

fn xor_block(block: &mut [u8; 16], chain: &[u8; 16]) {
    for index in 0..16 {
        block[index] ^= chain[index];
    }
}

struct SubmissionLogger {
    root: PathBuf,
}

impl SubmissionLogger {
    fn new(root: &Path) -> Result<Self, SubmissionError> {
        migrate_log(root)?;
        let logger = Self { root: root.to_path_buf() };
        logger.log("logger_ready");
        Ok(logger)
    }

    fn log(&self, message: impl AsRef<str>) {
        let line = format!("{} {}\n", log_timestamp(), message.as_ref());
        if let Ok(db) = crate::app_data::connect(&self.root) {
            let _ = db.execute(
                "UPDATE submission_log SET
                    truncated=truncated OR length(content) + length(?1) > ?2,
                    content=substr(CAST(COALESCE(substr(content, -?2), x'') || substr(?1, -?2) AS BLOB), -?2)
                 WHERE id=1",
                rusqlite::params![line.as_bytes(), SUBMISSION_LOG_TAIL_BYTES],
            );
        }
    }

    fn path_string(&self) -> String {
        "SQLite submission log".into()
    }
}

fn log_timestamp() -> String {
    format!(
        "[{}]",
        chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
    )
}

impl SubmissionError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            log_path: None,
        }
    }

    fn with_log_path(message: impl Into<String>, logger: &SubmissionLogger) -> Self {
        Self {
            message: message.into(),
            log_path: Some(logger.path_string()),
        }
    }
}

#[cfg(test)]
mod compatibility_tests {
    use super::*;

    const FIXTURE_PASSWORD: &str = "public synthetic compatibility test";

    #[test]
    fn older_backup_preserves_later_filing_and_blocks_live_send_before_transport() {
        let root = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let backup = files.path().join("old.taxmate");
        crate::app_data_backup::export(root.path(), &backup, "synthetic backup passphrase").unwrap();
        let db = crate::app_data::connect(root.path()).unwrap();
        crate::return_history::create_filing_tables(&db).unwrap();
        db.execute_batch(
            "INSERT INTO filing_attempts VALUES ('later', 'uploaded', 'synthetic filing', 'synthetic family', 3);
             INSERT INTO filing_attempts VALUES ('uncertain', 'reserved', 'synthetic filing', 'synthetic family', 4);",
        ).unwrap();
        drop(db);
        crate::app_data_backup::restore(root.path(), &backup, "synthetic backup passphrase").unwrap();
        let db = crate::app_data::connect(root.path()).unwrap();
        assert_eq!(db.query_row("SELECT MAX(version) FROM filing_attempts", [], |row| row.get::<_, u32>(0)).unwrap(), 4);
        assert_eq!(db.query_row("SELECT COUNT(*) FROM filing_attempts WHERE state='uploaded'", [], |row| row.get::<_, u32>(0)).unwrap(), 1);
        drop(db);
        assert_restored_send_blocked(root.path());

        let fresh = tempfile::tempdir().unwrap();
        crate::app_data_backup::restore(fresh.path(), &backup, "synthetic backup passphrase").unwrap();
        assert_restored_send_blocked(fresh.path());
    }

    fn assert_restored_send_blocked(root: &Path) {
        let request = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "1234567890000-1601EQ-2026Q1.xml",
            "formCode": "1601EQ", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false
        })).unwrap();
        let passwords = std::cell::Cell::new(0);
        let uploads = std::cell::Cell::new(0);
        let result = run_submission_with(root, request, || {
            passwords.set(passwords.get() + 1);
            Err("unexpected credential request".into())
        }, |_| {
            uploads.set(uploads.get() + 1);
            Ok(())
        });
        assert_eq!((passwords.get(), uploads.get()), (0, 0));
        assert!(result.unwrap_err().message.contains("Review filing history before sending"));
    }

    #[test]
    fn restore_rejects_real_later_upload_and_requires_separate_review_for_next_amendment() {
        let root = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("monday.taxmate");
        crate::working_returns::save_to_root(root.path(), serde_json::json!({
            "version": 1, "archivedTaxpayerIds": [],
            "returns": [{
                "id": "monday-draft", "taxpayerId": "12345678900000", "formCode": "1701A",
                "returnPeriod": "2025", "status": "Draft", "updatedAt": 123,
                "finalFlag": "0", "values": {}
            }]
        })).unwrap();
        crate::app_data_backup::export(root.path(), &archive, "synthetic backup passphrase").unwrap();
        let request = |amended, installer: &str| -> SubmissionRequest {
            serde_json::from_value(serde_json::json!({
                "xml": format!("<div>txtFinalFlag=0txtFinalFlag=</div><div>amended={amended}amended=</div>"),
                "rdoXml": format!("<div>txtFinalFlag=0txtFinalFlag=</div><div>amended={amended}amended=</div>"),
                "returnFilename": "12345678900000-1701A-2025.xml",
                "rdoFilename": installer,
                "formCode": "1701A", "tin": "123456789", "email": "payer@example.com",
                "mode": "legacy_sftp", "fetchDispatcher": false, "dispatcher": dispatcher_fixture(),
                "history": { "returnPeriod": "2025", "taxpayerName": "Synthetic", "amountDue": "100", "amended": amended }
            })).unwrap()
        };
        let mut original = request(false, "12345678900000-1701A-122025.xml");
        original.working_copy_id = Some("monday-draft".into());
        original.working_copy_updated_at = Some(123);
        let uploads = std::cell::Cell::new(0);
        let first = run_submission_with(root.path(), original.clone(), test_passwords, |_| {
            uploads.set(uploads.get() + 1);
            Ok(())
        }).unwrap();
        assert!(first.history_id.is_some());
        assert_eq!(first.working_copy_committed, Some(true));
        let db = crate::app_data::connect(root.path()).unwrap();
        db.execute(
            "INSERT INTO filing_attempts VALUES('uncertain-amendment','reserved',?1,?2,4)",
            ["123456789:00000:1701A:2025", "12345678900000-1701A-122025"],
        ).unwrap();
        drop(db);

        crate::app_data_backup::restore(root.path(), &archive, "synthetic backup passphrase").unwrap();
        let history = crate::return_history::tests::load_history(root.path()).unwrap();
        assert_eq!(Some(&history[0].id), first.history_id.as_ref());
        let restored = crate::working_returns::load_from_root(root.path()).unwrap().unwrap();
        assert_eq!(restored["returns"][0]["status"], "Submitted");
        assert_eq!(restored["returns"][0]["submissionHistoryId"], history[0].id);
        let duplicate = run_submission_with(root.path(), original, test_passwords, |_| panic!("duplicate upload"))
            .unwrap_err();
        assert!(duplicate.message.contains("already uploaded") || duplicate.message.contains("cannot be sent again"));

        let amended = request(true, "12345678900000-1701A-122025V1.xml");
        let blocked = run_submission_with(root.path(), amended.clone(), test_passwords, |_| panic!("unreviewed upload"))
            .unwrap_err();
        assert!(blocked.message.contains("Review filing history before sending"));
        let review = serde_json::from_value(serde_json::json!({
            "outcome": "filed", "reference": "Synthetic channel records through Tuesday", "highestAmendment": 4
        })).unwrap();
        restoration::approve(root.path(), amended.clone(), review).unwrap();
        assert_eq!(uploads.get(), 1, "restore and evidence review cannot upload");
        let sent = run_submission_with(root.path(), amended.clone(), test_passwords, |plan| {
            uploads.set(uploads.get() + 1);
            assert!(plan.remote_path.ends_with("122025V5#payer@example.com#.xml"));
            Ok(())
        }).unwrap();
        assert_eq!(sent.status, SubmissionStatus::Submitted);
        assert!(run_submission_with(root.path(), amended, test_passwords, |_| panic!("reused approval")).is_err());
        assert_eq!(uploads.get(), 2, "exactly the original and the separately approved amendment ran");
        crate::app_data_backup::restore(root.path(), &archive, "synthetic backup passphrase").unwrap();
        let db = crate::app_data::connect(root.path()).unwrap();
        let reference: String = db.query_row("SELECT reference FROM filing_reviews", [], |row| row.get(0)).unwrap();
        assert_eq!(reference, "Synthetic channel records through Tuesday");
    }

    #[test]
    fn post_upload_database_failure_leaves_attempt_uncertain_and_never_retries() {
        let root = tempfile::tempdir().unwrap();
        let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "1234567890000-1601EQ-2026Q1.xml",
            "formCode": "1601EQ", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false, "dispatcher": dispatcher_fixture()
        })).unwrap();
        let receipt = run_submission_with(root.path(), request.clone(), test_passwords, |_| {
            let db = crate::app_data::connect(root.path()).unwrap();
            db.execute_batch(
                "CREATE TRIGGER fail_publication BEFORE INSERT ON filing_history
                 BEGIN SELECT RAISE(ABORT,'synthetic disk-write failure'); END;",
            ).unwrap();
            Ok(())
        }).unwrap();
        assert_eq!(receipt.status, SubmissionStatus::Submitted);
        assert!(receipt.history_id.is_none());
        assert!(receipt.message.contains("Review filing history before sending"));
        let db = crate::app_data::connect(root.path()).unwrap();
        assert_eq!(db.query_row("SELECT COUNT(*) FROM filing_attempts WHERE state='reserved'", [], |row| row.get::<_, u32>(0)).unwrap(), 1);
        drop(db);
        assert!(run_submission_with(root.path(), request, test_passwords, |_| panic!("must not resend")).unwrap_err()
            .message.contains("Review filing history before sending"));
    }

    const DISPATCHER_FIELD: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEmCXtW80jwF3G1BcsvLsw==";

    fn dispatcher_fixture() -> serde_json::Value {
        serde_json::json!({ "mode": "2", "server": DISPATCHER_FIELD, "port": "22", "sslPort": "",
            "username": DISPATCHER_FIELD, "password": DISPATCHER_FIELD })
    }

    fn test_passwords() -> Result<SubmissionPasswords, String> {
        Ok(SubmissionPasswords {
            dispatcher_secret_password: Some(FIXTURE_PASSWORD.into()),
            return_copy_password: Some(FIXTURE_PASSWORD.into()),
        })
    }

    fn unhex(text: &str) -> Vec<u8> {
        text.as_bytes()
            .chunks_exact(2)
            .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).unwrap(), 16).unwrap())
            .collect()
    }

    #[test]
    fn cipher_matches_original_installer_machine_code_vectors() {
        let fixture: serde_json::Value = serde_json::from_str(include_str!(
            "../tests/fixtures/submission/native-cipher-vectors.json"
        ))
        .unwrap();
        for vector in fixture["vectors"].as_array().unwrap() {
            let length = vector["length"].as_u64().unwrap() as usize;
            let plain: Vec<u8> = (0..length).map(|i| ((i * 37 + 11) % 256) as u8).collect();
            let actual = dcpcrypt_transform(&plain, FIXTURE_PASSWORD, true).unwrap();
            let digest = Sha256::digest(&actual)
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>();
            assert_eq!(
                digest,
                vector["ciphertext_sha256"].as_str().unwrap(),
                "original x86 ciphertext for length {length}"
            );
            if let Some(expected) = vector["ciphertext_hex"].as_str() {
                let original = unhex(expected);
                assert_eq!(actual, original, "cipher length {length}");
                assert_eq!(
                    dcpcrypt_transform(&original, FIXTURE_PASSWORD, false).unwrap(),
                    plain,
                    "original decrypt length {length}"
                );
            }
        }
    }

    #[test]
    fn versioned_amendments_use_the_next_installer_filename() {
        let root = tempfile::tempdir().unwrap();
        let copies = root.path().join("IAF_RDO_Copy");
        fs::create_dir_all(&copies).unwrap();
        for name in [
            "12345678900000-1701A-122025V1#first@example.com#.xml",
            "12345678900000-1701A-122025V3#previous@example.com#.xml",
            "12345678900000-1701A-122024V8#previous@example.com#.xml",
        ] {
            fs::write(copies.join(name), b"older copy").unwrap();
        }
        let request = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>", "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "12345678900000-1701A-2025.xml",
            "rdoFilename": "12345678900000-1701A-122025V1.xml",
            "formCode": "1701A", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false, "dispatcher": dispatcher_fixture()
        })).unwrap();
        let receipt = run_submission_with(root.path(), request, test_passwords, |plan| {
            assert_eq!(plan.remote_path, "/1701A/12345678900000-1701A-122025V4#payer@example.com#.xml");
            assert!(plan.contents.as_ref().is_some_and(|bytes| !bytes.is_empty()));
            assert!(!plan.local_path.exists());
            Ok(())
        }).unwrap();
        assert_eq!(receipt.status, SubmissionStatus::Submitted);
        assert!(!copies.join("12345678900000-1701A-122025V4#payer@example.com#.xml").is_file());
    }

    #[test]
    fn business_tax_uses_installer_production_folders() {
        for code in [
            "2550M",
            "2550Q",
            "2550Qv2024",
            "2551Qv2018",
            "2551M",
            "2553",
        ] {
            assert_eq!(legacy_remote_folder(code), Some(code));
        }
        assert_eq!(legacy_remote_folder("2551"), Some("2551Q"));
        assert_eq!(legacy_remote_folder("2550DS"), None);
        assert_eq!(legacy_remote_folder("2552"), Some("2552"));
        assert_eq!(legacy_remote_folder("2552v2018"), Some("2552v2018"));
        assert_eq!(legacy_remote_folder("2200Cv2018"), Some("2200Cv2018"));
        assert_eq!(legacy_remote_folder("2200S"), Some("2200S"));
        assert_eq!(legacy_remote_folder("1707Av2021"), Some("1707Av2021"));
        assert_eq!(legacy_remote_folder("1707A"), Some("1707Av2015"));
        assert_eq!(legacy_remote_folder("1707"), Some("1707"));
        assert_eq!(legacy_remote_folder("1707v2018"), Some("1707v2018"));
        assert_eq!(legacy_remote_folder("1707v2021"), Some("1707v2021"));
        assert_eq!(legacy_remote_folder("1801v2018"), Some("1801v2018"));
        assert_eq!(legacy_remote_folder("1800"), Some("1800"));
        assert_eq!(legacy_remote_folder("1801"), Some("1801"));
        assert_eq!(legacy_remote_folder("2200AN"), Some("2200AN"));
        assert_eq!(legacy_remote_folder("2200A"), Some("2200Av2013"));
        assert_eq!(legacy_remote_folder("2200M"), Some("2200M"));
        assert_eq!(legacy_remote_folder("2200P"), Some("2200P"));
        assert_eq!(legacy_remote_folder("2000OT"), Some("2000OT"));
        assert_eq!(legacy_remote_folder("2000"), Some("2000"));
        assert_eq!(legacy_remote_folder("2200Tv2020"), Some("2200Tv2020"));
        assert_eq!(legacy_remote_folder("2200T"), Some("2200Tv2013"));
        for code in ["2200Av2020", "2200ANv2018", "2200Mv2018", "2200Pv2020"] {
            assert_eq!(legacy_remote_folder(code), None);
        }
    }

    #[test]
    fn stock_installer_filenames_keep_the_day_and_original_transaction_kind() {
        for suffix in ["LSE", "PRI", "SEC", "LSEV2"] {
            assert!(validate_rdo_filename(
                &format!("00123456700008-2552-06302025_{suffix}.xml"),
                "001234567",
                "2552"
            )
            .is_ok());
        }
        assert!(validate_rdo_filename(
            "00123456700008-2552v2018-06302025.xml",
            "001234567",
            "2552v2018"
        )
        .is_ok());
        for period in ["06302025", "062025_LSE", "06302025_OTHER"] {
            assert!(validate_rdo_filename(
                &format!("00123456700008-2552-{period}.xml"),
                "001234567",
                "2552"
            )
            .is_err());
        }
    }

    #[test]
    fn installer_filename_retains_the_1606_property_certificate() {
        assert!(validate_rdo_filename(
            "12345678900000-1606-01252026_T123456.xml",
            "123456789",
            "1606"
        )
        .is_ok());
        assert!(validate_rdo_filename(
            "12345678900000-1606-01252026_../T123456.xml",
            "123456789",
            "1606"
        )
        .is_err());
    }

    #[test]
    fn installer_filename_retains_form_1706_title_and_amendment_suffix() {
        assert!(validate_rdo_filename(
            "12345678900000-1706-07012025_T1234V1.xml",
            "123456789",
            "1706"
        )
        .is_ok());
        for file in ["07012025", "07012025_", "07012025_../T1234"] {
            assert!(validate_rdo_filename(
                &format!("12345678900000-1706-{file}.xml"),
                "123456789",
                "1706"
            )
            .is_err());
        }
    }

    #[test]
    fn legacy_1707_filename_requires_buyer_identity() {
        for file in [
            "12345678900000-1707-03042017_45612398700002.xml",
            "12345678900000-1707-03042017_45612398700002V1.xml",
        ] {
            assert!(validate_rdo_filename(file, "123456789", "1707").is_ok());
        }
        for file in [
            "12345678900000-1707-13342017_45612398700002.xml",
            "12345678900000-1707-03042017_BUYER.xml",
            "12345678900000-1707-03042017_45612398700002V.xml",
        ] {
            assert!(validate_rdo_filename(file, "123456789", "1707").is_err());
        }
    }

    #[test]
    fn timestamped_installer_filenames_require_a_valid_date_and_time() {
        for code in [
            "2000", "2200A", "2200AN", "2200M", "2200P", "2200S", "2200T",
        ] {
            let filename = |stamp| format!("12345678900000-{code}-{stamp}.xml");
            assert!(validate_rdo_filename(&filename("03102024000607"), "123456789", code).is_ok());
            assert!(validate_rdo_filename(&filename("03102024240607"), "123456789", code).is_err());
        }
    }

    #[test]
    fn original_form_1706_title_ending_in_v1_is_not_an_amendment() {
        let root = tempfile::tempdir().unwrap();
        let copies = root.path().join("IAF_RDO_Copy");
        fs::create_dir(&copies).unwrap();
        let copy = copies.join("12345678900000-1706-07012025_T1234V1#payer@example.com#.xml");
        fs::write(&copy, b"previous local attempt").unwrap();
        let request = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>", "rdoXml": "original return",
            "returnFilename": "12345678900000-1706-2025-07-01.xml",
            "rdoFilename": "12345678900000-1706-07012025_T1234V1.xml",
            "formCode": "1706", "tin": "123456789", "email": "payer@example.com",
            "history": { "returnPeriod": "2025-07-01", "taxpayerName": "Example", "amountDue": "0", "amended": false },
            "mode": "legacy_sftp", "fetchDispatcher": false, "dispatcher": dispatcher_fixture()
        })).unwrap();

        let receipt = run_submission_with(root.path(), request, test_passwords, |plan| {
            assert_eq!(plan.remote_path, "/1706/12345678900000-1706-07012025_T1234V1#payer@example.com#.xml");
            assert!(plan.contents.as_ref().is_some_and(|bytes| !bytes.is_empty()));
            assert!(!plan.local_path.exists());
            Ok(())
        }).unwrap();
        assert_eq!(receipt.status, SubmissionStatus::Submitted);
        assert_eq!(fs::read_to_string(&copy).unwrap(), "previous local attempt");
        assert_eq!(fs::read_dir(&copies).unwrap().count(), 1);
    }

    #[test]
    fn live_filing_uses_the_installer_filename_and_folder_for_an_older_revision() {
        const FIELD: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEmCXtW80jwF3G1BcsvLsw==";
        let root = tempfile::tempdir().unwrap();
        let payload = "<div>txtFinalFlag=0txtFinalFlag=</div>";
        let request = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>", "rdoXml": payload,
            "returnFilename": "12345678900000-1701-2025.xml",
            "rdoFilename": "12345678900000-1701-1225.xml",
            "formCode": "1701", "tin": "123456789", "email": "payer@example.com",
            "history": { "returnPeriod": "2025", "taxpayerName": "Example Taxpayer",
                "amountDue": "42.00", "amended": true },
            "mode": "legacy_sftp", "fetchDispatcher": false,
            "dispatcher": { "mode": "2", "server": FIELD, "port": "22", "sslPort": "",
                "username": FIELD, "password": FIELD }
        }))
        .unwrap();
        let receipt = run_submission_with(
            root.path(),
            request,
            || {
                Ok(SubmissionPasswords {
                    dispatcher_secret_password: Some(FIXTURE_PASSWORD.into()),
                    return_copy_password: Some(FIXTURE_PASSWORD.into()),
                })
            },
            |plan| {
                assert_eq!(
                    plan.remote_path,
                    "/1701v2013/12345678900000-1701-1225#payer@example.com#.xml"
                );
                let content = plan.contents.as_ref().unwrap();
                assert_eq!(
                    decrypt_native_return_copy(content, FIXTURE_PASSWORD).unwrap(),
                    payload.as_bytes()
                );
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(receipt.status, SubmissionStatus::Submitted);
        assert!(receipt.save_path.ends_with("12345678900000-1701-2025.xml"));
        let rows = crate::return_history::tests::load_history(root.path()).unwrap();
        assert_eq!(rows[0].taxpayer_name, "Example Taxpayer");
        assert_eq!(rows[0].tin, "12345678900000");
        assert_eq!(rows[0].return_period, "2025");
        assert_eq!(rows[0].amount_due, "42.00");
        assert!(rows[0].amended);
    }

    fn assert_upload_history(root: &Path) -> (serde_json::Value, serde_json::Value) {
        use std::time::{SystemTime, UNIX_EPOCH};

        // Synthetic encrypted dispatcher fields for the in-process transport stub.
        const FIELD: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEmCXtW80jwF3G1BcsvLsw==";
        let request = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "1234567890000-1601EQ-2026Q1.xml",
            "formCode": "1601EQ", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false,
            "history": { "returnPeriod": "2026Q1", "taxpayerName": "Example", "amountDue": "100", "amended": false },
            "filingSnapshot": { "version": 1, "periodStart": "2026-01-01", "periodEnd": "2026-03-31",
                "identity": {}, "fields": {"frm1601EQ:txtTotalTaxesWithheld": "100"} },
            "dispatcher": { "mode": "2", "server": FIELD, "port": "22", "sslPort": "",
                "username": FIELD, "password": FIELD }
        }))
        .unwrap();
        let passwords = SubmissionPasswords {
            dispatcher_secret_password: Some(FIXTURE_PASSWORD.into()),
            return_copy_password: Some(FIXTURE_PASSWORD.into()),
        };
        let mut completed = None;
        let receipt = run_submission_with(
            root,
            request,
            || Ok(passwords),
            |_| {
                completed = Some(SystemTime::now());
                Ok(())
            },
        )
        .unwrap();
        let completed_ms = completed
            .unwrap()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;
        let receipt = serde_json::to_value(receipt).unwrap();
        let submitted_at = receipt["submittedAt"]
            .as_u64()
            .expect("upload timestamp on the receipt");
        assert!(submitted_at >= completed_ms);
        let rows = crate::return_history::tests::load_history(root).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].submitted_at, submitted_at);
        assert_eq!(receipt["historyId"], rows[0].id);
        let db = crate::app_data::connect(root).unwrap();
        let body: String = db.query_row("SELECT body FROM filing_history WHERE id=?1", [&rows[0].id], |row| row.get(0)).unwrap();
        let persisted = serde_json::from_str(&body).unwrap();
        assert!(!root.join("submitted-returns").exists());
        (receipt, persisted)
    }

    #[test]
    fn receipt_and_history_record_the_successful_upload_time() {
        let root = tempfile::tempdir().unwrap();
        let (_, persisted) = assert_upload_history(root.path());
        assert_eq!(
            persisted["snapshot"]["fields"]["frm1601EQ:txtTotalTaxesWithheld"],
            "100"
        );
    }

    #[test]
    fn unreadable_migration_source_blocks_before_transport() {
        let root = tempfile::tempdir().unwrap();
        fs::write(root.path().join("pending-filing-capture"), "no directory").unwrap();
        let request = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "1234567890000-1601EQ-2026Q1.xml",
            "formCode": "1601EQ", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false, "dispatcher": dispatcher_fixture()
        })).unwrap();
        let result = run_submission_with(root.path(), request, test_passwords, |_| panic!("unexpected upload"));
        assert!(result.is_err());
    }

    #[test]
    fn live_submission_requires_both_saved_passwords_before_preparing_files() {
        for (dispatcher, return_copy, missing) in [
            (
                None,
                None,
                "Dispatcher secret password, Return copy password",
            ),
            (Some("fixture dispatcher"), None, "Return copy password"),
            (
                None,
                Some("fixture return copy"),
                "Dispatcher secret password",
            ),
        ] {
            let root = tempfile::tempdir().unwrap();
            let dispatcher_listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            dispatcher_listener.set_nonblocking(true).unwrap();
            let dispatcher_address = dispatcher_listener.local_addr().unwrap();
            let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
                "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
                "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
                "returnFilename": "1234567890000-1601EQ-2026Q1.xml", "formCode": "1601EQ", "tin": "123456789",
                "email": "payer@example.com", "mode": "legacy_sftp", "fetchDispatcher": true,
                "dispatcherConfig": {
                    "primaryAddress": format!("http://{dispatcher_address}/"), "backupAddress": "",
                    "clientVersion": "7.9.6.0"
                }
            }))
            .unwrap();
            let passwords = SubmissionPasswords {
                dispatcher_secret_password: dispatcher.map(str::to_owned),
                return_copy_password: return_copy.map(str::to_owned),
            };
            let result = run_submission_with(
                root.path(),
                request,
                || Ok(passwords),
                |_| panic!("unexpected upload"),
            );
            let error = result.unwrap_err();
            assert_eq!(
                error.message,
                format!("Save the following in Settings → Submission passwords before filing: {missing}.")
            );
            assert!(!root.path().join("savefile").exists());
            assert!(!root.path().join("IAF_RDO_Copy").exists());
            assert!(!root.path().join("logfile").exists());
            assert_eq!(
                dispatcher_listener.accept().unwrap_err().kind(),
                io::ErrorKind::WouldBlock,
                "a missing saved password must prevent dispatcher requests"
            );
        }
    }

    #[test]
    fn reads_independently_compressed_original_cipher_return_copy() {
        let fixture: serde_json::Value = serde_json::from_str(include_str!(
            "../tests/fixtures/submission/return-copy-vector.json"
        ))
        .unwrap();
        let actual = decrypt_native_return_copy(
            &unhex(fixture["ciphertext_hex"].as_str().unwrap()),
            FIXTURE_PASSWORD,
        )
        .expect("original cipher output must decrypt and inflate");
        assert_eq!(actual, fixture["plaintext"].as_str().unwrap().as_bytes());
    }

    #[test]
    fn compression_uses_original_enum_three_level_nine_and_zlib_framing() {
        let plain = b"legacy return compression framing test".repeat(100);
        let compressed = zlib_compress(&plain).unwrap();
        assert_eq!(compressed[0], 0x78, "zlib deflate header");
        assert_eq!(
            compressed[1] >> 6,
            3,
            "original enum 3 selects level 9, not compression level 3"
        );
        assert_eq!(zlib_decompress(&compressed).unwrap(), plain);
    }

    #[test]
    fn encrypting_a_return_does_not_overwrite_a_shared_temporary_file() {
        let root = tempfile::tempdir().unwrap();
        let sentinel = root.path().join("tmpAES.tmp");
        fs::write(&sentinel, b"unrelated file").unwrap();
        let return_path = root.path().join("return.xml");
        fs::write(&return_path, b"synthetic return").unwrap();
        encrypt_native_return_copy(&return_path, FIXTURE_PASSWORD).unwrap();
        assert_eq!(
            fs::read(&sentinel).ok().as_deref(),
            Some(b"unrelated file".as_slice())
        );
        assert_eq!(
            decrypt_native_return_copy(&fs::read(return_path).unwrap(), FIXTURE_PASSWORD).unwrap(),
            b"synthetic return"
        );
    }

    #[test]
    fn a_live_attempt_excludes_restore_and_a_concurrent_send() {
        let root = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("before.taxmate");
        crate::app_data_backup::export(root.path(), &archive, "synthetic backup passphrase").unwrap();
        let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "1234567890000-1601EQ-2026Q1.xml",
            "formCode": "1601EQ", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false, "dispatcher": dispatcher_fixture()
        })).unwrap();
        let result = run_submission_with(root.path(), request.clone(), test_passwords, |_| {
            let restore_error = crate::app_data_backup::restore(root.path(), &archive, "synthetic backup passphrase").unwrap_err();
            assert!(restore_error.contains("busy"));
            let send_error = run_submission_with(root.path(), request, test_passwords, |_| panic!("duplicate transport"))
                .unwrap_err();
            assert!(send_error.message.contains("Review filing history before sending"));
            Ok(())
        }).unwrap();
        assert_eq!(result.status, SubmissionStatus::Submitted);
    }

    #[test]
    fn oversized_dispatcher_response_is_not_read_into_memory_in_full() {
        let mut body = io::Cursor::new(vec![b' '; 1024 * 1024]);
        assert!(read_dispatcher_response(&mut body).is_err());
        assert!(
            body.position() <= 16 * 1024 + 1,
            "dispatcher reader must stop at its bounded limit"
        );
    }
}

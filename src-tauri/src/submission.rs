use std::{
    fs,
    fs::OpenOptions,
    io,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use aes::{
    cipher::{generic_array::GenericArray, BlockDecrypt, BlockEncrypt, KeyInit},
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

pub fn clear_submission_log_at(root: &Path) -> io::Result<()> {
    let file = match OpenOptions::new()
        .write(true)
        .open(submission_log_path(root))
    {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    // Open without truncating so a concurrent writer can finish its entry.
    file.lock()?;
    file.set_len(0)
}

pub fn read_submission_log_at(root: &Path) -> io::Result<SubmissionLog> {
    let path = submission_log_path(root);
    let mut log = SubmissionLog {
        path: path_to_string(&path),
        content: String::new(),
        truncated: false,
    };
    let mut file = match fs::File::open(&path) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(log),
        Err(error) => return Err(error),
    };
    file.lock_shared()?;
    let length = file.metadata()?.len();
    log.truncated = length > SUBMISSION_LOG_TAIL_BYTES;
    file.seek(SeekFrom::Start(
        length.saturating_sub(SUBMISSION_LOG_TAIL_BYTES),
    ))?;
    let mut bytes = Vec::new();
    file.take(SUBMISSION_LOG_TAIL_BYTES)
        .read_to_end(&mut bytes)?;
    let start = if log.truncated {
        bytes
            .iter()
            .position(|byte| byte & 0xc0 != 0x80)
            .unwrap_or(bytes.len())
    } else {
        0
    };
    let bytes = &bytes[start..];
    // A log left by an interrupted write may end partway through a character.
    let end = match std::str::from_utf8(bytes) {
        Err(error) if error.error_len().is_none() => error.valid_up_to(),
        _ => bytes.len(),
    };
    log.content = String::from_utf8_lossy(&bytes[..end]).into_owned();
    Ok(log)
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
        submission_passwords::load_for_submission,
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
    // Check both names before creating any files or contacting a dispatcher.
    let save_copy_name = email_file_name(&request.return_filename, &request.email)?;
    let mut email_name = match (&request.mode, &request.rdo_filename) {
        (SubmissionMode::LegacySftp, Some(filename)) => email_file_name(filename, &request.email)?,
        _ => save_copy_name,
    };
    let passwords = match request.mode {
        SubmissionMode::LegacySftp => Some(
            load_passwords()
                .and_then(SubmissionPasswords::into_required)
                .map_err(SubmissionError::new)?,
        ),
        SubmissionMode::DryRun => None,
    };
    let logger = SubmissionLogger::new(root)?;
    logger.log(format!(
        "submission_start mode={:?} form={} tin={} return_filename={}",
        request.mode, request.form_code, request.tin, request.return_filename
    ));

    let live_submission = if let Some(passwords) = passwords {
        let defaults = BirDispatcherConfig::default();
        let config = match (request.fetch_dispatcher, &request.dispatcher_config) {
            (true, Some(config)) => config,
            _ => &defaults,
        };
        let urls = config
            .urls(&request.tin, &request.form_code)
            .map_err(|error| {
                logger.log(format!("dispatcher_config_error {}", error.message));
                SubmissionError::with_log_path(error.message, &logger)
            })?;
        Some((urls, passwords))
    } else {
        None
    };

    let save_dir = root.join("savefile");
    let rdo_dir = root.join("IAF_RDO_Copy");
    fs::create_dir_all(&save_dir)?;
    fs::create_dir_all(&rdo_dir)?;

    let save_path = save_dir.join(&request.return_filename);
    let _active_return = ActiveReturn::acquire(&save_path)?;
    // A title number can itself end in V1. Use the return's amendment state for Form 1706.
    let versioned_name = request.form_code != "1706"
        || request
            .history
            .as_ref()
            .is_some_and(|details| details.amended);
    if let (SubmissionMode::LegacySftp, Some(filename)) = (&request.mode, &request.rdo_filename) {
        if let Some(stem) = filename.strip_suffix("V1.xml").filter(|_| versioned_name) {
            email_name = next_amendment_copy_name(&rdo_dir, stem, &request.email)?;
        }
    }
    let send_path = rdo_dir.join(email_name);
    let prepared_xml = update_final_flag(&request.xml, "2");

    // Preserve any legacy submitted copy before a draft or resend overwrites it.
    crate::return_history::load_history(root)?;
    fs::write(&save_path, &prepared_xml)?;
    let rdo = request.rdo_xml.as_deref().unwrap_or(&request.xml);
    let prepared_rdo = match (&request.mode, &request.rdo_filename) {
        (SubmissionMode::LegacySftp, Some(_)) => rdo.to_owned(),
        _ => update_final_flag(rdo, "2"),
    };
    fs::write(&send_path, &prepared_rdo)?;
    logger.log(format!(
        "files_prepared save_path={} send_path={}",
        path_to_string(&save_path),
        path_to_string(&send_path)
    ));

    let Some(((primary_url, backup_url), (dispatcher_secret_password, return_copy_password))) =
        live_submission
    else {
        logger.log("dry_run_complete");
        return Ok(SubmissionReceipt {
            status: SubmissionStatus::Drafted,
            submitted_at: None,
            history_id: None,
            final_flag: "2".into(),
            save_path: path_to_string(&save_path),
            send_path: path_to_string(&send_path),
            dispatcher_url: None,
            exit_code: None,
            log_path: Some(logger.path_string()),
            message: "Dry run prepared the savefile and email-named RDO copy without upload."
                .into(),
        });
    };

    let (dispatcher, dispatcher_url) = resolve_dispatcher(
        &request,
        primary_url.as_str(),
        backup_url.as_ref().map(Url::as_str),
        &logger,
    )?;
    encrypt_native_return_copy(&send_path, &return_copy_password).map_err(|error| {
        logger.log(format!("native_encrypt_error {}", error.message));
        SubmissionError::with_log_path(error.message, &logger)
    })?;
    logger.log(format!(
        "native_encrypt_complete file={}",
        path_to_string(&send_path)
    ));

    let plan = build_sftp_upload_plan(
        &dispatcher,
        &request.form_code,
        send_path.clone(),
        &dispatcher_secret_password,
    )
    .map_err(|error| {
        logger.log(format!("native_sftp_plan_error {}", error.message));
        SubmissionError::with_log_path(error.message, &logger)
    })?;
    let attempt_id = crate::return_history::unique_id();
    let had_snapshot = request.filing_snapshot.is_some();
    let snapshot = request.filing_snapshot.filter(|snapshot| {
        crate::return_history::stage_filing_snapshot(root, &attempt_id, snapshot).is_ok()
    });
    let capture_failed = had_snapshot && snapshot.is_none();
    let upload = run_native_sftp(&plan, &logger, upload);
    let submitted_at = upload.as_ref().ok().copied();
    let submitted = submitted_at.is_some();
    let exit_code = if submitted { 0 } else { 1 };
    let upload_error = upload.err().map(|error| error.message);
    let final_flag = if submitted { "1" } else { "2" };
    let final_xml = update_final_flag(&prepared_xml, final_flag);

    // The remote upload has already succeeded: local history errors must not invite a resend.
    let mut history_id = None;
    let mut history_warning = None;
    if let Some(upload_time) = submitted_at {
        let published = crate::return_history::record_submission_at(
            root,
            &save_path,
            &final_xml,
            &request.form_code,
            &request.tin,
            upload_time,
            request.history,
            &attempt_id,
            snapshot,
        );
        if published.is_ok() {
            history_id = Some(attempt_id.clone());
        } else {
            history_warning = Some(String::from(
                " Upload completed, but history could not be saved.",
            ));
        }
        if capture_failed {
            history_warning
                .get_or_insert_with(String::new)
                .push_str(" Carry-forward fields could not be captured.");
        }
    }
    crate::return_history::clear_staged_snapshot(root, &attempt_id);
    if let Err(error) = fs::write(&save_path, &final_xml) {
        if !submitted {
            return Err(error.into());
        }
        let warning =
            format!(" Upload completed, but the local return copy could not be updated: {error}");
        history_warning
            .get_or_insert_with(String::new)
            .push_str(&warning);
    }
    if let Some(warning) = &history_warning {
        logger.log(warning);
    }
    logger.log(format!(
        "submission_complete status={} final_flag={}",
        if submitted { "submitted" } else { "failed" },
        final_flag
    ));

    Ok(SubmissionReceipt {
        status: if submitted {
            SubmissionStatus::Submitted
        } else {
            SubmissionStatus::Failed
        },
        submitted_at,
        history_id,
        final_flag: final_flag.into(),
        save_path: path_to_string(&save_path),
        send_path: path_to_string(&send_path),
        dispatcher_url: Some(dispatcher_url),
        exit_code: Some(exit_code),
        log_path: Some(logger.path_string()),
        message: if submitted {
            format!(
                "Return uploaded by SFTP. BIR acknowledgment is still required.{}",
                history_warning.unwrap_or_default()
            )
        } else {
            format!(
                "Return upload failed: {}",
                upload_error.unwrap_or_else(|| "unknown transport error".into())
            )
        },
    })
}

fn next_amendment_copy_name(
    dir: &Path,
    stem: &str,
    email: &str,
) -> Result<String, SubmissionError> {
    let prefix = format!("{stem}V");
    let mut latest = 0_u32;
    for entry in fs::read_dir(dir)? {
        let filename = entry?.file_name();
        let Some(version) = filename
            .to_str()
            .and_then(|name| name.strip_prefix(&prefix))
            .and_then(|tail| tail.strip_suffix("#.xml"))
            .and_then(|tail| tail.split_once('#'))
            .and_then(|(number, _)| number.parse::<u32>().ok())
        else {
            continue;
        };
        latest = latest.max(version);
    }
    let next = latest
        .checked_add(1)
        .ok_or_else(|| SubmissionError::new("Amendment version limit reached."))?;
    email_file_name(&format!("{prefix}{next}.xml"), email)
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
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(timeout)
            .timeout(timeout)
            .redirects(0)
            .build();
        let probe = |url: Url| match agent.head(url.as_str()).call() {
            Ok(response) => DispatcherConnection::Http {
                status: response.status(),
            },
            Err(ureq::Error::Status(status, _)) => DispatcherConnection::Http { status },
            Err(ureq::Error::Transport(error)) => DispatcherConnection::Unreachable {
                message: error.kind().to_string(),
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
            logger.log(format!(
                "dispatcher_source=manual mode={} server_present={} port={}",
                dispatcher.mode,
                !dispatcher.server.is_empty(),
                dispatcher.port
            ));
            return Ok((dispatcher.clone(), primary_url.to_string()));
        }
        let message = "Dispatcher settings are required unless dispatcher fetching is enabled.";
        logger.log(format!("dispatcher_missing {message}"));
        return Err(SubmissionError::with_log_path(message, logger));
    }
    dispatcher::resolve_with(primary_url, backup_url, |url| {
        logger.log(format!("dispatcher_fetch url={url}"));
        let result = fetch_dispatcher(url);
        match &result {
            Ok(settings) => logger.log(format!("dispatcher_result mode={}", settings.mode)),
            Err(error) => logger.log(format!("dispatcher_fetch_error {}", error.message)),
        }
        result
    })
    .map_err(|error| SubmissionError::with_log_path(error.message, logger))
}

fn fetch_dispatcher(url: &str) -> Result<DispatcherSettings, SubmissionError> {
    let response = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(8))
        .build()
        .get(url)
        .call()
        .map_err(|error| SubmissionError::new(format!("Dispatcher request failed: {error}")))?;
    read_dispatcher_response(response.into_reader())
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
    let compressed = zlib_compress(&plain)?;
    let encrypted = dcpcrypt_transform(&compressed, password, true)?;
    let mut staging =
        tempfile::NamedTempFile::new_in(path.parent().unwrap_or_else(|| Path::new(".")))?;
    staging.write_all(&encrypted)?;
    staging
        .persist(path)
        .map_err(|error| SubmissionError::from(error.error))?;

    Ok(())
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
        remote_path: format!("/{remote_folder}/{file_name}"),
    })
}

fn run_native_sftp(
    plan: &SftpUploadPlan,
    logger: &SubmissionLogger,
    upload: impl FnOnce(&SftpUploadPlan) -> Result<(), SubmissionError>,
) -> Result<u64, SubmissionError> {
    logger.log(format!(
        "native_sftp_start host={} port={} remote_path={}",
        plan.host, plan.port, plan.remote_path
    ));

    match upload(plan) {
        Ok(()) => {
            let submitted_at = crate::return_history::milliseconds(SystemTime::now());
            logger.log("native_sftp_complete");
            Ok(submitted_at)
        }
        Err(error) => {
            logger.log(format!("native_sftp_error {}", error.message));
            Err(error)
        }
    }
}

fn legacy_remote_folder(form_code: &str) -> Option<&str> {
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
    let block = GenericArray::from_mut_slice(block);
    cipher.encrypt_block(block);
}

fn aes_decrypt_block(cipher: &Aes256, block: &mut [u8; 16]) {
    let block = GenericArray::from_mut_slice(block);
    cipher.decrypt_block(block);
}

fn xor_block(block: &mut [u8; 16], chain: &[u8; 16]) {
    for index in 0..16 {
        block[index] ^= chain[index];
    }
}

struct SubmissionLogger {
    path: PathBuf,
}

impl SubmissionLogger {
    fn new(root: &Path) -> Result<Self, SubmissionError> {
        let path = submission_log_path(root);
        fs::create_dir_all(root.join("logfile"))?;
        let logger = Self { path };
        logger.log("logger_ready");

        Ok(logger)
    }

    fn log(&self, message: impl AsRef<str>) {
        if let Ok(mut file) = OpenOptions::new()
            .create(true)
            .append(true)
            // Windows requires read or write access beyond append to lock the file.
            .read(true)
            .open(&self.path)
        {
            if file.lock().is_ok() {
                let _ = writeln!(file, "{} {}", log_timestamp(), message.as_ref());
            }
        }
    }

    fn path_string(&self) -> String {
        path_to_string(&self.path)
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

fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

struct ActiveReturn {
    _file: fs::File,
}

impl Drop for ActiveReturn {
    fn drop(&mut self) {
        // Closing alone can retain a lock while a spawned child has inherited
        // the handle. Release the lease explicitly when this operation ends.
        let _ = self._file.unlock();
    }
}

impl ActiveReturn {
    fn acquire(save_path: &Path) -> Result<Self, SubmissionError> {
        let directory = save_path.parent().unwrap().join(".submission-locks");
        fs::create_dir_all(&directory)?;
        let digest = Sha256::digest(save_path.file_name().unwrap().as_encoded_bytes());
        let name = digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>();
        let file = fs::File::options()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(directory.join(name))?;
        file.try_lock().map_err(|_| SubmissionError::new(
            "This return is already being prepared or submitted, or could not be locked. Try again after the current operation finishes."
        ))?;
        Ok(Self { _file: file })
    }
}

#[cfg(test)]
mod compatibility_tests {
    use super::*;

    const FIXTURE_PASSWORD: &str = "public synthetic compatibility test";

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
            "mode": "legacy_sftp", "fetchDispatcher": false
        })).unwrap();
        let _ = run_submission_with(
            root.path(),
            request,
            || {
                Ok(SubmissionPasswords {
                    dispatcher_secret_password: Some(FIXTURE_PASSWORD.into()),
                    return_copy_password: Some(FIXTURE_PASSWORD.into()),
                })
            },
            |_| panic!("no dispatcher was configured"),
        );
        assert!(copies
            .join("12345678900000-1701A-122025V4#payer@example.com#.xml")
            .is_file());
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
            "mode": "legacy_sftp", "fetchDispatcher": false
        })).unwrap();

        let _ = run_submission_with(
            root.path(),
            request,
            || {
                Ok(SubmissionPasswords {
                    dispatcher_secret_password: Some(FIXTURE_PASSWORD.into()),
                    return_copy_password: Some(FIXTURE_PASSWORD.into()),
                })
            },
            |_| panic!("no dispatcher was configured"),
        );
        assert_eq!(fs::read_to_string(&copy).unwrap(), "original return");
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
                let content = fs::read(&plan.local_path).unwrap();
                assert_eq!(
                    decrypt_native_return_copy(&content, FIXTURE_PASSWORD).unwrap(),
                    payload.as_bytes()
                );
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(receipt.status, SubmissionStatus::Submitted);
        assert!(receipt.save_path.ends_with("12345678900000-1701-2025.xml"));
        let rows = crate::return_history::load_history(root.path()).unwrap();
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
        let rows = crate::return_history::load_history(root).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].submitted_at, submitted_at);
        assert_eq!(receipt["historyId"], rows[0].id);
        let path = root
            .join("submitted-returns")
            .join(format!("{}.json", rows[0].id));
        let persisted: serde_json::Value =
            serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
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
    fn stage_failure_keeps_successful_upload_and_metadata_only_history() {
        let root = tempfile::tempdir().unwrap();
        fs::write(root.path().join("pending-filing-capture"), "no directory").unwrap();
        let (receipt, persisted) = assert_upload_history(root.path());
        assert_eq!(receipt["status"], "submitted");
        assert!(receipt["message"]
            .as_str()
            .unwrap()
            .contains("Carry-forward fields"));
        assert!(persisted.get("snapshot").is_none());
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
                "returnFilename": "return.xml", "formCode": "1601EQ", "tin": "123456789",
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
    fn an_in_flight_return_cannot_be_overwritten_by_another_preparation() {
        let root = tempfile::tempdir().unwrap();
        let save_dir = root.path().join("savefile");
        fs::create_dir_all(&save_dir).unwrap();
        let path = save_dir.join("return.xml");
        fs::write(&path, b"original in-flight return").unwrap();
        let active = ActiveReturn::acquire(&path).unwrap();
        let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
            "xml":"<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename":"return.xml", "formCode":"1601EQ", "tin":"123456789",
            "email":"payer@example.com", "mode":"dry_run", "fetchDispatcher":false
        }))
        .unwrap();
        let result = run_submission(root.path(), request);
        assert!(
            result.is_err(),
            "a concurrent command must fail before overwriting this return"
        );
        assert_eq!(fs::read(&path).unwrap(), b"original in-flight return");
        // A process launch can temporarily inherit/duplicate the file handle.
        let inherited_handle = active._file.try_clone().unwrap();
        drop(active);
        assert!(
            ActiveReturn::acquire(&path).is_ok(),
            "dropping the holder releases the OS lock"
        );
        drop(inherited_handle);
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

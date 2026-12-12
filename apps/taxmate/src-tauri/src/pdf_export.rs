use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::Manager;
use tauri_plugin_fs::FsExt;
use tauri_plugin_opener::OpenerExt;

#[cfg(windows)]
#[path = "pdf_export_windows.rs"]
mod windows;

const RENDER_TIMEOUT: Duration = Duration::from_secs(60);
#[cfg(desktop)]
const MAX_PDF_BYTES: usize = 32 * 1024 * 1024;
const PDF_NETWORK_POLICY: &[u8] = br#"<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">"#;
const PDF_FOOTER_PLACEHOLDER: &str =
    r#"<span class="pdf-report-source" data-pdf-path="">TaxMate PH</span>"#;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfExportRequest {
    pub form_code: String,
    pub paper_size: String,
    pub html: String,
    pub suggested_filename: String,
    pub output_path: Option<String>,
    pub job_id: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfExportReceipt {
    pub status: String,
    pub paper_size: String,
    pub path: String,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfExportError {
    pub message: String,
    pub log_path: Option<String>,
}

impl PdfExportError {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            log_path: None,
        }
    }
}

pub fn validate_export_request(request: &PdfExportRequest) -> Result<(), PdfExportError> {
    if !matches!(
        request.form_code.as_str(),
        "0605"
            | "0619E"
            | "0619F"
            | "1600"
            | "1600PTv2018"
            | "1600VTv2018"
            | "1600WP"
            | "1601C"
            | "1601Cv2018"
            | "1601E"
            | "1601EQ"
            | "1601F"
            | "1601FQ"
            | "1602"
            | "1602Qv2018"
            | "1603"
            | "1603Qv2018"
            | "1604C"
            | "1604CF"
            | "1604E"
            | "1604Ev2018"
            | "1604F"
            | "1606"
            | "1621"
            | "1700"
            | "1700v2018"
            | "1701"
            | "1701v2018"
            | "1701A"
            | "1701MS"
            | "1701Q"
            | "1701Qv2018"
            | "1702EX"
            | "1702EXv2018"
            | "1702EXv2018C"
            | "1702MX"
            | "1702MXv2018"
            | "1702MXv2018C"
            | "1702Q"
            | "1702Qv2008C"
            | "1702Qv2018C"
            | "1702RT"
            | "1702RTv2018"
            | "1702RTv2018C"
            | "1704"
            | "1706"
            | "1707"
            | "1707A"
            | "1707Av2021"
            | "1707v2018"
            | "1707v2021"
            | "1800"
            | "1800v2018"
            | "1801"
            | "1801v2018"
            | "2000"
            | "2000OT"
            | "2000OTv2018"
            | "2000v2018"
            | "2200A"
            | "2200AN"
            | "2200ANv2018"
            | "2200Av2020"
            | "2200Cv2018"
            | "2200M"
            | "2200Mv2018"
            | "2200P"
            | "2200Pv2020"
            | "2200S"
            | "2200T"
            | "2200Tv2020"
            | "2550M"
            | "2550Q"
            | "2550Qv2024"
            | "2551"
            | "2551Qv2018"
            | "2551M"
            | "2552"
            | "2552v2018"
            | "2553"
    ) {
        return Err(PdfExportError::new(format!(
            "Unsupported form code: {}",
            request.form_code
        )));
    }

    if !matches!(
        request.paper_size.as_str(),
        "letter" | "a4" | "long" | "legal"
    ) {
        return Err(PdfExportError::new(format!(
            "Unsupported paper size: {}",
            request.paper_size
        )));
    }

    if !request.html.trim_start().starts_with("<!doctype html>") {
        return Err(PdfExportError::new(
            "PDF export requires a complete HTML document.",
        ));
    }

    if request.suggested_filename.contains('/') || request.suggested_filename.contains('\\') {
        return Err(PdfExportError::new(
            "Suggested PDF filename must not contain path separators.",
        ));
    }

    Ok(())
}

pub fn build_chromium_args(input_url: &str, output_pdf: &str, profile_path: &str) -> Vec<String> {
    vec![
        "--headless=new".into(),
        format!("--user-data-dir={profile_path}"),
        "--no-first-run".into(),
        "--disable-gpu".into(),
        "--no-pdf-header-footer".into(),
        format!("--print-to-pdf={output_pdf}"),
        "--print-to-pdf-no-header".into(),
        "--run-all-compositor-stages-before-draw".into(),
        "--virtual-time-budget=1000".into(),
        input_url.into(),
    ]
}

pub fn find_chromium_renderer(candidates: &[String]) -> Option<String> {
    candidates
        .iter()
        .find(|candidate| Path::new(candidate.as_str()).exists())
        .cloned()
}

pub fn resolve_output_path(request: &PdfExportRequest) -> Option<PathBuf> {
    let mut output_path = request
        .output_path
        .as_ref()
        .filter(|path| !path.trim().is_empty())
        .map(PathBuf::from)?;

    if output_path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| !extension.eq_ignore_ascii_case("pdf"))
        .unwrap_or(true)
    {
        output_path.set_extension("pdf");
    }

    Some(output_path)
}

fn authorize_output_path(
    output_path: Option<PathBuf>,
    is_allowed: impl FnOnce(&Path) -> bool,
) -> Result<Option<PathBuf>, PdfExportError> {
    let Some(path) = output_path else {
        return Ok(None);
    };
    let Some((parent, filename)) = path
        .parent()
        .zip(path.file_name())
        .filter(|_| path.is_absolute())
    else {
        return Err(PdfExportError::new(
            "Choose an absolute PDF destination in the save dialog.",
        ));
    };
    let parent = parent.canonicalize().map_err(|error| {
        PdfExportError::new(format!("Could not locate the PDF destination: {error}"))
    })?;
    let destination = parent.join(filename);
    if !is_allowed(&destination) {
        return Err(PdfExportError::new(
            "Choose the PDF destination in the save dialog.",
        ));
    }
    if destination.to_str().is_none() {
        return Err(PdfExportError::new(
            "The selected PDF destination is not valid Unicode.",
        ));
    }
    Ok(Some(destination))
}

#[cfg(test)]
#[test]
fn export_grant_must_match_the_normalized_pdf_path() {
    let directory = tempfile::tempdir().unwrap();
    let picked = directory.path().canonicalize().unwrap().join("return");
    let normalized = picked.with_extension("pdf");
    assert!(authorize_output_path(Some(normalized.clone()), |path| path == picked).is_err());
    assert_eq!(
        authorize_output_path(Some(normalized.clone()), |path| path == normalized).unwrap(),
        Some(normalized)
    );
}

#[cfg(not(windows))]
fn chromium_candidates() -> Vec<String> {
    vec![
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome".into(),
        "/Applications/Chromium.app/Contents/MacOS/Chromium".into(),
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge".into(),
        "/usr/bin/google-chrome".into(),
        "/usr/bin/chromium".into(),
        "/usr/bin/chromium-browser".into(),
        "/usr/bin/microsoft-edge".into(),
    ]
}

#[derive(Default)]
struct JobState {
    canceled: bool,
    finished: bool,
}

#[derive(Default)]
pub struct PdfExportJob(Mutex<JobState>);

impl PdfExportJob {
    pub fn cancel(&self) -> bool {
        let mut state = self.0.lock().unwrap_or_else(|error| error.into_inner());
        if state.finished {
            return false;
        }
        state.canceled = true;
        true
    }

    fn check_canceled(&self) -> Result<(), PdfExportError> {
        if self
            .0
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .canceled
        {
            Err(PdfExportError::new("PDF export canceled."))
        } else {
            Ok(())
        }
    }
}

fn jobs() -> &'static Mutex<HashMap<String, Arc<PdfExportJob>>> {
    static JOBS: OnceLock<Mutex<HashMap<String, Arc<PdfExportJob>>>> = OnceLock::new();
    JOBS.get_or_init(|| Mutex::new(HashMap::new()))
}

static ACTIVE_RENDERS: AtomicUsize = AtomicUsize::new(0);

struct RenderPermit;

impl RenderPermit {
    fn acquire() -> Result<Self, PdfExportError> {
        ACTIVE_RENDERS
            .fetch_update(Ordering::Relaxed, Ordering::Relaxed, |active| {
                (active < 2).then_some(active + 1)
            })
            .map(|_| Self)
            .map_err(|_| {
                PdfExportError::new("Other PDF exports are still running. Please try again.")
            })
    }
}

impl Drop for RenderPermit {
    fn drop(&mut self) {
        ACTIVE_RENDERS.fetch_sub(1, Ordering::Relaxed);
    }
}

struct GeneratedPdf {
    window_label: String,
    job_id: String,
    path: PathBuf,
}

#[derive(Default)]
pub struct PendingGeneratedPdf(Mutex<Option<GeneratedPdf>>);

impl PendingGeneratedPdf {
    fn remember(&self, window_label: String, job_id: String, path: PathBuf) {
        *self.0.lock().unwrap_or_else(|error| error.into_inner()) = Some(GeneratedPdf {
            window_label,
            job_id,
            path,
        });
    }

    fn take(&self, window_label: &str, job_id: &str) -> Option<PathBuf> {
        let mut pending = self.0.lock().unwrap_or_else(|error| error.into_inner());
        if pending
            .as_ref()
            .is_some_and(|pdf| pdf.window_label == window_label && pdf.job_id == job_id)
        {
            return pending.take().map(|pdf| pdf.path);
        }
        None
    }
}

// Certificates arrive as finished PDF bytes. Publish them under the same
// save-dialog grant and one-use viewer token as rendered returns.
#[cfg(desktop)]
fn publish_certificate_pdf(
    path: PathBuf,
    bytes: &[u8],
    is_allowed: impl FnOnce(&Path) -> bool,
) -> Result<PathBuf, PdfExportError> {
    if bytes.len() > MAX_PDF_BYTES
        || !bytes.starts_with(b"%PDF-")
        || !path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
    {
        return Err(PdfExportError::new(
            "Choose a .pdf file for the generated certificate.",
        ));
    }
    let path = authorize_output_path(Some(path), is_allowed)?
        .ok_or_else(|| PdfExportError::new("Choose a PDF destination."))?;
    prepare_pdf_publication(bytes, Some(&path))
        .and_then(|temporary| publish_pdf(temporary, Some(path)))
        .map_err(|error| PdfExportError::new(format!("Could not save the certificate: {error}")))
}

#[cfg(desktop)]
#[tauri::command]
pub async fn save_certificate_pdf(
    window: tauri::WebviewWindow,
    path: PathBuf,
    bytes: Vec<u8>,
    job_id: String,
) -> Result<(), PdfExportError> {
    if window.label() != "main" || job_id.is_empty() {
        return Err(PdfExportError::new("Invalid certificate export."));
    }
    let app = window.app_handle().clone();
    let saved = tauri::async_runtime::spawn_blocking(move || {
        publish_certificate_pdf(path, &bytes, |destination| {
            app.try_fs_scope()
                .is_some_and(|scope| scope.is_allowed(destination))
        })
    })
    .await
    .map_err(|error| PdfExportError::new(format!("Could not save the certificate: {error}")))??;
    window
        .state::<PendingGeneratedPdf>()
        .remember(window.label().to_owned(), job_id, saved);
    Ok(())
}

#[cfg(all(desktop, test))]
#[test]
fn certificate_pdf_requires_a_granted_pdf_destination_before_replacing_a_file() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory
        .path()
        .canonicalize()
        .unwrap()
        .join("Form 2307.PDF");
    let bytes = b"%PDF-1.7\n%%EOF";
    std::fs::write(&path, b"prior").unwrap();
    assert!(publish_certificate_pdf(path.clone(), bytes, |_| false).is_err());
    assert!(publish_certificate_pdf(path.clone(), b"invalid", |_| true).is_err());
    assert!(publish_certificate_pdf(path.with_extension("txt"), bytes, |_| true).is_err());
    assert_eq!(std::fs::read(&path).unwrap(), b"prior");
    assert_eq!(
        publish_certificate_pdf(path.clone(), bytes, |p| p == path).unwrap(),
        path
    );
    assert_eq!(std::fs::read(path).unwrap(), bytes);
}

#[tauri::command]
pub async fn open_generated_pdf(
    window: tauri::WebviewWindow,
    pending: tauri::State<'_, PendingGeneratedPdf>,
    job_id: String,
) -> Result<(), PdfExportError> {
    let path = pending
        .take(window.label(), &job_id)
        .ok_or_else(|| PdfExportError::new("This PDF export is no longer available to open."))?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if !path.is_absolute()
            || !path
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
            || !std::fs::symlink_metadata(&path).is_ok_and(|metadata| metadata.is_file())
        {
            return Err(PdfExportError::new("The saved PDF is no longer available."));
        }
        app.opener()
            .open_path(path.to_string_lossy(), None::<&str>)
            .map_err(|error| PdfExportError::new(error.to_string()))
    })
    .await
    .map_err(|error| PdfExportError::new(format!("Could not start the PDF viewer: {error}")))?
}

#[cfg(test)]
#[test]
fn only_the_exporting_window_can_open_a_saved_pdf_once() {
    let pending = PendingGeneratedPdf::default();
    let path = PathBuf::from("/tmp/.taxmate-audit/generated return.pdf");
    pending.remember("main".into(), "completed".into(), path.clone());
    assert_eq!(pending.take("other", "completed"), None);
    assert_eq!(pending.take("main", "unpublished"), None);
    assert_eq!(pending.take("main", "completed"), Some(path));
    assert_eq!(pending.take("main", "completed"), None);
}

#[tauri::command]
pub fn cancel_pdf_export(job_id: String) -> bool {
    jobs()
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .get(&job_id)
        .map(|job| job.cancel())
        .unwrap_or(false)
}

fn prepare_export_directory() -> Result<tempfile::TempDir, PdfExportError> {
    let mut random_bytes = [0; 16];
    getrandom::fill(&mut random_bytes).map_err(|error| {
        PdfExportError::new(format!(
            "Could not generate a PDF export directory ID: {error}"
        ))
    })?;
    let id = uuid::Builder::from_random_bytes(random_bytes).into_uuid();
    let directory_name = format!("{:X}", id.braced());
    let mut builder = tempfile::Builder::new();
    builder.prefix(&directory_name).rand_bytes(0);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        builder.permissions(std::fs::Permissions::from_mode(0o700));
    }
    builder
        .tempdir()
        .map_err(|error| PdfExportError::new(format!("Could not prepare PDF export: {error}")))
}

#[cfg(all(test, unix))]
#[test]
fn export_staging_is_private_to_the_current_user() {
    use std::os::unix::fs::PermissionsExt;

    let directory = prepare_export_directory().unwrap();
    let mode = std::fs::metadata(directory.path())
        .unwrap()
        .permissions()
        .mode();
    assert_eq!(mode & 0o077, 0);
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfExportProgress {
    pub completed_steps: u8,
    pub total_steps: u8,
    pub stage: String,
}

// Channel itself implements CommandArg rather than Deserialize, so Tauri's
// blanket Option deserialization cannot handle an optional Channel directly.
#[derive(Default)]
pub struct OptionalPdfProgress(Option<tauri::ipc::Channel<PdfExportProgress>>);

impl<'de, R: tauri::Runtime> tauri::ipc::CommandArg<'de, R> for OptionalPdfProgress {
    fn from_command(
        command: tauri::ipc::CommandItem<'de, R>,
    ) -> Result<Self, tauri::ipc::InvokeError> {
        let webview = command.message.webview();
        let id: Option<tauri::ipc::JavaScriptChannelId> = Deserialize::deserialize(command)
            .map_err(|error| tauri::ipc::InvokeError::from(error.to_string()))?;
        Ok(Self(id.map(|id| id.channel_on(webview))))
    }
}

pub fn render_pdf_export(
    request: PdfExportRequest,
    renderer: &str,
    job: &PdfExportJob,
) -> Result<PdfExportReceipt, PdfExportError> {
    render_pdf_export_with_progress(request, renderer, job, |_| {})
}

pub fn render_pdf_export_with_progress(
    request: PdfExportRequest,
    renderer: &str,
    job: &PdfExportJob,
    on_progress: impl Fn(PdfExportProgress),
) -> Result<PdfExportReceipt, PdfExportError> {
    render_pdf_export_with(
        request,
        job,
        on_progress,
        |input_url, staged_pdf, directory| {
            render_with_chromium(renderer, input_url, staged_pdf, directory, job)
        },
    )
}

fn render_pdf_export_with(
    request: PdfExportRequest,
    job: &PdfExportJob,
    on_progress: impl Fn(PdfExportProgress),
    render: impl FnOnce(&tauri::Url, &Path, &Path) -> Result<(), PdfExportError>,
) -> Result<PdfExportReceipt, PdfExportError> {
    validate_export_request(&request)?;
    job.check_canceled()?;
    let output_path = resolve_output_path(&request);
    let directory = prepare_export_directory()?;
    let input_path = directory.path().join("return.html");
    let staged_pdf = directory.path().join("return.pdf");
    let input_url = tauri::Url::from_file_path(&input_path)
        .map_err(|_| PdfExportError::new("Could not convert export HTML path to a file URL."))?;
    let pdf_url = tauri::Url::from_file_path(&staged_pdf)
        .map_err(|_| PdfExportError::new("Could not convert temporary PDF path to a file URL."))?;
    write_render_input(&input_path, &request.html, &pdf_url)
        .map_err(|error| PdfExportError::new(format!("Could not write export HTML: {error}")))?;
    {
        let state = job.0.lock().unwrap_or_else(|error| error.into_inner());
        if state.canceled {
            return Err(PdfExportError::new("PDF export canceled."));
        }
        on_progress(PdfExportProgress {
            completed_steps: 5,
            total_steps: 7,
            stage: "Rendering PDF".into(),
        });
    }
    render(&input_url, &staged_pdf, directory.path())?;
    job.check_canceled()?;
    if !staged_pdf.is_file() {
        return Err(PdfExportError::new(
            "PDF renderer finished but did not create the output file.",
        ));
    }
    {
        let state = job.0.lock().unwrap_or_else(|error| error.into_inner());
        if state.canceled {
            return Err(PdfExportError::new("PDF export canceled."));
        }
        on_progress(PdfExportProgress {
            completed_steps: 6,
            total_steps: 7,
            stage: "Saving PDF".into(),
        });
    }
    let temporary = std::fs::File::open(&staged_pdf)
        .and_then(|file| prepare_pdf_publication(file, output_path.as_deref()))
        .map_err(|error| PdfExportError::new(format!("Could not save PDF: {error}")))?;

    // An accepted cancellation cannot race with the final atomic replacement.
    let mut state = job.0.lock().unwrap_or_else(|error| error.into_inner());
    if state.canceled {
        return Err(PdfExportError::new("PDF export canceled."));
    }
    let output_path = publish_pdf(temporary, output_path)
        .map_err(|error| PdfExportError::new(format!("Could not save PDF: {error}")))?;
    state.finished = true;
    drop(state);
    on_progress(PdfExportProgress {
        completed_steps: 7,
        total_steps: 7,
        stage: "PDF saved".into(),
    });
    Ok(PdfExportReceipt {
        status: "exported".into(),
        paper_size: request.paper_size,
        path: output_path.to_string_lossy().into_owned(),
        message: "PDF exported.".into(),
    })
}

#[cfg(test)]
#[test]
fn render_input_footer_contains_the_temporary_pdf_url() {
    let source = PDF_FOOTER_PLACEHOLDER;
    let request = PdfExportRequest {
        form_code: "0605".into(),
        paper_size: "long".into(),
        html: format!("<!doctype html><html><body><p>TaxMate PH</p>{source}{source}</body></html>"),
        suggested_filename: "0605.pdf".into(),
        output_path: None,
        job_id: None,
    };
    let receipt = render_pdf_export_with(
        request,
        &PdfExportJob::default(),
        |_| {},
        |input, pdf, _| {
            let html = std::fs::read_to_string(input.to_file_path().unwrap()).unwrap();
            let pdf_url = tauri::Url::from_file_path(pdf).unwrap();
            let directory = pdf_url.path_segments().unwrap().rev().nth(1).unwrap();
            let id = directory
                .strip_prefix("%7B")
                .and_then(|name| name.strip_suffix("%7D"))
                .expect("temporary directory should have URL-encoded braces");
            assert_eq!(uuid::Uuid::parse_str(id).unwrap().get_version_num(), 4);
            let footer =
                format!(r#"<span class="pdf-report-source pdf-report-path">{pdf_url}</span>"#);
            assert_eq!(html.matches(&footer).count(), 2);
            assert!(html.contains("<p>TaxMate PH</p>"));
            assert!(html.contains("Content-Security-Policy"));
            std::fs::write(pdf, b"test PDF").unwrap();
            Ok(())
        },
    )
    .unwrap();
    std::fs::remove_file(receipt.path).unwrap();
}

fn write_render_input(path: &Path, html: &str, pdf_url: &tauri::Url) -> std::io::Result<()> {
    use std::io::Write;

    let (doctype, content) = html.trim_start().split_at("<!doctype html>".len());
    let mut file = std::fs::File::create(path)?;
    file.write_all(doctype.as_bytes())?;
    file.write_all(PDF_NETWORK_POLICY)?;
    let mut parts = content.split(PDF_FOOTER_PLACEHOLDER);
    file.write_all(parts.next().unwrap_or_default().as_bytes())?;
    if let Some(next_part) = parts.next() {
        let pdf_path = pdf_url.as_str().replace('&', "&amp;");
        let footer =
            format!(r#"<span class="pdf-report-source pdf-report-path">{pdf_path}</span>"#);
        for part in std::iter::once(next_part).chain(parts) {
            file.write_all(footer.as_bytes())?;
            file.write_all(part.as_bytes())?;
        }
    }
    Ok(())
}

fn prepare_pdf_publication(
    mut source: impl Read,
    output_path: Option<&Path>,
) -> std::io::Result<tempfile::NamedTempFile> {
    let mut builder = tempfile::Builder::new();
    builder.prefix("taxmate-workpaper-").suffix(".pdf");
    let mut temporary = match output_path.and_then(Path::parent) {
        Some(parent) => builder.tempfile_in(if parent.as_os_str().is_empty() {
            Path::new(".")
        } else {
            parent
        })?,
        None => builder.tempfile()?,
    };
    std::io::copy(&mut source, temporary.as_file_mut())?;
    temporary.as_file().sync_all()?;
    Ok(temporary)
}

fn publish_pdf(
    temporary: tempfile::NamedTempFile,
    output_path: Option<PathBuf>,
) -> std::io::Result<PathBuf> {
    match output_path {
        Some(destination) => {
            temporary.persist(&destination)?;
            Ok(destination)
        }
        None => temporary.keep().map(|(_, path)| path).map_err(Into::into),
    }
}

fn render_with_chromium(
    renderer: &str,
    input_url: &tauri::Url,
    staged_pdf: &Path,
    directory: &Path,
    job: &PdfExportJob,
) -> Result<(), PdfExportError> {
    let log_path = directory.join("renderer.log");
    let log_file = std::fs::File::create(&log_path).map_err(|error| {
        PdfExportError::new(format!("Could not prepare PDF renderer log: {error}"))
    })?;
    // Give this render its own browser process even when Chrome or Edge is open.
    let profile_path = directory.join("chromium-profile");
    let args = build_chromium_args(
        input_url.as_str(),
        &staged_pdf.to_string_lossy(),
        &profile_path.to_string_lossy(),
    );
    let child = std::process::Command::new(renderer)
        .args(args)
        .stdout(std::process::Stdio::null())
        .stderr(log_file)
        .spawn()
        .map_err(|error| PdfExportError::new(format!("Could not start PDF renderer: {error}")))?;
    let status = wait_for_renderer(child, job, Instant::now() + RENDER_TIMEOUT)?;
    job.check_canceled()?;
    if !status.success() {
        let mut stderr = Vec::new();
        if let Ok(log) = std::fs::File::open(log_path) {
            let _ = log.take(16 * 1024).read_to_end(&mut stderr);
        }
        return Err(PdfExportError::new(format!(
            "PDF renderer exited with {}. {}",
            status,
            String::from_utf8_lossy(&stderr).trim()
        )));
    }
    Ok(())
}

fn wait_for_renderer(
    mut child: std::process::Child,
    job: &PdfExportJob,
    deadline: Instant,
) -> Result<std::process::ExitStatus, PdfExportError> {
    let result = (|| loop {
        job.check_canceled()?;
        if let Some(status) = child.try_wait().map_err(|error| {
            PdfExportError::new(format!("Could not wait for PDF renderer: {error}"))
        })? {
            return Ok(status);
        }
        if Instant::now() >= deadline {
            return Err(PdfExportError::new("PDF rendering timed out."));
        }
        std::thread::sleep(Duration::from_millis(20));
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

#[cfg(all(test, unix))]
#[test]
fn stalled_renderer_is_terminated_at_the_deadline() {
    let child = std::process::Command::new("/bin/sleep")
        .arg("5")
        .spawn()
        .unwrap();
    let started = Instant::now();
    let result = wait_for_renderer(
        child,
        &PdfExportJob::default(),
        started + Duration::from_millis(20),
    );
    assert_eq!(result.unwrap_err().message, "PDF rendering timed out.");
    assert!(started.elapsed() < Duration::from_secs(2));
}

#[tauri::command]
pub async fn export_form_pdf(
    window: tauri::WebviewWindow,
    mut request: PdfExportRequest,
    on_progress: OptionalPdfProgress,
) -> Result<PdfExportReceipt, PdfExportError> {
    if cfg!(mobile) {
        return Err(PdfExportError::new("PDF export requires the desktop app."));
    }
    validate_export_request(&request)?;
    let selected_path = resolve_output_path(&request);
    let output_path = authorize_output_path(selected_path.clone(), |path| {
        window
            .try_fs_scope()
            .is_some_and(|scope| scope.is_allowed(path))
    })?;
    request.output_path = output_path
        .as_ref()
        .map(|path| path.to_string_lossy().into_owned());
    let job_id = request.job_id.clone();
    let mut receipt =
        run_export_form_pdf(window.app_handle().clone(), request, on_progress).await?;
    if let Some(output_path) = output_path {
        if let Some(id) = job_id {
            window.state::<PendingGeneratedPdf>().remember(
                window.label().to_owned(),
                id,
                output_path,
            );
        }
    }
    if let Some(selected_path) = selected_path {
        receipt.path = selected_path.to_string_lossy().into_owned();
    }
    Ok(receipt)
}

#[cfg(desktop)]
#[tauri::command]
pub async fn export_form_pdf_bytes(
    window: tauri::WebviewWindow,
    mut request: PdfExportRequest,
    on_progress: OptionalPdfProgress,
) -> Result<tauri::ipc::Response, PdfExportError> {
    if window.label() != "main" || request.output_path.is_some() {
        return Err(PdfExportError::new(
            "This PDF export uses a TaxMate-owned destination.",
        ));
    }
    validate_export_request(&request)?;
    let directory = tempfile::Builder::new()
        .prefix("taxmate-agent-pdf-")
        .tempdir()
        .map_err(|error| PdfExportError::new(format!("Could not stage PDF export: {error}")))?;
    let path = directory.path().join("return.pdf");
    request.output_path = Some(
        path.to_str()
            .ok_or_else(|| PdfExportError::new("PDF staging path is unavailable."))?
            .to_owned(),
    );
    run_export_form_pdf(window.app_handle().clone(), request, on_progress).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let _directory = directory;
        read_agent_pdf(&path).map(tauri::ipc::Response::new)
    })
    .await
    .map_err(|error| PdfExportError::new(format!("PDF transfer worker failed: {error}")))?
}

#[cfg(desktop)]
fn read_agent_pdf(path: &Path) -> Result<Vec<u8>, PdfExportError> {
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .and_then(|file| file.take(MAX_PDF_BYTES as u64 + 1).read_to_end(&mut bytes))
        .map_err(|error| PdfExportError::new(format!("Could not read generated PDF: {error}")))?;
    if bytes.len() > MAX_PDF_BYTES {
        return Err(PdfExportError::new(
            "Generated PDF exceeds the 32 MiB bridge limit.",
        ));
    }
    if !bytes.starts_with(b"%PDF-") {
        return Err(PdfExportError::new(
            "Renderer did not produce a valid PDF file.",
        ));
    }
    Ok(bytes)
}

#[cfg(all(test, desktop))]
#[test]
fn agent_pdf_read_requires_a_pdf_header_and_rejects_oversized_output() {
    let file = tempfile::NamedTempFile::new().unwrap();
    std::fs::write(file.path(), b"invalid").unwrap();
    assert!(read_agent_pdf(file.path())
        .unwrap_err()
        .message
        .contains("valid PDF"));
    let pdf = b"%PDF-1.7\n";
    std::fs::write(file.path(), pdf).unwrap();
    assert_eq!(read_agent_pdf(file.path()).unwrap(), pdf);
    file.as_file().set_len(MAX_PDF_BYTES as u64 + 1).unwrap();
    assert!(read_agent_pdf(file.path())
        .unwrap_err()
        .message
        .contains("32 MiB"));
}

async fn run_export_form_pdf(
    app: tauri::AppHandle,
    request: PdfExportRequest,
    on_progress: OptionalPdfProgress,
) -> Result<PdfExportReceipt, PdfExportError> {
    let permit = RenderPermit::acquire()?;
    let job = Arc::new(PdfExportJob::default());
    let job_id = request.job_id.clone();
    if let Some(id) = &job_id {
        let mut registered = jobs().lock().unwrap_or_else(|error| error.into_inner());
        if registered.contains_key(id) {
            return Err(PdfExportError::new(
                "A PDF export with this job ID is already running.",
            ));
        }
        registered.insert(id.clone(), job.clone());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        let progress = |progress| {
            if let Some(channel) = &on_progress.0 {
                let _ = channel.send(progress);
            }
        };
        let explicit_renderer = std::env::var("EBIRFORMS_PDF_RENDERER").ok();
        if let Some(renderer) = explicit_renderer.filter(|path| !path.trim().is_empty()) {
            return render_pdf_export_with_progress(request, &renderer, &job, progress);
        }
        render_with_default_engine(&app, request, &job, progress)
    })
    .await
    .map_err(|error| PdfExportError::new(format!("PDF export worker failed: {error}")));
    if let Some(id) = &job_id {
        jobs()
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .remove(id);
    }
    result?
}

fn render_with_default_engine(
    _app: &tauri::AppHandle,
    request: PdfExportRequest,
    job: &PdfExportJob,
    on_progress: impl Fn(PdfExportProgress),
) -> Result<PdfExportReceipt, PdfExportError> {
    #[cfg(windows)]
    return render_pdf_export_with(request, job, on_progress, |input_url, staged_pdf, _| {
        windows::render_with_webview(_app, input_url, staged_pdf, job)
    });

    #[cfg(not(windows))]
    {
        let renderer = find_chromium_renderer(&chromium_candidates()).ok_or_else(|| {
            PdfExportError::new("PDF renderer was not found. Install Chrome, Chromium, or Edge, or set EBIRFORMS_PDF_RENDERER to the browser binary.")
        })?;
        render_pdf_export_with_progress(request, &renderer, job, on_progress)
    }
}

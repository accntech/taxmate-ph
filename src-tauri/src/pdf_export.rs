use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::Manager;
use tauri_plugin_fs::FsExt;
use tauri_plugin_opener::OpenerExt;

#[cfg(windows)]
#[path = "pdf_export_windows.rs"]
mod windows;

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

pub fn resolve_output_path(request: &PdfExportRequest) -> std::path::PathBuf {
    let mut output_path = request
        .output_path
        .as_ref()
        .filter(|path| !path.trim().is_empty())
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join(&request.suggested_filename));

    if output_path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| !extension.eq_ignore_ascii_case("pdf"))
        .unwrap_or(true)
    {
        output_path.set_extension("pdf");
    }

    output_path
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
    let mut builder = tempfile::Builder::new();
    builder.prefix("taxmate-workpaper-");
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

fn fill_print_source_url(html: String, input_url: &tauri::Url) -> String {
    const FOOTER_SOURCE: &str =
        r#"<span class="pdf-report-source">__EBIRFORMS_PRINT_SOURCE_URL__</span>"#;
    if !html.contains(FOOTER_SOURCE) {
        return html;
    }

    // File URLs already percent-encode angle brackets. Escape ampersands too
    // so a directory name such as "&copy;" displays literally in HTML text.
    let url_text = input_url.as_str().replace('&', "&amp;");
    let source = format!(r#"<span class="pdf-report-source">{url_text}</span>"#);
    html.replace(FOOTER_SOURCE, &source)
}

#[cfg(test)]
#[test]
fn print_source_url_escapes_the_path_and_preserves_literal_form_values() {
    let input = tauri::Url::parse("file:///private/A&copy;/return.html").unwrap();
    let value = "<p>__EBIRFORMS_PRINT_SOURCE_URL__</p>";
    let source = r#"<span class="pdf-report-source">__EBIRFORMS_PRINT_SOURCE_URL__</span>"#;
    let expected =
        r#"<span class="pdf-report-source">file:///private/A&amp;copy;/return.html</span>"#;

    assert_eq!(fill_print_source_url(value.to_owned(), &input), value);
    assert_eq!(
        fill_print_source_url(format!("{value}{source}{source}"), &input),
        format!("{value}{expected}{expected}")
    );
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
    std::fs::write(&input_path, fill_print_source_url(request.html, &input_url))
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
    // Cancellation and publication share this lock: an accepted cancellation
    // cannot race with replacing an existing destination.
    let mut state = job.0.lock().unwrap_or_else(|error| error.into_inner());
    if state.canceled {
        return Err(PdfExportError::new("PDF export canceled."));
    }
    on_progress(PdfExportProgress {
        completed_steps: 6,
        total_steps: 7,
        stage: "Saving PDF".into(),
    });
    std::fs::copy(&staged_pdf, &output_path)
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
    let mut child = std::process::Command::new(renderer)
        .args(args)
        .stdout(std::process::Stdio::null())
        .stderr(log_file)
        .spawn()
        .map_err(|error| PdfExportError::new(format!("Could not start PDF renderer: {error}")))?;
    let status = loop {
        if let Err(error) = job.check_canceled() {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(PdfExportError::new(format!(
                    "Could not wait for PDF renderer: {error}"
                )));
            }
        }
    };
    job.check_canceled()?;
    if !status.success() {
        let stderr = std::fs::read_to_string(log_path).unwrap_or_default();
        return Err(PdfExportError::new(format!(
            "PDF renderer exited with {}. {}",
            status,
            stderr.trim()
        )));
    }
    Ok(())
}

#[tauri::command]
pub async fn export_form_pdf(
    window: tauri::WebviewWindow,
    request: PdfExportRequest,
    on_progress: OptionalPdfProgress,
) -> Result<PdfExportReceipt, PdfExportError> {
    validate_export_request(&request)?;
    let job = Arc::new(PdfExportJob::default());
    let job_id = request.job_id.clone();
    let app = window.app_handle().clone();
    let chosen_in_dialog = request.output_path.as_ref().is_some_and(|path| {
        window
            .try_fs_scope()
            .is_some_and(|scope| scope.is_allowed(path))
    });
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
    let receipt = result??;
    if chosen_in_dialog {
        if let Some(id) = job_id {
            window.state::<PendingGeneratedPdf>().remember(
                window.label().to_owned(),
                id,
                PathBuf::from(&receipt.path),
            );
        }
    }
    Ok(receipt)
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

use super::{PdfExportError, PdfExportJob, RENDER_TIMEOUT};
use base64::prelude::*;
use std::cell::Cell;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use webview2_com::{
    take_pwstr, CallDevToolsProtocolMethodCompletedHandler, NavigationCompletedEventHandler,
    NavigationStartingEventHandler,
};
use windows_core_webview::{w, HSTRING, PWSTR};

type PrintResult = Result<String, PdfExportError>;

#[derive(serde::Deserialize)]
struct PrintedPdf {
    stream: String,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PdfChunk {
    data: String,
    #[serde(default)]
    base64_encoded: bool,
    eof: bool,
}

pub(super) fn render_with_webview(
    app: &AppHandle,
    input_url: &Url,
    staged_pdf: &Path,
    job: &PdfExportJob,
) -> Result<(), PdfExportError> {
    static NEXT_WINDOW: AtomicU64 = AtomicU64::new(0);
    let label = format!("pdf-export-{}", NEXT_WINDOW.fetch_add(1, Ordering::Relaxed));
    let blank = Url::parse("about:blank").expect("valid blank page URL");
    let allowed_url = input_url.clone();
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::External(blank.clone()))
        .visible(false)
        .focused(false)
        .disable_javascript()
        .on_navigation(move |url| url == &blank || url == &allowed_url)
        .build()
        .map_err(webview_error)?;

    let deadline = Instant::now() + RENDER_TIMEOUT;
    let result = (|| {
        let (send, receive) = mpsc::channel();
        let input_url = input_url.to_string();
        window
            .with_webview(move |webview| {
                if let Err(error) = start_print(webview, &input_url, send.clone()) {
                    let _ = send.send(Err(webview_error(error)));
                }
            })
            .map_err(webview_error)?;

        let response = wait_for_response(receive, job, deadline)?;
        let printed: PrintedPdf = serde_json::from_str(&response).map_err(webview_error)?;
        save_print_stream(&window, &printed.stream, staged_pdf, job, deadline)
    })();
    let _ = window.destroy();
    result
}

fn wait_for_response(
    receive: Receiver<PrintResult>,
    job: &PdfExportJob,
    deadline: Instant,
) -> PrintResult {
    loop {
        job.check_canceled()?;
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(PdfExportError::new("Windows PDF rendering timed out."));
        }
        match receive.recv_timeout(remaining.min(Duration::from_millis(50))) {
            Ok(result) => return result,
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => {
                return Err(PdfExportError::new("The Windows PDF renderer closed."));
            }
        }
    }
}

fn save_print_stream(
    window: &WebviewWindow,
    stream: &str,
    staged_pdf: &Path,
    job: &PdfExportJob,
    deadline: Instant,
) -> Result<(), PdfExportError> {
    let request = serde_json::json!({ "handle": stream, "size": 64 * 1024 }).to_string();
    let mut file = BufWriter::new(std::fs::File::create(staged_pdf).map_err(webview_error)?);
    let mut header = Vec::with_capacity(5);
    loop {
        let (send, receive) = mpsc::channel();
        let request = request.clone();
        window
            .with_webview(move |webview| {
                let callback_send = send.clone();
                let callback = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(
                    move |status, response| {
                        let _ =
                            callback_send.send(status.map(|()| response).map_err(webview_error));
                        Ok(())
                    },
                ));
                // Each WebView2 call stays on the UI thread. File I/O runs on the export worker.
                let result = unsafe {
                    webview.controller().CoreWebView2().and_then(|core| {
                        core.CallDevToolsProtocolMethod(
                            w!("IO.read"),
                            &HSTRING::from(request),
                            &callback,
                        )
                    })
                };
                if let Err(error) = result {
                    let _ = send.send(Err(webview_error(error)));
                }
            })
            .map_err(webview_error)?;
        let response = wait_for_response(receive, job, deadline)?;
        let chunk: PdfChunk = serde_json::from_str(&response).map_err(webview_error)?;
        let bytes = if chunk.base64_encoded {
            BASE64_STANDARD.decode(chunk.data).map_err(webview_error)?
        } else {
            chunk.data.into_bytes()
        };
        if header.len() < 5 {
            header.extend_from_slice(&bytes[..bytes.len().min(5 - header.len())]);
        }
        file.write_all(&bytes).map_err(webview_error)?;
        if chunk.eof {
            break;
        }
    }
    if header != b"%PDF-" {
        return Err(PdfExportError::new(
            "Windows PDF renderer returned invalid PDF data.",
        ));
    }
    file.flush().map_err(webview_error)
}

fn start_print(
    webview: tauri::webview::PlatformWebview,
    input_url: &str,
    send: Sender<PrintResult>,
) -> windows_core_webview::Result<()> {
    let navigation_id = Rc::new(Cell::new(None));
    let started_id = navigation_id.clone();
    let target_url = input_url.to_owned();
    // WebView2 methods and callbacks stay on the window's UI thread.
    unsafe {
        let webview = webview.controller().CoreWebView2()?;
        webview.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                if let Some(args) = args {
                    let mut uri = PWSTR::null();
                    args.Uri(&mut uri)?;
                    if take_pwstr(uri) == target_url {
                        let mut id = 0;
                        args.NavigationId(&mut id)?;
                        started_id.set(Some(id));
                    }
                }
                Ok(())
            })),
            &mut 0,
        )?;
        webview.add_NavigationCompleted(
            &NavigationCompletedEventHandler::create(Box::new(move |webview, args| {
                let (Some(webview), Some(args)) = (webview, args) else {
                    return Ok(());
                };
                let mut id = 0;
                args.NavigationId(&mut id)?;
                if navigation_id.get() != Some(id) {
                    return Ok(());
                }
                navigation_id.set(None);
                let mut success = Default::default();
                args.IsSuccess(&mut success)?;
                if !success.as_bool() {
                    let _ = send.send(Err(PdfExportError::new(
                        "Windows PDF renderer could not load the workpaper.",
                    )));
                    return Ok(());
                }

                let printed = send.clone();
                let callback = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(
                    move |status, response| {
                        let _ = printed.send(status.map(|()| response).map_err(webview_error));
                        Ok(())
                    },
                ));
                // Preserve the workpaper's CSS paper size and margins.
                if let Err(error) = webview.CallDevToolsProtocolMethod(
                    w!("Page.printToPDF"),
                    w!(r#"{"preferCSSPageSize":true,"printBackground":true,"transferMode":"ReturnAsStream"}"#),
                    &callback,
                ) {
                    let _ = send.send(Err(webview_error(error)));
                }
                Ok(())
            })),
            &mut 0,
        )?;
        webview.Navigate(&HSTRING::from(input_url))
    }
}

fn webview_error(error: impl std::fmt::Display) -> PdfExportError {
    PdfExportError::new(format!("Windows PDF renderer: {error}"))
}

#[test]
#[ignore = "requires an interactive Windows session with WebView2"]
fn windows_default_renderer_exports_a_long_paper_pdf() {
    use super::{render_with_default_engine, PdfExportRequest};

    let directory = tempfile::tempdir().unwrap();
    let destination = directory.path().join("BIR Workpaper ñ.pdf");
    let request = PdfExportRequest {
        form_code: "0605".into(),
        paper_size: "long".into(),
        html: concat!(
            "<!doctype html><meta charset=utf-8>",
            "<style>@page { size: 8.5in 13in; margin: 0.5in; }</style>",
            "<p>TaxMate Windows PDF smoke check</p>"
        )
        .into(),
        suggested_filename: "workpaper.pdf".into(),
        output_path: Some(destination.to_string_lossy().into_owned()),
        job_id: None,
    };
    let (send, receive) = mpsc::channel();
    let app = tauri::Builder::default()
        .any_thread()
        .setup(move |app| {
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let result =
                    render_with_default_engine(&handle, request, &Default::default(), |_| {});
                let _ = send.send(result);
                handle.exit(0);
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .unwrap();
    app.run_return(|_, _| {});
    let receipt = receive.try_recv().unwrap().unwrap();
    assert_eq!(receipt.path, destination.to_string_lossy());
    let pdf = std::fs::read(destination).unwrap();
    assert!(pdf.starts_with(b"%PDF-"));
    assert!(String::from_utf8_lossy(&pdf).contains("/MediaBox [0 0 612 936]"));
}

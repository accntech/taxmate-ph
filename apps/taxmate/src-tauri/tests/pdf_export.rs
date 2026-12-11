use taxmate_ph_lib::pdf_export::{
    build_chromium_args, find_chromium_renderer, render_pdf_export, resolve_output_path,
    validate_export_request, PdfExportRequest,
};

#[test]
fn validate_export_request_accepts_1601eq_long_html() {
    let request = PdfExportRequest {
        form_code: "1601EQ".into(),
        paper_size: "long".into(),
        html: "<!doctype html><html><body>1601EQ</body></html>".into(),
        suggested_filename: "1601EQ-2026-Q1.pdf".into(),
        output_path: None,
        job_id: None,
    };

    assert!(validate_export_request(&request).is_ok());
}

#[test]
fn validate_export_request_accepts_legal_html() {
    let request = PdfExportRequest {
        form_code: "1701MS".into(),
        paper_size: "legal".into(),
        html: "<!doctype html><html><body>1701-MS</body></html>".into(),
        suggested_filename: "1701MS.pdf".into(),
        output_path: None,
        job_id: None,
    };

    assert!(validate_export_request(&request).is_ok());
}

#[test]
fn validates_business_tax_pdf_requests() {
    for code in [
        "2550M",
        "2550Q",
        "2550Qv2024",
        "2551",
        "2551Qv2018",
        "2551M",
        "2552",
        "2552v2018",
        "2553",
    ] {
        let request = PdfExportRequest {
            form_code: code.into(),
            paper_size: "a4".into(),
            html: "<!doctype html><html><body>TaxMate return workpaper</body></html>".into(),
            suggested_filename: format!("{code}.pdf"),
            output_path: None,
            job_id: None,
        };
        assert!(validate_export_request(&request).is_ok(), "{code}");
    }
}

#[test]
fn validates_expanded_tax_workpaper_requests() {
    for code in [
        "1704",
        "1706",
        "1707",
        "1707v2018",
        "1707v2021",
        "1707A",
        "1707Av2021",
        "1800",
        "1800v2018",
        "1801",
        "1801v2018",
        "2000",
        "2000v2018",
        "2000OT",
        "2000OTv2018",
        "2200A",
        "2200Av2020",
        "2200AN",
        "2200ANv2018",
        "2200Cv2018",
        "2200M",
        "2200Mv2018",
        "2200P",
        "2200Pv2020",
        "2200S",
        "2200T",
        "2200Tv2020",
    ] {
        let request = PdfExportRequest {
            form_code: code.into(),
            paper_size: "letter".into(),
            html: "<!doctype html><html><body>TaxMate return workpaper</body></html>".into(),
            suggested_filename: format!("{code}.pdf"),
            output_path: None,
            job_id: None,
        };
        assert!(validate_export_request(&request).is_ok(), "{code}");
    }
}

#[test]
fn validate_export_request_rejects_unsupported_paper_size() {
    let request = PdfExportRequest {
        form_code: "1601EQ".into(),
        paper_size: "tabloid".into(),
        html: "<!doctype html><html><body>1601EQ</body></html>".into(),
        suggested_filename: "1601EQ.pdf".into(),
        output_path: None,
        job_id: None,
    };

    let error = validate_export_request(&request).expect_err("invalid paper size");

    assert!(error.message.contains("Unsupported paper size"));
}

#[test]
fn resolve_output_path_uses_save_dialog_path_when_present() {
    let request = PdfExportRequest {
        form_code: "1601EQ".into(),
        paper_size: "long".into(),
        html: "<!doctype html><html><body>1601EQ</body></html>".into(),
        suggested_filename: "1601EQ-2026-Q1.pdf".into(),
        output_path: Some("/tmp/chosen/1601EQ-2026-Q1.pdf".into()),
        job_id: None,
    };

    assert_eq!(
        resolve_output_path(&request),
        Some(std::path::PathBuf::from("/tmp/chosen/1601EQ-2026-Q1.pdf"))
    );
}

#[test]
fn resolve_output_path_adds_pdf_extension_to_save_dialog_path() {
    let request = PdfExportRequest {
        form_code: "1601EQ".into(),
        paper_size: "long".into(),
        html: "<!doctype html><html><body>1601EQ</body></html>".into(),
        suggested_filename: "1601EQ-2026-Q1.pdf".into(),
        output_path: Some("/tmp/chosen/1601EQ-2026-Q1".into()),
        job_id: None,
    };

    assert_eq!(
        resolve_output_path(&request),
        Some(std::path::PathBuf::from("/tmp/chosen/1601EQ-2026-Q1.pdf"))
    );
}

#[test]
fn build_chromium_args_uses_headless_pdf_export() {
    let args = build_chromium_args(
        "file:///C:/Temp/PDF%20export/1601eq.html",
        r"C:\Temp\PDF export\1601eq.pdf",
        r"C:\Temp\PDF export\chromium-profile",
    );

    assert_eq!(
        args,
        vec![
            "--headless=new",
            r"--user-data-dir=C:\Temp\PDF export\chromium-profile",
            "--no-first-run",
            "--disable-gpu",
            "--no-pdf-header-footer",
            r"--print-to-pdf=C:\Temp\PDF export\1601eq.pdf",
            "--print-to-pdf-no-header",
            "--run-all-compositor-stages-before-draw",
            "--virtual-time-budget=1000",
            "file:///C:/Temp/PDF%20export/1601eq.html"
        ]
    );
}

#[test]
fn find_chromium_renderer_uses_first_existing_candidate() {
    let root = tempfile::tempdir().expect("temp dir");
    let missing = root.path().join("missing-chrome");
    let existing = root.path().join("chrome");
    std::fs::write(&existing, "").expect("chrome placeholder");

    let renderer = find_chromium_renderer(&[
        missing.to_string_lossy().into_owned(),
        existing.to_string_lossy().into_owned(),
    ]);

    assert_eq!(renderer, Some(existing.to_string_lossy().into_owned()));
}

#[test]
fn accepts_all_selectable_withholding_versions_and_rejects_inactive_templates() {
    for code in [
        "0605",
        "0619E",
        "0619F",
        "1600",
        "1600PTv2018",
        "1600VTv2018",
        "1600WP",
        "1601C",
        "1601Cv2018",
        "1601E",
        "1601EQ",
        "1601F",
        "1601FQ",
        "1602",
        "1602Qv2018",
        "1603",
        "1603Qv2018",
        "1604C",
        "1604CF",
        "1604E",
        "1604Ev2018",
        "1604F",
        "1606",
        "0620",
        "1621",
        "unknown",
    ] {
        let request = PdfExportRequest {
            form_code: code.into(),
            paper_size: "a4".into(),
            html: "<!doctype html><html></html>".into(),
            suggested_filename: "return.pdf".into(),
            output_path: None,
            job_id: None,
        };
        assert_eq!(
            validate_export_request(&request).is_ok(),
            !["0620", "unknown"].contains(&code),
            "{code}"
        );
    }
}

#[test]
fn accepts_individual_income_pdf_versions() {
    for code in [
        "1700",
        "1700v2018",
        "1701",
        "1701v2018",
        "1701A",
        "1701MS",
        "1701Q",
        "1701Qv2018",
    ] {
        let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
            "formCode": code, "paperSize": "a4", "html": "<!doctype html><html></html>",
            "suggestedFilename": "income.pdf"
        }))
        .unwrap();
        assert!(validate_export_request(&request).is_ok(), "{code}");
    }
}

#[cfg(unix)]
#[test]
fn failed_render_preserves_existing_destination() {
    use std::os::unix::fs::PermissionsExt;
    let root = tempfile::tempdir().unwrap();
    let renderer = root.path().join("renderer");
    std::fs::write(&renderer, "#!/bin/sh\nfor arg in \"$@\"; do\n case \"$arg\" in --print-to-pdf=*) printf partial > \"${arg#--print-to-pdf=}\";; esac\ndone\nexit 1\n").unwrap();
    std::fs::set_permissions(&renderer, std::fs::Permissions::from_mode(0o755)).unwrap();
    let destination = root.path().join("existing.pdf");
    std::fs::write(&destination, "existing document").unwrap();
    let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
        "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
        "suggestedFilename": "failed-render-test.pdf", "outputPath": destination
    }))
    .unwrap();
    let result = render_pdf_export(request, renderer.to_str().unwrap(), &Default::default());
    assert!(result.is_err());
    assert_eq!(
        std::fs::read_to_string(destination).unwrap(),
        "existing document"
    );
}

#[cfg(unix)]
#[test]
fn cancel_stops_running_renderer_and_preserves_destination() {
    use std::{
        os::unix::fs::PermissionsExt,
        sync::{Arc, Mutex},
        time::{Duration, Instant},
    };
    use taxmate_ph_lib::pdf_export::{render_pdf_export_with_progress, PdfExportJob};
    let root = tempfile::Builder::new()
        .prefix("taxmate-renderer's-")
        .tempdir()
        .unwrap();
    let renderer = root.path().join("renderer");
    let marker = root.path().join("started");
    let destination = root.path().join("existing.pdf");
    std::fs::write(&destination, "existing document").unwrap();
    std::fs::write(
        &renderer,
        "#!/bin/sh\nprintf started > \"${0%/*}/started\"\nexec sleep 60\n",
    )
    .unwrap();
    std::fs::set_permissions(&renderer, std::fs::Permissions::from_mode(0o755)).unwrap();
    let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
        "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
        "suggestedFilename": "cancel-test.pdf", "outputPath": destination
    }))
    .unwrap();
    let job = Arc::new(PdfExportJob::default());
    let worker_job = job.clone();
    let progress = Arc::new(Mutex::new(Vec::new()));
    let worker_progress = progress.clone();
    let (send, receive) = std::sync::mpsc::channel();
    let worker = std::thread::spawn(move || {
        send.send(render_pdf_export_with_progress(
            request,
            renderer.to_str().unwrap(),
            &worker_job,
            |event| worker_progress.lock().unwrap().push(event.completed_steps),
        ))
        .unwrap();
    });
    let deadline = Instant::now() + Duration::from_secs(5);
    while !marker.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    let started = marker.exists();
    assert!(job.cancel());
    let result = receive
        .recv_timeout(Duration::from_secs(2))
        .expect("renderer cancellation should finish promptly");
    worker.join().unwrap();
    assert!(
        started,
        "renderer must have been running before cancellation"
    );
    assert_eq!(result.unwrap_err().message, "PDF export canceled.");
    assert_eq!(
        *progress.lock().unwrap(),
        vec![5],
        "accepted cancellation must stop progress events"
    );
    assert_eq!(
        std::fs::read_to_string(destination).unwrap(),
        "existing document"
    );
}

#[test]
fn cancellation_before_render_does_not_start_renderer() {
    use taxmate_ph_lib::pdf_export::{render_pdf_export, PdfExportJob};
    let job = PdfExportJob::default();
    assert!(job.cancel());
    let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
        "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
        "suggestedFilename": "cancel-before-render.pdf"
    }))
    .unwrap();
    let error = render_pdf_export(request, "/missing/renderer", &job).unwrap_err();
    assert_eq!(error.message, "PDF export canceled.");
}

#[test]
#[ignore = "requires EBIRFORMS_PDF_RENDERER and pdftotext"]
fn chromium_renders_the_temporary_pdf_url_only_in_requested_footers() {
    let root = tempfile::tempdir().unwrap();
    let renderer = std::env::var("EBIRFORMS_PDF_RENDERER").unwrap();
    for show_footer in [true, false] {
        let footer = if show_footer {
            r#"<footer><span class="pdf-report-source" data-pdf-path="">TaxMate PH</span><span>11/12/2026</span></footer>"#
        } else {
            ""
        };
        let destination = root.path().join("return.pdf");
        let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
            "formCode": "0605", "paperSize": "letter", "suggestedFilename": "return.pdf",
            "outputPath": destination,
            "html": format!("<!doctype html><style>footer {{ display: flex; justify-content: space-between; }} .pdf-report-path {{ font-size: 9pt; }}</style><p>TaxMate PH</p>{footer}"),
        }))
        .unwrap();
        render_pdf_export(request, &renderer, &Default::default()).unwrap();
        let output = std::process::Command::new("pdftotext")
            .arg(&destination)
            .arg("-")
            .output()
            .unwrap();
        assert!(output.status.success());
        let text = String::from_utf8(output.stdout).unwrap();
        let expected_prefix = tauri::Url::from_directory_path(std::env::temp_dir()).unwrap();
        let pdf_url = text
            .split_whitespace()
            .find(|word| word.starts_with("file:///"));
        assert_eq!(pdf_url.is_some(), show_footer, "{text}");
        if let Some(pdf_url) = pdf_url {
            assert!(pdf_url.starts_with(expected_prefix.as_str()), "{text}");
            assert!(pdf_url.ends_with("/return.pdf"), "{text}");
        }
        assert_eq!(text.contains("11/12/2026"), show_footer, "{text}");
        assert!(!text.contains("return.html"), "{text}");
        assert_eq!(text.matches("TaxMate PH").count(), 1, "{text}");
    }
}

#[cfg(unix)]
#[test]
fn successful_render_publishes_pdf_and_rejects_late_cancellation() {
    use std::os::unix::fs::PermissionsExt;
    use taxmate_ph_lib::pdf_export::{render_pdf_export, PdfExportJob};
    let root = tempfile::tempdir().unwrap();
    let renderer = root.path().join("renderer");
    std::fs::write(
        &renderer,
        r#"#!/bin/sh
for arg in "$@"; do
  case "$arg" in
    --user-data-dir=*) profile=${arg#--user-data-dir=} ;;
    --print-to-pdf=*) output=${arg#--print-to-pdf=} ;;
  esac
done
if [ "$profile" != "${output%/*}/chromium-profile" ]; then
  exit 0
fi
printf complete > "$output"
"#,
    )
    .unwrap();
    std::fs::set_permissions(&renderer, std::fs::Permissions::from_mode(0o755)).unwrap();
    let destination = root.path().join("existing.pdf");
    std::fs::write(&destination, "existing document").unwrap();
    let previous = std::fs::File::open(&destination).unwrap();
    let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
        "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
        "suggestedFilename": "success-test.pdf", "outputPath": destination
    }))
    .unwrap();
    let job = PdfExportJob::default();
    let receipt = render_pdf_export(request, renderer.to_str().unwrap(), &job).unwrap();
    assert_eq!(receipt.path, destination.to_string_lossy());
    assert_eq!(std::fs::read_to_string(destination).unwrap(), "complete");
    assert_eq!(
        std::io::read_to_string(previous).unwrap(),
        "existing document"
    );
    assert!(!job.cancel());
}

#[cfg(unix)]
#[test]
fn exports_without_a_destination_get_private_unique_paths() {
    use std::os::unix::fs::PermissionsExt;

    let root = tempfile::tempdir().unwrap();
    let renderer = root.path().join("renderer");
    std::fs::write(&renderer, "#!/bin/sh\nfor arg in \"$@\"; do\n case \"$arg\" in --print-to-pdf=*) printf complete > \"${arg#--print-to-pdf=}\";; esac\ndone\n").unwrap();
    std::fs::set_permissions(&renderer, std::fs::Permissions::from_mode(0o755)).unwrap();
    let filename = format!(
        "{}-return.pdf",
        root.path().file_name().unwrap().to_string_lossy()
    );
    let export = || {
        let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
            "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
            "suggestedFilename": filename
        }))
        .unwrap();
        render_pdf_export(request, renderer.to_str().unwrap(), &Default::default()).unwrap()
    };
    let first = export();
    let second = export();
    let permissions = std::fs::metadata(&first.path).unwrap().permissions().mode();
    std::fs::remove_file(&first.path).unwrap();
    if second.path != first.path {
        std::fs::remove_file(&second.path).unwrap();
    }
    assert_ne!(first.path, second.path);
    assert_eq!(permissions & 0o077, 0);
}

#[cfg(unix)]
#[test]
fn progress_reports_completed_native_milestones_and_save_completion() {
    use std::{os::unix::fs::PermissionsExt, sync::Mutex};
    use taxmate_ph_lib::pdf_export::{render_pdf_export_with_progress, PdfExportJob};
    let root = tempfile::tempdir().unwrap();
    let renderer = root.path().join("renderer");
    std::fs::write(&renderer, "#!/bin/sh\nfor arg in \"$@\"; do\n case \"$arg\" in --print-to-pdf=*) printf complete > \"${arg#--print-to-pdf=}\";; esac\ndone\n").unwrap();
    std::fs::set_permissions(&renderer, std::fs::Permissions::from_mode(0o755)).unwrap();
    let destination = root.path().join("existing.pdf");
    std::fs::write(&destination, "existing document").unwrap();
    let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
        "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
        "suggestedFilename": "progress-test.pdf", "outputPath": destination
    }))
    .unwrap();
    let progress = Mutex::new(Vec::new());
    render_pdf_export_with_progress(
        request,
        renderer.to_str().unwrap(),
        &PdfExportJob::default(),
        |event| {
            if event.completed_steps == 6 {
                assert_eq!(
                    std::fs::read_to_string(&destination).unwrap(),
                    "existing document"
                );
            }
            if event.completed_steps == 7 {
                assert_eq!(std::fs::read_to_string(&destination).unwrap(), "complete");
            }
            progress
                .lock()
                .unwrap()
                .push(serde_json::to_value(event).unwrap());
        },
    )
    .unwrap();
    assert_eq!(
        *progress.lock().unwrap(),
        vec![
            serde_json::json!({"completedSteps": 5, "totalSteps": 7, "stage": "Rendering PDF"}),
            serde_json::json!({"completedSteps": 6, "totalSteps": 7, "stage": "Saving PDF"}),
            serde_json::json!({"completedSteps": 7, "totalSteps": 7, "stage": "PDF saved"}),
        ]
    );
}

#[cfg(unix)]
#[test]
fn progress_never_reports_saved_when_destination_copy_fails() {
    use std::{os::unix::fs::PermissionsExt, sync::Mutex};
    use taxmate_ph_lib::pdf_export::{render_pdf_export_with_progress, PdfExportJob};
    let root = tempfile::tempdir().unwrap();
    let renderer = root.path().join("renderer");
    std::fs::write(&renderer, "#!/bin/sh\nfor arg in \"$@\"; do\n case \"$arg\" in --print-to-pdf=*) printf complete > \"${arg#--print-to-pdf=}\";; esac\ndone\n").unwrap();
    std::fs::set_permissions(&renderer, std::fs::Permissions::from_mode(0o755)).unwrap();
    let request: PdfExportRequest = serde_json::from_value(serde_json::json!({
        "formCode": "0605", "paperSize": "long", "html": "<!doctype html><html></html>",
        "suggestedFilename": "copy-error-test.pdf", "outputPath": root.path().join("missing/destination.pdf")
    })).unwrap();
    let progress = Mutex::new(Vec::new());
    let result = render_pdf_export_with_progress(
        request,
        renderer.to_str().unwrap(),
        &PdfExportJob::default(),
        |event| {
            progress.lock().unwrap().push(event.completed_steps);
        },
    );
    assert!(result
        .unwrap_err()
        .message
        .starts_with("Could not save PDF:"));
    assert_eq!(*progress.lock().unwrap(), vec![5, 6]);
}

#[test]
fn accepts_selectable_corporate_income_pdf_versions() {
    for form_code in [
        "1702EX",
        "1702EXv2018",
        "1702EXv2018C",
        "1702MX",
        "1702MXv2018",
        "1702MXv2018C",
        "1702Q",
        "1702Qv2008C",
        "1702Qv2018C",
        "1702RT",
        "1702RTv2018",
        "1702RTv2018C",
        "1702MXv2018Cxx",
    ] {
        let request = PdfExportRequest {
            form_code: form_code.into(),
            paper_size: "legal".into(),
            html: "<!doctype html><html><body>Corporate return</body></html>".into(),
            suggested_filename: format!("{form_code}.pdf"),
            output_path: None,
            job_id: None,
        };
        assert_eq!(
            validate_export_request(&request).is_ok(),
            form_code != "1702MXv2018Cxx",
            "{form_code}"
        );
    }
}

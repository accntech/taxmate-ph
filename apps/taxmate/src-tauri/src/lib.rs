mod device_sync;
mod alphalist;
#[cfg(target_os = "android")]
#[path = "android-key.rs"]
mod android_key;
#[cfg(target_os = "android")]
mod android_backup;
#[path = "app-data.rs"]
mod app_data;
#[path = "app-data-secrets.rs"]
mod app_data_secrets;
#[path = "app-data-backup.rs"]
mod app_data_backup;
#[path = "app-settings.rs"]
mod app_settings;
#[path = "app-updates.rs"]
mod app_updates;
#[path = "vat-relief.rs"]
mod vat_relief;
mod tamp;
mod tax_calendar;
mod tin_library;
#[cfg(desktop)]
mod agent_bridge;
#[cfg(desktop)]
pub use agent_bridge::run_stdio_if_requested;
pub mod pdf_export;
pub mod profile_store;
pub mod return_history;
pub mod submission;
#[path = "submission-passwords.rs"]
mod submission_passwords;
mod window_chrome;
pub mod working_returns;

use tauri::Manager;

#[tauri::command]
fn desktop_platform() -> &'static str {
    std::env::consts::OS
}

#[cfg(desktop)]
fn show_main_window(app: &tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("Main window is unavailable")?;
    window.unminimize().map_err(|error| error.to_string())?;
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}

/// Reveal the first window only after the mounted frontend has resolved its theme.
#[tauri::command]
fn window_ready(
    window: tauri::WebviewWindow,
    dark: bool,
    follow_system: bool,
    color: tauri::window::Color,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Startup presentation is available only to the main window".into());
    }
    let theme = if follow_system {
        None
    } else if dark {
        Some(tauri::Theme::Dark)
    } else {
        Some(tauri::Theme::Light)
    };
    // Appearance support varies by host; a failure must not hide the app forever.
    if let Err(error) = window.set_theme(theme) {
        eprintln!("Unable to set startup window theme: {error}");
    }
    if let Err(error) = window.set_background_color(Some(color)) {
        eprintln!("Unable to set startup window background: {error}");
    }
    #[cfg(target_os = "windows")]
    window_chrome::prepare(&window, dark);
    #[cfg(desktop)]
    show_main_window(window.app_handle())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    window_chrome::initialize();
    let context = tauri::generate_context!();
    let builder = tauri::Builder::default()
        .manage(device_sync::DeviceSync::default())
        .manage(pdf_export::PendingGeneratedPdf::default())
        .manage(alphalist::StorageLock(std::sync::Mutex::new(())))
        .manage(alphalist::accounts::Session::default());
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(
        tauri_plugin_snap_layout::init()
            .button_id("window-maximize")
            .build(),
    );
    // Desktop update configuration is supplied by the signed release overlay.
    #[cfg(desktop)]
    let builder = if context
        .config()
        .plugins
        .0
        .get("updater")
        .is_some_and(|config| !config.is_null())
    {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    } else {
        builder
    };
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_process::init())
        .manage(agent_bridge::AgentBridge::default())
        .setup(|app| {
            agent_bridge::start(app.handle());
            Ok(())
        });
    let app = builder
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            device_sync::device_sync,
            device_sync::sync::device_sync_records,
            alphalist::alphalist_load_workspace,
            alphalist::alphalist_save_workspace,
            #[cfg(target_os = "windows")]
            alphalist::accounts::alphalist_local_accounts,
            vat_relief::relief_load_workspace,
            vat_relief::relief_save_workspace,
            vat_relief::relief_print_report,
            tamp::tamp_release_version,
            tamp::download_tamp_taxpayers,
            tax_calendar::download_tax_calendar,
            tin_library::load_tin_library,
            tin_library::save_tin_library,
            desktop_platform,
            app_updates::app_update_channel,
            app_data_backup::export_app_backup,
            app_data_backup::restore_app_backup,
            app_data_backup::list_recovered_imports,
            app_data_backup::read_recovered_import,
            app_settings::load_app_settings,
            app_settings::save_app_setting,
            app_settings::patch_operational_preferences,
            #[cfg(target_os = "android")]
            app_updates::check_android_update,
            window_ready,
            window_chrome::window_appearance_sync,
            window_chrome::window_chrome_sync,
            window_chrome::window_chrome_pointer_enter,
            pdf_export::export_form_pdf,
            #[cfg(desktop)]
            pdf_export::export_form_pdf_bytes,
            #[cfg(desktop)]
            pdf_export::save_certificate_pdf,
            pdf_export::cancel_pdf_export,
            pdf_export::open_generated_pdf,
            profile_store::list_taxpayer_profiles,
            profile_store::save_taxpayer_profile,
            profile_store::delete_taxpayer_profile,
            profile_store::list_active_filing_checklists,
            profile_store::load_filing_checklist,
            profile_store::save_filing_checklist,
            submission::submit_return,
            submission::restoration::review_restored_filing,
            submission::test_dispatcher_connection,
            submission_passwords::get_submission_password_status,
            submission_passwords::save_submission_passwords,
            submission::read_submission_log,
            submission::clear_submission_log,
            working_returns::load_working_returns,
            working_returns::save_working_return,
            working_returns::save_working_returns,
            working_returns::delete_draft_working_returns,
            return_history::list_submitted_returns,
            return_history::query_filing_history,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_status,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_set_enabled,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_copy_access_token,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_copy_server_url,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_connect_codex,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_connect_client,
            #[cfg(desktop)]
            agent_bridge::taxmate_ui_agent_reply
        ])
        .build(context)
        .expect("error while building tauri application");
    app.run(|app, event| match event {
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => {
            if let Err(error) = show_main_window(app) {
                eprintln!("Unable to reopen main window: {error}");
            }
        }
        tauri::RunEvent::Exit => {
            app.state::<device_sync::DeviceSync>().stop_ui();
            #[cfg(desktop)]
            agent_bridge::stop(app);
            window_chrome::shutdown();
        }
        _ => {}
    });
}

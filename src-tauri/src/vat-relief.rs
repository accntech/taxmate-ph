use crate::alphalist::store;
use serde_json::Value;
use tauri::{AppHandle, Manager};

#[tauri::command]
pub fn relief_load_workspace(app: AppHandle) -> Result<store::WorkspaceSnapshot, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::read_workspace(&root, store::RELIEF, |tx| store::load_versioned(tx, store::RELIEF))
}

#[tauri::command]
pub fn relief_save_workspace(
    app: AppHandle,
    workspace: Value,
    revision: String,
) -> Result<String, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| {
        store::save_versioned(tx, store::RELIEF, &workspace, &revision)
    })
}

#[cfg(desktop)]
#[tauri::command]
pub fn relief_print_report(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|err| err.to_string())
}

#[cfg(mobile)]
#[tauri::command]
pub fn relief_print_report() -> Result<(), String> {
    Err("VAT Relief report printing is available in the desktop app.".into())
}

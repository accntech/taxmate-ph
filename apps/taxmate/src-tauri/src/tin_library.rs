use crate::alphalist::store;
use serde_json::Value;
use tauri::Manager;

#[tauri::command]
pub fn load_tin_library(app: tauri::AppHandle) -> Result<store::WorkspaceSnapshot, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::read_workspace(&root, store::TIN, |tx| store::load_versioned(tx, store::TIN))
}

#[tauri::command]
pub fn save_tin_library(app: tauri::AppHandle, data: Value, revision: String) -> Result<String, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| {
        store::save_versioned(tx, store::TIN, &data, &revision)
    })
}

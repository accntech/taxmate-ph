use crate::alphalist::store;
use serde_json::Value;
use tauri::Manager;

#[tauri::command]
pub fn load_tin_library(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| store::load(tx, store::TIN))
}

#[tauri::command]
pub fn save_tin_library(app: tauri::AppHandle, data: Value) -> Result<(), String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| store::save(tx, store::TIN, &data))
}

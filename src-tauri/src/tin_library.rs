use serde_json::Value;
use std::{fs, io::Write};
use tauri::Manager;

#[tauri::command]
pub fn load_tin_library(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("tin-library.json");
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map(Some).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn save_tin_library(app: tauri::AppHandle, data: Value) -> Result<(), String> {
    if !data.is_array() { return Err("Invalid TIN library".into()); }
    let bytes = serde_json::to_vec(&data).map_err(|e| e.to_string())?;
    if bytes.len() > 32 * 1024 * 1024 { return Err("TIN library exceeds 32 MB".into()); }
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let mut draft = tempfile::NamedTempFile::new_in(&root).map_err(|e| e.to_string())?;
    draft.write_all(&bytes).and_then(|_| draft.as_file().sync_all()).map_err(|e| e.to_string())?;
    draft.persist(root.join("tin-library.json")).map_err(|e| e.to_string())?;
    Ok(())
}

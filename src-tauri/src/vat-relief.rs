use serde_json::Value;
use std::{fs, io::Write, path::PathBuf};
use tauri::{AppHandle, Manager};

const WORKSPACE_LIMIT: u64 = 32 * 1024 * 1024;

fn workspace_file(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app.path().app_data_dir().map_err(|err| err.to_string())?;
    Ok(directory.join("vat-relief").join("workspace.json"))
}

#[tauri::command]
pub fn relief_load_workspace(app: AppHandle) -> Result<Option<Value>, String> {
    let path = workspace_file(&app)?;
    let metadata = match fs::metadata(&path) {
        Ok(metadata) => metadata,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(err.to_string()),
    };
    if metadata.len() > WORKSPACE_LIMIT {
        return Err("The workspace is larger than 32 MB.".into());
    }
    let bytes = fs::read(path).map_err(|err| err.to_string())?;
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|err| format!("The saved workspace could not be read: {err}"))
}

#[tauri::command]
pub fn relief_save_workspace(app: AppHandle, workspace: Value) -> Result<(), String> {
    let path = workspace_file(&app)?;
    let directory = path.parent().ok_or("The workspace has no directory.")?;
    let bytes = serde_json::to_vec(&workspace).map_err(|err| err.to_string())?;
    if bytes.len() as u64 > WORKSPACE_LIMIT {
        return Err("The workspace is larger than 32 MB.".into());
    }
    fs::create_dir_all(directory).map_err(|err| err.to_string())?;
    let mut draft = tempfile::NamedTempFile::new_in(directory).map_err(|err| err.to_string())?;
    draft.write_all(&bytes).map_err(|err| err.to_string())?;
    draft.as_file().sync_all().map_err(|err| err.to_string())?;
    draft.persist(path).map_err(|err| err.to_string())?;
    Ok(())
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

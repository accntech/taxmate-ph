use serde_json::Value;
use std::{
    fs::{self, File},
    io::Write,
    path::Path,
    sync::Mutex,
};
use tauri::Manager;

#[cfg(target_os = "windows")]
#[path = "alphalist-accounts.rs"]
pub mod accounts;
#[cfg(not(target_os = "windows"))]
pub mod accounts {
    #[derive(Default)]
    pub struct Session;

    pub fn with_access<T>(
        _directory: &std::path::Path,
        _session: &Session,
        operation: impl FnOnce() -> Result<T, String>,
    ) -> Result<T, String> {
        operation()
    }
}

pub struct StorageLock(pub Mutex<()>);
fn validate(data: &Value) -> Result<(), String> {
    if data.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("Unsupported workspace version".into());
    }
    for key in ["profiles", "filings", "entries", "recipients"] {
        if !data.get(key).is_some_and(Value::is_array) {
            return Err(format!("Invalid workspace: {key}"));
        }
    }
    Ok(())
}
fn read_store(path: &Path) -> Result<Option<Value>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let data: Value =
        serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?).map_err(|e| {
            format!("Cannot read saved workspace: {e}. Your data has not been replaced.")
        })?;
    validate(&data)?;
    Ok(Some(data))
}
fn write_store(path: &Path, data: &Value) -> Result<(), String> {
    validate(data)?;
    let bytes = serde_json::to_vec(data).map_err(|e| e.to_string())?;
    if bytes.len() > 32 * 1024 * 1024 {
        return Err("Workspace exceeds 32 MB".into());
    }
    fs::create_dir_all(path.parent().ok_or("Invalid storage path")?).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("tmp");
    let mut file = File::create(&tmp).map_err(|e| e.to_string())?;
    file.write_all(&bytes)
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    if path.exists() {
        fs::copy(path, path.with_extension("previous.json")).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub fn alphalist_load_workspace(
    app: tauri::AppHandle,
    guard: tauri::State<StorageLock>,
    session: tauri::State<accounts::Session>,
) -> Result<Option<Value>, String> {
    let _lock = guard.0.lock().map_err(|e| e.to_string())?;
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?.join("alphalist");
    accounts::with_access(&directory, &session, || {
        read_store(&directory.join("workspace.json"))
    })
}
#[tauri::command]
pub fn alphalist_save_workspace(
    app: tauri::AppHandle,
    guard: tauri::State<StorageLock>,
    session: tauri::State<accounts::Session>,
    data: Value,
) -> Result<(), String> {
    let _lock = guard.0.lock().map_err(|e| e.to_string())?;
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?.join("alphalist");
    accounts::with_access(&directory, &session, || {
        write_store(&directory.join("workspace.json"), &data)
    })
}

#[tauri::command]
pub fn alphalist_open_bir_validator() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let installation = Path::new(r"C:\BIRALPHA74");
        let exe = installation.join("Alphalist Validation.exe");
        if !exe.is_file() {
            return Err("Install the BIR Alphalist Validation Module in C:\\BIRALPHA74 to open it from this app.".into());
        }
        std::process::Command::new(exe)
            .current_dir(installation)
            .spawn()
            .map_err(|error| format!("Could not start the BIR validator: {error}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    Err("The original BIR validator requires Windows.".into())
}

#[tauri::command]
pub fn alphalist_legacy_template(name: &str) -> Result<tauri::ipc::Response, String> {
    let filename = match name {
        "1600" => "1600.xlt",
        "1601e" => "1601e.xlt",
        "1601f" => "1601f.xlt",
        "1604e" => "1604e.xlt",
        "1604cf" => "1604cf.xlt",
        _ => return Err("Unknown archived Alphalist template.".into()),
    };
    let path = Path::new(r"C:\BIRALPHA74\DATA\Templates").join(filename);
    let bytes = fs::read(path).map_err(|error| {
        format!("Could not read {filename} from the installed BIR templates: {error}")
    })?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn persists_keeps_previous_revision_and_reports_corruption() {
        let dir = std::env::temp_dir().join(format!("alphalist-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("workspace.json");
        let a = serde_json::json!({"version":1,"profiles":[],"filings":[],"entries":[],"recipients":[]});
        write_store(&path, &a).unwrap();
        assert_eq!(read_store(&path).unwrap(), Some(a.clone()));
        let mut b = a.clone();
        b["profiles"] = serde_json::json!([{"id":"synthetic"}]);
        write_store(&path, &b).unwrap();
        assert_eq!(read_store(&path).unwrap(), Some(b));
        assert_eq!(
            read_store(&path.with_extension("previous.json")).unwrap(),
            Some(a)
        );
        fs::write(&path, b"broken").unwrap();
        assert!(read_store(&path).is_err());
        assert!(write_store(&path, &serde_json::json!({"version":99})).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}

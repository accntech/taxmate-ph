use serde_json::Value;
use std::{fs, path::Path, sync::Mutex};
use tauri::Manager;
#[path = "workspace_store.rs"]
pub(crate) mod store;
pub(crate) use store::migrate;

pub(crate) fn import_webview(
    root: &Path,
    legacy: &std::collections::BTreeMap<String, String>,
) -> Result<(), String> {
    crate::profile_store::migrate(root)?;
    store::migrate(root)?;
    store::transact(root, |tx| {
        for (key, source) in [
            ("taxmate.taxpayer-profiles.v1", "profile/"),
            ("taxmate.alphalist.v1", store::ALPHALIST),
            ("taxmate.vat-relief.v1", store::RELIEF),
            ("taxmate.tin-library.v1", store::TIN),
        ] {
            let origin = format!("webview/{key}");
            if store::disposition(tx, &origin)?.is_some() {
                continue;
            }
            let Some(text) = legacy.get(key) else {
                store::record_source(tx, &origin, "absent", None, false, None)?;
                continue;
            };
            let value = match serde_json::from_str(text) {
                Ok(value) => value,
                Err(e) => {
                    store::record_source(
                        tx,
                        &origin,
                        "recoverable",
                        Some(text.as_bytes()),
                        true,
                        Some(&e.to_string()),
                    )?;
                    continue;
                }
            };
            let native_absent = store::disposition(tx, source)?.as_deref() == Some("absent");
            let recovery = if source == "profile/" {
                crate::profile_store::import_webview_profiles(tx, &value, native_absent)?
            } else {
                store::import_webview_workspace(tx, source, &value, native_absent)?
            };
            store::record_source(
                tx,
                &origin,
                if recovery.is_some() {
                    "recoverable"
                } else {
                    "imported"
                },
                Some(text.as_bytes()),
                recovery.is_some(),
                recovery.as_deref(),
            )?;
        }
        Ok(())
    })
}

#[cfg(all(test, not(target_os = "windows")))]
#[path = "alphalist-accounts.rs"]
mod account_backend_tests;
#[cfg(target_os = "windows")]
#[path = "alphalist-accounts.rs"]
pub mod accounts;
#[cfg(not(target_os = "windows"))]
pub mod accounts {
    #[derive(Default)]
    pub struct Session;

    pub fn with_access<T>(
        _db: &rusqlite::Connection,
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
#[tauri::command]
pub fn alphalist_load_workspace(
    app: tauri::AppHandle,
    guard: tauri::State<StorageLock>,
    session: tauri::State<accounts::Session>,
) -> Result<Option<Value>, String> {
    let _lock = guard.0.lock().map_err(|e| e.to_string())?;
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| {
        accounts::with_access(tx, &session, || store::load(tx, store::ALPHALIST))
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
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| {
        accounts::with_access(tx, &session, || store::save(tx, store::ALPHALIST, &data))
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
    fn alphalist_sync_metadata_preserves_the_released_workspace_format() {
        let root = tempfile::tempdir().unwrap();
        let legacy = serde_json::json!({
            "version": 1, "profiles": [], "filings": [{"id": "filing"}],
            "entries": [{"id": "entry", "filingId": "filing"}], "recipients": []
        });
        let mut embedded = legacy.clone();
        embedded["syncedReturnIds"] = serde_json::json!(["event-1"]);
        store::with_workspace(root.path(), |tx| {
            tx.execute(
                "INSERT INTO suite_snapshot (source,document) VALUES (?1,?2)",
                rusqlite::params![store::ALPHALIST, embedded.to_string()],
            )
            .map_err(store::sql_error)?;
            Ok(())
        })
        .unwrap();
        store::with_workspace(root.path(), |tx| {
            let raw_workspace = || -> Result<Value, String> {
                let text: String = tx.query_row(
                    "SELECT document FROM suite_snapshot WHERE source=?1",
                    [store::ALPHALIST],
                    |row| row.get(0),
                ).map_err(store::sql_error)?;
                serde_json::from_str(&text).map_err(|error| error.to_string())
            };
            assert_eq!(store::load(tx, store::ALPHALIST)?, Some(embedded.clone()));
            assert_eq!(raw_workspace()?, legacy);
            let mut updated = embedded.clone();
            updated["syncedReturnIds"] = serde_json::json!(["event-1", "event-2"]);
            store::save(tx, store::ALPHALIST, &updated)?;
            assert_eq!(raw_workspace()?, legacy);
            assert_eq!(store::load(tx, store::PREVIOUS)?, Some(legacy.clone()));
            store::save(tx, store::ALPHALIST, &legacy)?;
            assert_eq!(store::load(tx, store::ALPHALIST)?, Some(updated));
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn workspace_migration_preserves_sidecar_when_edited() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("alphalist/workspace.json");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let old = serde_json::json!({"version":1,"profiles":[],"filings":[],"entries":[],"recipients":[]});
        let bytes = serde_json::to_vec(&old).unwrap();
        fs::write(&path, &bytes).unwrap();
        let mut updated = old.clone();
        updated["profiles"] = serde_json::json!([{"id":"synthetic"}]);
        store::with_workspace(root.path(), |tx| {
            store::save(tx, store::ALPHALIST, &updated)
        })
        .unwrap();
        assert_eq!(
            fs::read(&path).unwrap(),
            bytes,
            "editing SQLite must preserve the migration source"
        );
        assert_eq!(
            store::with_workspace(root.path(), |tx| store::load(tx, store::ALPHALIST)).unwrap(),
            Some(updated)
        );
        assert_eq!(
            store::with_workspace(root.path(), |tx| store::load(tx, store::PREVIOUS)).unwrap(),
            Some(old)
        );
    }

    #[test]
    fn webview_workspace_import_uses_native_precedence_and_retries_without_reverting_edits() {
        let root = tempfile::tempdir().unwrap();
        let source = root.path().join(store::RELIEF);
        fs::create_dir_all(source.parent().unwrap()).unwrap();
        let native = serde_json::json!({"version":1,"owners":[],"months":{}});
        fs::write(&source, native.to_string()).unwrap();
        let alternate = serde_json::json!({"version":1,"owners":[{"id":"different"}],"months":{}});
        let manual = serde_json::json!([{"id":"00000000100000","tin":"000000001"}]);
        let legacy = std::collections::BTreeMap::from([
            ("taxmate.vat-relief.v1".into(), alternate.to_string()),
            ("taxmate.tin-library.v1".into(), manual.to_string()),
        ]);
        import_webview(root.path(), &legacy).unwrap();
        let read = |source| store::with_workspace(root.path(), |tx| store::load(tx, source));
        assert_eq!(read(store::TIN).unwrap(), Some(manual));
        assert_eq!(read(store::RELIEF).unwrap(), Some(native));
        store::with_workspace(root.path(), |tx| {
            store::save(tx, store::TIN, &serde_json::json!([]))
        })
        .unwrap();
        import_webview(root.path(), &legacy).unwrap();
        assert_eq!(read(store::TIN).unwrap(), Some(serde_json::json!([])));
        let recovered: Vec<u8> = crate::app_data::connect(root.path()).unwrap().query_row(
            "SELECT recovery_bytes FROM record_import WHERE source='webview/taxmate.vat-relief.v1'", [], |row| row.get(0)).unwrap();
        assert_eq!(recovered, alternate.to_string().as_bytes());
    }

    #[test]
    fn sqlite_snapshot_alone_restores_suite_records_and_archived_sources() {
        let old = tempfile::tempdir().unwrap();
        let clean = tempfile::tempdir().unwrap();
        let alpha = serde_json::json!({"version":1,"profiles":[{"id":"linked"}],"filings":[{"id":"f"}],"entries":[],"recipients":[]});
        let previous = serde_json::json!({"version":1,"profiles":[],"filings":[],"entries":[],"recipients":[]});
        let relief = serde_json::json!({"version":1,"owners":[{"id":"linked"}],"months":{"linked:2026-10:P":{"archived":true,"rows":[]}}});
        let tin = serde_json::json!([{"id":"00000012300001","tin":"000000123","branch":"00001"}]);
        for (source, data) in [
            (store::ALPHALIST, &alpha),
            (store::PREVIOUS, &previous),
            (store::RELIEF, &relief),
            (store::TIN, &tin),
        ] {
            let file = old.path().join(source);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, data.to_string()).unwrap();
        }
        let profile = old.path().join("profile/00000012300001.xml");
        fs::create_dir_all(profile.parent().unwrap()).unwrap();
        fs::write(
            profile,
            "<div>fn=Examplefn=</div><div>tin4=00001tin4=</div>",
        )
        .unwrap();
        let bad = old.path().join("profile/99999999900000.xml");
        fs::write(bad, [255, 254]).unwrap();
        crate::profile_store::migrate(old.path()).unwrap();
        migrate(old.path()).unwrap();
        crate::app_data::connect(old.path())
            .unwrap()
            .backup(
                rusqlite::DatabaseName::Main,
                clean.path().join(crate::app_data::DATABASE),
                None,
            )
            .unwrap();
        drop(old);
        for (source, expected) in [
            (store::ALPHALIST, alpha),
            (store::PREVIOUS, previous),
            (store::RELIEF, relief),
            (store::TIN, tin),
        ] {
            assert_eq!(
                store::with_workspace(clean.path(), |tx| store::load(tx, source)).unwrap(),
                Some(expected)
            );
        }
        let profiles =
            crate::profile_store::list_taxpayer_profiles_from_root(clean.path()).unwrap();
        assert_eq!(profiles.len(), 1);
        assert_eq!(profiles[0].id, "00000012300001");
        assert_eq!(profiles[0].branch_code, "00001");
        let original: Vec<u8> = crate::app_data::connect(clean.path()).unwrap().query_row(
            "SELECT recovery_bytes FROM record_import WHERE source=?1 AND disposition='recoverable'",
            ["profile/99999999900000.xml"], |row| row.get(0)).unwrap();
        assert_eq!(original, [255, 254]);
    }

    #[test]
    fn malformed_source_is_recoverable_from_database_without_source_file() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join(store::ALPHALIST);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"broken legacy workspace").unwrap();
        migrate(root.path()).unwrap();
        fs::remove_file(path).unwrap();
        let error =
            store::with_workspace(root.path(), |tx| store::load(tx, store::ALPHALIST)).unwrap_err();
        assert!(error.contains("preserved in SQLite"));
        let bytes: Vec<u8> = crate::app_data::connect(root.path())
            .unwrap()
            .query_row(
                "SELECT recovery_bytes FROM record_import WHERE source=?1",
                [store::ALPHALIST],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(bytes, b"broken legacy workspace");
    }
}

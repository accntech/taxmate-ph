use serde_json::Value;
use std::{path::Path, sync::Mutex};
use tauri::Manager;
#[path = "workspace_store.rs"]
pub(crate) mod store;
pub(crate) use store::migrate;

pub(crate) fn import_webview(
    root: &Path,
    legacy: &std::collections::BTreeMap<String, String>,
) -> Result<(), String> {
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
            let native_disposition = store::disposition(tx, source)?;
            let recovery = if source == "profile/" {
                // New databases have no XML migration marker. Older databases may
                // still have an imported marker even after all profiles were deleted.
                let native_absent = matches!(native_disposition.as_deref(), None | Some("absent"));
                crate::profile_store::import_webview_profiles(tx, &value, native_absent)?
            } else {
                let native_absent = native_disposition.as_deref() == Some("absent");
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
) -> Result<store::WorkspaceSnapshot, String> {
    let _lock = guard.0.lock().map_err(|e| e.to_string())?;
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::read_workspace(&root, store::ALPHALIST, |tx| {
        accounts::with_access(tx, &session, || store::load_versioned(tx, store::ALPHALIST))
    })
}
#[tauri::command]
pub fn alphalist_save_workspace(
    app: tauri::AppHandle,
    guard: tauri::State<StorageLock>,
    session: tauri::State<accounts::Session>,
    data: Value,
    revision: String,
) -> Result<String, String> {
    let _lock = guard.0.lock().map_err(|e| e.to_string())?;
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    store::with_workspace(&root, |tx| {
        accounts::with_access(tx, &session, || {
            store::save_versioned(tx, store::ALPHALIST, &data, &revision)
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn example_profile() -> Value {
        serde_json::json!({
            "id": "00000012300001", "tin1": "000", "tin2": "000", "tin3": "123",
            "branchCode": "00001", "rdoCode": "040", "taxpayerName": "Example",
            "address": "", "address2": "", "zipCode": "", "contactNumber": "",
            "category": "", "email": ""
        })
    }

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
        assert_eq!(
            store::read_workspace(root.path(), store::ALPHALIST, |tx| store::load(tx, store::ALPHALIST)).unwrap(),
            Some(embedded.clone())
        );
        store::with_workspace(root.path(), |tx| {
            let raw_workspace = || -> Result<Value, String> {
                let text: String = tx.query_row(
                    "SELECT document FROM suite_snapshot WHERE source=?1",
                    [store::ALPHALIST],
                    |row| row.get(0),
                ).map_err(store::sql_error)?;
                serde_json::from_str(&text).map_err(|error| error.to_string())
            };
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
    fn webview_profiles_import_without_reading_legacy_profile_files() {
        let root = tempfile::tempdir().unwrap();
        let old = root.path().join("profile/1234567890000.xml");
        fs::create_dir_all(old.parent().unwrap()).unwrap();
        fs::write(&old, "<div>fn=Legacyfn=</div>").unwrap();
        let legacy = std::collections::BTreeMap::from([(
            "taxmate.taxpayer-profiles.v1".into(),
            serde_json::json!([example_profile()]).to_string(),
        )]);

        import_webview(root.path(), &legacy).unwrap();
        let profiles = crate::profile_store::list_taxpayer_profiles_from_root(root.path()).unwrap();
        assert_eq!(profiles.len(), 1);
        assert_eq!(profiles[0].id, "00000012300001");
    }

    #[test]
    fn webview_import_preserves_an_empty_previously_migrated_profile_store() {
        let root = tempfile::tempdir().unwrap();
        store::transact(root.path(), |tx| {
            store::record_source(tx, "profile/", "imported", None, false, None)
        })
        .unwrap();
        let document = serde_json::json!([example_profile()]).to_string();
        let legacy = std::collections::BTreeMap::from([(
            "taxmate.taxpayer-profiles.v1".into(),
            document.clone(),
        )]);

        import_webview(root.path(), &legacy).unwrap();

        let profiles = crate::profile_store::list_taxpayer_profiles_from_root(root.path()).unwrap();
        assert!(profiles.is_empty());
        let recovered: Vec<u8> = crate::app_data::connect(root.path())
            .unwrap()
            .query_row(
                "SELECT recovery_bytes FROM record_import
                 WHERE source='webview/taxmate.taxpayer-profiles.v1' AND disposition='recoverable'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(recovered, document.as_bytes());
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
        crate::profile_store::save_taxpayer_profile_to_root(
            old.path(),
            serde_json::from_value(example_profile()).unwrap(),
        )
        .unwrap();
        store::transact(old.path(), |tx| {
            store::record_source(
                tx,
                "profile/99999999900000.xml",
                "recoverable",
                Some(&[255, 254]),
                true,
                None,
            )
        })
        .unwrap();
        migrate(old.path()).unwrap();
        crate::app_data::connect(old.path())
            .unwrap()
            .backup(
                rusqlite::MAIN_DB,
                clean.path().join(crate::app_data::DATABASE),
                rusqlite::backup::NO_PROGRESS,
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

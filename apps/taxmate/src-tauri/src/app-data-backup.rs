use crate::{app_data, app_data_secrets as secrets};
use rusqlite::{backup::NO_PROGRESS, Connection, MAIN_DB};
use serde::Serialize;
use serde_json::Value;
use std::{collections::HashMap, fs, io::{Read, Write}, path::Path};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[path = "restore-damaged-database.rs"]
mod damaged_database;
#[path = "restore-external-filings.rs"]
mod external_filings;

const MAGIC: &[u8] = b"TAXMATE-BACKUP-1\0";
const MAX_BYTES: u64 = 512 * 1024 * 1024;
const ARCHIVE_LIMIT: u64 = MAX_BYTES + 1024;

fn key(passphrase: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    if passphrase.is_empty() {
        return Err("Enter a backup passphrase.".into());
    }
    let mut key = [0; 32];
    argon2::Argon2::default()
        .hash_password_into(passphrase.as_bytes(), salt, &mut key)
        .map_err(|_| "Could not derive the backup key.")?;
    Ok(key)
}

#[cfg(test)]
pub(crate) fn export(root: &Path, destination: &Path, passphrase: &str) -> Result<(), String> {
    let _lease = app_data::backup_lease(root)?;
    export_path(root, destination, passphrase)
}

fn export_path(root: &Path, destination: &Path, passphrase: &str) -> Result<(), String> {
    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or("Choose a backup destination.")?;
    let parent = fs::canonicalize(parent).map_err(|error| error.to_string())?;
    if parent.starts_with(fs::canonicalize(root).map_err(|error| error.to_string())?) {
        return Err("Choose a backup destination outside the TaxMate app data directory.".into());
    }
    let name = destination.file_name().ok_or("Choose a backup destination.")?;
    export_staged(root, &parent.join(name), passphrase)
}

fn export_staged(root: &Path, destination: &Path, passphrase: &str) -> Result<(), String> {
    let db = app_data::connect(root)?;
    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or("Choose a backup destination.")?;
    let scratch = app_data::private_temp_dir(root)?;
    let snapshot = scratch.path().join("snapshot.sqlite3");
    db.backup(MAIN_DB, &snapshot, NO_PROGRESS)
        .map_err(|error| error.to_string())?;
    let snapshot_db = Connection::open(&snapshot).map_err(|error| error.to_string())?;
    crate::working_returns::materialize_backup_snapshot(&snapshot_db)?;
    crate::device_sync::sync::prepare_backup(&snapshot_db)?;
    let data_key = secrets::backup_key(&snapshot_db)?;
    snapshot_db
        .pragma_update(None, "user_version", 1)
        .map_err(|error| error.to_string())?;
    snapshot_db.execute_batch(
        "CREATE TABLE IF NOT EXISTS backup_snapshot (id INTEGER PRIMARY KEY CHECK(id=1), backup_id TEXT NOT NULL,
           captured_at INTEGER NOT NULL, filing_event_count INTEGER NOT NULL);",
    ).map_err(|error| error.to_string())?;
    let event_count: i64 = if has_table(&snapshot_db, "filing_attempts")? {
        snapshot_db
            .query_row("SELECT COUNT(*) FROM filing_attempts", [], |row| row.get(0))
            .map_err(|error| error.to_string())?
    } else {
        0
    };
    snapshot_db
        .execute(
            "INSERT OR REPLACE INTO backup_snapshot VALUES(1,?1,?2,?3)",
            rusqlite::params![
                crate::return_history::unique_id(),
                crate::return_history::milliseconds(std::time::SystemTime::now()),
                event_count
            ],
        )
        .map_err(|error| error.to_string())?;
    drop(snapshot_db);
    let mut prefix = vec![data_key.len() as u8];
    prefix.extend_from_slice(&data_key);
    let body = read_backup_file(&snapshot, &prefix, MAX_BYTES)?;
    let salt = secrets::random::<16>()?;
    let mut header = MAGIC.to_vec();
    header.extend_from_slice(&salt);
    let payload = secrets::seal(&key(passphrase, &salt)?, &header, body)?;
    let mut output = tempfile::NamedTempFile::new_in(parent).map_err(|error| error.to_string())?;
    output
        .write_all(&header)
        .and_then(|_| output.write_all(&payload))
        .and_then(|_| output.as_file().sync_all())
        .map_err(|error| error.to_string())?;
    output
        .persist(destination)
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn read_backup_file(path: &Path, prefix: &[u8], limit: u64) -> Result<Vec<u8>, String> {
    if !fs::metadata(path).map_err(|error| error.to_string())?.is_file() {
        return Err("Choose a regular backup file.".into());
    }
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NONBLOCK);
    }
    let mut file = options.open(path).map_err(|error| error.to_string())?;
    let metadata = file.metadata().map_err(|error| error.to_string())?;
    if !metadata.is_file() {
        return Err("Choose a regular backup file.".into());
    }
    if metadata.len() > limit {
        return Err("The backup is larger than the supported backup size.".into());
    }
    let length = prefix.len() + metadata.len() as usize;
    let mut data = Vec::new();
    data.try_reserve_exact(length + secrets::SEAL_OVERHEAD).map_err(|error| error.to_string())?;
    data.extend_from_slice(prefix);
    data.resize(length, 0);
    file.read_exact(&mut data[prefix.len()..]).map_err(|error| error.to_string())?;
    if file.read(&mut [0]).map_err(|error| error.to_string())? != 0 {
        return Err("The backup file changed while it was being read.".into());
    }
    Ok(data)
}

fn decrypt_backup(source: &Path, passphrase: &str, staged: &mut tempfile::NamedTempFile) -> Result<Vec<u8>, String> {
    let mut archive = read_backup_file(source, &[], ARCHIVE_LIMIT)?;
    let header_len = MAGIC.len() + 16;
    let (header, ciphertext) = archive
        .split_at_mut_checked(header_len)
        .filter(|(header, _)| header.starts_with(MAGIC))
        .ok_or("This is not a supported TaxMate backup.")?;
    let body = secrets::unseal_in_place(
        &key(passphrase, &header[MAGIC.len()..])?,
        header,
        ciphertext,
    )?;
    let (&key_len, body) = body.split_first().ok_or("The backup is empty.")?;
    let (data_key, snapshot) = body
        .split_at_checked(usize::from(key_len))
        .ok_or("The backup is incomplete.")?;
    staged.write_all(snapshot).map_err(|error| error.to_string())?;
    Ok(data_key.to_vec())
}

#[cfg(test)]
pub(crate) fn restore(root: &Path, source: &Path, passphrase: &str) -> Result<Option<String>, String> {
    let _lease = app_data::backup_lease(root)?;
    restore_path(root, source, passphrase)
}

fn restore_path(root: &Path, source: &Path, passphrase: &str) -> Result<Option<String>, String> {
    let scratch = app_data::private_temp_dir(root)?;
    let mut staged = tempfile::NamedTempFile::new_in(scratch.path()).map_err(|e| e.to_string())?;
    let data_key = decrypt_backup(source, passphrase, &mut staged)?;
    let _lease = app_data::lease(root, true)?;
    let staged = staged.into_temp_path();
    let candidate = Connection::open(&staged).map_err(|error| error.to_string())?;
    candidate
        .pragma_update(None, "trusted_schema", false)
        .map_err(|error| error.to_string())?;
    let integrity: String = candidate
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if integrity != "ok" {
        return Err("The backup database failed its integrity check.".into());
    }
    let version: i64 = candidate
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if version > 1 {
        return Err("This backup requires a newer version of TaxMate.".into());
    }
    if version != 1 || !has_table(&candidate, "backup_snapshot")? || !candidate
        .query_row("SELECT EXISTS(SELECT 1 FROM backup_snapshot WHERE id=1)", [], |row| row.get::<_, bool>(0))
        .map_err(|e| e.to_string())?
    {
        return Err("This database is missing the TaxMate backup record.".into());
    }
    crate::return_history::create_filing_tables(&candidate)?;
    let mut current = damaged_database::open_healthy(root)?;
    if let Some(db) = &mut current {
        crate::return_history::migrate_file_history_on(root, db)?;
        preserve_filing_evidence(&candidate, db, &root.join(app_data::DATABASE))?;
    } else {
        // Keep the receiving installation's legacy files eligible for the
        // normal filing import, even if those files are currently unavailable.
        candidate.execute("DELETE FROM filing_import", []).map_err(|e| e.to_string())?;
    }
    external_filings::order_snapshot(&candidate)?;
    link_recovered_filing_revisions(&candidate)?;
    candidate
        .execute_batch(
            "DROP TABLE IF EXISTS restore_state;
        CREATE TABLE restore_state (id INTEGER PRIMARY KEY CHECK(id=1), epoch TEXT NOT NULL);",
        )
        .map_err(|error| error.to_string())?;
    candidate
        .execute(
            "INSERT OR REPLACE INTO restore_state VALUES (1, ?1)",
            [crate::return_history::unique_id()],
        )
        .map_err(|error| error.to_string())?;
    crate::device_sync::sync::restore(&candidate, current.as_ref())?;
    let mut staged_key = secrets::stage_key(root, &candidate, current.as_ref(), &data_key)?;
    let Some(mut current) = current else {
        // A single-file rename must install all committed pages, including
        // changes made while preparing a snapshot originally using WAL.
        let mode: String = candidate.query_row("PRAGMA journal_mode=DELETE", [], |row| row.get(0))
            .map_err(|error| error.to_string())?;
        if mode != "delete" || secrets::backup_key(&candidate)? != data_key {
            return Err("Could not verify the staged recovery database.".into());
        }
        drop(candidate);
        let directory = damaged_database::install(root, &staged, || staged_key.keep())?;
        return Ok(Some(directory.to_string_lossy().into_owned()));
    };
    drop(candidate);
    // SQLite's restore writes its destination transactionally while the app-wide
    // lease prevents new commands from opening the database on this path.
    let rollback = scratch.path().join("previous.sqlite3");
    current
        .backup(MAIN_DB, &rollback, NO_PROGRESS)
        .map_err(|error| error.to_string())?;
    current
        .restore(
            MAIN_DB,
            staged,
            NO_PROGRESS,
        )
        .map_err(|error| error.to_string())?;
    let installed = secrets::backup_key(&current).and_then(|installed| {
        if installed != data_key {
            return Err("The restored database could not access its encryption key.".into());
        }
        Ok(())
    });
    if let Err(error) = installed {
        if let Err(rollback_error) = current
            .restore(
                MAIN_DB,
                rollback,
                NO_PROGRESS,
            )
        {
            staged_key.keep();
            let directory = scratch.keep();
            return Err(format!(
                "{error} Rollback failed: {rollback_error}. The previous database is in {}.",
                directory.display(),
            ));
        }
        return Err(error);
    }
    staged_key.keep();
    Ok(None)
}

fn link_recovered_filing_revisions(candidate: &Connection) -> Result<(), String> {
    if !has_table(candidate, "working_return_snapshot")? {
        return Ok(());
    }
    let mut query = candidate.prepare(
        "SELECT i.attempt_id, json_extract(i.body,'$.workingCopyId'),
            json_extract(i.body,'$.workingCopyUpdatedAt'), json_extract(i.body,'$.formCode'),
            json_extract(h.body,'$.submittedAt')
         FROM filing_attempt_inputs i JOIN filing_history h ON h.id=i.attempt_id
         WHERE json_extract(i.body,'$.workingCopyId') IS NOT NULL
           AND json_extract(i.body,'$.workingCopyUpdatedAt') IS NOT NULL
           AND EXISTS (SELECT 1 FROM filing_attempts a WHERE a.id=i.attempt_id AND a.state='uploaded')
           AND (SELECT count(*) FROM filing_history f WHERE f.id=i.attempt_id)=1
         ORDER BY json_extract(h.body,'$.submittedAt') DESC",
    ).map_err(|error| error.to_string())?;
    let records = query
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, u64>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, u64>(4)?,
            ))
        })
        .map_err(|error| error.to_string())?;
    for record in records {
        let (attempt, id, revision, form, time) = record.map_err(|error| error.to_string())?;
        crate::working_returns::commit_submission(candidate, &id, revision, &form, &attempt, time)?;
    }
    Ok(())
}

fn has_table(db: &Connection, name: &str) -> Result<bool, String> {
    app_data::has_table(db, name).map_err(|error| error.to_string())
}

#[derive(Serialize)]
pub(crate) struct RecoveredImport {
    source: String,
    detail: Option<String>,
}

#[tauri::command]
pub(crate) async fn list_recovered_imports(
    app: tauri::AppHandle,
) -> Result<Vec<RecoveredImport>, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let db = app_data::connect(&root)?;
        if !has_table(&db, "record_import")? {
            return Ok(Vec::new());
        }
        let mut query = db.prepare(
            "SELECT source, detail FROM record_import WHERE disposition='recoverable' AND recovery_bytes IS NOT NULL ORDER BY source",
        ).map_err(|error| error.to_string())?;
        let rows = query.query_map([], |row| Ok(RecoveredImport { source: row.get(0)?, detail: row.get(1)? }))
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|error| error.to_string())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn read_recovered_import(
    app: tauri::AppHandle,
    source: String,
) -> Result<tauri::ipc::Response, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let db = app_data::connect(&root)?;
        let bytes: Vec<u8> = db.query_row(
            "SELECT recovery_bytes FROM record_import WHERE source=?1 AND disposition='recoverable'",
            [source], |row| row.get(0),
        ).map_err(|error| error.to_string())?;
        Ok(tauri::ipc::Response::new(bytes))
    }).await.map_err(|error| error.to_string())?
}

fn preserve_filing_evidence(
    candidate: &Connection,
    current: &Connection,
    path: &Path,
) -> Result<(), String> {
    candidate
        .execute(
            "ATTACH DATABASE ?1 AS receiving",
            [path.to_str().ok_or("Invalid database path.")?],
        )
        .map_err(|error| error.to_string())?;
    let result = (|| {
        for table in [
            "filing_history",
            "filing_artifacts",
            "filing_attempts",
            "filing_attempt_inputs",
        ] {
            if has_table(current, table)? {
                candidate
                    .execute_batch(&format!(
                        "INSERT OR IGNORE INTO main.{table} SELECT * FROM receiving.{table};"
                    ))
                    .map_err(|error| error.to_string())?;
            }
        }
        if has_table(current, "filing_reviews")? {
            crate::submission::restoration::prepare(candidate)?;
            // The new restore epoch invalidates every carried review for
            // sending. Retain the most recent evidence for each old review.
            candidate.execute_batch(
                "INSERT OR REPLACE INTO main.filing_reviews SELECT * FROM receiving.filing_reviews;",
            ).map_err(|error| error.to_string())?;
        }
        if has_table(current, "recovered_external_filings")? {
            candidate.execute_batch(
                "CREATE TABLE IF NOT EXISTS recovered_external_filings (body TEXT PRIMARY KEY);
                 INSERT OR IGNORE INTO recovered_external_filings SELECT body FROM receiving.recovered_external_filings;",
            ).map_err(|error| error.to_string())?;
        }
        if has_table(current, "working_return_snapshot")? {
            crate::working_returns::ensure_snapshot_table(candidate).map_err(|error| error.to_string())?;
            candidate.execute_batch(
                "CREATE TABLE IF NOT EXISTS recovered_external_filings (body TEXT PRIMARY KEY);
                 INSERT OR IGNORE INTO recovered_external_filings
                 SELECT item.value FROM receiving.working_return_snapshot AS s, json_each(s.data, '$.externalFilings') AS item;
                 INSERT OR IGNORE INTO working_return_snapshot VALUES(1, '{\"version\":1,\"returns\":[],\"archivedTaxpayerIds\":[]}');",
            ).map_err(|error| error.to_string())?;
            preserve_native_payment_receipts(candidate, current)?;
        }
        Ok(())
    })();
    let detached = candidate
        .execute_batch("DETACH DATABASE receiving;")
        .map_err(|error| error.to_string());
    result.and(detached)
}

fn native_payment_receipts(db: &Connection) -> Result<Vec<Value>, String> {
    let receipts: String = db
        .query_row(
            "SELECT COALESCE((SELECT data -> '$.nativePaymentReceipts'
             FROM working_return_snapshot WHERE id=1), '[]')",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    serde_json::from_str(&receipts).map_err(|error| error.to_string())
}

fn preserve_native_payment_receipts(
    candidate: &Connection,
    current: &Connection,
) -> Result<(), String> {
    const INVALID: &str = "Invalid native payment receipt history.";
    const CONFLICT: &str = "Conflicting native payment receipt history in the backup and this installation.";

    let archived = native_payment_receipts(candidate)?;
    let receiving = native_payment_receipts(current)?;
    let mut events = HashMap::new();
    let mut latest = HashMap::new();
    let mut merged = Vec::new();

    // Each installation has an ordered chain per filing. Keep a shared prefix
    // once and extend it only when the next receipt supersedes the current tip.
    for receipt in archived.iter().chain(&receiving) {
        let id = receipt["id"].as_str().ok_or(INVALID)?;
        let filing = receipt["historyId"].as_str().ok_or(INVALID)?;
        if let Some(existing) = events.get(id) {
            if *existing != receipt {
                return Err(CONFLICT.into());
            }
            continue;
        }
        let supersedes = receipt
            .get("supersedesId")
            .map(|previous| previous.as_str().ok_or(INVALID))
            .transpose()?;
        if supersedes != latest.get(filing).copied() {
            return Err(CONFLICT.into());
        }
        events.insert(id, receipt);
        latest.insert(filing, id);
        merged.push(receipt);
    }

    if merged.iter().copied().ne(&archived) {
        let receipts = serde_json::to_string(&merged).map_err(|error| error.to_string())?;
        candidate
            .execute(
                "UPDATE working_return_snapshot
                 SET data=json_set(data, '$.nativePaymentReceipts', json(?1)) WHERE id=1",
                [receipts],
            )
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn migrate(root: &Path) -> Result<(), String> {
    crate::alphalist::migrate(root)?;
    crate::return_history::migrate_file_history(root)?;
    crate::submission::migrate_log(root).map_err(|error| error.to_string())?;
    crate::submission_passwords::load_for_submission(root)?;
    Ok(())
}

#[tauri::command]
pub(crate) async fn export_app_backup(
    window: tauri::Window,
    passphrase: String,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let app = window.app_handle();
        let root = app.path().app_data_dir().map_err(|error| error.to_string())?;
        let _lease = app_data::backup_lease(&root)?;
        let dialog = window.dialog().file().add_filter("TaxMate backup", &["taxmate"]);
        #[cfg(desktop)]
        let dialog = dialog.set_parent(&window);
        let Some(destination) = dialog.set_file_name("TaxMate-backup.taxmate").blocking_save_file() else {
            return Ok(false);
        };
        migrate(&root)?;
        #[cfg(desktop)]
        crate::agent_bridge::migrate(app)?;
        let db = app_data::connect(&root)?;
        if !crate::app_settings::migration_complete(&db).map_err(|error| error.to_string())? {
            return Err(
                "Wait for TaxMate to import saved settings before creating a backup.".into(),
            );
        }
        drop(db);
        #[cfg(target_os = "android")]
        if let tauri_plugin_dialog::FilePath::Url(uri) = &destination {
            if uri.scheme() == "content" {
                crate::android_backup::write_document(app, uri.as_str(), |path| {
                    export_staged(&root, path, &passphrase)
                })?;
                return Ok(true);
            }
        }
        let destination = destination.simplified().into_path().map_err(|error| error.to_string())?;
        export_path(&root, &destination, &passphrase)?;
        Ok(true)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RestoreReceipt {
    recovery_directory: Option<String>,
}

#[tauri::command]
pub(crate) async fn restore_app_backup(
    window: tauri::Window,
    passphrase: String,
) -> Result<Option<RestoreReceipt>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let app = window.app_handle();
        let root = app.path().app_data_dir().map_err(|error| error.to_string())?;
        let _lease = app_data::backup_lease(&root)?;
        let dialog = window.dialog().file().add_filter("TaxMate backup", &["taxmate"]);
        #[cfg(desktop)]
        let dialog = dialog.set_parent(&window);
        let Some(source) = dialog.blocking_pick_file() else { return Ok(None); };
        #[cfg(desktop)]
        crate::agent_bridge::stop(app);
        let result = restore_selection(app, &root, source, &passphrase);
        #[cfg(desktop)]
        crate::agent_bridge::start(app);
        result.map(|recovery_directory| Some(RestoreReceipt { recovery_directory }))
    })
    .await
    .map_err(|error| error.to_string())?
}

fn restore_selection(
    _app: &tauri::AppHandle,
    root: &Path,
    source: tauri_plugin_dialog::FilePath,
    passphrase: &str,
) -> Result<Option<String>, String> {
    #[cfg(target_os = "android")]
    if let tauri_plugin_dialog::FilePath::Url(uri) = &source {
        if uri.scheme() == "content" {
            return crate::android_backup::read_document(
                _app,
                uri.as_str(),
                ARCHIVE_LIMIT,
                |path| restore_path(root, path, passphrase),
            );
        }
    }
    let source = source.simplified().into_path().map_err(|error| error.to_string())?;
    restore_path(root, &source, passphrase)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const PASSPHRASE: &str = "synthetic backup passphrase";

    #[test]
    #[cfg(unix)]
    fn restore_rejects_special_files_before_reading() {
        let target = tempfile::tempdir().unwrap();
        let error = restore(target.path(), Path::new("/dev/null"), PASSPHRASE).unwrap_err();
        assert!(error.contains("regular backup file"), "{error}");
    }

    #[test]
    #[cfg(not(target_os = "android"))]
    fn a_backup_and_restore_cannot_run_at_the_same_time() {
        let target = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("locked.taxmate");
        let lock = fs::File::create(target.path().join(".app-backup.lock")).unwrap();
        lock.try_lock().unwrap();

        let export_error = export(target.path(), &archive, PASSPHRASE).unwrap_err();
        assert!(export_error.contains("backup or restore is already in progress"), "{export_error}");
        let restore_error = restore(target.path(), &archive, PASSPHRASE).unwrap_err();
        assert!(restore_error.contains("backup or restore is already in progress"), "{restore_error}");
        assert!(!archive.exists());
    }

    #[test]
    fn backup_restores_the_draft_saved_before_export() {
        let root = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("saved-draft.taxmate");
        let draft = json!({
            "id": "working-1601eq", "taxpayerId": "synthetic-taxpayer",
            "formCode": "1601EQ", "returnPeriod": "2026Q1", "status": "Draft",
            "updatedAt": 1, "finalFlag": "0", "values": { "synthetic": "before export" }
        });
        let mut original = draft.clone();
        original["updatedAt"] = json!(0);
        original["values"]["synthetic"] = json!("legacy snapshot");
        crate::working_returns::save_to_root(
            root.path(),
            json!({"version": 1, "returns": [original.clone()], "archivedTaxpayerIds": []}),
        ).unwrap();
        crate::working_returns::save_one_to_root(root.path(), draft.clone(), Some(original)).unwrap();
        export(root.path(), &archive, PASSPHRASE).unwrap();

        let mut edited = draft.clone();
        edited["updatedAt"] = json!(2);
        edited["values"]["synthetic"] = json!("after export");
        crate::working_returns::save_one_to_root(root.path(), edited, Some(draft.clone())).unwrap();
        restore(root.path(), &archive, PASSPHRASE).unwrap();

        let restored = crate::working_returns::load_from_root(root.path()).unwrap().unwrap();
        assert_eq!(restored["returns"], json!([draft]));
    }

    fn receipt(id: &str, supersedes: Option<&str>, amount: Option<&str>) -> Value {
        let mut event = json!({
            "id": id,
            "historyId": "filed-1601c",
            "workingCopyId": "working-1601c",
            "formCode": "1601Cv2018",
            "payment": amount.map(|tax| json!({
                "taxPaid": tax, "penaltiesPaid": "0.00", "paidOn": "2025-11-10"
            }))
        });
        if let Some(previous) = supersedes {
            event["supersedesId"] = json!(previous);
        }
        event
    }

    fn write_receipts(root: &Path, receipts: &[Value]) {
        let db = app_data::connect(root).unwrap();
        crate::working_returns::ensure_snapshot_table(&db).unwrap();
        let snapshot = json!({
            "version": 1, "returns": [], "archivedTaxpayerIds": [],
            "nativePaymentReceipts": receipts
        });
        db.execute(
            "INSERT OR REPLACE INTO working_return_snapshot VALUES(1, ?1)",
            [snapshot.to_string()],
        )
        .unwrap();
    }

    fn receipts(root: &Path) -> Value {
        let snapshot = crate::working_returns::load_from_root(root).unwrap().unwrap();
        snapshot["nativePaymentReceipts"].clone()
    }

    fn check_restore_keeps_payment_history_after_the_backup(keep_removal: bool) {
        let root = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("before-correction.taxmate");
        let original = receipt("receipt", None, Some("100.00"));
        let correction = receipt("correction", Some("receipt"), Some("200.00"));
        write_receipts(root.path(), std::slice::from_ref(&original));
        export(root.path(), &archive, PASSPHRASE).unwrap();

        let mut current = vec![original, correction];
        if keep_removal {
            current.push(receipt("removal", Some("correction"), None));
        }
        write_receipts(root.path(), &current);
        restore(root.path(), &archive, PASSPHRASE).unwrap();
        assert_eq!(receipts(root.path()), json!(current));
    }

    #[test]
    fn restore_keeps_payment_corrections_after_the_backup() {
        check_restore_keeps_payment_history_after_the_backup(false);
    }

    #[test]
    fn restore_keeps_payment_removals_after_the_backup() {
        check_restore_keeps_payment_history_after_the_backup(true);
    }

    #[test]
    fn restore_keeps_the_backup_receipt_when_it_extends_the_receiving_history() {
        let source = tempfile::tempdir().unwrap();
        let target = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("after-correction.taxmate");
        let original = receipt("receipt", None, Some("100.00"));
        let correction = receipt("correction", Some("receipt"), Some("200.00"));
        write_receipts(source.path(), &[original.clone(), correction.clone()]);
        write_receipts(target.path(), std::slice::from_ref(&original));
        export(source.path(), &archive, PASSPHRASE).unwrap();

        restore(target.path(), &archive, PASSPHRASE).unwrap();
        assert_eq!(receipts(target.path()), json!([original, correction]));
    }

    #[test]
    fn restore_rejects_divergent_receipts_without_changing_the_receiving_history() {
        let source = tempfile::tempdir().unwrap();
        let target = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("diverging-receipts.taxmate");
        let original = receipt("receipt", None, Some("100.00"));
        let backup_correction = receipt("correction", Some("receipt"), Some("200.00"));
        let receiving_correction = receipt("other-correction", Some("receipt"), None);
        write_receipts(source.path(), &[original.clone(), backup_correction]);
        write_receipts(target.path(), &[original.clone(), receiving_correction.clone()]);
        export(source.path(), &archive, PASSPHRASE).unwrap();

        let error = restore(target.path(), &archive, PASSPHRASE).unwrap_err();
        assert!(error.contains("Conflicting native payment receipt history"));
        assert_eq!(receipts(target.path()), json!([original, receiving_correction]));
    }

    #[test]
    fn wrong_passphrase_and_tampering_leave_the_receiving_database_untouched() {
        let source = tempfile::tempdir().unwrap();
        let target = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let archive = files.path().join("taxmate.taxmate");
        let source_db = app_data::connect(source.path()).unwrap();
        source_db
            .execute_batch(
                "CREATE TABLE example(value TEXT);
             INSERT INTO example VALUES ('private fixture data');",
            )
            .unwrap();
        drop(source_db);
        export(source.path(), &archive, "synthetic correct passphrase").unwrap();

        let target_db = app_data::connect(target.path()).unwrap();
        target_db
            .execute_batch(
                "CREATE TABLE example(value TEXT); INSERT INTO example VALUES ('keep this');",
            )
            .unwrap();
        drop(target_db);
        let bytes = fs::read(&archive).unwrap();
        assert!(!bytes
            .windows(20)
            .any(|part| part == b"private fixture data"));
        assert!(restore(target.path(), &archive, "wrong passphrase").is_err());

        let mut tampered = bytes;
        *tampered.last_mut().unwrap() ^= 1;
        fs::write(&archive, tampered).unwrap();
        assert!(restore(target.path(), &archive, "synthetic correct passphrase").is_err());
        let target_db = app_data::connect(target.path()).unwrap();
        let value: String = target_db
            .query_row("SELECT value FROM example", [], |row| row.get(0))
            .unwrap();
        assert_eq!(value, "keep this");
        assert_eq!(app_data::restore_epoch(&target_db).unwrap(), None);
    }
}

#[cfg(test)]
#[path = "restore-recovery-tests.rs"]
mod recovery_tests;

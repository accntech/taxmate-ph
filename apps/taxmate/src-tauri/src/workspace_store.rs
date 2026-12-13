//! SQLite snapshots for the suite workspaces. Imports and source dispositions commit together.
use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Read, Write},
    path::Path,
};

pub(crate) const ALPHALIST: &str = "alphalist/workspace.json";
const ALPHALIST_SYNC: &str = "alphalist/synced-return-ids.json";
pub(crate) const PREVIOUS: &str = "alphalist/workspace.previous.json";
pub(crate) const ACCOUNTS: &str = "alphalist/accounts.json";
pub(crate) const RELIEF: &str = "vat-relief/workspace.json";
pub(crate) const TIN: &str = "tin-library.json";
const LIMIT: usize = 32 * 1024 * 1024;
const LEGACY_SOURCES: [&str; 5] = [ALPHALIST, PREVIOUS, ACCOUNTS, RELIEF, TIN];

pub(crate) fn transact<T>(
    root: &Path,
    operation: impl FnOnce(&Transaction<'_>) -> Result<T, String>,
) -> Result<T, String> {
    let mut db = crate::app_data::connect(root)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(sql_error)?;
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS suite_snapshot (
        source TEXT PRIMARY KEY, document TEXT NOT NULL
    ); CREATE TABLE IF NOT EXISTS record_import (
        source TEXT PRIMARY KEY, disposition TEXT NOT NULL,
        sha256 TEXT, recovery_bytes BLOB, detail TEXT
    ); CREATE TABLE IF NOT EXISTS record_store_edits (
        source TEXT PRIMARY KEY
    ); CREATE TABLE IF NOT EXISTS taxpayer_profile (
        id TEXT PRIMARY KEY, document TEXT NOT NULL
    );",
    )
    .map_err(sql_error)?;
    let result = operation(&tx)?;
    tx.commit().map_err(sql_error)?;
    Ok(result)
}

pub(crate) fn sql_error(error: rusqlite::Error) -> String {
    error.to_string()
}

pub(crate) fn disposition(db: &Connection, source: &str) -> Result<Option<String>, String> {
    db.query_row(
        "SELECT disposition FROM record_import WHERE source = ?1",
        [source],
        |row| row.get(0),
    )
    .optional()
    .map_err(sql_error)
}

pub(crate) fn record_source(
    db: &Connection,
    source: &str,
    status: &str,
    bytes: Option<&[u8]>,
    preserve: bool,
    detail: Option<&str>,
) -> Result<(), String> {
    let digest = bytes.map(|bytes| hex::encode(Sha256::digest(bytes)));
    db.execute(
        "INSERT INTO record_import (source, disposition, sha256, recovery_bytes, detail)
        VALUES (?1, ?2, ?3, ?4, ?5)",
        params![source, status, digest, bytes.filter(|_| preserve), detail],
    )
    .map_err(sql_error)?;
    Ok(())
}

fn validate(source: &str, value: &Value) -> Result<(), String> {
    match source {
        ALPHALIST | PREVIOUS => super::validate(value),
        RELIEF
            if value["version"].as_u64() == Some(1)
                && value["owners"].is_array()
                && value["months"].is_object() =>
        {
            Ok(())
        }
        TIN if value.is_array() => Ok(()),
        key if key.starts_with("filing-checklist/")
            && value["version"].as_u64() == Some(1)
            && value["years"].is_object() =>
        {
            Ok(())
        }
        ACCOUNTS => {
            let accounts = value.as_array().ok_or("Invalid account registry")?;
            if !accounts.iter().all(|account| {
                account["username"].is_string()
                    && account["hash"].is_string()
                    && account["administrator"].is_boolean()
            }) || (!accounts.is_empty()
                && !accounts
                    .iter()
                    .any(|account| account["administrator"] == true))
            {
                return Err("Invalid account registry".into());
            }
            Ok(())
        }
        _ => Err(format!("Invalid saved data in {source}")),
    }
}

fn preserve_oversized(
    db: &Connection,
    source: &str,
    file: &mut fs::File,
    size: u64,
) -> Result<(), String> {
    // Leave room for the rest of the SQLite row, including the source and digest.
    let max_blob = db
        .limit(rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH)
        .map_err(sql_error)?
        .saturating_sub(1024)
        .max(0);
    if size > max_blob as u64 {
        return record_source(
            db,
            source,
            "oversized_on_disk",
            None,
            false,
            Some("Workspace exceeds SQLite's recovery capacity. Keep the original file."),
        );
    }
    db.execute(
        "INSERT INTO record_import(source, disposition, recovery_bytes, detail)
         VALUES (?1, 'recoverable', zeroblob(?2), 'Workspace exceeds 32 MiB')",
        params![source, size],
    )
    .map_err(sql_error)?;
    let mut blob = db
        .blob_open(
            rusqlite::MAIN_DB,
            "record_import",
            "recovery_bytes",
            db.last_insert_rowid(),
            false,
        )
        .map_err(sql_error)?;
    let mut digest = Sha256::new();
    let mut buffer = [0; 16 * 1024];
    let mut copied = 0_u64;
    loop {
        let count = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if count == 0 {
            break;
        }
        blob.write_all(&buffer[..count])
            .map_err(|e| e.to_string())?;
        digest.update(&buffer[..count]);
        copied += count as u64;
    }
    if copied != size {
        return Err(format!(
            "{source} changed size during migration. Retry the migration."
        ));
    }
    blob.close().map_err(sql_error)?;
    db.execute(
        "UPDATE record_import SET sha256=?2 WHERE source=?1",
        params![source, hex::encode(digest.finalize())],
    )
    .map_err(sql_error)?;
    Ok(())
}

fn import(db: &Connection, root: &Path, source: &str) -> Result<(), String> {
    if disposition(db, source)?.is_some() {
        return Ok(());
    }
    let mut file = match fs::File::open(root.join(source)) {
        Ok(file) => file,
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            return record_source(db, source, "absent", None, false, None)
        }
        Err(e) => {
            return Err(format!(
                "Could not read {source}: {e}. Retry the migration."
            ))
        }
    };
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    if size > LIMIT as u64 {
        return preserve_oversized(db, source, &mut file, size);
    }
    let mut bytes = Vec::with_capacity(size as usize);
    Read::by_ref(&mut file)
        .take(LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > LIMIT {
        return Err(format!(
            "{source} grew during migration. Retry the migration."
        ));
    }
    let parsed = serde_json::from_slice::<Value>(&bytes)
        .map_err(|e| e.to_string())
        .and_then(|value| validate(source, &value).map(|_| value));
    match parsed {
        Ok(value) => {
            let encoded = value.to_string();
            let existing: Option<String> = db
                .query_row(
                    "SELECT document FROM suite_snapshot WHERE source=?1",
                    [source],
                    |row| row.get(0),
                )
                .optional()
                .map_err(sql_error)?;
            if let Some(existing) = existing {
                if serde_json::from_str::<Value>(&existing).map_err(|e| e.to_string())? != value {
                    return record_source(
                        db,
                        source,
                        "recoverable",
                        Some(&bytes),
                        true,
                        Some("Conflicts with the existing SQLite snapshot"),
                    );
                }
            } else {
                db.execute(
                    "INSERT INTO suite_snapshot (source,document) VALUES (?1,?2)",
                    params![source, encoded],
                )
                .map_err(sql_error)?;
            }
            record_source(db, source, "imported", Some(&bytes), false, None)
        }
        Err(reason) => record_source(db, source, "recoverable", Some(&bytes), true, Some(&reason)),
    }
}

pub(crate) fn migrate(root: &Path) -> Result<(), String> {
    transact(root, |tx| {
        for source in LEGACY_SOURCES {
            import(tx, root, source)?;
        }
        Ok(())
    })
}

pub(crate) fn load(db: &Connection, source: &str) -> Result<Option<Value>, String> {
    let mut saved = load_snapshot(db, source)?;
    if source == ALPHALIST {
        if let Some(workspace) = saved.as_mut().and_then(Value::as_object_mut) {
            if !workspace.contains_key("syncedReturnIds") {
                if let Some(ids) = load_snapshot(db, ALPHALIST_SYNC)? {
                    workspace.insert("syncedReturnIds".into(), ids);
                }
            }
        }
    }
    Ok(saved)
}

fn load_snapshot(db: &Connection, source: &str) -> Result<Option<Value>, String> {
    let saved: Option<String> = db
        .query_row(
            "SELECT document FROM suite_snapshot WHERE source=?1",
            [source],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql_error)?;
    if saved.is_none() {
        match disposition(db, source)?.as_deref() {
            Some("recoverable") => return Err(format!(
                "The original {source} needs recovery. Its bytes are preserved in SQLite."
            )),
            Some("oversized_on_disk") => return Err(format!(
                "The workspace is too large for SQLite recovery. Keep the original file at {source} in the TaxMate app data directory."
            )),
            _ => {}
        }
    }
    saved
        .map(|text| serde_json::from_str(&text).map_err(|e| e.to_string()))
        .transpose()
}

#[derive(serde::Serialize)]
pub struct WorkspaceSnapshot {
    data: Option<Value>,
    revision: String,
}

// Read within one transaction so the workspace and restore epoch describe the same state.
pub(crate) fn load_versioned(db: &Connection, source: &str) -> Result<WorkspaceSnapshot, String> {
    let data = load(db, source)?;
    let epoch = crate::app_data::restore_epoch(db).map_err(sql_error)?;
    let payload = serde_json::to_vec(&(source, epoch, &data)).map_err(|error| error.to_string())?;
    let revision = hex::encode(Sha256::digest(payload));
    Ok(WorkspaceSnapshot { data, revision })
}

pub(crate) fn save_versioned(
    tx: &Transaction<'_>,
    source: &str,
    value: &Value,
    expected_revision: &str,
) -> Result<String, String> {
    if load_versioned(tx, source)?.revision != expected_revision {
        return Err("This workspace changed elsewhere. Reload it before trying again.".into());
    }
    save(tx, source, value)?;
    if matches!(source, TIN | RELIEF) {
        crate::device_sync::sync::capture_suite_if_enabled(tx)?;
    }
    Ok(load_versioned(tx, source)?.revision)
}

pub(crate) fn save(db: &Connection, source: &str, value: &Value) -> Result<(), String> {
    validate(source, value)?;
    if source == ALPHALIST {
        let mut workspace = value.as_object().ok_or("Invalid Alphalist workspace")?.clone();
        if let Some(ids) = workspace.remove("syncedReturnIds") {
            save_alphalist_sync(db, &ids)?;
        }
        db.execute(
            "INSERT OR REPLACE INTO suite_snapshot (source,document)
            SELECT ?1, json_remove(document, '$.syncedReturnIds') FROM suite_snapshot WHERE source=?2",
            params![PREVIOUS, ALPHALIST],
        )
        .map_err(sql_error)?;
        let document = serde_json::to_string(&workspace).map_err(|e| e.to_string())?;
        return write_snapshot(db, source, &document);
    }
    let document = serde_json::to_string(value).map_err(|e| e.to_string())?;
    write_snapshot(db, source, &document)
}

fn save_alphalist_sync(db: &Connection, ids: &Value) -> Result<(), String> {
    if !ids.as_array().is_some_and(|ids| ids.iter().all(Value::is_string)) {
        return Err("Invalid Alphalist submission sync metadata".into());
    }
    write_snapshot(db, ALPHALIST_SYNC, &ids.to_string())
}

fn write_snapshot(db: &Connection, source: &str, document: &str) -> Result<(), String> {
    if document.len() > LIMIT {
        return Err("Workspace exceeds 32 MB".into());
    }
    db.execute(
        "INSERT INTO suite_snapshot(source,document) VALUES(?1,?2)
        ON CONFLICT(source) DO UPDATE SET document=excluded.document",
        params![source, document],
    )
    .map_err(sql_error)?;
    Ok(())
}

// Commit quarantined imports even if opening an affected workspace then fails.
pub(crate) fn with_workspace<T>(
    root: &Path,
    operation: impl FnOnce(&Transaction<'_>) -> Result<T, String>,
) -> Result<T, String> {
    migrate(root)?;
    transact(root, operation)
}

pub(crate) fn read_workspace<T>(
    root: &Path,
    source: &str,
    operation: impl FnOnce(&Transaction<'_>) -> Result<T, String>,
) -> Result<T, String> {
    let mut db = crate::app_data::connect(root)?;
    let read = db.transaction().map_err(sql_error)?;
    let imports_pending = if crate::app_data::has_table(&read, "record_import").map_err(sql_error)? {
        let count: usize = read
            .query_row(
                "SELECT COUNT(*) FROM record_import WHERE source IN (?1, ?2, ?3, ?4, ?5)",
                LEGACY_SOURCES,
                |row| row.get(0),
            )
            .map_err(sql_error)?;
        count != LEGACY_SOURCES.len()
    } else {
        true
    };
    let alphalist_migration = source == ALPHALIST
        && (imports_pending
            || read
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM suite_snapshot WHERE source = ?1
                                   AND json_type(document, '$.syncedReturnIds') IS NOT NULL)",
                    [ALPHALIST],
                    |row| row.get::<_, bool>(0),
                )
                .map_err(sql_error)?);

    if !imports_pending && !alphalist_migration {
        return operation(&read);
    }

    read.commit().map_err(sql_error)?;
    if imports_pending {
        migrate(root)?;
    }
    if alphalist_migration {
        transact(root, migrate_alphalist_sync)?;
    }
    let read = db.transaction().map_err(sql_error)?;
    operation(&read)
}

fn migrate_alphalist_sync(tx: &Transaction<'_>) -> Result<(), String> {
    // Development snapshots held sync metadata inline. Move it to a sidecar for older releases.
    let Some(mut saved) = load_snapshot(tx, ALPHALIST)? else {
        return Ok(());
    };
    let Some(ids) = saved
        .as_object_mut()
        .and_then(|workspace| workspace.remove("syncedReturnIds"))
    else {
        return Ok(());
    };
    save_alphalist_sync(tx, &ids)?;
    write_snapshot(tx, ALPHALIST, &saved.to_string())
}

#[cfg(test)]
mod read_tests {
    use super::*;

    #[test]
    fn streamed_recovery_retains_exact_bytes_and_digest() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join(TIN);
        let original = vec![b'x'; 40 * 1024];
        fs::write(&path, &original).unwrap();
        transact(root.path(), |tx| {
            preserve_oversized(
                tx,
                TIN,
                &mut fs::File::open(&path).unwrap(),
                original.len() as u64,
            )
        })
        .unwrap();
        let db = crate::app_data::connect(root.path()).unwrap();
        let (digest, bytes): (String, Vec<u8>) = db.query_row(
            "SELECT sha256, recovery_bytes FROM record_import WHERE source=?1 AND disposition='recoverable'",
            [TIN], |row| Ok((row.get(0)?, row.get(1)?)),
        ).unwrap();
        assert_eq!(digest, hex::encode(Sha256::digest(&original)));
        assert_eq!(bytes, original);
    }

    #[test]
    fn recovery_exceeding_database_capacity_keeps_the_source_and_other_workspaces_available() {
        let root = tempfile::tempdir().unwrap();
        let file = fs::File::create(root.path().join(TIN)).unwrap();
        file.set_len((LIMIT + 1) as u64).unwrap();
        transact(root.path(), |tx| {
            tx.set_limit(rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH, 1024 * 1024)
                .map_err(sql_error)?;
            import(tx, root.path(), TIN)
        })
        .unwrap();
        assert!(load(&crate::app_data::connect(root.path()).unwrap(), TIN)
            .unwrap_err()
            .contains("original file"));
        assert_eq!(file.metadata().unwrap().len(), (LIMIT + 1) as u64);
        assert!(read_workspace(root.path(), RELIEF, |tx| load(tx, RELIEF))
            .unwrap()
            .is_none());
    }

    #[test]
    fn initialized_suite_workspaces_read_during_a_writer_reservation() {
        let root = tempfile::tempdir().unwrap();
        let saved = serde_json::json!([{"id":"00000000100000"}]);
        with_workspace(root.path(), |tx| save(tx, TIN, &saved)).unwrap();

        let writer = crate::app_data::connect(root.path()).unwrap();
        writer
            .execute_batch("BEGIN IMMEDIATE; DELETE FROM suite_snapshot")
            .unwrap();

        assert_eq!(
            read_workspace(root.path(), TIN, |tx| load(tx, TIN)).unwrap(),
            Some(saved)
        );
        assert_eq!(
            read_workspace(root.path(), RELIEF, |tx| load(tx, RELIEF)).unwrap(),
            None
        );
        assert_eq!(
            read_workspace(root.path(), ALPHALIST, |tx| load(tx, ALPHALIST)).unwrap(),
            None
        );
    }
}

pub(super) fn import_webview_workspace(
    db: &Connection,
    source: &str,
    value: &Value,
    native_absent: bool,
) -> Result<Option<String>, String> {
    if let Err(e) = validate(source, value) {
        return Ok(Some(e));
    }
    let current: Option<String> = db
        .query_row(
            "SELECT document FROM suite_snapshot WHERE source=?1",
            [source],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql_error)?;
    if let Some(text) = current {
        let current: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        return Ok((current != *value).then(|| "Existing native workspace retained".into()));
    }
    if !native_absent || value.to_string().len() > LIMIT {
        return Ok(Some("Legacy fallback retained for recovery".into()));
    }
    save(db, source, value)?;
    if matches!(source, TIN | RELIEF) {
        crate::device_sync::sync::capture_suite_if_enabled(db)?;
    }
    Ok(None)
}

#[cfg(test)]
mod snapshot_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_restore_invalidates_old_workspace_revisions_with_identical_data() {
        let root = tempfile::tempdir().unwrap();
        let files = tempfile::tempdir().unwrap();
        let backup = files.path().join("workspace.taxmate");
        let passphrase = "synthetic workspace revision";
        let saved = json!(["saved"]);
        with_workspace(root.path(), |tx| save(tx, TIN, &saved)).unwrap();
        let read = || read_workspace(root.path(), TIN, |tx| load_versioned(tx, TIN));
        let before = read().unwrap();

        crate::app_data_backup::export(root.path(), &backup, passphrase).unwrap();
        crate::app_data_backup::restore(root.path(), &backup, passphrase).unwrap();

        let after = read().unwrap();
        assert_eq!(before.data, after.data);
        let stale_save = with_workspace(root.path(), |tx| {
            save_versioned(tx, TIN, &json!(["stale edit"]), &before.revision)
        });
        assert!(stale_save.is_err());
        assert_eq!(read().unwrap().data, Some(saved));
    }

    #[test]
    fn competing_suite_snapshot_saves_keep_the_first_edit() {
        for (source, first, stale) in [
            (
                RELIEF,
                json!({"version": 1, "owners": ["first"], "months": {}}),
                json!({"version": 1, "owners": ["stale"], "months": {}}),
            ),
            (
                ALPHALIST,
                json!({"version": 1, "profiles": ["first"], "filings": [], "entries": [], "recipients": []}),
                json!({"version": 1, "profiles": ["stale"], "filings": [], "entries": [], "recipients": []}),
            ),
            (TIN, json!(["first"]), json!(["stale"])),
        ] {
            let root = tempfile::tempdir().unwrap();
            let read = || read_workspace(root.path(), source, |tx| load_versioned(tx, source));
            let first_read = read().unwrap();
            let second_read = read().unwrap();
            assert_eq!(first_read.data, None);
            assert_eq!(second_read.data, None);
            let revision = with_workspace(root.path(), |tx| {
                save_versioned(tx, source, &first, &first_read.revision)
            })
            .unwrap();
            let second = with_workspace(root.path(), |tx| {
                save_versioned(tx, source, &stale, &second_read.revision)
            });
            assert_eq!(
                second.unwrap_err(),
                "This workspace changed elsewhere. Reload it before trying again."
            );
            let saved = read().unwrap();
            assert_eq!(saved.data, Some(first));
            assert_eq!(saved.revision, revision);
        }
    }
}

//! SQLite snapshots for the suite workspaces. Imports and source dispositions commit together.
use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{fs, io, path::Path};

pub(crate) const ALPHALIST: &str = "alphalist/workspace.json";
const ALPHALIST_SYNC: &str = "alphalist/synced-return-ids.json";
pub(crate) const PREVIOUS: &str = "alphalist/workspace.previous.json";
pub(crate) const ACCOUNTS: &str = "alphalist/accounts.json";
pub(crate) const RELIEF: &str = "vat-relief/workspace.json";
pub(crate) const TIN: &str = "tin-library.json";
const LIMIT: usize = 32 * 1024 * 1024;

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
    let digest = bytes.map(|bytes| format!("{:x}", Sha256::digest(bytes)));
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

fn import(db: &Connection, root: &Path, source: &str) -> Result<(), String> {
    if disposition(db, source)?.is_some() {
        return Ok(());
    }
    let bytes = match fs::read(root.join(source)) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            return record_source(db, source, "absent", None, false, None)
        }
        Err(e) => {
            return Err(format!(
                "Could not read {source}: {e}. Retry the migration."
            ))
        }
    };
    let parsed = if bytes.len() > LIMIT {
        Err("Workspace exceeds 32 MB".into())
    } else {
        serde_json::from_slice::<Value>(&bytes)
            .map_err(|e| e.to_string())
            .and_then(|value| validate(source, &value).map(|_| value))
    };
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
        for source in [ALPHALIST, PREVIOUS, ACCOUNTS, RELIEF, TIN] {
            import(tx, root, source)?;
        }
        Ok(())
    })
}

pub(crate) fn load(db: &Connection, source: &str) -> Result<Option<Value>, String> {
    let mut saved = load_snapshot(db, source)?;
    if source == ALPHALIST {
        if let Some(workspace) = saved.as_mut().and_then(Value::as_object_mut) {
            // Move metadata out of development snapshots older releases cannot open.
            let embedded = workspace.remove("syncedReturnIds");
            let synced = if let Some(ids) = embedded {
                save_alphalist_sync(db, &ids)?;
                write_snapshot(db, ALPHALIST, &serde_json::to_string(workspace).map_err(|e| e.to_string())?)?;
                Some(ids)
            } else {
                load_snapshot(db, ALPHALIST_SYNC)?
            };
            if let Some(ids) = synced {
                workspace.insert("syncedReturnIds".into(), ids);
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
    if saved.is_none() && disposition(db, source)?.as_deref() == Some("recoverable") {
        return Err(format!(
            "The original {source} needs recovery. Its bytes are preserved in SQLite."
        ));
    }
    saved
        .map(|text| serde_json::from_str(&text).map_err(|e| e.to_string()))
        .transpose()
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
    Ok(None)
}

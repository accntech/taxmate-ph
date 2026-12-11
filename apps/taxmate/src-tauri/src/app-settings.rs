use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde_json::{Map, Value};
use std::{collections::BTreeMap, path::Path};
use tauri::{AppHandle, Manager};

const OPERATIONAL_KEY: &str = "taxmate-ph-prefs";
const PRINT_KEY: &str = "taxmate-print-settings";
const LEGACY_PRINT_KEY: &str = "pcsti-print-settings";
const IMPORT_KEY: &str = "legacy-webview-settings-v1";
const OPERATIONAL_FIELDS: &[&str] = &[
    "submissionMode",
    "birDispatcher",
    "paperSize",
    "showPdfHeaderFooter",
    "uppercaseRecordText",
    "vatReliefRate",
];

type Settings = BTreeMap<String, String>;

fn settings_schema(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS app_settings_imports (source TEXT PRIMARY KEY);
         CREATE TABLE IF NOT EXISTS app_settings_legacy (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
    )
}

fn is_print_key(key: &str, prefix: &str) -> bool {
    key == prefix
        || key
            .strip_prefix(prefix)
            .is_some_and(|suffix| suffix.starts_with(':') && suffix.len() > 1)
}

fn is_legacy_setting(key: &str) -> bool {
    key == OPERATIONAL_KEY || is_print_key(key, PRINT_KEY) || is_print_key(key, LEGACY_PRINT_KEY)
}

fn is_imported(connection: &Connection) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM app_settings_imports WHERE source = ?1)",
        [IMPORT_KEY],
        |row| row.get(0),
    )
}

pub(crate) fn migration_complete(connection: &Connection) -> rusqlite::Result<bool> {
    settings_schema(connection)?;
    is_imported(connection)
}

fn load(
    connection: &mut Connection,
    legacy: Option<Settings>,
) -> rusqlite::Result<Option<Settings>> {
    settings_schema(connection)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if !is_imported(&transaction)? {
        let Some(legacy) = legacy else {
            return Ok(None);
        };
        for (key, value) in legacy.into_iter().filter(|(key, _)| is_legacy_setting(key)) {
            transaction.execute(
                "INSERT INTO app_settings_legacy (key, value) VALUES (?1, ?2)",
                params![key, value],
            )?;
            transaction.execute(
                "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
                params![key, value],
            )?;
        }
        transaction.execute(
            "INSERT INTO app_settings_imports (source) VALUES (?1)",
            [IMPORT_KEY],
        )?;
    }
    let values = {
        let mut query = transaction.prepare("SELECT key, value FROM app_settings")?;
        let rows = query.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        rows.collect::<rusqlite::Result<Settings>>()?
    };
    transaction.commit()?;
    Ok(Some(values))
}

fn save(connection: &Connection, key: &str, value: Option<&str>) -> rusqlite::Result<()> {
    match value {
        Some(value) => connection.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?,
        None => connection.execute("DELETE FROM app_settings WHERE key = ?1", [key])?,
    };
    Ok(())
}

fn with_imported_preferences(connection: &Connection) -> Result<(), String> {
    if !migration_complete(connection).map_err(|error| error.to_string())? {
        return Err("Saved preferences have not finished migrating. Try again.".into());
    }
    Ok(())
}

async fn run<T: Send + 'static>(
    app: AppHandle,
    operation: impl FnOnce(&Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || operation(&root))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn load_app_settings(
    app: AppHandle,
    legacy: Option<Settings>,
) -> Result<Option<Settings>, String> {
    run(app, move |root| {
        if let Some(values) = &legacy {
            crate::alphalist::import_webview(root, values)?;
            crate::working_returns::import_webview_snapshot(
                root,
                values.get("ebirforms-created-returns-v1").map(String::as_str),
            )?;
        }
        let mut connection = crate::app_data::connect(root)?;
        load(&mut connection, legacy).map_err(|error| error.to_string())
    })
    .await
}

#[tauri::command]
pub(crate) async fn save_app_setting(
    app: AppHandle,
    key: String,
    value: Option<String>,
) -> Result<(), String> {
    if key != OPERATIONAL_KEY && !is_print_key(&key, PRINT_KEY) {
        return Err("Unsupported preference key.".into());
    }
    run(app, move |root| {
        let connection = crate::app_data::connect(root)?;
        with_imported_preferences(&connection)?;
        save(&connection, &key, value.as_deref()).map_err(|error| error.to_string())
    })
    .await
}

fn patch(connection: &mut Connection, changes: Map<String, Value>) -> Result<String, String> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let raw = transaction
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            [OPERATIONAL_KEY],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let mut preferences = raw
        .and_then(|value| serde_json::from_str::<Map<String, Value>>(&value).ok())
        .unwrap_or_default();
    preferences.extend(changes);
    let value = serde_json::to_string(&preferences).map_err(|error| error.to_string())?;
    save(&transaction, OPERATIONAL_KEY, Some(&value)).map_err(|error| error.to_string())?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(value)
}

#[tauri::command]
pub(crate) async fn patch_operational_preferences(
    app: AppHandle,
    patch: Map<String, Value>,
) -> Result<String, String> {
    if patch
        .keys()
        .any(|key| !OPERATIONAL_FIELDS.contains(&key.as_str()))
    {
        return Err("Unsupported operational preference.".into());
    }
    run(app, move |root| {
        let mut connection = crate::app_data::connect(root)?;
        with_imported_preferences(&connection)?;
        self::patch(&mut connection, patch)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn imports_raw_print_and_operational_values_once_without_appearance() {
        let file = tempfile::NamedTempFile::new().unwrap();
        let mut connection = Connection::open(file.path()).unwrap();
        assert!(load(&mut connection, None).unwrap().is_none());
        let modern = "taxmate-print-settings:1701Q";
        let legacy = "pcsti-print-settings:1701Q";
        let imported = load(
            &mut connection,
            Some(Settings::from([
                (modern.into(), "{incomplete".into()),
                (legacy.into(), "{\"paperSize\":\"A4\"}".into()),
                (OPERATIONAL_KEY.into(), "{}".into()),
                ("taxmate-ph-theme".into(), "dark".into()),
                ("taxmate-ph-sidebar-collapsed".into(), "1".into()),
            ])),
        )
        .unwrap()
        .unwrap();
        assert_eq!(imported.len(), 3);
        assert_eq!(imported[modern], "{incomplete");
        assert_eq!(imported[legacy], r#"{"paperSize":"A4"}"#);

        save(&connection, OPERATIONAL_KEY, None).unwrap();
        drop(connection);
        let mut connection = Connection::open(file.path()).unwrap();
        let loaded = load(
            &mut connection,
            Some(Settings::from([(OPERATIONAL_KEY.into(), "{}".into())])),
        )
        .unwrap()
        .unwrap();
        assert!(!loaded.contains_key(OPERATIONAL_KEY));
        assert_eq!(loaded[modern], "{incomplete");
    }

    #[test]
    fn patches_one_operational_field_without_overwriting_the_rest() {
        let mut connection = Connection::open_in_memory().unwrap();
        load(
            &mut connection,
            Some(Settings::from([(
                OPERATIONAL_KEY.into(),
                json!({ "vatReliefRate": "12", "futureField": "keep" }).to_string(),
            )])),
        )
        .unwrap();
        let result = patch(
            &mut connection,
            Map::from_iter([("submissionMode".into(), json!("dry_run"))]),
        )
        .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&result).unwrap(),
            json!({ "vatReliefRate": "12", "futureField": "keep", "submissionMode": "dry_run" }),
        );
    }
}

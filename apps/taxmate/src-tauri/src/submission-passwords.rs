use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::Manager;

const SECRET: &str = "bir-submission-passwords";

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SubmissionPasswords {
    pub dispatcher_secret_password: Option<String>,
    pub return_copy_password: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SubmissionPasswordStatus {
    dispatcher_secret_password_saved: bool,
    return_copy_password_saved: bool,
}

impl SubmissionPasswords {
    pub(crate) fn into_required(self) -> Result<(String, String), String> {
        let dispatcher = self
            .dispatcher_secret_password
            .filter(|value| !value.trim().is_empty());
        let return_copy = self
            .return_copy_password
            .filter(|value| !value.trim().is_empty());
        let missing = match (dispatcher, return_copy) {
            (Some(dispatcher), Some(return_copy)) => return Ok((dispatcher, return_copy)),
            (None, Some(_)) => "Dispatcher secret password",
            (Some(_), None) => "Return copy password",
            (None, None) => "Dispatcher secret password, Return copy password",
        };
        Err(format!(
            "Save the following in Settings → Submission passwords before filing: {missing}."
        ))
    }

    fn status(&self) -> SubmissionPasswordStatus {
        SubmissionPasswordStatus {
            dispatcher_secret_password_saved: self.dispatcher_secret_password.is_some(),
            return_copy_password_saved: self.return_copy_password.is_some(),
        }
    }
}

#[tauri::command]
pub(crate) async fn get_submission_password_status(app: tauri::AppHandle) -> Result<SubmissionPasswordStatus, String> {
    let root = app.path().app_data_dir().map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        load_for_submission(&root).map(|passwords| passwords.status())
    })
    .await
    .map_err(|_| "Could not check saved submission passwords.".to_string())?
}

#[tauri::command]
pub(crate) async fn save_submission_passwords(
    app: tauri::AppHandle,
    passwords: SubmissionPasswords,
) -> Result<SubmissionPasswordStatus, String> {
    let root = app.path().app_data_dir().map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        if [&passwords.dispatcher_secret_password, &passwords.return_copy_password]
            .into_iter().any(|value| value.as_ref().is_some_and(|text| text.trim().is_empty()))
        {
            return Err("Submission passwords cannot be blank.".into());
        }
        let mut db = crate::app_data::connect(&root)?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(|error| error.to_string())?;
        let saved = load_from_db(&tx)?;
        let combined = SubmissionPasswords {
            dispatcher_secret_password: passwords.dispatcher_secret_password.or(saved.dispatcher_secret_password),
            return_copy_password: passwords.return_copy_password.or(saved.return_copy_password),
        };
        crate::app_data_secrets::put(&tx, SECRET, serde_json::to_vec(&combined).map_err(|error| error.to_string())?)?;
        tx.commit().map_err(|error| error.to_string())?;
        Ok(combined.status())
    })
        .await
        .map_err(|_| "Could not save submission passwords.".to_string())?
}

pub(crate) fn load_for_submission(root: &Path) -> Result<SubmissionPasswords, String> {
    let mut db = crate::app_data::connect(root)?;
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(|error| error.to_string())?;
    let passwords = load_from_db(&tx)?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(passwords)
}

fn load_from_db(db: &rusqlite::Connection) -> Result<SubmissionPasswords, String> {
    if let Some(value) = crate::app_data_secrets::get(db, SECRET)? {
        return serde_json::from_slice(&value).map_err(|_| "Could not read saved submission passwords.".into());
    }
    db.execute_batch("CREATE TABLE IF NOT EXISTS credential_import (name TEXT PRIMARY KEY);").map_err(|error| error.to_string())?;
    let imported: bool = db.query_row("SELECT EXISTS(SELECT 1 FROM credential_import WHERE name=?1)", [SECRET], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if imported {
        return Ok(SubmissionPasswords::default());
    }
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    let old = vault::load().map_err(String::from)?;
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    let old = SubmissionPasswords::default();
    if old.dispatcher_secret_password.is_some() || old.return_copy_password.is_some() {
        crate::app_data_secrets::put(db, SECRET, serde_json::to_vec(&old).map_err(|error| error.to_string())?)?;
    }
    db.execute("INSERT INTO credential_import VALUES (?1)", [SECRET]).map_err(|error| error.to_string())?;
    Ok(old)
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
mod vault {
    #[cfg(test)]
    use super::SubmissionPasswordStatus;
    use super::SubmissionPasswords;

    #[derive(Debug)]
    pub(super) enum ReadError {
        Unavailable,
        #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
        InvalidRecord,
    }

    impl From<ReadError> for String {
        fn from(error: ReadError) -> Self {
            match error {
                ReadError::Unavailable => "Could not access the system credential store.".into(),
                #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
                ReadError::InvalidRecord => "Could not read saved submission passwords.".into(),
            }
        }
    }

    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    mod desktop {
        use super::*;
        use std::sync::Mutex;

        static VAULT: Mutex<()> = Mutex::new(());

        fn entry() -> Result<keyring::Entry, ReadError> {
            keyring::Entry::new("ph.taxmate.desktop", "bir-submission-passwords")
                .map_err(|_| ReadError::Unavailable)
        }

        pub(in super::super) fn load() -> Result<SubmissionPasswords, ReadError> {
            let _guard = VAULT.lock().map_err(|_| ReadError::Unavailable)?;
            read_entry(&entry()?)
        }

        pub(in super::super) fn read_entry(
            entry: &keyring::Entry,
        ) -> Result<SubmissionPasswords, ReadError> {
            match entry.get_password() {
                Ok(value) => serde_json::from_str(&value).map_err(|_| ReadError::InvalidRecord),
                Err(keyring::Error::NoEntry) => Ok(SubmissionPasswords::default()),
                Err(keyring::Error::PlatformFailure(_) | keyring::Error::NoStorageAccess(_)) => {
                    Err(ReadError::Unavailable)
                }
                Err(_) => Err(ReadError::InvalidRecord),
            }
        }

        #[cfg(test)]
        pub(in super::super) fn save_to_entry(
            entry: &keyring::Entry,
            updates: SubmissionPasswords,
        ) -> Result<SubmissionPasswordStatus, String> {
            for (label, value) in [
                (
                    "Dispatcher secret password",
                    &updates.dispatcher_secret_password,
                ),
                ("Return copy password", &updates.return_copy_password),
            ] {
                if value.as_ref().is_some_and(|value| value.trim().is_empty()) {
                    return Err(format!("{label} cannot be blank."));
                }
            }

            let stored = read_entry(entry)?;
            let passwords = SubmissionPasswords {
                dispatcher_secret_password: updates
                    .dispatcher_secret_password
                    .or(stored.dispatcher_secret_password),
                return_copy_password: updates.return_copy_password.or(stored.return_copy_password),
            };
            let record = serde_json::to_string(&passwords)
                .map_err(|_| "Could not prepare the submission passwords for storage.")?;
            entry.set_password(&record).map_err(|_| {
                "Could not save submission passwords to the system credential store."
            })?;
            Ok(passwords.status())
        }
    }

    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    pub(super) use desktop::load;

    #[cfg(test)]
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    pub(super) use desktop::{read_entry, save_to_entry};

}

#[cfg(all(
    test,
    any(target_os = "macos", target_os = "windows", target_os = "linux")
))]
mod tests {
    use super::*;
    use vault::{read_entry, save_to_entry};

    fn mock_entry() -> keyring::Entry {
        keyring::Entry::new_with_credential(Box::new(keyring::mock::MockCredential::default()))
    }

    #[test]
    fn updating_one_password_preserves_the_other_and_returns_only_status() {
        let entry = mock_entry();
        save_to_entry(
            &entry,
            SubmissionPasswords {
                dispatcher_secret_password: Some("fixture dispatcher".into()),
                return_copy_password: Some("fixture return".into()),
            },
        )
        .unwrap();

        let status = save_to_entry(
            &entry,
            SubmissionPasswords {
                dispatcher_secret_password: Some("replacement dispatcher".into()),
                return_copy_password: None,
            },
        )
        .unwrap();

        assert_eq!(
            serde_json::to_value(status).unwrap(),
            serde_json::json!({
                "dispatcherSecretPasswordSaved": true,
                "returnCopyPasswordSaved": true,
            })
        );
        let stored = read_entry(&entry).unwrap();
        assert!(stored.dispatcher_secret_password.as_deref() == Some("replacement dispatcher"));
        assert!(stored.return_copy_password.as_deref() == Some("fixture return"));
    }

    #[test]
    fn invalid_password_leaves_the_whole_record_untouched() {
        let entry = mock_entry();
        save_to_entry(
            &entry,
            SubmissionPasswords {
                dispatcher_secret_password: Some("existing dispatcher".into()),
                return_copy_password: None,
            },
        )
        .unwrap();

        assert!(save_to_entry(
            &entry,
            SubmissionPasswords {
                dispatcher_secret_password: Some("replacement dispatcher".into()),
                return_copy_password: Some(" \t".into()),
            }
        )
        .is_err());

        let stored = read_entry(&entry).unwrap();
        assert!(stored.dispatcher_secret_password.as_deref() == Some("existing dispatcher"));
        assert!(stored.return_copy_password.is_none());
    }

    #[test]
    fn missing_record_reports_both_passwords_unsaved() {
        let status = read_entry(&mock_entry()).unwrap().status();
        assert!(!status.dispatcher_secret_password_saved);
        assert!(!status.return_copy_password_saved);
    }
}

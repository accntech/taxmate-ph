use serde::{Deserialize, Serialize};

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
pub(crate) async fn get_submission_password_status() -> Result<SubmissionPasswordStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        vault::load()
            .map(|passwords| passwords.status())
            .map_err(String::from)
    })
    .await
    .map_err(|_| "Could not check saved submission passwords.".to_string())?
}

#[tauri::command]
pub(crate) async fn save_submission_passwords(
    passwords: SubmissionPasswords,
) -> Result<SubmissionPasswordStatus, String> {
    tauri::async_runtime::spawn_blocking(move || vault::save(passwords))
        .await
        .map_err(|_| "Could not save submission passwords.".to_string())?
}

pub(crate) fn load_for_submission() -> Result<SubmissionPasswords, String> {
    vault::load().map_err(String::from)
}

mod vault {
    use super::{SubmissionPasswordStatus, SubmissionPasswords};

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

        pub(in super::super) fn save(
            passwords: SubmissionPasswords,
        ) -> Result<SubmissionPasswordStatus, String> {
            let _guard = VAULT.lock().map_err(|_| ReadError::Unavailable)?;
            save_to_entry(&entry()?, passwords)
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
    pub(super) use desktop::{load, save};

    #[cfg(test)]
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    pub(super) use desktop::{read_entry, save_to_entry};

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    pub(super) fn load() -> Result<SubmissionPasswords, ReadError> {
        Err(ReadError::Unavailable)
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    pub(super) fn save(_: SubmissionPasswords) -> Result<SubmissionPasswordStatus, String> {
        Err("The system credential store is unavailable on this platform.".into())
    }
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

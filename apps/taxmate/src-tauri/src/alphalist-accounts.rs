use super::store;
use argon2::{
    password_hash::{phc::PasswordHash, PasswordHasher, PasswordVerifier},
    Argon2,
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::{
    path::Path,
    sync::Mutex,
    time::{Duration, Instant},
};
#[cfg(target_os = "windows")]
use tauri::Manager;

#[derive(Default)]
pub struct Session(Mutex<Login>);

#[derive(Default)]
struct Login {
    account: Option<Account>,
    retry_after: Option<Instant>,
    restore_epoch: Option<String>,
}

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
struct Account {
    username: String,
    hash: String,
    administrator: bool,
}

struct Registry<'db> {
    db: &'db Connection,
    accounts: Vec<Account>,
}

impl<'db> Registry<'db> {
    fn open(db: &'db Connection) -> Result<Self, String> {
        let accounts = store::load(db, store::ACCOUNTS)?
            .map(serde_json::from_value)
            .transpose()
            .map_err(|error| format!("Invalid local account registry: {error}"))?
            .unwrap_or_default();
        Ok(Self { db, accounts })
    }

    fn save(&self) -> Result<(), String> {
        let value = serde_json::to_value(&self.accounts).map_err(|e| e.to_string())?;
        store::save(self.db, store::ACCOUNTS, &value)
    }

    fn refresh_session(&self, login: &mut Login) -> Result<(), String> {
        let epoch = crate::app_data::restore_epoch(self.db).map_err(store::sql_error)?;
        if login.restore_epoch != epoch {
            *login = Login {
                restore_epoch: epoch,
                ..Login::default()
            };
        }
        Ok(())
    }

    fn current<'a>(&'a self, login: &Login) -> Option<&'a Account> {
        let account = login.account.as_ref()?;
        self.accounts.iter().find(|candidate| *candidate == account)
    }

    fn administrator<'a>(&'a self, login: &Login) -> Result<&'a Account, String> {
        self.current(login)
            .filter(|account| account.administrator)
            .ok_or("Sign in as the local administrator to manage accounts.".into())
    }
}

fn username(value: &str) -> Result<String, String> {
    let value = value.trim().to_ascii_lowercase();
    if !(3..=40).contains(&value.len())
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
    {
        return Err(
            "Use 3 to 40 letters, digits, periods, hyphens or underscores for the username.".into(),
        );
    }
    Ok(value)
}

fn password_hash(password: &str) -> Result<String, String> {
    if password.chars().count() < 12 || password.len() > 512 {
        return Err("Use a password of at least 12 characters and no more than 512 bytes.".into());
    }
    let mut random = [0u8; 16];
    getrandom::fill(&mut random).map_err(|_| "Could not generate the password salt.")?;
    Argon2::default()
        .hash_password_with_salt(password.as_bytes(), &random)
        .map(|hash| hash.to_string())
        .map_err(|_| "Could not protect the local account password.".into())
}

fn matches_password(account: &Account, password: &str) -> bool {
    password.len() <= 512
        && PasswordHash::new(&account.hash).is_ok_and(|hash| {
            Argon2::default()
                .verify_password(password.as_bytes(), &hash)
                .is_ok()
        })
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum Action {
    Status,
    SignIn {
        username: String,
        password: String,
    },
    SignOut,
    Enable {
        username: String,
        password: String,
    },
    Add {
        username: String,
        password: String,
    },
    Remove {
        username: String,
    },
    ChangePassword {
        password: String,
        replacement: String,
    },
    Disable {
        password: String,
    },
}

#[derive(Serialize)]
pub struct Status {
    enabled: bool,
    username: Option<String>,
    administrator: bool,
    operators: Vec<String>,
}

fn update(registry: &mut Registry, login: &mut Login, action: Action) -> Result<Status, String> {
    registry.refresh_session(login)?;
    let enabling = matches!(action, Action::Enable { .. });
    match action {
        Action::Status => {}
        Action::SignOut => login.account = None,
        Action::SignIn { username, password } => {
            if login.retry_after.is_some_and(|time| time > Instant::now()) {
                return Err("Wait a moment before trying again.".into());
            }
            let name = username.trim().to_ascii_lowercase();
            let account = registry
                .accounts
                .iter()
                .find(|account| account.username == name)
                .filter(|account| matches_password(account, &password));
            if let Some(account) = account {
                login.account = Some(account.clone());
                login.retry_after = None;
            } else {
                login.retry_after = Some(Instant::now() + Duration::from_secs(2));
                return Err("The username or password is incorrect.".into());
            }
        }
        Action::Enable {
            username: name,
            password,
        }
        | Action::Add {
            username: name,
            password,
        } => {
            if enabling && !registry.accounts.is_empty() {
                return Err("Local accounts are already enabled.".into());
            }
            if !enabling {
                registry.administrator(login)?;
            }
            let name = username(&name)?;
            if registry
                .accounts
                .iter()
                .any(|account| account.username == name)
            {
                return Err("That username already exists.".into());
            }
            if registry.accounts.len() >= 100 {
                return Err("This device has reached its local account limit.".into());
            }
            let account = Account {
                username: name,
                hash: password_hash(&password)?,
                administrator: enabling,
            };
            registry.accounts.push(account.clone());
            registry.save()?;
            if enabling {
                login.account = Some(account);
            }
        }
        Action::Remove { username } => {
            registry.administrator(login)?;
            let index = registry
                .accounts
                .iter()
                .position(|account| account.username == username && !account.administrator)
                .ok_or("Choose an operator account to remove.")?;
            registry.accounts.remove(index);
            registry.save()?;
        }
        Action::ChangePassword {
            password,
            replacement,
        } => {
            let current = registry
                .current(login)
                .filter(|account| matches_password(account, &password))
                .ok_or("The current password is incorrect.")?;
            let mut changed = current.clone();
            changed.hash = password_hash(&replacement)?;
            let index = registry
                .accounts
                .iter()
                .position(|account| account == current)
                .unwrap();
            registry.accounts[index] = changed.clone();
            registry.save()?;
            login.account = Some(changed);
        }
        Action::Disable { password } => {
            let account = registry.administrator(login)?;
            if !matches_password(account, &password) {
                return Err("The administrator password is incorrect.".into());
            }
            registry.accounts.clear();
            registry.save()?;
            login.account = None;
        }
    }
    let current = registry.current(login);
    let administrator = current.is_some_and(|account| account.administrator);
    let operators = if administrator {
        registry
            .accounts
            .iter()
            .filter(|a| !a.administrator)
            .map(|a| a.username.clone())
            .collect()
    } else {
        Vec::new()
    };
    Ok(Status {
        enabled: !registry.accounts.is_empty(),
        username: current.map(|account| account.username.clone()),
        administrator,
        operators,
    })
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn alphalist_local_accounts(
    app: tauri::AppHandle,
    session: tauri::State<Session>,
    request: Action,
) -> Result<Status, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    account_request(&root, &session, request)
}

fn account_request(root: &Path, session: &Session, request: Action) -> Result<Status, String> {
    let status_only = matches!(request, Action::Status);
    let operation = |tx: &rusqlite::Transaction<'_>| {
        let mut registry = Registry::open(tx)?;
        let mut login = session.0.lock().map_err(|error| error.to_string())?;
        update(&mut registry, &mut login, request)
    };
    if status_only {
        store::read_workspace(root, store::ACCOUNTS, operation)
    } else {
        store::with_workspace(root, operation)
    }
}

pub fn with_access<T>(
    db: &Connection,
    session: &Session,
    operation: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    let registry = Registry::open(db)?;
    let mut login = session.0.lock().map_err(|error| error.to_string())?;
    registry.refresh_session(&mut login)?;
    if !registry.accounts.is_empty() && registry.current(&login).is_none() {
        return Err("Sign in to open the Alphalist workspace.".into());
    }
    operation()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifies_an_account_created_with_argon2_0_5() {
        let account = Account {
            username: "legacy-user".into(),
            hash: "$argon2id$v=19$m=19456,t=2,p=1$dGF4bWF0ZS1maXh0dXJlIQ$5W3aJSQb45tMq+2QQijPftQgFgxjRt/9iII09yxec6M".into(),
            administrator: false,
        };
        assert!(matches_password(&account, "synthetic test password"));
        assert!(!matches_password(&account, "incorrect password"));
    }

    #[test]
    fn account_status_remains_readable_during_a_writer_reservation() {
        let root = tempfile::tempdir().unwrap();
        let session = Session::default();
        assert!(
            !account_request(root.path(), &session, Action::Status)
                .unwrap()
                .enabled
        );
        let writer = crate::app_data::connect(root.path()).unwrap();
        writer.execute_batch("BEGIN IMMEDIATE").unwrap();

        assert!(
            !account_request(root.path(), &session, Action::Status)
                .unwrap()
                .enabled
        );
    }

    #[test]
    fn restored_registry_preserves_logins_but_invalidates_the_previous_session() {
        let original = tempfile::tempdir().unwrap();
        let restored = tempfile::tempdir().unwrap();
        let password = "synthetic passphrase for migration";
        let hash = password_hash(password).unwrap();
        let accounts = serde_json::json!([{"username":"admin","hash":hash,"administrator":true}]);
        let path = original.path().join(store::ACCOUNTS);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, accounts.to_string()).unwrap();
        let session = Session::default();
        let status = account_request(
            original.path(),
            &session,
            Action::SignIn {
                username: "admin".into(),
                password: password.into(),
            },
        )
        .unwrap();
        assert!(status.administrator);
        std::fs::copy(
            original.path().join(crate::app_data::DATABASE),
            restored.path().join(crate::app_data::DATABASE),
        )
        .unwrap();
        let db = crate::app_data::connect(restored.path()).unwrap();
        db.execute_batch(
            "CREATE TABLE restore_state(id INTEGER PRIMARY KEY, epoch TEXT);
            INSERT INTO restore_state VALUES(1, 'synthetic-restore')",
        )
        .unwrap();
        drop(db);
        assert!(
            store::with_workspace(restored.path(), |tx| with_access(tx, &session, || Ok(())))
                .is_err()
        );
        assert!(
            account_request(
                restored.path(),
                &session,
                Action::SignIn {
                    username: "admin".into(),
                    password: password.into()
                }
            )
            .unwrap()
            .administrator
        );
        let persisted =
            store::with_workspace(restored.path(), |tx| store::load(tx, store::ACCOUNTS))
                .unwrap()
                .unwrap();
        assert_eq!(persisted, accounts);
    }

    #[test]
    fn protects_the_workspace_and_revokes_removed_operator_sessions() {
        let root = tempfile::tempdir().unwrap();
        let administrator = Session::default();
        let operator = Session::default();
        let request = |session: &Session, action| account_request(root.path(), session, action);
        let can_access = |session: &Session| {
            store::with_workspace(root.path(), |tx| with_access(tx, session, || Ok(())))
        };
        let owner_pass = "fictitious admin passphrase";
        let operator_pass = "fictitious operator passphrase";
        assert!(can_access(&operator).is_ok());
        let status = request(
            &administrator,
            Action::Enable {
                username: "Owner".into(),
                password: owner_pass.into(),
            },
        )
        .unwrap();
        assert!(status.enabled && status.administrator);
        assert!(can_access(&operator).is_err());
        request(
            &administrator,
            Action::Add {
                username: "staff".into(),
                password: operator_pass.into(),
            },
        )
        .unwrap();
        let status = request(
            &operator,
            Action::SignIn {
                username: "STAFF".into(),
                password: operator_pass.into(),
            },
        )
        .unwrap();
        assert_eq!(status.username.as_deref(), Some("staff"));
        assert!(!status.administrator);
        assert!(can_access(&operator).is_ok());
        assert!(request(
            &operator,
            Action::Remove {
                username: "staff".into()
            }
        )
        .is_err());
        let contents = store::with_workspace(root.path(), |tx| store::load(tx, store::ACCOUNTS))
            .unwrap()
            .unwrap()
            .to_string();
        assert!(contents.contains("argon2id"));
        assert!(!contents.contains(owner_pass) && !contents.contains(operator_pass));
        request(
            &administrator,
            Action::Remove {
                username: "staff".into(),
            },
        )
        .unwrap();
        assert!(can_access(&operator).is_err());
        assert!(request(
            &administrator,
            Action::Disable {
                password: "incorrect".into()
            }
        )
        .is_err());
        request(
            &administrator,
            Action::Disable {
                password: owner_pass.into(),
            },
        )
        .unwrap();
        assert!(can_access(&operator).is_ok());
        assert!(!root.path().join(store::ACCOUNTS).exists());
    }
}

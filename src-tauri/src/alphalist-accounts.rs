use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
};
use rand_core::OsRng;
use serde::{Deserialize, Serialize};
use std::{
    fs::{File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::Manager;

#[derive(Default)]
pub struct Session(Mutex<Login>);

#[derive(Default)]
struct Login {
    account: Option<Account>,
    retry_after: Option<Instant>,
}

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
struct Account {
    username: String,
    hash: String,
    administrator: bool,
}

struct Registry {
    path: PathBuf,
    accounts: Vec<Account>,
    _lock: File,
}

impl Registry {
    fn open(directory: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(directory).map_err(|error| error.to_string())?;
        let lock = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(directory.join("accounts.lock"))
            .map_err(|error| error.to_string())?;
        lock.lock().map_err(|error| error.to_string())?;
        let path = directory.join("accounts.json");
        let accounts: Vec<Account> = match std::fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|_| "The local account file could not be read.")?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(error) => return Err(error.to_string()),
        };
        if !accounts.is_empty() && !accounts.iter().any(|account| account.administrator) {
            return Err("The local account file does not contain an administrator.".into());
        }
        Ok(Self {
            path,
            accounts,
            _lock: lock,
        })
    }

    fn save(&self) -> Result<(), String> {
        let bytes = serde_json::to_vec(&self.accounts).map_err(|error| error.to_string())?;
        let temporary = self.path.with_extension("tmp");
        let mut file = File::create(&temporary).map_err(|error| error.to_string())?;
        file.write_all(&bytes)
            .and_then(|_| file.sync_all())
            .map_err(|error| error.to_string())?;
        drop(file);
        std::fs::rename(&temporary, &self.path).map_err(|error| error.to_string())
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
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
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

#[tauri::command]
pub fn alphalist_local_accounts(
    app: tauri::AppHandle,
    session: tauri::State<Session>,
    request: Action,
) -> Result<Status, String> {
    let directory = app
        .path()
        .app_data_dir().map_err(|error| error.to_string())?.join("alphalist");
    let mut registry = Registry::open(&directory)?;
    let mut login = session.0.lock().map_err(|error| error.to_string())?;
    update(&mut registry, &mut login, request)
}

pub fn with_access<T>(
    directory: &Path,
    session: &Session,
    operation: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    let registry = Registry::open(directory)?;
    let login = session.0.lock().map_err(|error| error.to_string())?;
    if !registry.accounts.is_empty() && registry.current(&login).is_none() {
        return Err("Sign in to open the Alphalist workspace.".into());
    }
    operation()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protects_the_workspace_and_revokes_removed_operator_sessions() {
        let directory =
            std::env::temp_dir().join(format!("alphalist-accounts-{}", std::process::id()));
        let administrator = Session::default();
        let operator = Session::default();
        let request = |session: &Session, action| {
            let mut registry = Registry::open(&directory).unwrap();
            let mut login = session.0.lock().unwrap();
            update(&mut registry, &mut login, action)
        };
        let owner_pass = "fictitious admin passphrase";
        let operator_pass = "fictitious operator passphrase";
        assert!(with_access(&directory, &operator, || Ok(())).is_ok());
        let status = request(
            &administrator,
            Action::Enable {
                username: "Owner".into(),
                password: owner_pass.into(),
            },
        )
        .unwrap();
        assert!(status.enabled && status.administrator);
        assert!(with_access(&directory, &operator, || Ok(())).is_err());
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
        assert!(with_access(&directory, &operator, || Ok(())).is_ok());
        assert!(
            request(
                &operator,
                Action::Remove {
                    username: "staff".into()
                }
            )
            .is_err()
        );
        let contents = std::fs::read_to_string(directory.join("accounts.json")).unwrap();
        assert!(contents.contains("argon2id"));
        assert!(!contents.contains(owner_pass) && !contents.contains(operator_pass));
        request(
            &administrator,
            Action::Remove {
                username: "staff".into(),
            },
        )
        .unwrap();
        assert!(with_access(&directory, &operator, || Ok(())).is_err());
        assert!(
            request(
                &administrator,
                Action::Disable {
                    password: "incorrect".into()
                }
            )
            .is_err()
        );
        request(
            &administrator,
            Action::Disable {
                password: owner_pass.into(),
            },
        )
        .unwrap();
        assert!(with_access(&directory, &operator, || Ok(())).is_ok());
        std::fs::remove_file(directory.join("accounts.json")).unwrap();
        std::fs::remove_file(directory.join("accounts.lock")).unwrap();
        std::fs::remove_dir(directory).unwrap();
    }
}

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rusqlite::{Connection, TransactionBehavior};
#[cfg(unix)]
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::{
    fs::OpenOptions,
    io::{self, Read},
    path::Path,
};

pub(super) const TOKEN_FILE: &str = "agent-mcp-token";
const TOKEN_CREDENTIAL: &str = "agent-mcp-token";
const TOKEN_LENGTH: usize = 43;

pub(super) fn import_token(db: &Connection, path: &Path) -> Result<(), String> {
    match read_token(path) {
        Ok(token) => {
            if crate::app_data_secrets::get(db, TOKEN_CREDENTIAL)?.is_none() {
                crate::app_data_secrets::put(db, TOKEN_CREDENTIAL, token.into_bytes())?;
            }
            Ok(())
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not import the legacy MCP token: {error}")),
    }
}

pub(super) fn load_token(db: &mut Connection) -> Result<String, String> {
    let transaction = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let token = load_or_create(
        crate::app_data_secrets::get(&transaction, TOKEN_CREDENTIAL)?,
        |bytes| crate::app_data_secrets::put(&transaction, TOKEN_CREDENTIAL, bytes),
    )?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(token)
}

fn load_or_create(
    saved: Option<Vec<u8>>,
    persist: impl FnOnce(Vec<u8>) -> Result<(), String>,
) -> Result<String, String> {
    if let Some(bytes) = saved {
        return String::from_utf8(bytes)
            .ok()
            .filter(|token| valid_token(token))
            .ok_or_else(|| "Invalid saved MCP token.".into());
    }
    let token = URL_SAFE_NO_PAD.encode(crate::app_data_secrets::random::<32>()?);
    persist(token.as_bytes().to_vec())?;
    Ok(token)
}

fn valid_token(token: &str) -> bool {
    token.len() == TOKEN_LENGTH && URL_SAFE_NO_PAD.decode(token).is_ok()
}

fn read_token(path: &Path) -> io::Result<String> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    let file = options.open(path)?;
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Err(io::ErrorKind::InvalidData.into());
    }

    #[cfg(unix)]
    {
        // SAFETY: geteuid reads the current process's effective user ID.
        let user = unsafe { libc::geteuid() };
        if metadata.uid() != user || metadata.mode() & 0o777 != 0o600 {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "MCP token file must belong to the app user and have permissions 0600",
            ));
        }
    }

    let mut token = String::new();
    file.take((TOKEN_LENGTH + 1) as u64)
        .read_to_string(&mut token)?;
    if !valid_token(&token) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Invalid MCP token file",
        ));
    }
    Ok(token)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_and_reuses_an_installation_token() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("app-data/agent-mcp-token");
        let mut credential = None;
        let token = load_or_create(None, |bytes| {
            credential = Some(bytes);
            Ok(())
        })
        .unwrap();
        assert!(
            !path.exists(),
            "token retrieval must not create a legacy token file"
        );

        assert_eq!(token.len(), 43);
        assert_eq!(
            load_or_create(credential, |_| panic!("already persisted")).unwrap(),
            token
        );
        assert_ne!(load_or_create(None, |_| Ok(())).unwrap(), token);
    }

    #[test]
    fn missing_legacy_token_does_not_create_an_encrypted_credential() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(TOKEN_FILE);
        let db = Connection::open_in_memory().unwrap();
        import_token(&db, &path).unwrap();
        assert!(!path.exists());
        assert_eq!(
            crate::app_data_secrets::get(&db, TOKEN_CREDENTIAL).unwrap(),
            None
        );
    }

    #[cfg(unix)]
    #[test]
    fn refuses_credentials_readable_by_other_accounts() {
        use std::{fs, io::Write, os::unix::fs::PermissionsExt};

        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("agent-mcp-token");
        let token = load_or_create(None, |_| Ok(())).unwrap();
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&path)
            .unwrap()
            .write_all(token.as_bytes())
            .unwrap();
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        assert_eq!(
            read_token(&path).unwrap_err().kind(),
            io::ErrorKind::PermissionDenied
        );
    }
}

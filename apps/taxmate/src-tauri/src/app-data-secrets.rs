use ring::aead::{self, Aad, LessSafeKey, Nonce, UnboundKey};
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

pub(crate) const SEAL_OVERHEAD: usize = aead::NONCE_LEN + aead::MAX_TAG_LEN;

pub(crate) fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut output = [0; N];
    getrandom::fill(&mut output).map_err(|_| "Secure random data is unavailable.")?;
    Ok(output)
}

pub(crate) fn seal(key: &[u8], context: &[u8], mut data: Vec<u8>) -> Result<Vec<u8>, String> {
    let key = LessSafeKey::new(
        UnboundKey::new(&aead::CHACHA20_POLY1305, key).map_err(|_| "Invalid encryption key.")?,
    );
    let nonce = random::<{ aead::NONCE_LEN }>()?;
    data.try_reserve_exact(SEAL_OVERHEAD).map_err(|error| error.to_string())?;
    let plaintext_len = data.len();
    data.resize(plaintext_len + aead::NONCE_LEN, 0);
    data.copy_within(..plaintext_len, aead::NONCE_LEN);
    data[..aead::NONCE_LEN].copy_from_slice(&nonce);
    let tag = key.seal_in_place_separate_tag(
        Nonce::assume_unique_for_key(nonce),
        Aad::from(context),
        &mut data[aead::NONCE_LEN..],
    )
    .map_err(|_| "Could not encrypt TaxMate data.")?;
    data.extend_from_slice(tag.as_ref());
    Ok(data)
}

pub(crate) fn unseal(key: &[u8], context: &[u8], data: &[u8]) -> Result<Vec<u8>, String> {
    let mut payload = data.to_vec();
    let length = unseal_in_place(key, context, &mut payload)?.len();
    payload.copy_within(aead::NONCE_LEN..aead::NONCE_LEN + length, 0);
    payload.truncate(length);
    Ok(payload)
}

pub(crate) fn unseal_in_place<'a>(key: &[u8], context: &[u8], data: &'a mut [u8]) -> Result<&'a [u8], String> {
    let key = LessSafeKey::new(
        UnboundKey::new(&aead::CHACHA20_POLY1305, key).map_err(|_| "Invalid encryption key.")?,
    );
    let (nonce, encrypted) = data.split_at_mut_checked(aead::NONCE_LEN).ok_or("Invalid encrypted data.")?;
    let nonce = Nonce::try_assume_unique_for_key(nonce).map_err(|_| "Invalid encrypted data.")?;
    key.open_in_place(nonce, Aad::from(context), encrypted)
        .map(|plaintext| &*plaintext)
        .map_err(|_| "Could not authenticate TaxMate data. Check the passphrase or credential store.".into())
}

fn schema(db: &Connection) -> Result<(), String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS credential_key (id INTEGER PRIMARY KEY CHECK(id=1), key_id TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS encrypted_credentials (name TEXT PRIMARY KEY, payload BLOB NOT NULL);",
    ).map_err(|error| error.to_string())
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn key_entry(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("ph.taxmate.desktop", &format!("sqlite-data-key-{id}")).map_err(|_| {
        "Could not open the TaxMate encryption key in the system credential store.".into()
    })
}

fn read_key(id: &str) -> Result<Vec<u8>, String> {
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    {
        key_entry(id)?.get_secret().map_err(|_| {
            "Unlock the system credential store to read the TaxMate encryption key.".into()
        })
    }
    #[cfg(target_os = "android")]
    {
        crate::android_key::read(id)
    }
    #[cfg(not(any(
        target_os = "macos",
        target_os = "windows",
        target_os = "linux",
        target_os = "android"
    )))]
    {
        let _ = id;
        Err("The TaxMate encryption key is unavailable on this platform.".into())
    }
}

fn install_key(key: &[u8]) -> Result<String, String> {
    if key.len() != 32 {
        return Err("Invalid TaxMate encryption key.".into());
    }
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
        let id = URL_SAFE_NO_PAD.encode(random::<18>()?);
        write_desktop_key(&key_entry(&id)?, key)?;
        Ok(id)
    }
    #[cfg(target_os = "android")]
    {
        let id = crate::android_key::install(key)?;
        if read_key(&id)? != key {
            return Err("Could not verify the Android Keystore data key.".into());
        }
        Ok(id)
    }
    #[cfg(not(any(
        target_os = "macos",
        target_os = "windows",
        target_os = "linux",
        target_os = "android"
    )))]
    {
        Err("The TaxMate encryption key is unavailable on this platform.".into())
    }
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn write_desktop_key(entry: &keyring::Entry, key: &[u8]) -> Result<(), String> {
    entry.set_secret(key).map_err(|_| {
        "Could not save the TaxMate encryption key in the system credential store."
    })?;
    if !entry.get_secret().is_ok_and(|stored| stored == key) {
        let _ = entry.delete_credential();
        return Err("Could not verify the TaxMate encryption key.".into());
    }
    Ok(())
}

fn key_id(db: &Connection) -> Result<Option<String>, String> {
    db.query_row("SELECT key_id FROM credential_key WHERE id=1", [], |row| {
        row.get(0)
    })
    .optional()
    .map_err(|error| error.to_string())
}

fn set_key_id(db: &Connection, id: &str) -> Result<(), String> {
    db.execute("INSERT INTO credential_key VALUES(1, ?1) ON CONFLICT(id) DO UPDATE SET key_id=excluded.key_id", [id])
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn context(name: &str) -> String {
    format!("taxmate-credential-v1:{name}")
}

pub(crate) fn get(db: &Connection, name: &str) -> Result<Option<Vec<u8>>, String> {
    schema(db)?;
    let payload: Option<Vec<u8>> = db
        .query_row(
            "SELECT payload FROM encrypted_credentials WHERE name=?1",
            [name],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let Some(payload) = payload else {
        return Ok(None);
    };
    let id = key_id(db)?.ok_or("The TaxMate encryption key ID is missing.")?;
    unseal(&read_key(&id)?, context(name).as_bytes(), &payload).map(Some)
}

pub(crate) fn put(db: &Connection, name: &str, value: Vec<u8>) -> Result<(), String> {
    schema(db)?;
    let key = match key_id(db)? {
        Some(id) => read_key(&id)?,
        None => {
            let key = random::<32>()?;
            set_key_id(db, &install_key(&key)?)?;
            key.to_vec()
        }
    };
    let payload = seal(&key, context(name).as_bytes(), value)?;
    db.execute("INSERT INTO encrypted_credentials VALUES(?1, ?2) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload", params![name, payload])
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub(crate) fn backup_key(db: &Connection) -> Result<Vec<u8>, String> {
    schema(db)?;
    Ok(match key_id(db)? {
        Some(id) => read_key(&id)?,
        None => Vec::new(),
    })
}

#[derive(Default)]
pub(crate) struct StagedKey {
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    pending: Option<keyring::Entry>,
}

impl StagedKey {
    pub(crate) fn keep(&mut self) {
        #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
        {
            self.pending = None;
        }
    }
}

impl Drop for StagedKey {
    fn drop(&mut self) {
        #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
        if let Some(entry) = &self.pending {
            let _ = entry.delete_credential();
        }
    }
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn stage_desktop_key(root: &Path, key: &[u8]) -> Result<(String, StagedKey), String> {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    use sha2::{Digest, Sha256};

    // Give each distinct imported key one entry per installation, including
    // when the user alternates between backups from other installations.
    let root = std::fs::canonicalize(root).map_err(|error| error.to_string())?;
    let mut digest = Sha256::new();
    digest.update(b"TaxMate restored credential key v1\0");
    digest.update(key);
    digest.update(root.as_os_str().as_encoded_bytes());
    let id = URL_SAFE_NO_PAD.encode(&digest.finalize()[..18]);
    let staged = stage_desktop_entry(key_entry(&id)?, key)?;
    Ok((id, staged))
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn stage_desktop_entry(entry: keyring::Entry, key: &[u8]) -> Result<StagedKey, String> {
    match entry.get_secret() {
        Ok(stored) if stored == key => Ok(StagedKey::default()),
        Err(keyring::Error::NoEntry) => {
            write_desktop_key(&entry, key)?;
            Ok(StagedKey { pending: Some(entry) })
        }
        _ => Err("Could not access the restored TaxMate encryption key in the system credential store.".into()),
    }
}

pub(crate) fn stage_key(root: &Path, db: &Connection, current: Option<&Connection>, key: &[u8]) -> Result<StagedKey, String> {
    schema(db)?;
    let mut query = db
        .prepare("SELECT name, payload FROM encrypted_credentials")
        .map_err(|error| error.to_string())?;
    let rows = query
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
        })
        .map_err(|error| error.to_string())?;
    for row in rows {
        let (name, mut payload) = row.map_err(|error| error.to_string())?;
        unseal_in_place(key, context(&name).as_bytes(), &mut payload)?;
    }
    let archived = key_id(db)?;
    if key.is_empty() {
        if archived.is_some() {
            return Err("The backup is missing its TaxMate encryption key.".into());
        }
        return Ok(StagedKey::default());
    }
    if key.len() != 32 {
        return Err("Invalid TaxMate encryption key.".into());
    }
    let existing = current.and_then(|db| key_id(db).ok().flatten());
    if let Some(id) = archived.into_iter().chain(existing).find(|id| read_key(id).is_ok_and(|stored| stored == key)) {
        set_key_id(db, &id)?;
        return Ok(StagedKey::default());
    }
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    let (id, staged) = stage_desktop_key(root, key)?;
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    let (id, staged) = {
        let _ = root;
        (install_key(key)?, StagedKey::default())
    };
    set_key_id(db, &id)?;
    Ok(staged)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sealing_reuses_an_archive_buffer_with_room_for_the_nonce_and_tag() {
        let mut buffer = Vec::with_capacity(128);
        buffer.extend_from_slice(b"synthetic archive body");
        let allocation = buffer.as_ptr();
        let sealed = seal(&[9; 32], b"header", buffer).unwrap();
        assert_eq!(sealed.as_ptr(), allocation);
        assert_eq!(unseal(&[9; 32], b"header", &sealed).unwrap(), b"synthetic archive body");
    }

    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    mod desktop {
        use super::*;
        use std::sync::{Arc, Mutex};

        #[derive(Clone, Default)]
        struct TestCredential(Arc<Mutex<Option<Vec<u8>>>>);

        impl keyring::credential::CredentialApi for TestCredential {
            fn set_secret(&self, secret: &[u8]) -> keyring::Result<()> {
                *self.0.lock().unwrap() = Some(secret.to_vec());
                Ok(())
            }

            fn get_secret(&self) -> keyring::Result<Vec<u8>> {
                self.0.lock().unwrap().clone().ok_or(keyring::Error::NoEntry)
            }

            fn delete_credential(&self) -> keyring::Result<()> {
                self.0.lock().unwrap().take().map(|_| ()).ok_or(keyring::Error::NoEntry)
            }

            fn as_any(&self) -> &dyn std::any::Any { self }
        }

        #[test]
        fn desktop_stage_removes_a_fresh_key_if_restore_aborts() {
            let vault = TestCredential::default();
            let existing = keyring::Entry::new_with_credential(Box::new(vault.clone()));
            let staged = keyring::Entry::new_with_credential(Box::new(vault));
            let key = [2; 32];
            let pending = stage_desktop_entry(staged, &key).unwrap();
            assert_eq!(existing.get_secret().unwrap(), key);
            drop(pending);
            assert!(matches!(existing.get_secret(), Err(keyring::Error::NoEntry)));
        }

        #[test]
        fn installed_and_reused_desktop_keys_survive_cleanup() {
            let vault = TestCredential::default();
            let existing = keyring::Entry::new_with_credential(Box::new(vault.clone()));
            let staged = keyring::Entry::new_with_credential(Box::new(vault.clone()));
            let key = [3; 32];
            let mut pending = stage_desktop_entry(staged, &key).unwrap();
            pending.keep();
            drop(pending);

            let reuse = keyring::Entry::new_with_credential(Box::new(vault));
            drop(stage_desktop_entry(reuse, &key).unwrap());
            assert_eq!(existing.get_secret().unwrap(), key);
        }
    }
}

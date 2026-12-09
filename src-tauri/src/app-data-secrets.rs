use ring::aead::{self, Aad, LessSafeKey, Nonce, UnboundKey};
use rusqlite::{params, Connection, OptionalExtension};

pub(crate) fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut output = [0; N];
    getrandom::fill(&mut output).map_err(|_| "Secure random data is unavailable.")?;
    Ok(output)
}

pub(crate) fn seal(key: &[u8], context: &[u8], mut data: Vec<u8>) -> Result<Vec<u8>, String> {
    let key = LessSafeKey::new(
        UnboundKey::new(&aead::CHACHA20_POLY1305, key).map_err(|_| "Invalid encryption key.")?,
    );
    let nonce = random::<12>()?;
    key.seal_in_place_append_tag(
        Nonce::assume_unique_for_key(nonce),
        Aad::from(context),
        &mut data,
    )
    .map_err(|_| "Could not encrypt TaxMate data.")?;
    let mut output = nonce.to_vec();
    output.append(&mut data);
    Ok(output)
}

pub(crate) fn unseal(key: &[u8], context: &[u8], data: &[u8]) -> Result<Vec<u8>, String> {
    let key = LessSafeKey::new(
        UnboundKey::new(&aead::CHACHA20_POLY1305, key).map_err(|_| "Invalid encryption key.")?,
    );
    let (nonce, encrypted) = data.split_at_checked(12).ok_or("Invalid encrypted data.")?;
    let mut output = encrypted.to_vec();
    let length = key
        .open_in_place(
            Nonce::assume_unique_for_key(nonce.try_into().unwrap()),
            Aad::from(context),
            &mut output,
        )
        .map_err(|_| {
            "Could not authenticate TaxMate data. Check the passphrase or credential store."
        })?
        .len();
    output.truncate(length);
    Ok(output)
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
        key_entry(&id)?.set_secret(key).map_err(|_| {
            "Could not save the TaxMate encryption key in the system credential store."
        })?;
        if read_key(&id)? != key {
            return Err("Could not verify the TaxMate encryption key.".into());
        }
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

pub(crate) fn stage_key(db: &Connection, key: &[u8]) -> Result<(), String> {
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
        let (name, payload) = row.map_err(|error| error.to_string())?;
        unseal(key, context(&name).as_bytes(), &payload)?;
    }
    if !key.is_empty() {
        set_key_id(db, &install_key(key)?)?;
    } else if key_id(db)?.is_some() {
        return Err("The backup is missing its TaxMate encryption key.".into());
    }
    Ok(())
}

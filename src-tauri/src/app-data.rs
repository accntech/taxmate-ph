use rusqlite::{Connection, OptionalExtension};
use std::{
    fs::{self, File, OpenOptions},
    ops::{Deref, DerefMut},
    path::Path,
    time::Duration,
};

pub(crate) const DATABASE: &str = "returns.sqlite3";

pub(crate) struct AppConnection {
    db: Connection,
    _lease: File,
}

impl Deref for AppConnection {
    type Target = Connection;

    fn deref(&self) -> &Connection {
        &self.db
    }
}

impl DerefMut for AppConnection {
    fn deref_mut(&mut self) -> &mut Connection {
        &mut self.db
    }
}

pub(crate) fn lease(root: &Path, exclusive: bool) -> Result<File, String> {
    fs::create_dir_all(root).map_err(|error| error.to_string())?;
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(root.join(".app-data.lock"))
        .map_err(|error| error.to_string())?;
    #[cfg(not(target_os = "android"))]
    let locked = if exclusive {
        file.try_lock()
    } else {
        file.try_lock_shared()
    };
    #[cfg(target_os = "android")]
    let locked = {
        use std::os::fd::AsRawFd;
        let mode = if exclusive {
            libc::LOCK_EX
        } else {
            libc::LOCK_SH
        };
        // Rust's file locking currently returns Unsupported on Android. The
        // application owns the open descriptor until this lease is dropped.
        (unsafe { libc::flock(file.as_raw_fd(), mode | libc::LOCK_NB) } == 0)
            .then_some(())
            .ok_or_else(std::io::Error::last_os_error)
    };
    locked.map_err(|_| {
        "TaxMate data is busy. Finish the active operation and try again.".to_string()
    })?;
    Ok(file)
}

pub(crate) fn connect(root: &Path) -> Result<AppConnection, String> {
    let lease = lease(root, false)?;
    let db = open_database(root)?;
    Ok(AppConnection { db, _lease: lease })
}

pub(crate) fn open_database(root: &Path) -> Result<Connection, String> {
    let db = Connection::open(root.join(DATABASE)).map_err(|error| error.to_string())?;
    db.busy_timeout(Duration::from_secs(5))
        .map_err(|error| error.to_string())?;
    Ok(db)
}

pub(crate) fn has_table(db: &Connection, name: &str) -> rusqlite::Result<bool> {
    db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?1)",
        [name],
        |row| row.get(0),
    )
}

pub(crate) fn restore_epoch(db: &Connection) -> rusqlite::Result<Option<String>> {
    if !has_table(db, "restore_state")? {
        return Ok(None);
    }
    db.query_row("SELECT epoch FROM restore_state WHERE id = 1", [], |row| {
        row.get(0)
    })
    .optional()
}

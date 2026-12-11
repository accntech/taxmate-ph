//! Quarantine the original SQLite file set before installing a validated backup.
//! All operations here run under the exclusive TaxMate database lease.
use crate::app_data::DATABASE;
use rusqlite::{Connection, ErrorCode};
use std::{
    fs, io,
    path::{Path, PathBuf},
};
use tempfile::TempDir;

const SIDECARS: [&str; 3] = [
    "returns.sqlite3-journal",
    "returns.sqlite3-wal",
    "returns.sqlite3-shm",
];

fn is_damaged(db: &Connection) -> Result<bool, String> {
    match db.query_row("PRAGMA quick_check(1)", [], |row| row.get::<_, String>(0)) {
        Ok(diagnostic) => Ok(diagnostic != "ok"),
        Err(error)
            if matches!(
                error.sqlite_error_code(),
                Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
            ) =>
        {
            Ok(true)
        }
        Err(error) => Err(error.to_string()),
    }
}

pub(super) fn open_healthy(root: &Path) -> Result<Option<Connection>, String> {
    // SQLite may replay or remove a journal while reading. Inspect a disposable
    // copy in that case so even an aborted recovery leaves the originals intact.
    for name in SIDECARS {
        if root.join(name).try_exists().map_err(|e| e.to_string())? {
            if !root
                .join(DATABASE)
                .try_exists()
                .map_err(|e| e.to_string())?
            {
                return Ok(None);
            }
            let snapshot = copy_files(root)?;
            let probe = crate::app_data::open_database(snapshot.path())?;
            return if is_damaged(&probe)? {
                Ok(None)
            } else {
                crate::app_data::open_database(root).map(Some)
            };
        }
    }
    let db = crate::app_data::open_database(root)?;
    Ok((!is_damaged(&db)?).then_some(db))
}

fn copy_files(root: &Path) -> Result<TempDir, String> {
    let mut builder = tempfile::Builder::new();
    builder.prefix("damaged-database-");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        builder.permissions(fs::Permissions::from_mode(0o700));
    }
    let saved = builder.tempdir_in(root).map_err(|e| e.to_string())?;
    for name in std::iter::once(DATABASE).chain(SIDECARS) {
        let path = saved.path().join(name);
        match fs::copy(root.join(name), &path) {
            Ok(_) => fs::OpenOptions::new()
                .write(true)
                .open(path)
                .and_then(|file| file.sync_all())
                .map_err(|e| e.to_string())?,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.to_string()),
        }
    }
    sync_directory(saved.path())
        .and_then(|_| sync_directory(root))
        .map_err(|e| e.to_string())?;
    Ok(saved)
}

fn sync_directory(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    fs::File::open(path)?.sync_all()?;
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

pub(super) fn install(root: &Path, staged: &Path, installed: impl FnOnce()) -> Result<PathBuf, String> {
    fs::OpenOptions::new()
        .write(true)
        .open(staged)
        .and_then(|file| file.sync_all())
        .map_err(|e| e.to_string())?;
    let directory = copy_files(root)?.keep();
    let install = || -> io::Result<()> {
        for name in SIDECARS {
            match fs::remove_file(root.join(name)) {
                Ok(()) => {}
                Err(error) if error.kind() == io::ErrorKind::NotFound => {}
                Err(error) => return Err(error),
            }
        }
        // Make sidecar removal durable before installing a different main file.
        sync_directory(root)?;
        fs::rename(staged, root.join(DATABASE))?;
        installed();
        sync_directory(root)
    };
    install().map_err(|error| {
        format!(
            "Database recovery could not finish: {error}. The original files are in {}.",
            directory.display()
        )
    })?;
    Ok(directory)
}

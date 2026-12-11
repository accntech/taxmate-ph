use std::{
    fs::File,
    io::{self, Read, Write},
    path::Path,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

fn document_uri(value: &str) -> Result<FilePath, String> {
    let url =
        tauri::Url::parse(value).map_err(|_| "Choose a backup with the Android file picker.")?;
    if url.scheme() != "content" || url.host_str().is_none() {
        return Err("Choose a backup with the Android file picker.".into());
    }
    Ok(FilePath::Url(url))
}

fn cache(app: &AppHandle) -> Result<tempfile::TempDir, String> {
    let path = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?;
    tempfile::tempdir_in(path).map_err(|error| error.to_string())
}

pub(crate) fn write_document(
    app: &AppHandle,
    destination: &str,
    create: impl FnOnce(&Path) -> Result<(), String>,
) -> Result<(), String> {
    let uri = document_uri(destination)?;
    let staging = cache(app)?;
    let archive = staging.path().join("backup.taxmate");
    // Finish encryption before asking the provider to truncate its document.
    create(&archive)?;
    let mut source = File::open(archive).map_err(|error| error.to_string())?;
    let mut options = OpenOptions::new();
    options.write(true).truncate(true);
    let mut document = app
        .fs()
        .open(uri, options)
        .map_err(|error| error.to_string())?;
    io::copy(&mut source, &mut document)
        .and_then(|_| document.flush())
        .map_err(|error| error.to_string())?;
    if document
        .metadata()
        .map_err(|error| error.to_string())?
        .is_file()
    {
        document.sync_all().map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub(crate) fn read_document<T>(
    app: &AppHandle,
    source: &str,
    max_bytes: u64,
    restore: impl FnOnce(&Path) -> Result<T, String>,
) -> Result<T, String> {
    let uri = document_uri(source)?;
    let mut options = OpenOptions::new();
    options.read(true);
    let document = app
        .fs()
        .open(uri, options)
        .map_err(|error| error.to_string())?;
    let staging = cache(app)?;
    let archive = staging.path().join("restore.taxmate");
    let mut file = File::create(&archive).map_err(|error| error.to_string())?;
    let bytes = io::copy(&mut document.take(max_bytes.saturating_add(1)), &mut file)
        .map_err(|error| error.to_string())?;
    if bytes > max_bytes {
        return Err("The backup is larger than the supported backup size.".into());
    }
    drop(file);
    restore(&archive)
}

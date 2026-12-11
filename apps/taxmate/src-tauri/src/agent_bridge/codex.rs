use super::{
    error_response, mcp_http::TaxMateTools, AgentRequest, MAX_RESPONSE_BYTES, SOCKET_TIMEOUT,
    WEBVIEW_TIMEOUT,
};
use rmcp::ServiceExt;
use serde_json::Value;
use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    sync::{atomic::AtomicBool, Arc},
};
use toml_edit::{value, Array, DocumentMut, Item, Table, Value as TomlValue};

pub(super) const SERVER_NAME: &str = "taxmate-ph";
const STDIO_ARG: &str = "--taxmate-mcp-stdio";
const SAVE_ERROR: &str = "Could not save Codex settings.";

pub(super) fn application_executable() -> io::Result<PathBuf> {
    #[cfg(target_os = "linux")]
    if let Some(path) = std::env::var_os("APPIMAGE").map(PathBuf::from) {
        if path.is_absolute() && path.is_file() {
            return Ok(path);
        }
    }
    std::env::current_exe()
}

fn read_config(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_file() => fs::read_to_string(path)
            .map(Some)
            .map_err(|_| "Could not read Codex settings.".into()),
        Ok(_) => Err("Codex config.toml must be a regular file.".into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Could not read Codex settings.".into()),
    }
}

#[derive(serde::Serialize)]
pub(super) struct StdioConfig<'a> {
    pub command: &'a str,
    pub args: [&'a str; 2],
}

impl<'a> StdioConfig<'a> {
    pub(super) fn new(executable: &'a Path, endpoint: &'a Path) -> Result<Self, String> {
        if !executable.is_absolute() || !endpoint.is_absolute() {
            return Err("TaxMate and the Agent bridge need absolute local paths.".into());
        }
        Ok(Self {
            command: executable
                .to_str()
                .ok_or("The TaxMate app path cannot be saved in MCP settings.")?,
            args: [
                STDIO_ARG,
                endpoint
                    .to_str()
                    .ok_or("The Agent bridge path cannot be saved in MCP settings.")?,
            ],
        })
    }
}

pub(super) fn register(home: &Path, launch: &StdioConfig) -> Result<(), String> {
    if !home.is_absolute() {
        return Err("Codex needs an absolute settings folder path.".into());
    }
    let path = home.join("config.toml");
    let previous = read_config(&path)?;
    let mut config = previous
        .as_deref()
        .unwrap_or_default()
        .parse::<DocumentMut>()
        .map_err(|_| "Codex config.toml could not be read as TOML.")?;
    if !config.contains_key("mcp_servers") {
        let mut servers = Table::new();
        servers.set_implicit(true);
        config.insert("mcp_servers", Item::Table(servers));
    }
    let servers = config
        .get_mut("mcp_servers")
        .and_then(Item::as_table_like_mut)
        .ok_or("Codex config.toml has an invalid mcp_servers section.")?;
    if let Some(entry) = servers.get(SERVER_NAME) {
        let matching = entry.as_table_like().is_some_and(|entry| {
            entry.get("command").and_then(Item::as_str) == Some(launch.command)
                && entry
                    .get("args")
                    .and_then(Item::as_array)
                    .is_some_and(|args| {
                        args.iter().map(TomlValue::as_str).eq(launch.args.map(Some))
                    })
                && entry.get("enabled").and_then(Item::as_bool) != Some(false)
        });
        return if matching {
            Ok(())
        } else {
            Err("Codex already has a different or disabled taxmate-ph entry. Review it in Codex MCP settings before connecting.".into())
        };
    }
    let args: Array = launch.args.into_iter().collect();
    let mut entry = Table::new();
    entry.insert("command", value(launch.command));
    entry.insert("args", value(args));
    servers.insert(SERVER_NAME, Item::Table(entry));

    fs::create_dir_all(home).map_err(|_| SAVE_ERROR)?;
    let mut temporary = tempfile::NamedTempFile::new_in(home).map_err(|_| SAVE_ERROR)?;
    temporary
        .write_all(config.to_string().as_bytes())
        .map_err(|_| SAVE_ERROR)?;
    temporary.as_file().sync_all().map_err(|_| SAVE_ERROR)?;
    if read_config(&path)? != previous {
        return Err("Codex settings changed during setup. Try connecting again.".into());
    }
    if previous.is_some() {
        temporary.persist(&path).map_err(|_| SAVE_ERROR)?;
    } else {
        temporary.persist_noclobber(&path).map_err(|_| SAVE_ERROR)?;
    }
    Ok(())
}

pub fn run_stdio_if_requested() -> bool {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() != Some(std::ffi::OsStr::new(STDIO_ARG)) {
        return false;
    }
    let endpoint = args.next().map(PathBuf::from);
    if let Some(endpoint) = endpoint.filter(|path| path.is_absolute() && args.next().is_none()) {
        if serve_stdio(endpoint).is_ok() {
            return true;
        }
    }
    eprintln!("Could not start the TaxMate MCP connection.");
    std::process::exit(1);
}

fn serve_stdio(endpoint: PathBuf) -> Result<(), Box<dyn std::error::Error>> {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?;
    runtime.block_on(async move {
        let tools = TaxMateTools::new(Arc::new(AtomicBool::new(true)), move |_, request| {
            call_app(&endpoint, request).unwrap_or_else(|_| {
                error_response("Open TaxMate and enable Agent bridge in Settings, then try again.")
            })
        });
        tools
            .serve(rmcp::transport::stdio())
            .await?
            .waiting()
            .await?;
        Ok(())
    })
}

fn call_app(endpoint: &Path, request: AgentRequest) -> io::Result<Value> {
    #[cfg(unix)]
    let mut stream = {
        use std::os::unix::{
            fs::{FileTypeExt, MetadataExt},
            net::UnixStream,
        };

        super::verify_socket_directory(endpoint)?;
        let metadata = fs::symlink_metadata(endpoint)?;
        // SAFETY: geteuid reads the effective process user ID.
        if !metadata.file_type().is_socket() || metadata.uid() != unsafe { libc::geteuid() } {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        UnixStream::connect(endpoint)?
    };
    #[cfg(windows)]
    let mut stream = super::loopback::connect(endpoint)?;

    stream.set_write_timeout(Some(SOCKET_TIMEOUT))?;
    stream.set_read_timeout(Some(WEBVIEW_TIMEOUT + SOCKET_TIMEOUT))?;
    let mut bytes = serde_json::to_vec(&request)?;
    bytes.push(b'\n');
    stream.write_all(&bytes)?;
    bytes.clear();
    BufReader::new(stream.take((MAX_RESPONSE_BYTES + 1) as u64)).read_until(b'\n', &mut bytes)?;
    if bytes.len() > MAX_RESPONSE_BYTES || !bytes.ends_with(b"\n") {
        return Err(io::ErrorKind::InvalidData.into());
    }
    serde_json::from_slice(&bytes).map_err(io::Error::other)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_only_a_local_stdio_entry_and_repeats_without_changing_config() {
        let home = tempfile::tempdir().unwrap();
        let config = home.path().join("config.toml");
        let original = "# user comment\nmodel = 'example'\n\n[mcp_servers.other]\nurl = 'https://example.com/mcp'\n";
        fs::write(&config, original).unwrap();
        let executable = home.path().join("TaxMate PH");
        let endpoint = home.path().join("an endpoint");
        register(
            home.path(),
            &StdioConfig::new(&executable, &endpoint).unwrap(),
        )
        .unwrap();
        let updated = fs::read_to_string(&config).unwrap();
        assert!(updated.starts_with(original));
        let parsed = updated.parse::<DocumentMut>().unwrap();
        let entry = &parsed["mcp_servers"][SERVER_NAME];
        assert_eq!(entry["command"].as_str(), executable.to_str());
        assert!(entry["args"]
            .as_array()
            .unwrap()
            .iter()
            .map(TomlValue::as_str)
            .eq([Some(STDIO_ARG), endpoint.to_str()]));
        assert_eq!(entry.as_table().unwrap().len(), 2);
        register(
            home.path(),
            &StdioConfig::new(&executable, &endpoint).unwrap(),
        )
        .unwrap();
        assert_eq!(fs::read_to_string(&config).unwrap(), updated);
    }

    #[test]
    fn preserves_conflicting_and_invalid_codex_settings() {
        let home = tempfile::tempdir().unwrap();
        let config = home.path().join("config.toml");
        let executable = home.path().join("app");
        let endpoint = home.path().join("endpoint");
        let launch = StdioConfig::new(&executable, &endpoint).unwrap();
        for content in [
            "[mcp_servers.taxmate-ph]\ncommand = 'another program'\n",
            "mcp_servers = []\n",
            "bad = [",
        ] {
            fs::write(&config, content).unwrap();
            assert!(register(home.path(), &launch).is_err());
            assert_eq!(fs::read_to_string(&config).unwrap(), content);
        }
    }

    #[cfg(unix)]
    #[test]
    fn reuses_the_same_configuration_after_the_bridge_restarts() {
        let home = tempfile::Builder::new()
            .prefix("tm")
            .tempdir_in("/tmp")
            .unwrap();
        let directory = home.path().join("bridge");
        use std::os::unix::fs::DirBuilderExt;
        fs::DirBuilder::new()
            .mode(0o700)
            .create(&directory)
            .unwrap();
        let path = directory.join("agent.sock");
        let bridge = super::super::AgentBridge::default();
        let mut runtime = bridge.runtime.lock().unwrap();
        let query = || AgentRequest::Query {
            text: "Settings".into(),
            offset: None,
            read: None,
        };
        for _ in 0..2 {
            runtime.worker = Some(
                super::super::start_worker(&path, |_, request| {
                    assert!(
                        matches!(request, AgentRequest::Query { text, .. } if text == "Settings")
                    );
                    serde_json::json!({ "ok": true, "result": "Settings" })
                })
                .unwrap(),
            );
            assert_eq!(call_app(&path, query()).unwrap()["result"], "Settings");
            super::super::stop_worker(&bridge, &mut runtime);
            assert!(call_app(&path, query()).is_err());
        }
    }
}

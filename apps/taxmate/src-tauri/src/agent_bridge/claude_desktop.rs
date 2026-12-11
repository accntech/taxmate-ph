use super::codex::{StdioConfig, SERVER_NAME};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const CONFIG_FILE: &str = "claude_desktop_config.json";
const SAVE_ERROR: &str = "Could not save Claude Desktop settings.";

pub(super) fn select_config(window: &WebviewWindow) -> Result<Option<PathBuf>, String> {
    let paths = window.app_handle().path();
    let default_dir = paths.config_dir().ok().map(|root| root.join("Claude"));
    let mut candidates: Vec<_> = default_dir
        .iter()
        .map(|dir| dir.join(CONFIG_FILE))
        .collect();
    #[cfg(windows)]
    if let Ok(local) = paths.local_data_dir() {
        for package in ["Claude_pzs8sxrjxfjjc", "AnthropicPBC.Claude_fnn82j28hfe8t"] {
            candidates.push(local.join("Claude-Data").join(package).join(CONFIG_FILE));
            candidates.push(
                local
                    .join("Packages")
                    .join(package)
                    .join("LocalCache/Roaming/Claude")
                    .join(CONFIG_FILE),
            );
        }
    }
    // A sole profile is unambiguous even before Claude has created its config file.
    candidates.retain(|path| path.parent().is_some_and(Path::is_dir));
    if let [path] = candidates.as_slice() {
        return Ok(Some(path.clone()));
    }

    let mut picker = window
        .dialog()
        .file()
        .set_parent(window)
        .set_title("Choose Claude Desktop’s config file (Settings → Developer → Edit Config)")
        .add_filter("Claude Desktop configuration", &["json"]);
    if let Some(dir) = default_dir.filter(|dir| dir.is_dir()) {
        picker = picker.set_directory(dir);
    }
    picker
        .blocking_pick_file()
        .map(|file| {
            file.simplified()
                .into_path()
                .map_err(|_| "Choose a local Claude Desktop config file.".into())
        })
        .transpose()
}

fn read_config(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_file() => fs::read_to_string(path)
            .map(Some)
            .map_err(|_| "Could not read Claude Desktop settings.".into()),
        Ok(_) => Err("Claude Desktop settings must be a regular file.".into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Could not read Claude Desktop settings.".into()),
    }
}

pub(super) fn register(path: &Path, launch: &StdioConfig) -> Result<(), String> {
    if !path.is_absolute() || path.file_name().and_then(|name| name.to_str()) != Some(CONFIG_FILE) {
        return Err(
            "Choose claude_desktop_config.json from Claude Desktop’s Developer settings.".into(),
        );
    }
    let directory = path
        .parent()
        .filter(|dir| dir.is_dir())
        .ok_or("Claude Desktop’s settings folder is unavailable.")?;
    let previous = read_config(path)?;
    let contents = previous
        .as_deref()
        .unwrap_or_default()
        .trim_start_matches('\u{feff}')
        .trim();
    let mut config: Value = if contents.is_empty() {
        json!({})
    } else {
        serde_json::from_str(contents).map_err(|_| "Claude Desktop settings are not valid JSON.")?
    };
    let settings = config
        .as_object_mut()
        .ok_or("Claude Desktop settings must be a JSON object.")?;
    let servers = settings
        .entry("mcpServers")
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .ok_or("Claude Desktop has an invalid mcpServers section.")?;
    if let Some(existing) = servers.get(SERVER_NAME) {
        return if existing.get("command").and_then(Value::as_str) == Some(launch.command)
            && existing
                .get("args")
                .and_then(Value::as_array)
                .is_some_and(|args| args.iter().map(Value::as_str).eq(launch.args.map(Some)))
        {
            Ok(())
        } else {
            Err("Claude Desktop already has a different taxmate-ph entry. Review it in Claude Desktop’s settings before connecting.".into())
        };
    }
    servers.insert(
        SERVER_NAME.into(),
        serde_json::to_value(launch).map_err(|_| SAVE_ERROR)?,
    );

    let mut temporary = tempfile::NamedTempFile::new_in(directory).map_err(|_| SAVE_ERROR)?;
    serde_json::to_writer_pretty(temporary.as_file_mut(), &config).map_err(|_| SAVE_ERROR)?;
    temporary.write_all(b"\n").map_err(|_| SAVE_ERROR)?;
    temporary.as_file().sync_all().map_err(|_| SAVE_ERROR)?;
    if read_config(path)? != previous {
        return Err("Claude Desktop settings changed during setup. Try connecting again.".into());
    }
    if previous.is_some() {
        temporary.persist(path).map_err(|_| SAVE_ERROR)?;
    } else {
        temporary.persist_noclobber(path).map_err(|_| SAVE_ERROR)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adds_taxmate_and_keeps_unrelated_settings_across_repeated_setup() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(CONFIG_FILE);
        fs::write(&path, r#"{"preferences":{"theme":"system"},"mcpServers":{"existing":{"command":"existing"}}}"#).unwrap();
        let config = StdioConfig {
            command: "/TaxMate",
            args: ["--taxmate-mcp-stdio", "/agent.sock"],
        };
        register(&path, &config).unwrap();
        let stored = fs::read_to_string(&path).unwrap();
        let parsed: Value = serde_json::from_str(&stored).unwrap();
        assert_eq!(
            parsed,
            json!({
                "preferences": {"theme":"system"},
                "mcpServers": {"existing":{"command":"existing"}, (SERVER_NAME):config}
            })
        );
        register(&path, &config).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), stored);
    }

    #[test]
    fn preserves_invalid_and_conflicting_files_and_rejects_an_unrelated_filename() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(CONFIG_FILE);
        let config = StdioConfig {
            command: "/TaxMate",
            args: ["--taxmate-mcp-stdio", "/agent.sock"],
        };
        for contents in [
            "invalid",
            r#"{"mcpServers":[]}"#,
            r#"{"mcpServers":{"taxmate-ph":{"command":"another"}}}"#,
        ] {
            fs::write(&path, contents).unwrap();
            assert!(register(&path, &config).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), contents);
        }
        assert!(register(&directory.path().join("another.json"), &config).is_err());
    }
}

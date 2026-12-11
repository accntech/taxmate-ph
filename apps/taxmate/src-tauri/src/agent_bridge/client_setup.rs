use super::codex::{self, StdioConfig, SERVER_NAME};
use serde::Deserialize;
use serde_json::json;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Client {
    Codex,
    Claude,
    Clipboard,
}

impl Client {
    pub(super) fn name(self) -> &'static str {
        match self {
            Self::Codex => "Codex",
            Self::Claude => "Claude Desktop",
            Self::Clipboard => "another local MCP client",
        }
    }

    pub(super) fn approval_message(self) -> String {
        let action = match self {
            Self::Codex => "Add TaxMate to your local Codex settings?",
            Self::Claude => "Quit Claude Desktop completely, then choose Allow to add TaxMate to its local MCP settings.",
            Self::Clipboard => "Copy the configuration for a local MCP client?",
        };
        format!("{action} This turns on Agent bridge so the client can use TaxMate while the app is open.")
    }

    pub(super) fn deliver(
        self,
        app: &tauri::AppHandle,
        config: &StdioConfig,
        bridge: &super::AgentBridge,
        claude_config: Option<&std::path::Path>,
    ) -> Result<(), String> {
        use tauri::Manager;

        match self {
            Self::Codex => {
                let home = match std::env::var_os("CODEX_HOME").filter(|value| !value.is_empty()) {
                    Some(path) => path.into(),
                    None => app
                        .path()
                        .home_dir()
                        .map_err(|_| "Could not find your home folder.")?
                        .join(".codex"),
                };
                codex::register(&home, config)
            }
            Self::Claude => super::claude_desktop::register(
                claude_config.ok_or("Choose the Claude Desktop config file first.")?,
                config,
            ),
            Self::Clipboard => bridge
                .copy_to_clipboard(
                    clipboard_configuration(config)?,
                    "Could not copy the MCP configuration.",
                )
                .map_err(str::to_owned),
        }
    }
}

fn clipboard_configuration(config: &StdioConfig) -> Result<String, String> {
    serde_json::to_string_pretty(&json!({ "mcpServers": { (SERVER_NAME): config } }))
        .map_err(|_| "Could not build the MCP configuration.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn clipboard_configuration_contains_only_the_local_command() {
        let config = StdioConfig {
            command: "/Applications/TaxMate 100% ñ 🌟.app/TaxMate",
            args: ["--taxmate-mcp-stdio", "/var/tmp/tax&mate/agent.sock"],
        };
        let expected = json!({ "command": config.command, "args": config.args });
        let clipboard: Value =
            serde_json::from_str(&clipboard_configuration(&config).unwrap()).unwrap();
        assert_eq!(
            clipboard,
            json!({ "mcpServers": { (SERVER_NAME): expected } })
        );
    }
}

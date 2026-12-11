import { invokePromise as invoke } from './effect-invoke';

export type AgentBridgeStatus = {
	enabled: boolean;
	running: boolean;
	mcp_url: string | null;
	error?: string | null;
};

export function getAgentBridgeStatus() {
	return invoke<AgentBridgeStatus>('taxmate_ui_agent_status');
}

export function setAgentBridgeEnabled(enabled: boolean) {
	return invoke<AgentBridgeStatus>('taxmate_ui_agent_set_enabled', { enabled });
}

export function copyAgentServerUrl() {
	return invoke<void>('taxmate_ui_agent_copy_server_url');
}

export function copyAgentAccessToken() {
	return invoke<void>('taxmate_ui_agent_copy_access_token');
}

export function connectAgentBridgeToCodex() {
	return invoke<AgentBridgeStatus | null>('taxmate_ui_agent_connect_codex');
}

export type LocalMcpClient = 'claude' | 'clipboard';

export function connectAgentBridgeToClient(client: LocalMcpClient) {
	return invoke<AgentBridgeStatus | null>('taxmate_ui_agent_connect_client', { client });
}

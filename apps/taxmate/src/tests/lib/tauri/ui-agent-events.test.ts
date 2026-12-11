import { expect, it, vi } from 'vitest';
import { listenForUiAgentRequests } from '#lib/ui-agent.ts';

const native = vi.hoisted(() => ({
	invoke: vi.fn(),
	listen: vi.fn(),
	createAgent: vi.fn()
}));

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
	getCurrentWebviewWindow: () => ({ listen: native.listen })
}));
vi.mock('@ui-sdk/svelte/agent', () => ({ createAgent: native.createAgent }));

it('leaves the listener unregistered when native bridge status cannot be read', async () => {
	native.invoke.mockRejectedValueOnce(new Error('Native bridge unavailable'));
	await expect(listenForUiAgentRequests()).resolves.toBeUndefined();
	expect(native.listen).not.toHaveBeenCalled();
	expect(native.createAgent).not.toHaveBeenCalled();
});

it('finishes handling a failed request even when native reply delivery fails', async () => {
	native.invoke.mockResolvedValueOnce({ enabled: true, running: true, mcp_url: null });
	const unregister = vi.fn();
	native.listen.mockResolvedValueOnce(unregister);
	await expect(listenForUiAgentRequests()).resolves.toBe(unregister);
	const [event, receive] = native.listen.mock.lastCall!;
	expect(event).toBe('taxmate-ui-agent-request');
	native.invoke.mockRejectedValueOnce(new Error('Webview closed'));
	await expect(receive({ payload: { id: 'closed-webview', request: { method: 'query', text: '' } } })).resolves.toBeUndefined();
	expect(native.invoke).toHaveBeenLastCalledWith('taxmate_ui_agent_reply', {
		id: 'closed-webview', response: { ok: false, error: 'TaxMate could not complete the UI request.' }
	});
});

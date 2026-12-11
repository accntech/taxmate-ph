import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { loadNativeAppSettings, OPERATIONAL_PREFERENCES_KEY, patchNativeOperationalPreferences, reloadNativeAppSettings, saveNativeAppSetting } from '#lib/tauri/app-settings.ts';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
afterEach(() => vi.mocked(invoke).mockReset());

it('shares the deferred settings load and retries after a rejected read', async () => {
	const cause = { message: 'database busy' };
	const rows = { 'taxmate-ph-prefs': '{}' };
	const transport = vi.mocked(invoke).mockRejectedValueOnce(cause).mockResolvedValueOnce(rows);
	const first = reloadNativeAppSettings();
	expect(loadNativeAppSettings()).toBe(first);
	expect(transport).not.toHaveBeenCalled();
	await expect(first).rejects.toBe(cause);
	expect(await loadNativeAppSettings()).toBe(rows);
	expect(transport.mock.calls).toEqual(Array(2).fill(['load_app_settings', { legacy: null }]));
});

it('updates shared values only after an acknowledged write', async () => {
	const rows: Record<string, string> = { paper: 'A4' };
	const cause = { message: 'write failed' };
	const transport = vi.mocked(invoke).mockResolvedValueOnce(rows)
		.mockRejectedValueOnce(cause).mockResolvedValueOnce(undefined)
		.mockResolvedValueOnce(undefined).mockResolvedValueOnce('{"mode":"preview"}');
	await reloadNativeAppSettings();
	await expect(saveNativeAppSetting('paper', null)).rejects.toBe(cause);
	expect(rows.paper).toBe('A4');
	await saveNativeAppSetting('paper', 'Letter');
	expect(rows.paper).toBe('Letter');
	await saveNativeAppSetting('paper', null);
	expect(rows).not.toHaveProperty('paper');
	const patch = { mode: 'preview' };
	expect(await patchNativeOperationalPreferences(patch)).toBe('{"mode":"preview"}');
	expect(rows[OPERATIONAL_PREFERENCES_KEY]).toBe('{"mode":"preview"}');
	expect(transport.mock.calls.slice(1)).toEqual([
		['save_app_setting', { key: 'paper', value: null }],
		['save_app_setting', { key: 'paper', value: 'Letter' }],
		['save_app_setting', { key: 'paper', value: null }],
		['patch_operational_preferences', { patch }]
	]);
});

import { invoke } from '@tauri-apps/api/core';

export const OPERATIONAL_PREFERENCES_KEY = 'taxmate-ph-prefs';
export const PRINT_SETTINGS_KEY = 'taxmate-print-settings';
export const LEGACY_PRINT_SETTINGS_KEY = 'pcsti-print-settings';
const MIGRATING_WORKSPACE_KEYS = new Set([
	'ebirforms-created-returns-v1',
	'taxmate.taxpayer-profiles.v1',
	'taxmate.alphalist.v1',
	'taxmate.vat-relief.v1',
	'taxmate.tin-library.v1',
]);

type SavedSettings = Record<string, string>;

let pendingLoad: Promise<SavedSettings> | undefined;

function readLegacySettings(): SavedSettings {
	const entries: [string, string][] = [];
	for (let index = 0; index < localStorage.length; index++) {
		const key = localStorage.key(index);
		if (!key || (key !== OPERATIONAL_PREFERENCES_KEY && !MIGRATING_WORKSPACE_KEYS.has(key)
			&& key !== PRINT_SETTINGS_KEY && !key.startsWith(`${PRINT_SETTINGS_KEY}:`)
			&& key !== LEGACY_PRINT_SETTINGS_KEY && !key.startsWith(`${LEGACY_PRINT_SETTINGS_KEY}:`))) continue;
		const value = localStorage.getItem(key);
		if (value !== null) entries.push([key, value]);
	}
	return Object.fromEntries(entries);
}

export function loadNativeAppSettings(): Promise<SavedSettings> {
	if (!pendingLoad) {
		pendingLoad = Promise.resolve()
			.then(() => invoke<SavedSettings | null>('load_app_settings', { legacy: null }))
			.then(values => values ?? invoke<SavedSettings>('load_app_settings', { legacy: readLegacySettings() }))
			.catch(error => {
				pendingLoad = undefined;
				throw error;
			});
	}
	return pendingLoad;
}

export function reloadNativeAppSettings() {
	pendingLoad = undefined;
	return loadNativeAppSettings();
}

export async function saveNativeAppSetting(key: string, value: string | null) {
	const settings = await loadNativeAppSettings();
	await invoke('save_app_setting', { key, value });
	if (value === null) delete settings[key];
	else settings[key] = value;
}

export async function patchNativeOperationalPreferences(patch: object): Promise<string> {
	const settings = await loadNativeAppSettings();
	const value = await invoke<string>('patch_operational_preferences', { patch });
	settings[OPERATIONAL_PREFERENCES_KEY] = value;
	return value;
}

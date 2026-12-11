import * as Effect from 'effect/Effect';
import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { invokePromise as call, invokeEffect } from './effect-invoke';

export const OPERATIONAL_PREFERENCES_KEY = 'taxmate-ph-prefs';
export const PRINT_SETTINGS_KEY = 'taxmate-print-settings';
export const LEGACY_PRINT_SETTINGS_KEY = 'pcsti-print-settings';
const migratedKeys = new Set([
	OPERATIONAL_PREFERENCES_KEY, PRINT_SETTINGS_KEY, LEGACY_PRINT_SETTINGS_KEY,
	'ebirforms-created-returns-v1', 'taxmate.taxpayer-profiles.v1',
	'taxmate.alphalist.v1', 'taxmate.vat-relief.v1', 'taxmate.tin-library.v1'
]);

type SavedSettings = Record<string, string>;
let pendingLoad: Promise<SavedSettings> | undefined;

function readLegacySettings(): SavedSettings {
	const settings: SavedSettings = {};
	for (let index = 0; index < localStorage.length; index++) {
		const key = localStorage.key(index);
		if (!key) continue;
		const printProfile = key.startsWith(PRINT_SETTINGS_KEY + ':') || key.startsWith(LEGACY_PRINT_SETTINGS_KEY + ':');
		if (migratedKeys.has(key) || printProfile) {
			const value = localStorage.getItem(key);
			if (value !== null) settings[key] = value;
		}
	}
	return settings;
}

const readSettings = Effect.gen(function* () {
	const saved = yield* invokeEffect<SavedSettings | null>('load_app_settings', { legacy: null });
	if (saved != null) return saved;
	const legacy = yield* Effect.try(readLegacySettings);
	return yield* invokeEffect<SavedSettings>('load_app_settings', { legacy });
});

export function loadNativeAppSettings(): Promise<SavedSettings> {
	return pendingLoad ??= Promise.resolve().then(() =>
		runPromisePreservingError(Effect.mapError(readSettings, error => error.cause))
	).catch(error => {
		pendingLoad = undefined;
		throw error;
	});
}

export function reloadNativeAppSettings() {
	pendingLoad = undefined;
	return loadNativeAppSettings();
}

export async function saveNativeAppSetting(key: string, value: string | null) {
	const settings = await loadNativeAppSettings();
	await call<void>('save_app_setting', { key, value });
	if (value === null) delete settings[key];
	else settings[key] = value;
}

export async function patchNativeOperationalPreferences(patch: object): Promise<string> {
	const settings = await loadNativeAppSettings();
	const value = await call<string>('patch_operational_preferences', { patch });
	settings[OPERATIONAL_PREFERENCES_KEY] = value;
	return value;
}

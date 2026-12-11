import * as Effect from 'effect/Effect';
import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { browser } from '$app/env';
import { isTauri } from '@tauri-apps/api/core';
import type { PrintPaperSize } from '#lib/printing/profiles.ts';
import { defaultBirDispatcherConfig, isBirClientVersion, isDispatcherAddress, type BirDispatcherConfig } from '#lib/ebirforms/bir-dispatcher-config.ts';
import { loadNativeAppSettings, OPERATIONAL_PREFERENCES_KEY, patchNativeOperationalPreferences, saveNativeAppSetting } from '#lib/tauri/app-settings.ts';
import type { SubmissionMode } from '#lib/tauri/submission.ts';
import { validateVatRate } from '#lib/vat-relief/relief.ts';

export type ColorTheme = 'ebirforms' | 'teal' | 'catppuccin';

export type ThemeMode = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

export type PaperSize = PrintPaperSize;

export type Prefs = {
	submissionMode: SubmissionMode;
	birDispatcher: BirDispatcherConfig;
	paperSize: PaperSize;
	showPdfHeaderFooter: boolean;
	uppercaseRecordText: boolean;
	vatReliefRate: string;
};

const PALETTE_KEY = 'taxmate-ph-palette';
const THEME_KEY = 'taxmate-ph-theme';
const SIDEBAR_KEY = 'taxmate-ph-sidebar-collapsed';
const LEGACY_SIDEBAR_KEY = 'taxmate-ph-sidebar';

const defaultPrefs: Prefs = {
	submissionMode: 'legacy_sftp',
	birDispatcher: { ...defaultBirDispatcherConfig },
	paperSize: 'long',
	showPdfHeaderFooter: true,
	uppercaseRecordText: true,
	vatReliefRate: '12'
};

function isThemeMode(value: unknown): value is ThemeMode {
	return value === 'light' || value === 'dark' || value === 'system';
}

function isColorTheme(value: unknown): value is ColorTheme {
	return value === 'ebirforms' || value === 'teal' || value === 'catppuccin';
}

function readVatReliefRate(value: unknown): string {
	if (typeof value === 'string') {
		const rate = value.trim();
		try {
			validateVatRate(rate);
			return rate;
		} catch {
			// Older or invalid preference values use the standard app default.
		}
	}
	return defaultPrefs.vatReliefRate;
}

function parseOperationalPreferences(raw?: string | null): Prefs {
	try {
		const stored = JSON.parse(raw ?? '{}') as Partial<Prefs>;
		const dispatcher = stored.birDispatcher;
		const validDispatcher = dispatcher && isDispatcherAddress(dispatcher.primaryAddress)
			&& (dispatcher.backupAddress === '' || isDispatcherAddress(dispatcher.backupAddress))
			&& isBirClientVersion(dispatcher.clientVersion);
		return {
			...defaultPrefs, ...stored,
			showPdfHeaderFooter: stored.showPdfHeaderFooter !== false,
			uppercaseRecordText: stored.uppercaseRecordText !== false,
			vatReliefRate: readVatReliefRate(stored.vatReliefRate),
			submissionMode: stored.submissionMode === 'dry_run' ? 'dry_run' : 'legacy_sftp',
			birDispatcher: validDispatcher ? dispatcher : { ...defaultBirDispatcherConfig }
		};
	} catch {
		return { ...defaultPrefs, birDispatcher: { ...defaultBirDispatcherConfig } };
	}
}

function readPreference(key: string) {
	try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Appearance changes still work for this session when storage is unavailable.
	}
}

class SettingsStore {
	colorTheme = $state<ColorTheme>('ebirforms');
	themeMode = $state<ThemeMode>('system');
	resolvedTheme = $state<ResolvedTheme>('light');
	sidebarCollapsed = $state(false);
	prefs = $state<Prefs>({ ...defaultPrefs });
	preferencesLoadError = $state('');
	preferencesReady = $state(false);

	#mq: MediaQueryList | null = null;
	#initialized = false;
	#themeFrame: number | null = null;
	#operationalReady: Promise<void> | undefined;
	#saveQueue: Promise<void> = Promise.resolve();

	init() {
		if (!browser || this.#initialized) {
			return;
		}

		this.#initialized = true;

		const storedTheme = readPreference(THEME_KEY);
		this.themeMode = isThemeMode(storedTheme) ? storedTheme : 'system';
		const storedPalette = readPreference(PALETTE_KEY);
		this.colorTheme = isColorTheme(storedPalette) ? storedPalette : 'ebirforms';

		this.#mq = window.matchMedia('(prefers-color-scheme: dark)');
		this.#mq.addEventListener('change', this.#onSystemChange);
		window.addEventListener('storage', this.#onStorageChange);
		this.#applyTheme();

		this.sidebarCollapsed = readPreference(SIDEBAR_KEY) === '1';

		if (isTauri()) void this.whenReady().catch(() => {});
		else {
			this.prefs = parseOperationalPreferences(readPreference(OPERATIONAL_PREFERENCES_KEY));
			this.preferencesReady = true;
		}

		return () => {
			this.#mq?.removeEventListener('change', this.#onSystemChange);
			window.removeEventListener('storage', this.#onStorageChange);
			this.#initialized = false;
			if (this.#themeFrame !== null) cancelAnimationFrame(this.#themeFrame);
			this.#themeFrame = null;
			document.documentElement.removeAttribute('data-theme-switching');
		};
	}

	async whenReady(): Promise<void> {
		await this.#loadOperationalPreferences();
		await this.#saveQueue;
	}

	#loadOperationalPreferences(): Promise<void> {
		if (!browser || !isTauri()) return Promise.resolve();
		if (!this.#operationalReady) {
			this.#operationalReady = loadNativeAppSettings()
				.then(values => {
					this.prefs = parseOperationalPreferences(values[OPERATIONAL_PREFERENCES_KEY]);
					this.preferencesLoadError = '';
					this.preferencesReady = true;
				})
				.catch(error => {
					this.#operationalReady = undefined;
					this.preferencesLoadError = 'Could not load saved preferences.';
					throw error;
				});
		}
		return this.#operationalReady;
	}

	#onStorageChange = (event: StorageEvent) => {
		if (event.storageArea !== localStorage) return;
		if (event.key === THEME_KEY || event.key === null) {
			this.themeMode = isThemeMode(event.newValue) ? event.newValue : 'system';
		}
		if (event.key === PALETTE_KEY || event.key === null) {
			this.colorTheme = isColorTheme(event.newValue) ? event.newValue : 'ebirforms';
		}
		if (event.key === THEME_KEY || event.key === PALETTE_KEY || event.key === null) this.#applyTheme();
	};

	#onSystemChange = () => {
		if (this.themeMode === 'system') {
			this.#applyTheme();
		}
	};

	#resolve(): ResolvedTheme {
		if (this.themeMode === 'system') {
			return this.#mq?.matches ? 'dark' : 'light';
		}

		return this.themeMode;
	}

	#applyTheme() {
		const resolved = this.#resolve();
		this.resolvedTheme = resolved;

		const root = document.documentElement;
		const changing = root.dataset.theme !== resolved || root.dataset.palette !== this.colorTheme;
		if (changing) {
			if (this.#themeFrame !== null) cancelAnimationFrame(this.#themeFrame);
			root.setAttribute('data-theme-switching', '');
			// Cancel component color fades before replacing the shared palette.
			void root.offsetHeight;
		}
		root.dataset.palette = this.colorTheme;
		root.dataset.theme = resolved;
		root.dataset.themeMode = this.themeMode;
		root.style.colorScheme = resolved;
		if (changing) {
			this.#themeFrame = requestAnimationFrame(() => {
				this.#themeFrame = requestAnimationFrame(() => {
					root.removeAttribute('data-theme-switching');
					this.#themeFrame = null;
				});
			});
		}
	}

	setColorTheme(theme: ColorTheme) {
		this.colorTheme = theme;
		if (browser) {
			savePreference(PALETTE_KEY, theme);
			this.#applyTheme();
		}
	}

	setThemeMode(mode: ThemeMode) {
		this.themeMode = mode;

		if (browser) {
			savePreference(THEME_KEY, mode);
			this.#applyTheme();
		}
	}

	setSidebarCollapsed(value: boolean) {
		this.sidebarCollapsed = value;

		if (browser) {
			savePreference(SIDEBAR_KEY, value ? '1' : '0');
		}
	}

	async updatePrefs(patch: Partial<Prefs>) {
		if (browser && isTauri()) {
			return this.#enqueueSave(async () => {
				const value = await patchNativeOperationalPreferences(patch);
				this.prefs = parseOperationalPreferences(value);
			});
		}
		const prefs = { ...this.prefs, ...patch };
		if (browser) localStorage.setItem(OPERATIONAL_PREFERENCES_KEY, JSON.stringify(prefs));
		this.prefs = prefs;
	}

	#enqueueSave(operation: () => Promise<void>) {
		const next = this.#saveQueue.then(async () => {
			await this.#loadOperationalPreferences();
			await operation();
		});
		this.#saveQueue = next.catch(() => {});
		return next;
	}

	saveBirDispatcher(config: BirDispatcherConfig) {
		return this.updatePrefs({ birDispatcher: config });
	}

	async saveVatReliefRate(value: string) {
		const vatReliefRate = value.trim();
		validateVatRate(vatReliefRate);

		await runPromisePreservingError(Effect.tryPromise({
			try: () => this.updatePrefs({ vatReliefRate }),
			catch: () => new Error('Could not save the VAT rate on this device.')
		}));
	}

	async resetToDefaults() {
		if (browser) {
			if (isTauri()) {
				await this.#enqueueSave(async () => {
					await saveNativeAppSetting(OPERATIONAL_PREFERENCES_KEY, null);
					this.prefs = parseOperationalPreferences();
				});
			} else {
				localStorage.removeItem(OPERATIONAL_PREFERENCES_KEY);
			}
			for (const key of [PALETTE_KEY, THEME_KEY, SIDEBAR_KEY, LEGACY_SIDEBAR_KEY]) {
				savePreference(key, null);
			}
		}

		this.colorTheme = 'ebirforms';
		this.themeMode = 'system';
		this.sidebarCollapsed = false;
		this.prefs = parseOperationalPreferences();

		if (browser) {
			this.#applyTheme();
		}
	}
}

export const settings = new SettingsStore();

export function formatRecordLabel(label: string): string {
	return settings.prefs.uppercaseRecordText ? label.toUpperCase() : label;
}

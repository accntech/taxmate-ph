import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ native: false, read: vi.fn(), patch: vi.fn(), save: vi.fn() }));
vi.mock('$app/env', () => ({ browser: true, building: false, dev: false }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => host.native }));
vi.mock('#lib/tauri/app-settings.ts', () => ({
	OPERATIONAL_PREFERENCES_KEY: 'prefs', loadNativeAppSettings: host.read,
	patchNativeOperationalPreferences: host.patch, saveNativeAppSetting: host.save
}));

const stored = new Map<string,string>();
const getItem = vi.fn((key: string) => stored.get(key) ?? null);
const storage = { getItem, setItem: (key: string, value: string) => stored.set(key,value), removeItem: (key: string) => stored.delete(key) };
const windowEvents = new EventTarget();
const mediaEvents = Object.assign(new EventTarget(), { matches: true });
const root = { dataset: {} as Record<string,string>, style: {}, setAttribute: vi.fn(), removeAttribute: vi.fn() };
const frames = new Map<number,FrameRequestCallback>();
let frameId = 0;

beforeEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
	host.native = false;
	stored.clear();
	frames.clear();
	root.dataset = {};
	vi.stubGlobal('localStorage', storage);
	vi.stubGlobal('document', { documentElement: root });
	vi.stubGlobal('window', Object.assign(windowEvents, { matchMedia: () => mediaEvents }));
	vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++frameId, fn); return frameId; });
	vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => vi.unstubAllGlobals());

it('restores browser appearance, handles external changes and releases listeners on teardown', async () => {
	const { settings, formatRecordLabel } = await import('#lib/settings.svelte.ts');
	stored.set('prefs', JSON.stringify({ vatReliefRate: 'invalid', uppercaseRecordText: false }));
	const dispose = settings.init();
	expect(settings.init()).toBeUndefined();
	expect(settings.resolvedTheme).toBe('dark');
	expect(settings.prefs.vatReliefRate).toBe('12');
	expect(formatRecordLabel('Mixed')).toBe('Mixed');
	settings.setColorTheme('teal');
	settings.setThemeMode('light');
	settings.setSidebarCollapsed(true);
	expect(root.dataset.palette).toBe('teal');
	expect(stored.get('taxmate-ph-sidebar-collapsed')).toBe('1');
	windowEvents.dispatchEvent(Object.assign(new Event('storage'), {storageArea: storage, key: null, newValue: null}));
	mediaEvents.dispatchEvent(new Event('change'));
	for (const [,frame] of frames) frame(0);
	expect(root.removeAttribute).toHaveBeenCalledWith('data-theme-switching');
	expect(root.dataset.themeMode).toBe('system');
	await settings.saveVatReliefRate(' 10 ');
	expect(JSON.parse(stored.get('prefs')!).vatReliefRate).toBe('10');
	await settings.resetToDefaults();
	expect(stored.size).toBe(0);
	expect(formatRecordLabel('Mixed')).toBe('MIXED');
	dispose?.();
});

it('recovers after a native read or write fails and waits for queued updates in order', async () => {
	host.native = true;
	const error = Error('storage unavailable');
	host.read.mockRejectedValueOnce(error).mockResolvedValue({prefs:'{"vatReliefRate":"8"}'});
	const { settings } = await import('#lib/settings.svelte.ts');
	const dispose = settings.init();
	await expect(settings.whenReady()).rejects.toBe(error);
	expect(settings.preferencesLoadError).toContain('Could not load');
	await settings.whenReady();
	expect(settings.prefs.vatReliefRate).toBe('8');
	host.patch.mockRejectedValueOnce(error).mockResolvedValueOnce('{"vatReliefRate":"7"}').mockResolvedValueOnce('{}');
	const failure = settings.saveVatReliefRate('9');
	const success = settings.saveVatReliefRate('7');
	await expect(failure).rejects.toThrow('Could not save the VAT rate');
	await success;
	expect(settings.prefs.vatReliefRate).toBe('7');
	await settings.saveBirDispatcher(settings.prefs.birDispatcher);
	expect(host.patch.mock.calls.map(([patch])=>Object.keys(patch)[0])).toEqual(['vatReliefRate','vatReliefRate','birDispatcher']);
	await settings.resetToDefaults();
	expect(host.save).toHaveBeenCalledWith('prefs',null);
	dispose?.();
});

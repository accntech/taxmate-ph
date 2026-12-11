import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { exportFiledReturnXml, exportReturnXml } from '#lib/ebirforms/return-xml-export.ts';
import { loadEbirformsList } from '#lib/ebirforms/list-data.ts';
import { serializeLegacyXml } from '#lib/legacy/xml.ts';

const api = vi.hoisted(() => ({
	isTauri: vi.fn(), save: vi.fn(), writeTextFile: vi.fn(), readFiledReturnXml: vi.fn(),
	readTaxpayerProfiles: vi.fn(), ensureWorkingCopiesLoaded: vi.fn(), statusMessage: 'store unavailable'
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: api.isTauri }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: api.save }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeTextFile: api.writeTextFile }));
vi.mock('#lib/tauri/return-history.ts', () => ({ readFiledReturnXml: api.readFiledReturnXml }));
vi.mock('#lib/ebirforms/ebirforms-workspace.svelte.ts', () => ({ ebirformsWorkspace: api }));

beforeEach(() => { vi.resetAllMocks(); api.isTauri.mockReturnValue(true); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it.each([true, false])('starts profile and storage loads together and reports storage availability %s', async ready => {
	let finish!: (value: string) => void;
	api.readTaxpayerProfiles.mockReturnValue(new Promise(resolve => { finish = resolve; }));
	api.ensureWorkingCopiesLoaded.mockResolvedValue(ready);
	const result = loadEbirformsList();
	expect(api.readTaxpayerProfiles).toHaveBeenCalledOnce();
	expect(api.ensureWorkingCopiesLoaded).toHaveBeenCalledOnce();
	finish('profiles');
	await expect(result).resolves.toEqual({ profileResult: 'profiles', storageReady: ready, storageError: ready ? '' : api.statusMessage });
});
it('preserves list rejection identity', async () => {
	const failure = new Error('profile read');
	api.readTaxpayerProfiles.mockRejectedValue(failure);
	await expect(loadEbirformsList()).rejects.toBe(failure);
});

const source = { version: 1, filename: 'sample.xml', values: { taxpayer: 'A & B' } } as const;
it('writes the prepared XML to the selected native path', async () => {
	api.save.mockResolvedValue('/chosen.xml');
	await expect(exportReturnXml(source)).resolves.toBe(true);
	expect(api.save).toHaveBeenCalledWith({ defaultPath: 'sample.xml', filters: [{ name: 'XML document', extensions: ['xml'] }] });
	expect(api.writeTextFile).toHaveBeenCalledExactlyOnceWith('/chosen.xml', serializeLegacyXml(source.values));
});
it('cancels without reading the values or writing', async () => {
	api.save.mockResolvedValue(null);
	await expect(exportReturnXml({ ...source, get values(): never { throw Error('early serialization'); } })).resolves.toBe(false);
	expect(api.writeTextFile).not.toHaveBeenCalled();
});
it('rejects unsupported serialized versions before opening a dialog', async () => {
	await expect(exportReturnXml({ ...source, version: 2 } as unknown as typeof source)).rejects.toThrow('unavailable XML format');
	expect(api.save).not.toHaveBeenCalled();
});
it('exports the filed bytes and propagates storage failures', async () => {
	api.readFiledReturnXml.mockResolvedValue({ filename: 'filed.xml', xml: '<filed/>' });
	api.save.mockResolvedValue('/chosen.xml');
	const error = new Error('disk full');
	api.writeTextFile.mockRejectedValue(error);
	await expect(exportFiledReturnXml('return-id')).rejects.toBe(error);
	expect(api.readFiledReturnXml).toHaveBeenCalledWith('return-id');
	expect(api.writeTextFile).toHaveBeenCalledExactlyOnceWith('/chosen.xml', '<filed/>');
});
it('downloads the same bytes in the browser and revokes the object URL after one second', async () => {
	vi.useFakeTimers();
	api.isTauri.mockReturnValue(false);
	const link = { href: '', download: '', click: vi.fn() };
	vi.stubGlobal('document', { createElement: () => link });
	const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:sample');
	const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
	await expect(exportReturnXml(source)).resolves.toBe(true);
	const blob = create.mock.calls[0][0];
	if (!(blob instanceof Blob)) throw Error('Expected an XML blob');
	expect(blob.type).toBe('application/xml;charset=utf-8');
	expect(await blob.text()).toBe(serializeLegacyXml(source.values));
	expect(link.href).toBe('blob:sample');
	expect(link.download).toBe('sample.xml');
	expect(link.click).toHaveBeenCalledOnce();
	vi.advanceTimersByTime(999);
	expect(revoke).not.toHaveBeenCalled();
	vi.advanceTimersByTime(1);
	expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:sample');
});

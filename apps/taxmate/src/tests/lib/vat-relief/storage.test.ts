import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { freshWorkspace } from '#lib/vat-relief/relief.ts';
import type { ReliefOwner, ReliefWorkspace } from '#lib/profiles/linked-taxpayers.ts';

const io = vi.hoisted(() => ({
  native: vi.fn(), invoke: vi.fn(), picker: vi.fn(), writeFile: vi.fn(),
  read: vi.fn(), write: vi.fn(), profiles: vi.fn(), link: vi.fn()
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: io.native, invoke: io.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: io.picker }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeFile: io.writeFile }));
vi.mock('#lib/tauri/suite-workspaces.ts', () => ({ readSuiteWorkspaceSnapshot: io.read, writeSuiteWorkspace: io.write }));
vi.mock('#lib/tauri/profile-store.ts', () => ({ createProfileStoreClient: () => ({ load: io.profiles }) }));
vi.mock('#lib/profiles/linked-taxpayers.ts', () => ({ linkRelief: io.link }));

const owner: ReliefOwner = {
  id: 'owner', tin: '012345678', registered: 'Test Co', last: '', first: '', middle: '', trade: '',
  address1: '99 A Street', address2: '', rdo: '039', start: '1'
};
const incomplete = { ...owner, id: 'other', address1: '', tin: '' };
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  io.native.mockReturnValue(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('loads a fresh workspace or parses a saved one before looking up profiles', async () => {
  const { loadWorkspace, loadWorkspaceWithProfiles } = await import('#lib/vat-relief/storage.ts');
  const original = { ...freshWorkspace(), owners: [owner] };
  const amended = { ...original, owners: [{ ...owner, trade: 'Linked' }] };
  const profiles = [{ id: owner.id }];
  io.profiles.mockResolvedValue(profiles);
  io.read.mockResolvedValueOnce({ data: null, revision: 'first' }).mockResolvedValue({ data: original, revision: 'second' });
  io.link.mockResolvedValue(amended);
  expect(await loadWorkspace()).toBe(amended);
  expect(io.link).toHaveBeenNthCalledWith(1, freshWorkspace(), profiles);
  expect(await loadWorkspaceWithProfiles()).toEqual({ workspace: amended, profiles, revision: 'second' });
  expect(io.link).toHaveBeenNthCalledWith(2, original, profiles);
  expect(io.read).toHaveBeenNthCalledWith(2, 'vat-relief');
  io.read.mockResolvedValueOnce({ data: { version: 0 }, revision: 'broken' });
  await expect(loadWorkspace()).rejects.toThrow('Choose a RELIEF Desktop workspace backup.');
  expect(io.profiles).toHaveBeenCalledTimes(2);
});

it('validates retained owners and copies normalized months only after a successful write', async () => {
  const { saveWorkspace } = await import('#lib/vat-relief/storage.ts');
  const original = freshWorkspace();
  const month = { rows: [], archived: false, noncreditable: '1' };
  const linked: ReliefWorkspace = { version: 1, owners: [owner, incomplete], months: { 'owner:2025-12:P': month } };
  io.link.mockResolvedValue(linked);
  const conflict = { message: 'conflict' };
  io.write.mockRejectedValueOnce(conflict).mockResolvedValue('new');
  await expect(saveWorkspace(original, 'old')).rejects.toBe(conflict);
  expect(original).toEqual(freshWorkspace());
  const normalized = { ...month, noncreditable: '1.00' };
  await saveWorkspace(original, 'old');
  expect(io.write).toHaveBeenCalledTimes(2);
  expect(io.write).toHaveBeenCalledWith('vat-relief', {
    version: 1, owners: [owner], months: { 'owner:2025-12:P': normalized }
  }, 'old');
  expect(original.owners).toBe(linked.owners);
  expect(original.months).toEqual({ 'owner:2025-12:P': normalized });
  linked.months['other:2025-12:P'] = month;
  await expect(saveWorkspace(original, 'new')).rejects.toThrow('9-digit taxpayer TIN');
  expect(io.write).toHaveBeenCalledTimes(2);
});

it('encodes native text and bytes and preserves cancellation, write failures and the print promise', async () => {
  io.native.mockReturnValue(true);
  const { saveDocument, printReport } = await import('#lib/vat-relief/storage.ts');
  io.picker.mockResolvedValueOnce(null).mockResolvedValue('/selected');
  io.writeFile.mockResolvedValue(undefined);
  expect(await saveDocument('sample.DAT', 'ñ')).toBe(false);
  expect(io.writeFile).not.toHaveBeenCalled();
  expect(await saveDocument('sample.DAT', 'ñ')).toBe(true);
  expect(io.picker).toHaveBeenCalledWith({ defaultPath: 'sample.DAT', filters: [{ name: 'DAT', extensions: ['dat'] }] });
  expect(io.writeFile).toHaveBeenCalledExactlyOnceWith('/selected', new TextEncoder().encode('ñ'));
  const bytes = new Uint8Array([1]);
  const error = { code: 'write' };
  io.writeFile.mockRejectedValue(error);
  await expect(saveDocument('file.zip', bytes)).rejects.toBe(error);
  expect(io.writeFile.mock.calls[1][1]).toBe(bytes);
  const printed = Promise.resolve('native-result');
  io.invoke.mockReturnValue(printed);
  expect(printReport()).toBe(printed);
  expect(io.invoke).toHaveBeenCalledExactlyOnceWith('relief_print_report');
});

it('clicks a browser anchor, defers cleanup and prints synchronously', async () => {
  const { saveDocument, printReport } = await import('#lib/vat-relief/storage.ts');
  vi.useFakeTimers();
  const link = { href: '', download: '', click: vi.fn() };
  const print = vi.fn();
  vi.stubGlobal('window', { print });
  vi.stubGlobal('document', { createElement: vi.fn().mockReturnValue(link) });
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:download');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  expect(await saveDocument('sample.dat', 'ñ')).toBe(true);
  expect(link).toMatchObject({ href: 'blob:download', download: 'sample.dat' });
  expect(link.click).toHaveBeenCalledOnce();
  const [blob] = create.mock.calls[0];
  if (!(blob instanceof Blob)) throw new Error('Expected a Blob');
  expect(await blob.text()).toBe('ñ');
  vi.advanceTimersByTime(999);
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:download');
  expect(printReport()).toBeUndefined();
  expect(print).toHaveBeenCalledOnce();
});

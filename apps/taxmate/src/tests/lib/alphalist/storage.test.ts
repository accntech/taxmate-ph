import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import { emptyWorkspace } from '#lib/alphalist/lib/domain.ts';
import { download, load, persist } from '#lib/alphalist/lib/storage.ts';

const io = vi.hoisted(() => ({
  native: vi.fn(), read: vi.fn(), write: vi.fn(), link: vi.fn(), snapshot: vi.fn(),
  library: vi.fn(), recipients: vi.fn(), save: vi.fn(), writeText: vi.fn(), writeFile: vi.fn()
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: io.native }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: io.save }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeTextFile: io.writeText, writeFile: io.writeFile }));
vi.mock('#lib/tauri/suite-workspaces.ts', () => ({ readSuiteWorkspaceSnapshot: io.read, writeSuiteWorkspace: io.write }));
vi.mock('#lib/profiles/linked-taxpayers.ts', () => ({ linkAlphalist: io.link, alphaSnapshot: io.snapshot }));
vi.mock('#lib/profiles/tin-library.ts', () => ({ loadTinLibrary: io.library, alphaRecipients: io.recipients }));

beforeEach(() => {
  vi.resetAllMocks();
  io.native.mockReturnValue(true);
  io.writeText.mockResolvedValue(undefined);
  io.writeFile.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Alphalist persistence', () => {
  it.each([['empty', null], ['saved', emptyWorkspace()]] as const)('links the %s workspace and sets recipients from the TIN library', async (_source, data) => {
    const linked = emptyWorkspace();
    const recipients = [{ id: 'tin', values: { tin: '012345678' } }];
    io.read.mockResolvedValue({ data, revision: 'rev' });
    io.link.mockResolvedValue(linked);
    io.library.mockResolvedValue(['entry']);
    io.recipients.mockReturnValue(recipients);
    const profiles: TaxpayerProfile[] = [];
    const result = await load(Promise.resolve(profiles));
    expect(io.read).toHaveBeenCalledExactlyOnceWith('alphalist');
    expect(io.link).toHaveBeenCalledExactlyOnceWith(emptyWorkspace(), false, profiles);
    expect(io.library).toHaveBeenCalledExactlyOnceWith({ alpha: linked, profiles });
    expect(io.link.mock.calls[0][2]).toBe(profiles);
    expect(io.library.mock.calls[0][0].profiles).toBe(profiles);
    expect(io.recipients).toHaveBeenCalledExactlyOnceWith(['entry']);
    expect(result.workspace).toBe(linked);
    expect(result.workspace.recipients).toBe(recipients);
    expect(result.revision).toBe('rev');
  });

  it('retains the original validation error for malformed saved data and skips linking', async () => {
    io.read.mockResolvedValue({ data: { ...emptyWorkspace(), profiles: null }, revision: 'broken' });
    await expect(load(Promise.resolve([]))).rejects.toMatchObject({ name: 'ZodError' });
    expect(io.link).not.toHaveBeenCalled();
  });

  it('returns the same rejection when recipient lookup fails', async () => {
    io.read.mockResolvedValue({ data: null, revision: 'old' });
    io.link.mockResolvedValue(emptyWorkspace());
    const reason = { message: 'offline' };
    io.library.mockRejectedValue(reason);
    await expect(load(Promise.resolve([]))).rejects.toBe(reason);
    expect(io.recipients).not.toHaveBeenCalled();
  });

  it('links before writing and publishes the linked workspace only after the write succeeds', async () => {
    const original = emptyWorkspace();
    const linked = { ...emptyWorkspace(), syncedReturnIds: ['added'] };
    const snapshot = { ...linked };
    let complete!: (revision: string) => void;
    const written = new Promise<string>(resolve => { complete = resolve; });
    io.link.mockResolvedValue(linked);
    io.snapshot.mockReturnValue(snapshot);
    io.write.mockReturnValue(written);
    const pending = persist(original, 'old', true);
    await vi.waitFor(() => expect(io.write).toHaveBeenCalledExactlyOnceWith('alphalist', snapshot, 'old'));
    expect(io.link).toHaveBeenCalledExactlyOnceWith(original, true);
    expect(original.syncedReturnIds).toBeUndefined();
    complete('new');
    expect(await pending).toBe('new');
    expect(original.syncedReturnIds).toBe(linked.syncedReturnIds);
  });

  it('preserves failure identity and the original workspace after a revision conflict', async () => {
    const original = emptyWorkspace();
    const linked = { ...emptyWorkspace(), syncedReturnIds: ['pending'] };
    const conflict = { message: 'revision conflict' };
    io.link.mockResolvedValue(linked);
    io.snapshot.mockReturnValue(linked);
    io.write.mockRejectedValue(conflict);
    await expect(persist(original, 'stale')).rejects.toBe(conflict);
    expect(io.link).toHaveBeenCalledExactlyOnceWith(original, false);
    expect(io.write).toHaveBeenCalledTimes(1);
    expect(original.syncedReturnIds).toBeUndefined();
  });
});

describe('Alphalist download', () => {
  it.each([['dismissal', null], ['plugin rejection', new Error('File picker cancelled')]] as const)('returns false on picker %s without writing', async (_source, result) => {
    if (result) io.save.mockRejectedValue(result);
    else io.save.mockResolvedValue(result);
    expect(await download('annual.txt', 'text')).toBe(false);
    expect(io.save).toHaveBeenCalledExactlyOnceWith({ defaultPath: 'annual.txt' });
    expect(io.writeFile).not.toHaveBeenCalled();
    expect(io.writeText).not.toHaveBeenCalled();
  });

  it('preserves other picker and write failures', async () => {
    const error = { detail: 'denied' };
    io.save.mockRejectedValueOnce(error).mockResolvedValue('/out.txt');
    await expect(download('out.txt', 'text')).rejects.toBe(error);
    io.writeText.mockRejectedValue(error);
    await expect(download('out.txt', 'text')).rejects.toBe(error);
    expect(io.writeText).toHaveBeenCalledExactlyOnceWith('/out.txt', 'text');
  });

  it('writes the chosen content with the matching native writer exactly once', async () => {
    const bytes = new Uint8Array([1, 2]);
    io.save.mockResolvedValue('/selected');
    expect(await download('text.txt', 'ñ')).toBe(true);
    expect(await download('document.pdf', bytes)).toBe(true);
    expect(io.writeText).toHaveBeenCalledExactlyOnceWith('/selected', 'ñ');
    expect(io.writeFile).toHaveBeenCalledExactlyOnceWith('/selected', bytes);
  });

  it.each([
    ['audit.txt', 'ñ', 'text/plain;charset=utf-8', false],
    ['data.zip', new Uint8Array([1]), 'application/zip', true],
    ['book.xlsx', new Uint8Array([2]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', true],
    ['form.PDF', new Uint8Array([3]), 'application/pdf', false]
  ] as const)('sets the content, target and deferred URL cleanup for %s', async (name, content, type, modal) => {
    vi.useFakeTimers();
    io.native.mockReturnValue(false);
    const events: string[] = [];
    const anchor = {
      href: '', download: '', hidden: false,
      click() { events.push('click'); }, remove() { events.push('remove'); }
    };
    const dialog = { append: vi.fn(() => events.push('dialog')) };
    const body = { append: vi.fn(() => events.push('body')) };
    vi.stubGlobal('document', { createElement: () => anchor, body, querySelector: () => modal ? dialog : null });
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    expect(await download(name, content)).toBe(true);
    expect(anchor).toMatchObject({ href: 'blob:test', download: name, hidden: true });
    expect(events).toEqual([modal ? 'dialog' : 'body', 'click', 'remove']);
    const [blob] = create.mock.calls[0];
    if (!(blob instanceof Blob)) throw new Error('Download must create a Blob');
    expect(blob.type).toBe(type);
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
    vi.advanceTimersByTime(999);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test');
  });
});

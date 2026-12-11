import { invoke, isTauri } from '@tauri-apps/api/core';
import { beforeEach, expect, it, vi } from 'vitest';
import { createWorkingReturnsClient } from '#lib/tauri/working-returns.ts';
import { loadNativeAppSettings } from '#lib/tauri/app-settings.ts';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock('#lib/tauri/app-settings.ts', () => ({ loadNativeAppSettings: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

it('preserves an absent database snapshot for migration and saves exact values', async () => {
    const call = vi.fn().mockResolvedValue(null);
    const client = createWorkingReturnsClient(call);
    await expect(client.load()).resolves.toBeNull();
    const data = { version: 1 as const, returns: [], archivedTaxpayerIds: ['archived'] };
    await client.save(data);
    expect(call.mock.calls).toEqual([['load_working_returns'], ['save_working_returns', { data }]]);
});
it('propagates native save failure so the caller retains dirty edits', async () => {
    const client = createWorkingReturnsClient(vi.fn().mockRejectedValue(new Error('disk full')));
    await expect(client.save({ version: 1, returns: [], archivedTaxpayerIds: [] })).rejects.toThrow('disk full');
});

it('waits for the native settings preflight before reading returns', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    let finishSettings!: (settings: Record<string, string>) => void;
    vi.mocked(loadNativeAppSettings).mockReturnValue(new Promise(resolve => { finishSettings = resolve; }));
    vi.mocked(invoke).mockResolvedValueOnce(null);

    const load = createWorkingReturnsClient().load();
    expect(invoke).not.toHaveBeenCalled();
    finishSettings({});
    await expect(load).resolves.toBeNull();
    expect(invoke).toHaveBeenCalledExactlyOnceWith('load_working_returns');
});

it('reports the original native settings failure without loading returns', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const failure = { message: 'settings could not load' };
    vi.mocked(loadNativeAppSettings).mockRejectedValueOnce(failure);

    await expect(createWorkingReturnsClient().load()).rejects.toBe(failure);
    expect(invoke).not.toHaveBeenCalled();
});

it('places the previous snapshot and confirmed draft identifiers in native write requests', async () => {
    const record = {} as Parameters<ReturnType<typeof createWorkingReturnsClient>['saveOne']>[0];
    const deletion = { deletedIds: ['confirmed'] };
    vi.mocked(invoke).mockResolvedValueOnce(undefined).mockResolvedValueOnce(deletion);
    const client = createWorkingReturnsClient();

    await expect(client.saveOne(record, null)).resolves.toBeUndefined();
    await expect(client.deleteDrafts('owner', ['confirmed'])).resolves.toBe(deletion);
    expect(vi.mocked(invoke).mock.calls).toEqual([
        ['save_working_return', { record, previous: null }],
        ['delete_draft_working_returns', { taxpayerId: 'owner', confirmedIds: ['confirmed'] }]
    ]);
});

it('keeps injected save transports synchronous and preserves their resulting Promise', () => {
    const pending = Promise.resolve();
    const failure = new Error('custom save transport threw');
    const call = vi.fn().mockReturnValueOnce(pending).mockImplementationOnce(() => { throw failure; });
    const client = createWorkingReturnsClient(call);
    const data = { version: 1 as const, returns: [], archivedTaxpayerIds: [] };
    const baseline = { revisions: [], archivedTaxpayerIds: ['archived'] };

    expect(client.save(data, baseline)).toBe(pending);
    expect(call).toHaveBeenCalledExactlyOnceWith('save_working_returns', { data, baseline });
    expect(() => client.save(data)).toThrow(failure);
});

it('preserves the native save rejection and calls the bridge once', async () => {
    const failure = { message: 'disk full' };
    vi.mocked(invoke).mockRejectedValueOnce(failure);
    const data = { version: 1 as const, returns: [], archivedTaxpayerIds: [] };

    await expect(createWorkingReturnsClient().save(data)).rejects.toBe(failure);
    expect(invoke).toHaveBeenCalledExactlyOnceWith('save_working_returns', { data });
});

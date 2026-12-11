import { invoke } from '@tauri-apps/api/core';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFilingHistoryClient, createReturnHistoryClient, readFiledReturnXml } from '#lib/tauri/return-history.ts';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

test('loads stored submitted returns without reading the legacy archive', async () => {
	const calls: unknown[] = [];
	const rows = [{ id: 'submission-1', formCode: '1601EQ' }];
	const client = createReturnHistoryClient(async <T>(command: string, args?: unknown) => {
		calls.push([command, args]);
		return rows as T;
	});
	await expect(client.loadStored()).resolves.toEqual(rows);
	expect(calls).toEqual([['list_submitted_returns', { sqliteOnly: true }]]);
});

test('preserves a supplied history transport Promise and synchronous failure', () => {
	const pending = Promise.resolve([]);
	const failure = new Error('custom history transport threw');
	const call = vi.fn().mockReturnValueOnce(pending).mockImplementationOnce(() => { throw failure; });
	const client = createReturnHistoryClient(call);
	expect(client.loadStored()).toBe(pending);
	expect(() => client.loadStored()).toThrow(failure);
});

test('forwards the native stored-return and filed XML requests and raw rejection', async () => {
	const rows = [{ id: 'stored-1' }];
	const failure = { message: 'XML unavailable' };
	vi.mocked(invoke).mockResolvedValueOnce(rows).mockRejectedValueOnce(failure);

	await expect(createReturnHistoryClient().loadStored()).resolves.toBe(rows);
	await expect(readFiledReturnXml('stored-1')).rejects.toBe(failure);
	expect(vi.mocked(invoke).mock.calls).toEqual([
		['list_submitted_returns', { sqliteOnly: true }],
		['read_filed_return_xml', { id: 'stored-1' }]
	]);
});

test('adds the SQLite restriction only when the filing query requests it', async () => {
	const query = { tin: '123456789', branch: '00000', formCodes: ['1601EQ'], from: '2025', to: '2026', fieldIds: [] };
	vi.mocked(invoke).mockResolvedValue([]);
	const client = createFilingHistoryClient();

	await expect(client.load(query)).resolves.toEqual([]);
	await expect(client.load(query, false)).resolves.toEqual([]);
	await expect(client.load(query, true)).resolves.toEqual([]);
	expect(vi.mocked(invoke).mock.calls).toEqual([
		['query_filing_history', { query }],
		['query_filing_history', { query }],
		['query_filing_history', { query, sqliteOnly: true }]
	]);
});

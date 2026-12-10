import { expect, test } from 'vitest';
import { createReturnHistoryClient } from '$lib/tauri/return-history';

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

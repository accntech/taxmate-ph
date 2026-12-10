import { expect, test } from 'vitest';
import { createReturnHistoryClient } from '$lib/tauri/return-history';

test('loads persisted submitted returns through the history command', async () => {
	const calls: string[] = [];
	const rows = [{ id: 'submission-1', formCode: '1601EQ' }];
	const client = createReturnHistoryClient(async <T>(command: string) => {
		calls.push(command);
		return rows as T;
	});
	await expect(client.load()).resolves.toEqual(rows);
	expect(calls).toEqual(['list_submitted_returns']);
});

test('passes the selected branch TIN to the history command', async () => {
	const calls: unknown[] = [];
	const client = createReturnHistoryClient(async <T>(command: string, args?: unknown) => {
		calls.push([command, args]);
		return [] as T;
	});
	await client.load('00123456300008');
	expect(calls).toEqual([['list_submitted_returns', { tin: '00123456300008' }]]);
});

import { invoke, isTauri } from '@tauri-apps/api/core';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';

import {
	readSuiteWorkspace,
	readSuiteWorkspaceSnapshot,
	writeSuiteWorkspace
} from '#lib/tauri/suite-workspaces.ts';

vi.mock('@tauri-apps/api/core', () => ({
	invoke: vi.fn(),
	isTauri: vi.fn()
}));

const records = new Map<string, string>();
const getItem = vi.fn((key: string) => records.get(key) ?? null);
const setItem = vi.fn((key: string, value: string) => records.set(key, value));

beforeEach(() => {
	vi.resetAllMocks();
	records.clear();
	vi.stubGlobal('localStorage', { getItem, setItem });
	vi.stubGlobal('navigator', {});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test.each([
	['alphalist', 'alphalist_load_workspace', 'alphalist_save_workspace', 'data'],
	['vat-relief', 'relief_load_workspace', 'relief_save_workspace', 'workspace'],
	['tin-library', 'load_tin_library', 'save_tin_library', 'data']
] as const)('uses the native read and write contracts for %s', async (kind, load, save, field) => {
	vi.mocked(isTauri).mockReturnValue(true);
	const data = { legacy: ['record'] };
	const snapshot = { data, revision: 'native revision' };
	vi.mocked(invoke).mockResolvedValueOnce(snapshot).mockResolvedValueOnce('next revision');

	await expect(readSuiteWorkspaceSnapshot<typeof data>(kind)).resolves.toBe(snapshot);
	await expect(writeSuiteWorkspace(kind, data, snapshot.revision)).resolves.toBe('next revision');
	expect(vi.mocked(invoke).mock.calls).toEqual([[load], [save, { [field]: data, revision: snapshot.revision }]]);
	expect(getItem).not.toHaveBeenCalled();
	expect(setItem).not.toHaveBeenCalled();
});

test('forwards native rejection identity and attempts a failed write once', async () => {
	vi.mocked(isTauri).mockReturnValue(true);
	const failure = { message: 'command rejected' };
	vi.mocked(invoke).mockRejectedValue(failure);

	await expect(readSuiteWorkspace('tin-library')).rejects.toBe(failure);
	await expect(writeSuiteWorkspace('tin-library', [], 'old revision')).rejects.toBe(failure);
	expect(vi.mocked(invoke).mock.calls).toEqual([
		['load_tin_library'],
		['save_tin_library', { data: [], revision: 'old revision' }]
	]);
});

test.each(['alphalist', 'vat-relief', 'tin-library'] as const)('reads existing browser snapshots for %s', async kind => {
	await expect(readSuiteWorkspaceSnapshot(kind)).resolves.toEqual({ data: null, revision: 'null' });
	const raw = '{ "version": 1, "entries": [] }';
	records.set(`taxmate.${kind}.v1`, raw);
	await expect(readSuiteWorkspaceSnapshot(kind)).resolves.toEqual({
		data: { version: 1, entries: [] },
		revision: raw
	});
	await expect(readSuiteWorkspace(kind)).resolves.toEqual({ version: 1, entries: [] });
});

test('rejects malformed stored JSON as a SyntaxError', async () => {
	records.set('taxmate.alphalist.v1', 'malformed');
	await expect(readSuiteWorkspaceSnapshot('alphalist')).rejects.toBeInstanceOf(SyntaxError);
});

test('writes synchronously in the browser fallback and rejects a stale revision', async () => {
	const write = writeSuiteWorkspace('alphalist', [1], 'null');
	expect(records.get('taxmate.alphalist.v1')).toBe('[1]');
	await expect(write).resolves.toBe('[1]');
	await expect(writeSuiteWorkspace('alphalist', [2], 'null')).rejects.toThrow('This workspace changed elsewhere.');
	expect(setItem.mock.calls).toEqual([['taxmate.alphalist.v1', '[1]']]);
});

test('checks the revision inside the lock so two queued writes cannot overwrite each other', async () => {
	let queue = Promise.resolve();
	const request = vi.fn((_key: string, run: () => string) => {
		const result = queue.then(run);
		queue = result.then(() => {}, () => {});
		return result;
	});
	vi.stubGlobal('navigator', { locks: { request } });

	const first = writeSuiteWorkspace('vat-relief', [1], 'null');
	const second = writeSuiteWorkspace('vat-relief', [2], 'null');
	expect(setItem).not.toHaveBeenCalled();
	expect(request.mock.calls.map(([key]) => key)).toEqual(['taxmate.vat-relief.v1', 'taxmate.vat-relief.v1']);
	await expect(first).resolves.toBe('[1]');
	await expect(second).rejects.toThrow('This workspace changed elsewhere.');
	expect(setItem.mock.calls).toEqual([['taxmate.vat-relief.v1', '[1]']]);
});

test('accepts 32 MiB of serialized UTF-8 and rejects larger payloads before invoking Tauri', async () => {
	vi.mocked(isTauri).mockReturnValue(true);
	vi.mocked(invoke).mockResolvedValue('new revision');
	const limit = 32 * 1024 * 1024;
	const atLimit = 'é'.repeat((limit - 2) / 2);

	await expect(writeSuiteWorkspace('tin-library', atLimit, 'old revision')).resolves.toBe('new revision');
	await expect(writeSuiteWorkspace('tin-library', atLimit + 'é', 'old revision')).rejects.toThrow('Workspace exceeds 32 MB.');
	expect(invoke).toHaveBeenCalledTimes(1);
});

test('preserves serialization failure identity and skips persistence', async () => {
	const failure = new Error('cannot serialize');
	const data = { toJSON() { throw failure; } };
	await expect(writeSuiteWorkspace('alphalist', data, 'null')).rejects.toBe(failure);
	expect(setItem).not.toHaveBeenCalled();
	expect(invoke).not.toHaveBeenCalled();
});

test('native checklist commands carry the saved taxpayer ID and revision', async () => {
	vi.mocked(isTauri).mockReturnValue(true);
	const kind = { filingChecklist: 'legacy-id' };
	const data = { version: 1, years: {} };
	vi.mocked(invoke).mockResolvedValueOnce({ data: null, revision: 'before' }).mockResolvedValueOnce('after');
	const { revision } = await readSuiteWorkspaceSnapshot(kind);
	await expect(writeSuiteWorkspace(kind, data, revision)).resolves.toBe('after');
	expect(vi.mocked(invoke).mock.calls).toEqual([
		['load_filing_checklist', { taxpayerId: 'legacy-id' }],
		['save_filing_checklist', { taxpayerId: 'legacy-id', data, revision: 'before' }]
	]);
});

test('a deleted profile cannot acquire a new checklist from a stale tab', async () => {
	await expect(writeSuiteWorkspace({ filingChecklist: 'removed' }, { version: 1, years: {} }, 'null'))
		.rejects.toThrow('Taxpayer not found');
	expect(setItem).not.toHaveBeenCalled();
});

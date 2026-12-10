import { invoke, isTauri } from '@tauri-apps/api/core';

export type WorkspaceKind = 'alphalist' | 'vat-relief' | 'tin-library';
export type WorkspaceSnapshot<T> = { data: T | null; revision: string };
const keys: Record<WorkspaceKind, string> = {
	'alphalist': 'taxmate.alphalist.v1',
	'vat-relief': 'taxmate.vat-relief.v1',
	'tin-library': 'taxmate.tin-library.v1'
};
const commands = {
	alphalist: ['alphalist_load_workspace', 'alphalist_save_workspace'],
	'vat-relief': ['relief_load_workspace', 'relief_save_workspace'],
	'tin-library': ['load_tin_library', 'save_tin_library']
} as const;

export async function readSuiteWorkspace<T>(kind: WorkspaceKind): Promise<T | null> {
	return (await readSuiteWorkspaceSnapshot<T>(kind)).data;
}

export async function readSuiteWorkspaceSnapshot<T>(kind: WorkspaceKind): Promise<WorkspaceSnapshot<T>> {
	if (isTauri()) return invoke<WorkspaceSnapshot<T>>(commands[kind][0]);
	const revision = localStorage.getItem(keys[kind]) ?? 'null';
	return { data: JSON.parse(revision), revision };
}

export async function writeSuiteWorkspace(kind: WorkspaceKind, data: unknown, revision: string): Promise<string> {
	const json = JSON.stringify(data);
	if (new TextEncoder().encode(json).length > 32 * 1024 * 1024) throw new Error('Workspace exceeds 32 MB.');
	if (isTauri()) return invoke<string>(commands[kind][1], kind === 'vat-relief' ? { workspace: data, revision } : { data, revision });
	const key = keys[kind];
	function write() {
		if ((localStorage.getItem(key) ?? 'null') !== revision) {
			throw new Error('This workspace changed elsewhere. Reload it before trying again.');
		}
		localStorage.setItem(key, json);
		return json;
	}
	return navigator.locks ? navigator.locks.request(key, write) : write();
}

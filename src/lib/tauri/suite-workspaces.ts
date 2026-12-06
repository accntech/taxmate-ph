import { invoke, isTauri } from '@tauri-apps/api/core';

export type WorkspaceKind = 'alphalist' | 'vat-relief' | 'tin-library';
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
	if (isTauri()) return invoke<T | null>(commands[kind][0]);
	return JSON.parse(localStorage.getItem(keys[kind]) ?? 'null');
}

export async function writeSuiteWorkspace(kind: WorkspaceKind, data: unknown): Promise<void> {
	const json = JSON.stringify(data);
	if (new TextEncoder().encode(json).length > 32 * 1024 * 1024) throw new Error('Workspace exceeds 32 MB.');
	if (isTauri()) await invoke(commands[kind][1], kind === 'vat-relief' ? { workspace: data } : { data });
	else localStorage.setItem(keys[kind], json);
}

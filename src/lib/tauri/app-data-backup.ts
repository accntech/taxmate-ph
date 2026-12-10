import { invoke } from '@tauri-apps/api/core';

export function exportAppBackup(destination: string, passphrase: string) {
	return invoke<void>('export_app_backup', { destination, passphrase });
}

export function restoreAppBackup(source: string, passphrase: string) {
	return invoke<string | null>('restore_app_backup', { source, passphrase });
}

export type RecoveredImport = { source: string; detail?: string | null };

export function listRecoveredImports() {
	return invoke<RecoveredImport[]>('list_recovered_imports');
}

export function readRecoveredImport(source: string) {
	return invoke<ArrayBuffer>('read_recovered_import', { source });
}

import { runMaintenanceCommand } from './maintenance-commands';

export function exportAppBackup(passphrase: string) {
	return runMaintenanceCommand('export_app_backup', { passphrase });
}

export function restoreAppBackup(passphrase: string) {
	return runMaintenanceCommand('restore_app_backup', { passphrase });
}

export type RestoreReceipt = { recoveryDirectory: string | null };
export type RecoveredImport = { source: string; detail?: string | null };

export function listRecoveredImports() {
	return runMaintenanceCommand('list_recovered_imports');
}

export function readRecoveredImport(source: string) {
	return runMaintenanceCommand('read_recovered_import', { source });
}

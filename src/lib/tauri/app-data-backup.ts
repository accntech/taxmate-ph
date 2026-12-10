import { runMaintenanceCommand } from './maintenance-commands';

export function exportAppBackup(destination: string, passphrase: string) {
	return runMaintenanceCommand('export_app_backup', { destination, passphrase });
}

export function restoreAppBackup(source: string, passphrase: string) {
	return runMaintenanceCommand('restore_app_backup', { source, passphrase });
}

export type RecoveredImport = { source: string; detail?: string | null };

export function listRecoveredImports() {
	return runMaintenanceCommand('list_recovered_imports');
}

export function readRecoveredImport(source: string) {
	return runMaintenanceCommand('read_recovered_import', { source });
}

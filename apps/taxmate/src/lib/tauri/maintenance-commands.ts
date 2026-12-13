import { invokeEffect } from './effect-invoke';
import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';

import type { AndroidUpdate, AppUpdateChannel } from './app-updates';
import type { RecoveredImport, RestoreReceipt } from './app-data-backup';

type Commands = {
	download_tax_calendar: { args: [{ year: number }]; result: string | null };
	tamp_release_version: { args: []; result: string };
	download_tamp_taxpayers: { args: []; result: ArrayBuffer };
	export_app_backup: { args: [{ passphrase: string }]; result: boolean };
	restore_app_backup: { args: [{ passphrase: string }]; result: RestoreReceipt | null };
	list_recovered_imports: { args: []; result: RecoveredImport[] };
	read_recovered_import: { args: [{ source: string }]; result: ArrayBuffer };
	app_update_channel: { args: []; result: AppUpdateChannel | null };
	check_android_update: { args: []; result: AndroidUpdate | null };
};

export function maintenanceCommand<K extends keyof Commands>(command: K, ...args: Commands[K]['args']) {
	return invokeEffect<Commands[K]['result'], K>(command, ...args);
}

export function runMaintenanceCommand<K extends keyof Commands>(command: K, ...args: Commands[K]['args']) {
	return runPromisePreservingError(
		Effect.mapError(maintenanceCommand(command, ...args), (error) => error.cause)
	);
}

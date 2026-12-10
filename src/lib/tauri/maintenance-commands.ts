import { invokeEffect } from './effect-invoke';
import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '$lib/effect/run-promise';

import type { AndroidUpdate, AppUpdateChannel } from './app-updates';
import type { RecoveredImport } from './app-data-backup';

type Commands = {
	export_app_backup: { args: [{ destination: string; passphrase: string }]; result: void };
	restore_app_backup: { args: [{ source: string; passphrase: string }]; result: string | null };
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

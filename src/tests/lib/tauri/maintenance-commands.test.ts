import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as Effect from 'effect/Effect';
import { maintenanceCommand } from '$lib/tauri/maintenance-commands';
import { invoke } from '@tauri-apps/api/core';
import { checkAndroidUpdate, getAppUpdateChannel, type AppUpdateChannel } from '$lib/tauri/app-updates';
import { exportAppBackup, listRecoveredImports, readRecoveredImport, restoreAppBackup } from '$lib/tauri/app-data-backup';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const examples = [
	{ command: 'export_app_backup', args: [{ destination: 'backup.taxmate', passphrase: 'fixture' }], run: () => exportAppBackup('backup.taxmate', 'fixture'), result: undefined },
	{ command: 'restore_app_backup', args: [{ source: 'backup.taxmate', passphrase: 'fixture' }], run: () => restoreAppBackup('backup.taxmate', 'fixture'), result: '/tmp/recovery' },
	{ command: 'list_recovered_imports', args: [], run: listRecoveredImports, result: [{ source: 'old.xml' }] },
	{ command: 'read_recovered_import', args: [{ source: 'old.xml' }], run: () => readRecoveredImport('old.xml'), result: new ArrayBuffer(8) },
	{ command: 'app_update_channel', args: [], run: getAppUpdateChannel, result: 'desktop' },
	{ command: 'check_android_update', args: [], run: checkAndroidUpdate, result: { version: '2', url: 'fixture' } }
];

describe.each(examples)('$command', ({ command, args, run, result }) => {
	it('invokes once with its native arguments and returns the receipt', async () => {
		const native = vi.mocked(invoke).mockReset().mockResolvedValue(result);
		const pending = run();
		expect(native.mock.calls).toEqual([[command, ...args]]);
		expect(await pending).toBe(result);
	});

	it('preserves native rejection identity without retrying', async () => {
		const cause = { message: 'fixture failure' };
		const native = vi.mocked(invoke).mockReset().mockRejectedValue(cause);
		await expect(run()).rejects.toBe(cause);
		expect(native).toHaveBeenCalledTimes(1);
	});
});

it('defers the native command and exposes its typed failure to Effect callers', async () => {
	const cause = 'fixture failure';
	const native = vi.mocked(invoke).mockReset().mockRejectedValue(cause);
	const program = maintenanceCommand('app_update_channel');
	expectTypeOf<Effect.Effect.Success<typeof program>>().toEqualTypeOf<AppUpdateChannel | null>();
	expectTypeOf<Effect.Effect.Error<typeof program>>().toEqualTypeOf<{
		_tag: 'NativeCommandFailure'; command: 'app_update_channel'; cause: unknown;
	}>();
	expect(native).not.toHaveBeenCalled();
	const result = await Effect.runPromise(Effect.flip(program));
	expect(result).toEqual({ _tag: 'NativeCommandFailure', command: 'app_update_channel', cause });
	expect(native).toHaveBeenCalledTimes(1);
});

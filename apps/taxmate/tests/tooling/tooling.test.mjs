import { afterEach, beforeEach, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

let root;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'taxmate-cli-'));
	symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function fixture(path, data) {
	const target = join(root, path);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, data);
	return target;
}

function cli(name, flags = [], env = {}) {
	const path = 'scripts/' + name + '.ts';
	const source = process.env.TAXMATE_BASELINE_REVISION
		? execFileSync('git', ['show', process.env.TAXMATE_BASELINE_REVISION + ':' + path])
		: readFileSync(path);
	fixture(path, source);
	return spawnSync(process.execPath, [path, ...flags], {
		cwd: root, env: { PATH: root, ...env }, encoding: 'utf8'
	});
}

it('desktop release requires both signing variables before starting a build', () => {
	for (const env of [{}, { TAURI_UPDATER_PUBLIC_KEY: 'fixture', TAURI_SIGNING_PRIVATE_KEY: ' ' }]) {
		const result = cli('build-desktop-release', [], env);
		expect(result.status).toBe(1);
		expect(result.stderr.trim()).toBe('Set TAURI_UPDATER_PUBLIC_KEY and TAURI_SIGNING_PRIVATE_KEY before building a desktop release.');
	}
});

it('desktop release forwards configuration, arguments and child exit status', () => {
	// The real release or signing tools are never invoked by this fixture.
	chmodSync(fixture('bun', '#!/bin/sh\nprintf "%s\\n" "$@" > args\nexit 17\n'), 0o755);
	const result = cli('build-desktop-release', ['--target', 'fixture'], {
		TAURI_UPDATER_PUBLIC_KEY: ' public-fixture ', TAURI_SIGNING_PRIVATE_KEY: 'private-fixture'
	});
	expect(result.status).toBe(17);
	const args = readFileSync(join(root, 'args'), 'utf8').trim().split('\n');
	expect(args.slice(0, 6)).toEqual(['run', 'tauri', 'build', '--target', 'fixture', '--config']);
	expect(JSON.parse(args[6])).toEqual({
		bundle: { createUpdaterArtifacts: true },
		plugins: { updater: {
			pubkey: 'public-fixture',
			endpoints: ['https://github.com/accntech/taxmate-ph/releases/latest/download/latest.json'],
			requireSignedVersion: true, windows: { installMode: 'passive' }
		} }
	});
	expect(args.slice(7)).toEqual(['--', '--locked']);
	expect(args.join(' ')).not.toContain('private-fixture');
});

it('Android preparation adds network state once and copies public icons and Kotlin templates', () => {
	const missing = cli('prepare-android');
	expect(missing.status).toBe(1);
	expect(missing.stderr).toContain('Initialize the Android project');
	const main = 'src-tauri/gen/android/app/src/main';
	mkdirSync(join(root, main, 'res'), { recursive: true });
	mkdirSync(join(root, main, 'java/ph/taxmate/desktop'), { recursive: true });
	fixture('src-tauri/icons/android/drawable/icon.png', 'icon');
	fixture('src-tauri/icons/android/.hidden', 'ignored');
	const manifest = fixture(main + '/AndroidManifest.xml', '<manifest xmlns:android="http://schemas.android.com/apk/res/android"></manifest>');
	const templates = ['MainActivity.kt', 'TaxMateDataKey.kt', 'TaxMateBluetooth.kt'];
	for (const name of templates) fixture('src-tauri/android/' + name, name);
	expect(cli('prepare-android').status).toBe(0);
	expect(cli('prepare-android').status).toBe(0);
	expect(readFileSync(manifest, 'utf8').match(/"android\.permission\.ACCESS_NETWORK_STATE"/g)).toHaveLength(1);
	expect(readFileSync(join(root, main, 'res/drawable/icon.png'), 'utf8')).toBe('icon');
	expect(existsSync(join(root, main, 'res/.hidden'))).toBe(false);
	for (const name of templates) {
		expect(readFileSync(join(root, main, 'java/ph/taxmate/desktop', name), 'utf8')).toBe(name);
	}
});

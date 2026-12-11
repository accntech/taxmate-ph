import { createHash } from 'node:crypto';
import { expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

it('preserves Windows staging exits, cleanup, digest failures and command arguments', () => {
	const root = mkdtempSync(join(tmpdir(), 'taxmate-staging-'));
	try {
		const path = 'scripts/build-window-chrome.ts';
		mkdirSync(join(root, 'scripts'));
		symlinkSync(resolve('node_modules'), join(root, 'node_modules'));
		writeFileSync(join(root, path), process.env.TAXMATE_BASELINE_REVISION
			? execFileSync('git', ['show', process.env.TAXMATE_BASELINE_REVISION + ':' + path])
			: readFileSync(path));
		const output = join(root, 'src-tauri/target/window-chrome');
		const cache = join(root, 'src-tauri/target/window-chrome-cache');
		const preload = join(root, 'host.mjs');
		writeFileSync(preload, `
			Object.defineProperty(process,'platform',{value:process.env.MOCK_OS});
			Object.defineProperty(process,'arch',{value:'x64'});
			globalThis.fetch = async url => new Response(String(url).includes('aka.ms') ? 'installer' : 'fixture', {status: Number(process.env.MOCK_HTTP ?? 200)});
		`);
		function run(os, arch, args = [], env = {}) {
			return spawnSync(process.execPath, ['--preload', preload, path, ...args], {
				cwd: root, env: { PATH: root, MOCK_OS: os, TAURI_ENV_ARCH: arch, ...env }, encoding: 'utf8'
			});
		}
		expect(run('darwin', 'arm64').status).toBe(0);
		expect(run('darwin', 'arm64', ['--test']).status).toBe(1);
		mkdirSync(output, {recursive:true});
		const old = ['taxmate-window-chrome.dll','Microsoft.WindowsAppRuntime.Bootstrap.dll','WindowsAppSDK-LICENSE.txt','windowsappruntimeinstall-x64.exe'];
		for (const name of old) writeFileSync(join(output,name), 'obsolete');
		expect(run('win32','arm64').status).toBe(0);
		expect(old.every(name => !existsSync(join(output,name)))).toBe(true);
		expect(readFileSync(join(output,'README.txt'),'utf8')).toContain('unavailable for arm64');
		expect(run('win32','x64',[],{MOCK_HTTP:'403'}).stderr).toContain('Download failed (403)');
		expect(run('win32','x64').stderr).toContain('SHA-256 mismatch');
		const archive = join(cache,'microsoft.windowsappsdk.foundation.1.8.250906002.zip');
		writeFileSync(archive,'modified');
		expect(run('win32','x64').stderr).toContain('Cached download has changed');
		rmSync(archive);
		// In the disposable positive-path fixture, pin the digests of our own SDK and installer bytes.
		const fixtureSource = readFileSync(join(root,path),'utf8')
			.replace('77acb164613b71b55924e22f60da7c94f78ab9ebd426395f49e79ca3a0bea77c',createHash('sha256').update('fixture').digest('hex'))
			.replace('1386d53e21788360f6cdd37096d16124c728692c721453f92a25dae3e14c28c6',createHash('sha256').update('installer').digest('hex'));
		writeFileSync(join(root,path),fixtureSource);
		const ps = join(root,'powershell.exe'), cargo = join(root,'cargo');
		writeFileSync(ps, '#!/bin/sh\n/bin/mkdir -p "$TAXMATE_SDK_DEST/runtimes/win-x64/native"\nprintf dll > "$TAXMATE_SDK_DEST/runtimes/win-x64/native/Microsoft.WindowsAppRuntime.Bootstrap.dll"\nprintf license > "$TAXMATE_SDK_DEST/license.txt"');
		writeFileSync(cargo, '#!/bin/sh\nprintf "%s\\n" "$@" > cargo-args\nexit "${MOCK_EXIT:-0}"');
		chmodSync(ps,0o755); chmodSync(cargo,0o755);
		const staged = run('win32','x64',['--bundle-runtime','--test']);
		expect(staged.status,staged.stderr).toBe(0);
		expect(readFileSync(join(output,old[1]),'utf8')).toBe('dll');
		expect(readFileSync(join(output,old[3]),'utf8')).toBe('installer');
		expect(readFileSync(join(root,'cargo-args'),'utf8')).toContain('window_chrome::native::tests::native_caption_lifecycle');
		rmSync(ps);
		expect(run('win32','x64',['--test'],{MOCK_EXIT:'7'}).stderr).toContain('cargo exited with 7');
	} finally {
		rmSync(root,{recursive:true,force:true});
	}
});

import { beforeEach, afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const source = resolve(process.env.MIGRATION_RELEASE_ROOT ?? '.', '.agents/skills/taxmate-release/scripts');
const prefix = 'TaxMate-PH-1.2.3';
const packages = ['windows-x64-setup.exe','macos-arm64.app.tar.gz','macos-intel.app.tar.gz','linux-x64.AppImage','linux-x64.deb','linux-x64.rpm'].map(s => prefix + '-' + s);
const assets = ['TaxMate-PH-Windows.cer', prefix+'-macos-arm64.dmg', prefix+'-macos-intel.dmg', 'TaxMate-PH-Linux-signing-key.asc','TaxMate-PH-android.apk',prefix+'-android.aab',
	...packages.flatMap(name => name.includes('-linux-') ? [name, name+'.asc'] : [name])];
let root;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'taxmate-release-fixture-'));
	symlinkSync(resolve('node_modules'), join(root,'node_modules'));
	for (const name of readdirSync(source).filter(p => p.endsWith('.ts'))) copyFileSync(join(source,name),join(root,name));
	// Intercept every external signer in the child. This fixture uses no credentials or host binaries.
	writeFileSync(join(root,'doubles.mjs'), `
import { copyFileSync } from 'node:fs';
Bun.spawnSync = (args, opts) => {
	const result = { success: true, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
	if (args[0] === '/usr/bin/security') return { ...result, success: !process.env.BAD_KEY, stdout: Buffer.from('fixture') };
	if (args[0] === 'osslsigncode') {
		if (opts.stdin.toString() !== 'fixture') throw Error('unexpected fixture stdin');
		copyFileSync(args[args.indexOf('-in') + 1], args[args.indexOf('-out') + 1]);
		return { ...result, success: !process.env.BAD_SIGNER };
	}
	if (args[0] === 'minisign') return { ...result, stdout: Buffer.from('Trusted comment: version:' + (process.env.BAD_VERSION ? '0.0.0' : '1.2.3')) };
	throw Error('Unexpected child command');
};
`);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function run(name, args, env = {}) {
	return spawnSync(process.execPath, ['--preload', './doubles.mjs', name+'.ts', ...args], {
		cwd: root, env: { PATH: '', ...env }, encoding: 'utf8'
	});
}
function pe(magic, certificate = 0) {
	const data = Buffer.alloc(320);
	data.write('MZ'); data.writeUInt32LE(96,60); data.writeUInt32LE(0x4550,96); data.writeUInt16LE(magic,120);
	data.writeUInt32LE(certificate,96+24+(magic === 0x20b ? 112 : 96)+32);
	return data;
}

test('release CLI validates version, required files, manifest and receipt digests', () => {
	const cli = (command, ...input) => run('release-assets', ['1.2.3',root,command,...input]);
	expect(run('release-assets',['01.2.3']).stderr).toContain('Version must be X.Y.Z');
	expect(cli('list').stderr).toContain('Missing or empty release asset');
	for (const file of assets) writeFileSync(join(root,file),file);
	for (const pkg of packages) writeFileSync(join(root,pkg+'.sig'),Buffer.from('sig').toString('base64'));
	writeFileSync(join(root,'pub'),Buffer.from('public').toString('base64'));
	expect(run('release-assets',['1.2.3',root,'manifest',join(root,'pub')],{ BAD_VERSION:'1' }).stderr).toContain('Unexpected authenticated version');
	expect(cli('manifest',join(root,'pub'),'--notes','Fixture').status).toBe(0);
	const manifest = JSON.parse(readFileSync(join(root,'latest.json'),'utf8'));
	expect(manifest.notes).toBe('Fixture');
	expect(manifest.version).toBe('1.2.3');
	expect(Object.values(manifest.platforms).map(v=>new URL(v.url).pathname.split('/').at(-1))).toEqual(packages);
	const published = [...assets,'latest.json'];
	expect(cli('list').stdout.trim().split('\n')).toEqual(published.map(name=>join(root,name)));
	const receipt = published.map(name => {
		const data = readFileSync(join(root,name));
		return { name, state:'uploaded', size:data.length, digest:'sha256:'+createHash('sha256').update(data).digest('hex') };
	});
	const verify = rows => {
		writeFileSync(join(root,'receipt.json'),JSON.stringify(rows));
		return cli('verify',join(root,'receipt.json'));
	};
	expect(verify(receipt).status).toBe(0);
	expect(verify(receipt.slice(1)).stderr).toContain('asset names differ');
	expect(verify([{ ...receipt[0],state:'new' },...receipt.slice(1)]).stderr).toContain('state or size differs');
	expect(verify([{ ...receipt[0],digest:'wrong' },...receipt.slice(1)]).stderr).toContain('SHA-256 differs');
});
test('Windows CLI checks file headers and preserves already-signed binaries', () => {
	const exe = join(root,'fixture.exe');
	expect(run('sign-windows',[]).stderr).toContain('Usage:');
	writeFileSync(exe,'not a binary');
	expect(run('sign-windows',[exe]).stderr).toContain('Not a PE executable');
	for (const magic of [0x10b,0x20b]) {
		const bytes=pe(magic,8);
		writeFileSync(exe,bytes);
		const result=run('sign-windows',[exe],{ BAD_KEY:'1' });
		expect(result.status).toBe(0);
		expect(result.stdout).toContain('Preserved existing signature');
		expect(readFileSync(exe)).toEqual(bytes);
	}
});
test('Windows CLI publishes the signed output only after its signer succeeds', () => {
	const exe=join(root,'fixture.exe');
	const original=pe(0x20b); writeFileSync(exe,original); chmodSync(exe,0o750);
	expect(run('sign-windows',[exe],{ BAD_KEY:'1' }).stderr).toContain('Could not read the Windows signing password');
	expect(run('sign-windows',[exe],{ BAD_SIGNER:'1' }).stderr).toContain('osslsigncode failed');
	expect(readFileSync(exe)).toEqual(original);
	expect(readdirSync(root).some(name=>name.startsWith('.taxmate-sign-'))).toBe(false);
	expect(run('sign-windows',[exe]).stdout).toContain('Signed: fixture.exe');
	expect(existsSync(exe)).toBe(true);
});

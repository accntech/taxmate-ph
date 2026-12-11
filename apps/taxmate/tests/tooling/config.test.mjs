import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const root = resolve(process.env.MIGRATION_CONFIG_ROOT ?? '.');

function config(file, env, projection, mode = 'browser-test') {
	const code = `import { loadConfigFromFile } from 'vite';
	const loaded = await loadConfigFromFile({ command:'serve', mode:${JSON.stringify(mode)} }, ${JSON.stringify(file)});
	const config = loaded.config;
	console.log(JSON.stringify(${projection}));`;
	return spawnSync(process.execPath, ['-e',code], { cwd:root,env:{ PATH:process.env.PATH,...env },encoding:'utf8' });
}
function result(run) {
	expect(run.status,run.stderr).toBe(0);
	return JSON.parse(run.stdout.trim().split('\n').at(-1));
}
const playwright = '({ base: config.use.baseURL, url: config.webServer.url, command: config.webServer.command, reuse: config.webServer.reuseExistingServer })';
test('Playwright uses the fixed default and respects CI server isolation', () => {
	const local=result(config('playwright.config.ts',{},playwright));
	expect(result(config('playwright.config.ts', {}, '({assertion:config.expect.timeout,test:config.timeout})'))).toEqual({assertion:15000,test:60000});
	expect(local).toEqual({ base:'http://127.0.0.1:1422',url:'http://127.0.0.1:1422',command:'bun run dev --mode browser-test --port 1422 --host 127.0.0.1',reuse:true });
	expect(result(config('playwright.config.ts',{CI:'1'},playwright)).reuse).toBe(false);
}, 30_000);
test('Vite isolates the per-port browser cache and preserves a supplied cache', () => {
	const plugin = "config.plugins.find(p=>p?.name==='taxmate-browser-test-cache')";
	const serve = "{command:'serve',mode:'browser-test'}";
	const expression=`({
		port:config.server.port,host:config.server.host,hmr:config.server.hmr,strict:config.server.strictPort,
		cache:${plugin}.config({server:{port:14582}},${serve}),
		defaultCache:${plugin}.config({},${serve}),
		supplied:${plugin}.config({cacheDir:'custom'},${serve}),
		build:${plugin}.config({},{command:'build',mode:'browser-test'}),
		scan:config.optimizeDeps.entries
	})`;
	const local=result(config('vite.config.ts',{},expression));
	expect(local.port).toBe(1420);
	expect(local.host).toBe(false);
	expect(local.strict).toBe(true);
	expect(local.hmr).toBe(false);
	expect(result(config('vite.config.ts', {}, '({hmr: config.server.hmr})', 'development')).hmr).toBeUndefined();
	expect(local.cache.cacheDir).toBe('node_modules/.vite-browser-test-14582');
	expect(local.defaultCache.cacheDir).toBe('node_modules/.vite-browser-test-1420');
	expect(local.supplied).toBeUndefined();
	expect(local.build).toBeUndefined();
	expect(local.scan).toContain('src/tests/fixtures/**/*.{svelte,ts}');
	expect(result(config('vite.config.ts',{TAURI_DEV_HOST:'127.0.0.1'},expression,'development')).hmr).toEqual({protocol:'ws',host:'127.0.0.1',port:1421});
}, 30_000);

test('Playwright uses one validated port for the browser and the server', () => {
	const custom = result(config('playwright.config.ts', { TAXMATE_BROWSER_TEST_PORT:'14582' }, playwright));
	expect(custom.base).toBe('http://127.0.0.1:14582');
	expect(custom.url).toBe(custom.base);
	expect(custom.command).toContain('--port 14582');
	expect(config('playwright.config.ts', { TAXMATE_BROWSER_TEST_PORT:'invalid' }, playwright).status).not.toBe(0);
}, 30_000);

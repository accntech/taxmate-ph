import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Connect, type Plugin } from 'vite';
import { stylexPlugin } from './src/lib/components/ui/stylex.vite.ts';

const host = Effect.runSync(Config.String('TAURI_DEV_HOST').pipe(Config.withDefault('')));
const desktopPort = 1420;

// Browser development and preview have no Tauri transport. Fetch only the public
// release asset server-side, without forwarding any browser cookies or headers.
const serveReleaseData: Connect.NextHandleFunction = async (request, response, next) => {
	const path = request.url ?? '';
	const calendar = /^\/tax-calendar-data\/calendar-(\d{4})\.json$/.exec(path);
	if (path !== '/tamp-data/taxpayers.json' && (!calendar || Number(calendar[1]) < 2026)) return next();
	if (request.method !== 'GET' && request.method !== 'HEAD') return next();
	try {
		const asset = await fetch('https://github.com/accntech/taxmate-ph/releases/download' + path, {
			method: request.method,
			signal: AbortSignal.timeout(request.method === 'HEAD' ? 10_000 : 120_000)
		});
		if (!asset.ok) {
			response.writeHead(asset.status === 404 ? 404 : 502).end();
			return;
		}
		const tag = asset.headers.get('etag');
		if (tag) response.setHeader('ETag', tag);
		const bytes = await asset.arrayBuffer();
		response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
		response.end(new Uint8Array(bytes));
	} catch {
		response.writeHead(502).end();
	}
};

const referenceReleases: Plugin = {
	name: 'taxmate-reference-releases',
	configureServer(server) { server.middlewares.use(serveReleaseData); },
	configurePreviewServer(server) { server.middlewares.use(serveReleaseData); }
};

const browserTestCache: Plugin = {
	name: 'taxmate-browser-test-cache',
	config: ({ cacheDir, server }, { command, mode }) => {
		if (command === 'serve' && mode === 'browser-test' && !cacheDir) {
			// A second server must not rebuild the optimized modules a live test is using.
			return { cacheDir: `node_modules/.vite-browser-test-${server?.port ?? desktopPort}` };
		}
	}
};

export default defineConfig(({ mode }) => ({
	plugins: [
		referenceReleases,
		browserTestCache,
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter({ fallback: 'index.html' }),
			version: { pollInterval: 0 }
		}),
		stylexPlugin({ htmlInjection: false, testing: !!process.env.VITEST })
	],
	// Give the desktop graph fresh URLs and keep Playwright's optimized files separate.
	cacheDir: mode === 'development' ? 'node_modules/.vite-taxmate' : undefined,
	// Scan routes and UI sources together so late imports do not split the Svelte runtime.
	optimizeDeps: {
		// New source imports can leave the lockfile unchanged. Rebuild before serving them.
		force: mode === 'development' || mode === 'browser-test',
		// Opening Settings or exporting a document must not reload either running app.
		include: ['fflate', 'jsqr', 'minkexcel', 'pdf-lib'],
		entries: [
			'src/routes/**/*.{svelte,ts}',
			'src/lib/components/ui/**/*.{svelte,ts}',
			// Browser fixtures mount through a dynamic import after the page loads.
			...(mode === 'browser-test' ? ['src/tests/fixtures/**/*.{svelte,ts}'] : []),
			// The StyleX build plugin imports Node tooling, not browser dependencies.
			'!src/lib/components/ui/stylex.vite.ts'
		]
	},

	// Keep Rust errors visible during Tauri development.
	clearScreen: false,
	// Tauri expects the dev server on a fixed port.
	server: {
		port: desktopPort,
		strictPort: true,
		host: host || false,
		// Optimized importers must revalidate when Vite rebuilds their chunk graph.
		headers: { 'Cache-Control': 'no-cache' },
		// Browser assertions own navigation, including while traces and route types are written.
		hmr: mode === 'browser-test' ? false : host
			? {
					protocol: 'ws',
					host,
					port: 1421
				}
			: undefined,
		watch: {
			ignored: ['**/src-tauri/**', '**/test-results/**', '**/playwright-report/**', '**/output/**', ...(mode === 'browser-test' ? ['**/tmp/**'] : [])]
		}
	},
	test: {
		include: ['src/tests/**/*.{test,spec}.ts']
	}
}));

import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';
import { stylexPlugin } from './src/lib/components/ui/stylex.vite.ts';

const host = Effect.runSync(Config.String('TAURI_DEV_HOST').pipe(Config.withDefault('')));
const desktopPort = 1420;

const browserTestCache: Plugin = {
	name: 'taxmate-browser-test-cache',
	config: ({ cacheDir, server }, { command, mode }) => {
		if (command === 'serve' && mode === 'browser-test' && !cacheDir) {
			// A second server must not rebuild the optimized modules a live test is using.
			return { cacheDir: `node_modules/.vite-browser-test-${server?.port ?? desktopPort}` };
		}
	}
};

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
	plugins: [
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
		// Prebundle export dependencies so the first PDF/workbook does not reload an open editor.
		include: ['fflate', 'minkexcel', 'pdf-lib'],
		entries: [
			'src/routes/**/*.{svelte,ts}',
			'src/lib/components/ui/**/*.{svelte,ts}',
			// Browser fixtures mount through a dynamic import after the page loads.
			...(mode === 'browser-test' ? ['src/tests/fixtures/**/*.{svelte,ts}'] : []),
			// The StyleX build plugin imports Node tooling, not browser dependencies.
			'!src/lib/components/ui/stylex.vite.ts'
		]
	},

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
	clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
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
			// 3. tell Vite to ignore watching `src-tauri`
			ignored: ['**/src-tauri/**', '**/test-results/**', '**/playwright-report/**', '**/output/**', ...(mode === 'browser-test' ? ['**/tmp/**'] : [])]
		}
	},
	test: {
		include: ['src/tests/**/*.{test,spec}.ts', 'src/lib/alphalist/lib/*.test.ts', 'src/lib/vat-relief/*.test.ts']
	}
}));

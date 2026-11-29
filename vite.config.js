import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { stylexPlugin } from './src/lib/components/ui/stylex.vite';

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => ({
	plugins: [sveltekit(), stylexPlugin({ htmlInjection: false, testing: !!process.env.VITEST })],
	// Keep Playwright from rewriting optimized chunks used by the desktop dev server.
	cacheDir: mode === 'browser-test' ? 'node_modules/.vite-browser-test' : undefined,
	// Scan routes and UI sources together so late imports do not split the Svelte runtime.
	optimizeDeps: {
		entries: [
			'src/routes/**/*.{svelte,ts}',
			'src/lib/components/ui/**/*.{svelte,ts}',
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
		port: 1420,
		strictPort: true,
		host: host || false,
		hmr: host
			? {
					protocol: 'ws',
					host,
					port: 1421
				}
			: undefined,
		watch: {
			// 3. tell Vite to ignore watching `src-tauri`
			ignored: ['**/src-tauri/**']
		}
	},
	test: {
		include: ['src/tests/**/*.{test,spec}.ts']
	}
}));

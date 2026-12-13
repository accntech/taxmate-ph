import { readFileSync } from 'node:fs';
import { acceptanceRecord, termsKey } from './src/lib/terms/acceptance';
import { defineConfig } from '@playwright/test';
import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';

const terms = readFileSync(new URL('./src/lib/terms/terms-and-conditions.md', import.meta.url), 'utf8');
const port = Effect.runSync(Config.Port('TAXMATE_BROWSER_TEST_PORT').pipe(Config.withDefault(1422)));
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
	testDir: './tests/browser',
	// The first editor navigation compiles its Svelte modules on the local Vite server.
	expect: { timeout: 15_000 },
	timeout: 60_000,
	use: {
		baseURL, headless: true,
		storageState: {
			cookies: [],
			origins: [{ origin: baseURL, localStorage: [{ name: termsKey, value: acceptanceRecord(terms) }] }]
		}
	},
	webServer: {
		command: `bun run dev --mode browser-test --port ${port} --host 127.0.0.1`,
		url: baseURL,
		reuseExistingServer: !process.env.CI
	}
});

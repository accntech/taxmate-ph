import { defineConfig } from '@playwright/test';

const port = 4328;

export default defineConfig({
	testDir: './tests',
	use: { baseURL: `http://127.0.0.1:${port}/taxmate-ph/`, javaScriptEnabled: false },
	webServer: {
		env: { GOATCOUNTER_CODE: 'taxmate-test', DOWNLOAD_COUNT: '100' },
		command: `bun run dev --ignore-lock --host 127.0.0.1 --port ${port}`,
		url: `http://127.0.0.1:${port}/taxmate-ph/`,
	},
});

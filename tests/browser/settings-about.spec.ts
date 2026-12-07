import { expect, test } from '@playwright/test';
import packageJson from '../../package.json' with { type: 'json' };

test('shows the build version in browser Settings', async ({ page }) => {
	await page.goto('/settings');
	await expect(page.getByText(`v${packageJson.version}`, { exact: true })).toBeVisible();
});

test('shows the installed app version in Tauri Settings', async ({ page }) => {
	const installedVersion = '99.3.2-beta.1';
	await page.addInitScript((version) => {
		Object.assign(window, {
			isTauri: true,
			__TAURI_INTERNALS__: {
				metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
				transformCallback: () => 1,
				unregisterCallback: () => {},
				invoke: async (command: string) => command === 'plugin:app|version' ? version : null
			}
		});
	}, installedVersion);
	await page.goto('/settings');
	await expect(page.getByText(`v${installedVersion}`, { exact: true })).toBeVisible();
});

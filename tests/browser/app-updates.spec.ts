import { expect, test, type Page } from '@playwright/test';

async function stubUpdates(page: Page, channel: 'desktop' | 'android' | 'current' | null, failFirstCheck = false) {
	await page.addInitScript(({ channel, failFirstCheck }) => {
		const calls: string[] = [];
		let checkAttempts = 0;
		if (channel === 'android') Object.defineProperty(navigator, 'userAgent', { value: 'Android' });
		Object.assign(window, {
			isTauri: true,
			updateCalls: calls,
			__TAURI_INTERNALS__: {
				metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
				transformCallback: () => 1,
				unregisterCallback: () => {},
				invoke: async (command: string, args?: { url?: string; onEvent?: { onmessage: (event: unknown) => void } }) => {
					calls.push(command);
					switch (command) {
						case 'app_update_channel': return channel === 'current' ? 'desktop' : channel;
						case 'desktop_platform': return channel === 'android' ? 'android' : 'macos';
						case 'check_android_update':
							return {
								version: '0.2.0',
								url: 'https://github.com/accntech/taxmate-ph/releases/download/taxmate-ph-v0.2.0/TaxMate-PH-android.apk'
							};
						case 'plugin:opener|open_url': Reflect.set(window, 'openedUpdateUrl', args?.url); break;
						case 'plugin:updater|check':
							checkAttempts += 1;
							if (failFirstCheck && checkAttempts === 1) throw new Error('offline');
							if (channel === 'current') return null;
							return { rid: 1, currentVersion: '0.1.0', version: '0.2.0' };
						case 'plugin:updater|download':
							args?.onEvent?.onmessage({ event: 'Started', data: { contentLength: 100 } });
							args?.onEvent?.onmessage({ event: 'Progress', data: { chunkLength: 100 } });
							return 2;
					}
				}
			}
		});
	}, { channel, failFirstCheck });
	await page.goto('/');
}

function updateCalls(page: Page) {
	return page.evaluate(() => Reflect.get(window, 'updateCalls') as string[]);
}

test('shows the current status and returns focus when the panel is closed', async ({ page }, testInfo) => {
	await stubUpdates(page, 'current');
	const bell = page.getByRole('button', { name: 'Notifications', exact: true });
	await bell.focus();
	await page.keyboard.press('Enter');
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByRole('status')).toHaveText('TaxMate PH is up to date.');
	await expect(panel.getByRole('button', { name: 'Check for updates' })).toBeVisible();
	await panel.screenshot({ path: testInfo.outputPath('notifications-current.png') });
	await page.keyboard.press('Tab');
	const close = panel.getByRole('button', { name: 'Close notifications' });
	await expect(close).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(panel).toBeHidden();
	await expect(bell).toBeFocused();
});

test('downloads a desktop update automatically and restarts only on request', async ({ page }, testInfo) => {
	await stubUpdates(page, 'desktop');
	const bell = page.getByRole('button', { name: 'Notifications, update ready' });
	await expect(bell).toBeVisible({ timeout: 15_000 });
	expect(await updateCalls(page)).toContain('plugin:updater|download');
	expect(await updateCalls(page)).not.toContain('plugin:updater|install');

	await bell.focus();
	await page.keyboard.press('Enter');
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel).toContainText('TaxMate PH 0.2.0');
	await page.screenshot({ path: testInfo.outputPath('desktop-update.png') });
	await page.keyboard.press('Escape');
	await expect(panel).toBeHidden();
	await expect(bell).toBeFocused();

	await bell.click();
	await panel.getByRole('button', { name: 'Restart to update' }).click();
	await expect.poll(() => updateCalls(page)).toContain('plugin:process|restart');
	expect(await updateCalls(page)).toContain('plugin:updater|install');
});

test('retries an offline update check when requested', async ({ page }) => {
	await stubUpdates(page, 'desktop', true);
	await page.getByRole('button', { name: 'Notifications', exact: true }).click();
	await expect(page.getByText('Could not check for updates.')).toBeVisible();
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(page.getByRole('button', { name: 'Restart to update' })).toBeVisible();
});

test('mobile browser keeps the theme and GitHub shortcuts in the header', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto('/');
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const theme = header.getByRole('button', { name: 'System theme', exact: true });
	const github = header.getByRole('link', { name: 'GitHub', exact: true });

	await expect(theme).toBeVisible({ timeout: 3000 });
	await expect(github).toBeVisible();
	await expect(github).toHaveAttribute('href', 'https://github.com/accntech/taxmate-ph');
	await expect(header.getByRole('button', { name: /^Notifications/ })).toHaveCount(0);
	await theme.click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.reload();
	await expect(header.getByRole('button', { name: 'Light theme', exact: true })).toBeVisible();

	await page.setViewportSize({ width: 1100, height: 720 });
	await expect(header).toBeHidden();
	const titlebar = page.getByRole('banner', { name: 'Window title bar' });
	await expect(titlebar.getByRole('button', { name: 'Light theme', exact: true })).toBeVisible();
	await expect(titlebar.getByRole('link', { name: 'GitHub', exact: true })).toBeVisible();
});

test('offers the Android APK download in the narrow notification panel', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await stubUpdates(page, 'android');
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	await expect(header.getByRole('button', { name: 'System theme', exact: true })).toBeVisible({ timeout: 3000 });
	await expect(header.getByRole('link', { name: 'GitHub', exact: true })).toBeVisible();
	await header.getByRole('button', { name: 'Notifications, update available' }).click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel).toContainText('TaxMate PH 0.2.0');
	const bounds = (await panel.boundingBox())!;
	expect(bounds.x).toBeGreaterThanOrEqual(0);
	expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
	await page.screenshot({ path: testInfo.outputPath('android-update.png') });
	await panel.getByRole('button', { name: 'Download APK' }).click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'openedUpdateUrl'))).toBe(
		'https://github.com/accntech/taxmate-ph/releases/download/taxmate-ph-v0.2.0/TaxMate-PH-android.apk'
	);
	const calls = await updateCalls(page);
	expect(calls.filter(call => call === 'app_update_channel')).toHaveLength(1);
	expect(calls.filter(call => call === 'check_android_update')).toHaveLength(1);
	expect(calls).not.toContain('plugin:updater|check');
});

test('keeps update controls out of an unconfigured build', async ({ page }) => {
	await stubUpdates(page, null);
	await expect.poll(() => updateCalls(page)).toContain('app_update_channel');
	await expect(page.getByRole('button', { name: /^Notifications/ })).toHaveCount(0);
	expect(await updateCalls(page)).not.toContain('plugin:updater|check');
});

import { expect, test, type Page } from '@playwright/test';

async function stubUpdates(page: Page, channel: 'desktop' | 'android' | 'current' | null, failFirstCheck = false, time = '2027-01-07T02:00:00Z', desktopPlatform = 'macos') {
	await page.clock.setFixedTime(new Date(time));
	await page.addInitScript(({ channel, failFirstCheck, desktopPlatform }) => {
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
						case 'desktop_platform': return channel === 'android' ? 'android' : desktopPlatform;
						case 'window_chrome_sync':
							if (desktopPlatform === 'windows') return { extended: true, height: 35, leftInset: 0, rightInset: 138 };
							break;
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
	}, { channel, failFirstCheck, desktopPlatform });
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

test('mobile browser keeps the theme, GitHub, and Ko-fi shortcuts in the header', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2027-01-07T02:00:00Z'));
	await page.setViewportSize({ width: 320, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto('/');
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const theme = header.getByRole('button', { name: 'System theme', exact: true });
	const github = header.getByRole('link', { name: 'Star us on GitHub', exact: true });

	await expect(theme).toBeVisible({ timeout: 3000 });
	await expect(github).toBeVisible();
	await expect(github).toHaveAttribute('href', 'https://github.com/accntech/taxmate-ph');
	const sponsor = header.getByRole('link', { name: 'Sponsor on Ko-fi', exact: true });
	await expect(sponsor).toBeInViewport({ ratio: 1 });
	await expect(sponsor).toHaveAttribute('href', 'https://ko-fi.com/accountech');
	await expect(sponsor).toHaveAttribute('target', '_blank');
	await sponsor.hover();
	const sponsorTooltip = page.getByRole('tooltip', { name: 'Sponsor on Ko-fi', exact: true });
	await expect(sponsorTooltip.locator('svg.solar-heart-bold[aria-hidden="true"] path[fill="currentColor"]')).toBeVisible();
	await expect(sponsorTooltip).toBeInViewport({ ratio: 1 });
	await expect(header.getByRole('button', { name: 'Notifications', exact: true })).toBeInViewport({ ratio: 1 });
	await theme.click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.reload();
	await expect(header.getByRole('button', { name: 'Light theme', exact: true })).toBeVisible();

	await page.setViewportSize({ width: 1100, height: 720 });
	await expect(header).toBeHidden();
	const titlebar = page.getByRole('banner', { name: 'Window title bar' });
	await expect(titlebar.getByRole('button', { name: 'Light theme', exact: true })).toBeVisible();
	await expect(titlebar.getByRole('link', { name: 'Star us on GitHub', exact: true })).toBeVisible();
	await expect(titlebar.getByRole('link', { name: 'Sponsor on Ko-fi', exact: true })).toBeInViewport({ ratio: 1 });
});

test('opens the bug report dialog from mobile and desktop navigation', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await page.goto('/');
	const mobileNav = page.getByRole('banner', { name: 'Mobile navigation' });
	await expect(mobileNav).toBeVisible();
	const mobileButton = mobileNav.getByRole('button', { name: 'Report a bug', exact: true });
	await expect(mobileButton).toBeInViewport({ ratio: 1 });
	await mobileButton.click();
	const dialog = page.getByRole('dialog', { name: 'Report a bug', exact: true });
	await expect(dialog).toBeInViewport({ ratio: 1 });
	const github = dialog.getByRole('link', { name: 'Report on GitHub', exact: true });
	const email = dialog.getByRole('link', { name: 'Email support', exact: true });
	await expect(github).toHaveAttribute('href', 'https://github.com/accntech/taxmate-ph/issues/new');
	await expect(github).toHaveAttribute('target', '_blank');
	await expect(email).toHaveAttribute('href', 'mailto:accntech.dev@gmail.com');
	await expect(email).toHaveAttribute('target', '_blank');
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(mobileButton).toBeFocused();

	await page.setViewportSize({ width: 1100, height: 720 });
	const titlebar = page.getByRole('banner', { name: 'Window title bar' });
	const desktopButton = titlebar.getByRole('button', { name: 'Report a bug', exact: true });
	await expect(desktopButton).toBeInViewport({ ratio: 1 });
	await desktopButton.press('Enter');
	await expect(dialog).toBeVisible();
});

test('keeps the bug report and notifications clear of the Windows caption controls', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await stubUpdates(page, 'current', false, undefined, 'windows');
	const bar = page.getByRole('banner', { name: 'Window title bar' });
	const report = bar.getByRole('button', { name: 'Report a bug', exact: true });
	const notifications = bar.getByRole('button', { name: 'Notifications', exact: true });
	const minimize = bar.getByRole('button', { name: 'Minimize window', exact: true });
	await expect(minimize).toBeVisible();
	await expect(notifications).toBeVisible();
	await expect.poll(async () => {
		const bellBounds = (await notifications.boundingBox())!;
		return bellBounds.x + bellBounds.width - (await minimize.boundingBox())!.x;
	}).toBeLessThanOrEqual(0);
	await report.click();
	await expect(page.getByRole('dialog', { name: 'Report a bug', exact: true })).toBeVisible();
});

test('offers the Android APK download in the narrow notification panel', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await stubUpdates(page, 'android');
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	await expect(header.getByRole('button', { name: 'System theme', exact: true })).toBeVisible({ timeout: 3000 });
	await expect(header.getByRole('link', { name: 'Star us on GitHub', exact: true })).toBeVisible();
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
	await page.getByRole('button', { name: 'Notifications', exact: true }).click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByText('BIR deadline data is unavailable for the next five days.')).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Check for updates' })).toHaveCount(0);
	expect(await updateCalls(page)).not.toContain('plugin:updater|check');
});

test('keeps due dates in the same panel as an available update', async ({ page }, testInfo) => {
	await stubUpdates(page, 'desktop', false, '2026-12-10T02:00:00Z');
	const bell = page.getByRole('button', { name: /^Notifications.*update ready.*BIR deadline/ });
	await bell.click({ timeout: 5000 });
	const panel = page.getByRole('region', { name: 'Notifications' });
	const deadlines = panel.getByRole('region', { name: 'BIR deadlines' });

	await expect(panel.getByRole('button', { name: 'Restart to update' })).toBeVisible();
	await expect(deadlines.getByRole('link', { name: /December 10.*Due today/ })).toContainText('10 deadlines');
	await expect(deadlines.getByRole('link', { name: /December 11.*Due tomorrow/ })).toBeVisible();
	const fifthDay = deadlines.getByRole('link', { name: /December 15.*Due in 5 days/ });
	await expect(fifthDay).toBeVisible();
	await expect(deadlines.getByRole('link', { name: /December 8|December 16/ })).toHaveCount(0);
	await panel.screenshot({ path: testInfo.outputPath('desktop-deadline-notifications.png') });

	await page.keyboard.press('Escape');
	await expect(bell).toBeFocused();
	await page.getByRole('searchbox', { name: 'Search deadlines' }).fill('no matches');
	await bell.click();
	await fifthDay.click();
	await expect(panel).toBeHidden();
	await expect(page.getByRole('heading', { name: 'Tuesday, December 15' })).toBeVisible();
	await expect(page.getByRole('searchbox', { name: 'Search deadlines' })).toHaveValue('');
	await expect(page).toHaveURL(/date=2026-12-15#tax-calendar-heading$/);
	await expect(bell).toBeVisible();
	const heading = page.getByRole('heading', { name: 'BIR Tax Calendar', exact: true });
	await expect(heading).toBeFocused();
	await expect(heading).toHaveCSS('box-shadow', 'none');

	await page.keyboard.press('Tab');
	const sourceLink = page.getByRole('link', { name: 'Official BIR reminders' });
	await expect(sourceLink).toBeFocused();
	await expect(sourceLink).toHaveCSS('outline-style', 'solid');
});

test('mobile browser refreshes reminders at midnight in Manila without an update channel', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	const time = new Date('2026-12-10T15:59:00Z');
	await page.clock.install({ time });
	await page.clock.pauseAt(time);
	await page.goto('/settings');
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const bell = header.getByRole('button', { name: /^Notifications.*BIR deadline/ });
	await bell.click({ timeout: 5000 });
	const panel = page.getByRole('region', { name: 'Notifications' });
	const deadlines = panel.getByRole('region', { name: 'BIR deadlines' });

	await expect(deadlines.getByRole('link', { name: /December 10.*Due today/ })).toBeVisible();
	await expect(deadlines.getByRole('link', { name: /December 16/ })).toHaveCount(0);
	await page.clock.runFor(60_000);
	await expect(deadlines.getByRole('link', { name: /December 10/ })).toHaveCount(0);
	await expect(deadlines.getByRole('link', { name: /December 11.*Due today/ })).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Check for updates' })).toHaveCount(0);
	const bounds = (await panel.boundingBox())!;
	expect(bounds.x).toBeGreaterThanOrEqual(0);
	expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
	await panel.screenshot({ path: testInfo.outputPath('mobile-deadline-notifications.png') });
	await page.clock.resume();
	await deadlines.getByRole('link', { name: /December 16.*Due in 5 days/ }).click();
	await expect(page.getByRole('heading', { name: 'Wednesday, December 16' })).toBeVisible();
});

test('reminders disclose incomplete coverage starting five days before the calendar ends', async ({ page }) => {
	const time = new Date('2026-12-26T15:59:00Z');
	await page.clock.install({ time });
	await page.clock.pauseAt(time);
	await page.goto('/');
	await page.getByRole('button', { name: /^Notifications.*BIR deadline/ }).click();
	const deadlines = page.getByRole('region', { name: 'BIR deadlines' });
	const notice = deadlines.getByText('The bundled BIR calendar covers only part of the next five days.');

	await expect(deadlines.getByRole('link', { name: /December 31.*Due in 5 days/ })).toBeVisible();
	await expect(notice).toBeHidden();
	await page.clock.runFor(60_000);
	await expect(deadlines.getByRole('link', { name: /December 31.*Due in 4 days/ })).toBeVisible();
	await expect(notice).toBeVisible();
});

test('an open calendar and notification panel update when Manila enters an uncovered year', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	const time = new Date('2026-12-31T15:59:00Z');
	await page.clock.install({ time });
	await page.clock.pauseAt(time);
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const bell = header.getByRole('button', { name: /^Notifications/ });
	await bell.click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	const deadlines = panel.getByRole('region', { name: 'BIR deadlines' });

	await expect(deadlines.getByRole('link', { name: /December 31.*Due today/ })).toBeVisible();
	await expect(calendar.getByRole('button', { name: /December 31, 2026/ })).toHaveAttribute('aria-current', 'date');
	await page.clock.runFor(60_000);
	await expect(deadlines.getByText('BIR deadline data is unavailable for the next five days.')).toBeVisible();
	await expect(deadlines.getByRole('link', { name: 'Official BIR reminders' })).toHaveAttribute('href', 'https://www.bir.gov.ph/Tax-Reminder');
	await expect(deadlines.getByRole('link', { name: /December 31/ })).toHaveCount(0);
	await expect(calendar.getByText('2027 deadlines are unavailable in this version of TaxMate PH.')).toBeVisible();
	await expect(calendar.locator('[aria-current="date"]')).toHaveCount(0);
	await panel.getByRole('button', { name: 'Close notifications' }).click();
	await expect(bell).toBeFocused();
	await bell.click();
	await expect(panel).toBeVisible();
});

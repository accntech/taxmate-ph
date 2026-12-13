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
						case 'list_active_filing_checklists': return Reflect.get(window, 'testChecklists') ?? [];
						case 'app_update_channel': return channel === 'current' ? 'desktop' : channel;
						case 'desktop_platform': return channel === 'android' ? 'android' : desktopPlatform;
						case 'window_chrome_sync':
							if (desktopPlatform === 'windows') return { extended: true, height: 35, leftInset: 0, rightInset: 138 };
							break;
						case 'check_android_update':
							checkAttempts += 1;
							if (failFirstCheck && checkAttempts === 1) throw new Error('offline');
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

test('mobile browser keeps the theme, GitHub, and sponsor shortcuts in the header', async ({ page }) => {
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
	const sponsor = header.getByRole('link', { name: 'Support the project', exact: true });
	await expect(sponsor).toBeInViewport({ ratio: 1 });
	await expect(sponsor).toHaveAttribute('href', 'https://accntech.github.io/taxmate-ph/sponsor/');
	await expect(sponsor).toHaveAttribute('target', '_blank');
	const filledHeart = 'svg.solar-heart-bold[aria-hidden="true"] path[fill="currentColor"]';
	await expect(sponsor.locator(filledHeart)).toBeVisible();
	await sponsor.hover();
	const sponsorTooltip = page.getByRole('tooltip', { name: 'Support the project', exact: true });
	await expect(sponsorTooltip.locator(filledHeart)).toBeVisible();
	const tooltipFill = await sponsorTooltip.locator(filledHeart).evaluate(path => getComputedStyle(path).fill);
	await expect(sponsor.locator(filledHeart)).toHaveCSS('fill', tooltipFill);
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
	await expect(titlebar.getByRole('link', { name: 'Support the project', exact: true })).toBeInViewport({ ratio: 1 });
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

test('Android retries a failed check once on reconnect and keeps an available update', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await stubUpdates(page, 'android', true);
	await page.getByRole('button', { name: 'Notifications', exact: true }).click();
	await expect(page.getByText('Could not check for updates.')).toBeVisible();
	await page.evaluate(() => {
		window.dispatchEvent(new Event('online'));
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await expect(page.getByRole('button', { name: 'Download APK' })).toBeVisible();
	await page.evaluate(() => window.dispatchEvent(new Event('online')));
	expect((await updateCalls(page)).filter(call => call === 'check_android_update')).toHaveLength(2);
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
	await expect(panel.getByText('No taxpayer filings are overdue or due in the next 5 days.')).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Check for updates' })).toHaveCount(0);
	expect(await updateCalls(page)).not.toContain('plugin:updater|check');
});

test('shows active checklist deadlines in the same panel as an available update', async ({ page }, testInfo) => {
	await page.addInitScript(() => {
		Reflect.set(window, 'testChecklists', [{
			id: 'legacy-id', taxpayerName: 'Example Services',
			document: JSON.stringify({ version: 1, years: { 2026: [
				{ code: '1601EQ', months: { 12: { deadline: '2026-12-10', submitted: '' } } },
				{ code: 'SAWT', months: { 12: { deadline: '2026-12-09', submitted: '' } } }
			] } })
		}]);
	});
	await stubUpdates(page, 'desktop', false, '2026-12-10T02:00:00Z');
	const bell = page.getByRole('button', { name: 'Notifications, update ready, 2 filing deadlines, 1 overdue' });
	await bell.click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByRole('button', { name: 'Restart to update' })).toBeVisible();
	await expect(panel.getByRole('link')).toHaveCount(2);
	await expect(panel.getByRole('link').first()).toHaveAccessibleName(/Example Services.*SAWT.*Dec 9, 2026.*Overdue/);
	await expect(panel.getByRole('link').last()).toHaveAccessibleName(/Example Services.*1601EQ.*Due today/);
	await panel.screenshot({ path: testInfo.outputPath('desktop-deadline-notifications.png') });
	await page.keyboard.press('Escape');
	await expect(bell).toBeFocused();
});

test('mobile reminders move outstanding filings to overdue at Manila midnight', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	const time = new Date('2026-12-10T15:59:00Z');
	await page.clock.install({ time });
	await page.clock.pauseAt(time);
	await page.addInitScript(() => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([
			{ id: 'sample', taxpayerName: 'Example Services and Business Solutions' }
		]));
		localStorage.setItem('taxmate.filing-checklist.v1.sample', JSON.stringify({ version: 1, years: { 2026: [
			{ code: '1601EQ', months: { 12: { deadline: '2026-12-10', submitted: '' } } },
			{ code: 'SAWT', months: { 12: { deadline: '2026-12-11', submitted: '' } } },
			{ code: 'Summary List of Purchases', months: { 12: { deadline: '2026-12-16', submitted: '' } } }
		] } }));
	});
	await page.goto('/settings');
	const bell = page.getByRole('button', { name: /^Notifications/ });
	await bell.click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByRole('link', { name: /1601EQ.*Due today/ })).toBeVisible();
	await expect(panel.getByRole('link', { name: /SAWT.*Due tomorrow/ })).toBeVisible();
	await expect(panel.getByRole('link')).toHaveCount(2);
	await page.clock.runFor(60_000);
	await expect(panel.getByRole('link', { name: /1601EQ.*Overdue/ })).toBeVisible();
	await expect(panel.getByRole('link', { name: /SAWT.*Due today/ })).toBeVisible();
	await expect(panel.getByRole('link', { name: /Summary List of Purchases.*Due in 5 days/ })).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Check for updates' })).toHaveCount(0);
	const bounds = (await panel.boundingBox())!;
	expect(bounds.x).toBeGreaterThanOrEqual(0);
	expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
	expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
	await panel.screenshot({ path: testInfo.outputPath('mobile-deadline-notifications.png') });
});

test('calendar coverage never creates notifications, even across New Year', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 720 });
	await page.emulateMedia({ colorScheme: 'dark' });
	const time = new Date('2026-12-31T15:59:00Z');
	await page.clock.install({ time });
	await page.clock.pauseAt(time);
	await page.route('**/tax-calendar-data/calendar-*.json', route => route.request().url().endsWith('2026.json')
		? route.fulfill({ json: { year: 2026, holidays: [], days: [{ date: '2026-12-31', deadlines: [
			{ action: 'SUBMISSION', formNumbers: [], description: 'Test deadline' }
		] }] } }) : route.fulfill({ status: 404 }));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const bell = header.getByRole('button', { name: /^Notifications/ });
	await bell.click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByText(/No taxpayer filings/)).toBeVisible();
	await expect(bell.locator('.notification-dot')).toHaveCount(0);
	await expect(calendar.getByRole('button', { name: /December 31, 2026/ })).toHaveAttribute('aria-current', 'date');
	await page.clock.runFor(60_000);
	await expect(panel.getByText(/No taxpayer filings/)).toBeVisible();
	await expect(panel.getByRole('link')).toHaveCount(0);
	await expect(calendar.getByText(/2027 calendar has not been published/)).toBeVisible();
	await expect(calendar.locator('[aria-current="date"]')).toHaveCount(0);
	await panel.getByRole('button', { name: 'Close notifications' }).click();
	await expect(bell).toBeFocused();
	await bell.click();
	await expect(panel).toBeVisible();
});

import { expect, test } from '@playwright/test';

const downloadCanonicalUrl = 'https://accntech.github.io/taxmate-ph/download/';

test('navigates from the landing page to the dedicated download page without JavaScript', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await page.goto('./');

	await page.getByRole('main').getByRole('link', { name: 'Download TaxMate' }).click();
	await expect(page).toHaveURL(/\/taxmate-ph\/download\/$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Download TaxMate PH' })).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Download' }))
		.toHaveAttribute('aria-current', 'page');

	for (const platform of ['Windows', 'macOS', 'Linux', 'Android']) {
		await expect(page.getByRole('article', { name: platform })).toBeVisible();
	}

	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', downloadCanonicalUrl);
	await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test.describe('device-aware download highlighting', () => {
	test.use({ javaScriptEnabled: true });

	test('detects Windows and enables the Windows installer as the primary download', async ({ browser }) => {
		const context = await browser.newContext({
			javaScriptEnabled: true,
			userAgent:
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
		});
		const page = await context.newPage();
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'platform', { value: 'Win32' });
			Object.defineProperty(navigator, 'userAgentData', { value: undefined });
		});

		await page.goto('./download/');
		await expect(page.locator('[data-device-status-text]')).toHaveText('Current device: Windows');

		const primary = page.locator('[data-primary-download]');
		await expect(primary).toContainText('Download for Windows');
		await expect(primary).toHaveAttribute('href', /\/taxmate-ph-v(\d+\.\d+\.\d+)\/TaxMate-PH-\1-windows-x64-setup\.exe$/);

		const windowsCard = page.locator('[data-platform-card="windows"]');
		await expect(windowsCard).toHaveAttribute('data-current-device', 'true');
		await expect(windowsCard.locator('[data-current-badge]')).toBeVisible();
		await expect(page.locator('[data-platform-card="macos"]')).toHaveAttribute('data-current-device', 'false');
		await expect(page.locator('[data-platform-card="macos"] [data-current-badge]')).toBeHidden();

		await context.close();
	});

	test('detects macOS Apple Silicon and Intel via User-Agent Client Hints', async ({ browser }) => {
		for (const variant of [
			{
				arch: 'arm',
				expectedStatus: 'Current device: macOS (Apple Silicon)',
				expectedLabel: 'Download for macOS (Apple Silicon)',
				expectedHref: /\/taxmate-ph-v(\d+\.\d+\.\d+)\/TaxMate-PH-\1-macos-arm64\.dmg$/,
				expectedAlternate: /Intel Mac/,
			},
			{
				arch: 'x86',
				expectedStatus: 'Current device: macOS (Intel)',
				expectedLabel: 'Download for macOS (Intel)',
				expectedHref: /\/taxmate-ph-v(\d+\.\d+\.\d+)\/TaxMate-PH-\1-macos-intel\.dmg$/,
				expectedAlternate: /Apple Silicon/,
			},
		]) {
			const context = await browser.newContext({
				javaScriptEnabled: true,
				userAgent:
					'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
			});
			const page = await context.newPage();
			await page.addInitScript((arch) => {
				Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
				Object.defineProperty(navigator, 'userAgentData', {
					value: {
						platform: 'macOS',
						getHighEntropyValues: async () => ({ platform: 'macOS', architecture: arch }),
					},
				});
			}, variant.arch);

			await page.goto('./download/');
			await expect(page.locator('[data-device-status-text]')).toHaveText(variant.expectedStatus);
			const primary = page.locator('[data-primary-download]');
			await expect(primary).toContainText(variant.expectedLabel);
			await expect(primary).toHaveAttribute('href', variant.expectedHref);
			await expect(page.locator('[data-device-alternates]')).toBeVisible();
			await expect(page.locator('[data-device-alternates]')).toContainText(variant.expectedAlternate);
			await expect(page.locator('[data-platform-card="macos"]')).toHaveAttribute('data-current-device', 'true');

			await context.close();
		}
	});

	test('detects Linux and Android devices and highlights their installers', async ({ browser }) => {
		const linuxContext = await browser.newContext({
			javaScriptEnabled: true,
			userAgent:
				'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
		});
		const linuxPage = await linuxContext.newPage();
		await linuxPage.addInitScript(() => {
			Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64' });
			Object.defineProperty(navigator, 'userAgentData', { value: undefined });
		});
		await linuxPage.goto('./download/');
		await expect(linuxPage.locator('[data-device-status-text]')).toHaveText('Current device: Linux');
		await expect(linuxPage.locator('[data-primary-download]')).toHaveAttribute(
			'href',
			/\/taxmate-ph-v(\d+\.\d+\.\d+)\/TaxMate-PH-\1-linux-x64\.AppImage$/,
		);
		await expect(linuxPage.locator('[data-device-alternates]')).toContainText('.deb');
		await expect(linuxPage.locator('[data-device-alternates]')).toContainText('.rpm');
		await expect(linuxPage.locator('[data-platform-card="linux"]')).toHaveAttribute('data-current-device', 'true');
		await linuxContext.close();

		const androidContext = await browser.newContext({
			javaScriptEnabled: true,
			userAgent:
				'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36',
		});
		const androidPage = await androidContext.newPage();
		await androidPage.addInitScript(() => {
			Object.defineProperty(navigator, 'platform', { value: 'Linux armv8l' });
			Object.defineProperty(navigator, 'userAgentData', { value: undefined });
		});
		await androidPage.goto('./download/');
		await expect(androidPage.locator('[data-device-status-text]')).toHaveText('Current device: Android');
		await expect(androidPage.locator('[data-primary-download]')).toHaveAttribute('href', /TaxMate-PH-android\.apk$/);
		await expect(androidPage.locator('[data-platform-card="android"]')).toHaveAttribute('data-current-device', 'true');
		await androidContext.close();
	});

	test('detects iOS and explains available platforms while keeping all installers accessible', async ({ browser }) => {
		const context = await browser.newContext({
			javaScriptEnabled: true,
			userAgent:
				'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',
		});
		const page = await context.newPage();
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'platform', { value: 'iPhone' });
			Object.defineProperty(navigator, 'userAgentData', { value: undefined });
		});

		await page.goto('./download/');
		await expect(page.locator('[data-device-status-text]')).toHaveText('Current device: iOS');
		await expect(page.locator('[data-device-message]')).toBeVisible();
		await expect(page.locator('[data-device-message]')).toContainText('isn’t available for iOS yet');
		await expect(page.locator('[data-primary-download]')).toHaveAttribute('href', '#platforms');
		await context.close();
	});

	test('switches and persists site appearance on the download page', async ({ page }) => {
		await page.goto('./download/');
		await page.getByRole('button', { name: 'Appearance', exact: true }).click();
		await page.getByRole('radio', { name: 'Catppuccin', exact: true }).check();
		await page.getByRole('radio', { name: 'Dark', exact: true }).check();

		const root = page.locator('html');
		await expect(root).toHaveAttribute('data-site-palette', 'catppuccin');
		await expect(root).toHaveAttribute('data-site-theme', 'dark');
		await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#11111b');

		await page.reload();
		await expect(root).toHaveAttribute('data-site-palette', 'catppuccin');
		await expect(root).toHaveAttribute('data-site-theme', 'dark');
	});
});

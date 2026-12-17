import { expect, test, type Page, type Request } from '@playwright/test';

test.use({
	javaScriptEnabled: true,
	userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
});

async function openDownloads(page: Page, signals: Record<string, unknown> = {}) {
	const events: Request[] = [];
	const downloads: string[] = [];
	await page.addInitScript((overrides) => {
		for (const [key, value] of Object.entries(overrides)) {
			Object.defineProperty(navigator, key, { value });
		}
	}, { webdriver: false, platform: 'Linux x86_64', userAgentData: null, ...signals });
	await page.route('https://*.goatcounter.com/**', (route) => {
		events.push(route.request());
		return route.abort();
	});
	await page.route('https://github.com/**', (route) => {
		downloads.push(route.request().url());
		return route.fulfill({ status: 204 });
	});
	await page.goto('./download/?private=ignore-me#fragment');
	await expect(page.locator('[data-device-status-text]')).toHaveText('Current device: Linux');
	return { events, downloads };
}

test('counts only installer clicks and preserves direct links even if analytics fails', async ({ page, context }) => {
	await context.addCookies([{ name: 'ignore', value: 'secret', url: 'https://taxmate-test.goatcounter.com' }]);
	const { events, downloads } = await openDownloads(page);
	expect(events).toHaveLength(0);
	const primary = page.locator('[data-primary-download]');
	const url = await primary.getAttribute('href');
	const version = url!.match(/taxmate-ph-v([\d.]+)\//)![1];
	await primary.locator('[data-primary-download-label]').click();
	await expect.poll(() => downloads).toContain(url);
	await expect.poll(() => events.length).toBe(2);
	await page.locator('[data-device-alternates] a').first().press('Enter');
	await page.locator('[data-artifact-link="android-apk"] .artifact-label').click();
	await expect.poll(() => events.length).toBe(6);
	const names = [];
	for (const event of events) {
		const target = new URL(event.url());
		expect(target.origin + target.pathname).toBe('https://taxmate-test.goatcounter.com/count');
		expect([...target.searchParams.keys()].sort()).toEqual(['e', 'p']);
		expect(target.searchParams.get('e')).toBe('1');
		names.push(target.searchParams.get('p'));
		const headers = await event.allHeaders();
		expect(headers.referer).toBeUndefined();
		expect(headers.cookie).toBeUndefined();
	}
	expect(names.sort()).toEqual([
		'download', 'download', 'download',
		`download-android-v${version}`, `download-linux-v${version}`, `download-linux-v${version}`,
	]);
	await expect(page.getByRole('link', { name: 'GoatCounter' })).toBeVisible();
});

test('ignores synthetic activation, signatures, certificates and release links', async ({ page }) => {
	const { events, downloads } = await openDownloads(page);
	await page.locator('[data-primary-download]').evaluate((link: HTMLAnchorElement) => link.click());
	await page.locator('[data-artifact-sig]').first().click();
	await page.locator('[data-platform-verification]').first().click();
	await page.locator('[data-release-notes-link]').click();
	await expect.poll(() => downloads.length).toBe(4);
	expect(events).toHaveLength(0);
});

for (const signals of [
	{ webdriver: true },
	{ userAgent: 'Googlebot/2.1' },
	{ doNotTrack: '1' },
	{ globalPrivacyControl: true },
]) {
	test(`skips analytics for ${JSON.stringify(signals)}`, async ({ page }) => {
		const { events, downloads } = await openDownloads(page, signals);
		await page.locator('[data-primary-download]').click();
		await expect.poll(() => downloads.length).toBe(1);
		expect(events).toHaveLength(0);
	});
}

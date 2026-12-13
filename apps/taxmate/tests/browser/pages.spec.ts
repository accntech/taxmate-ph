import { expect, test } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId } from './fixtures';

const taxpayerPath = `/ebirforms/taxpayers/${taxpayerId}`;
const pages = [
	{ path: '/', heading: 'Tax workspaces', dark: true },
	{ path: '/settings', heading: 'Settings', dark: true },
	{ path: '/alphalist', heading: 'Alphalist' },
	{ path: '/vat-relief', heading: 'VAT Relief' },
	{ path: '/tin-library', heading: 'TIN Library' },
	{ path: '/ebirforms/taxpayers', heading: 'Tax Returns', name: 'Taxpayer directory', dark: true },
	{ path: '/ebirforms/taxpayers/new', heading: 'New taxpayer' },
	{ path: taxpayerPath, heading: 'Example Services Corporation' },
	{ path: `${taxpayerPath}/edit`, heading: 'Edit taxpayer' },
	{ path: `${taxpayerPath}/forms`, heading: 'Tax Returns' },
	{ path: formPath, region: 'BIR Form 1601EQ workspace', dark: true }
];

test('Settings header and cards share a centered column up to 56rem', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1920, height: 960 });
	await page.goto('/settings');
	const content = page.locator('#main-content > section');
	const header = content.getByRole('heading', { name: 'Settings', exact: true }).locator('xpath=ancestor::header');
	const cards = content.locator(':scope > section');
	await expect(cards.first()).toBeVisible({ timeout: 15_000 });
	const rem = await page.locator('html').evaluate(element => parseFloat(getComputedStyle(element).fontSize));
	const desktopContent = (await content.boundingBox())!;
	const desktopHeader = (await header.boundingBox())!;
	expect(desktopHeader.width).toBe(56 * rem);
	expect(desktopHeader.x + desktopHeader.width / 2).toBeCloseTo(desktopContent.x + desktopContent.width / 2, 0);
	for (const card of await cards.all()) {
		const bounds = (await card.boundingBox())!;
		expect(bounds.width).toBe(56 * rem);
		expect(bounds.x).toBeCloseTo(desktopHeader.x, 0);
	}
	await page.screenshot({ path: testInfo.outputPath('settings-1920.png'), animations: 'disabled' });

	await page.setViewportSize({ width: 390, height: 960 });
	const narrowHeader = (await header.boundingBox())!;
	for (const card of await cards.all()) {
		const bounds = (await card.boundingBox())!;
		expect(bounds.width).toBeCloseTo(narrowHeader.width, 0);
		expect(bounds.x).toBeCloseTo(narrowHeader.x, 0);
	}
	await page.screenshot({ path: testInfo.outputPath('settings-390.png'), animations: 'disabled' });
});

for (const route of pages) {
	for (const theme of route.dark ? ['light', 'dark'] : ['light']) {
		for (const width of theme === 'light' ? [1920, 1440, 390] : [1440, 390]) {
			test(`${route.name ?? route.heading ?? route.region} at ${width}px in ${theme} renders without errors or overflow`, async ({ page }) => {
				const errors: string[] = [];
				page.on('pageerror', error => errors.push(error.message));
				await page.setViewportSize({ width, height: 960 });
				await seedWorkspace(page, theme);
				const response = await page.goto(route.path);
				expect(response?.ok()).toBe(true);
				const content = route.region
					? page.getByRole('region', { name: route.region, exact: true })
					: page.getByRole('heading', { name: route.heading, level: 1, exact: true });
				await expect(content).toBeVisible({ timeout: 15_000 });
				if (width === 1920) {
					const rem = await page.locator('html').evaluate(element => parseFloat(getComputedStyle(element).fontSize));
					const pageSection = page.locator('#main-content > section').filter({ has: content });
					await expect(pageSection).toHaveCSS('width', `${80 * rem}px`);
				}
				expect(errors).toEqual([]);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
			});
		}
	}
}

test('the design system is not an application route', async ({ page }) => {
	const response = await page.goto('/design-system');
	expect(response?.status()).toBe(404);
});

test('profile form uses TIN, multiline address, email and telephone controls with leading-zero codes', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);
	await expect(page.getByRole('textbox', { name: 'TIN and branch code', exact: true })).toHaveValue('001-234-563-0008');
	await expect(page.getByRole('textbox', { name: 'RDO code', exact: true })).toHaveValue('040');
	await expect(page.getByRole('textbox', { name: 'ZIP code', exact: true })).toHaveValue('0123');
	await expect(page.getByRole('textbox', { name: 'Address line 1', exact: true })).toHaveJSProperty('tagName', 'TEXTAREA');
	await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toHaveAttribute('type', 'email');
	await expect(page.getByRole('textbox', { name: 'Contact number', exact: true })).toHaveAttribute('type', 'tel');
});

test('new taxpayer validation focuses the first invalid field and keeps four branch digits', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto('/ebirforms/taxpayers/new');
	await page.getByRole('button', { name: 'Save profile', exact: true }).click();
	await expect(page.getByRole('textbox', { name: 'Taxpayer name', exact: true })).toBeFocused();
	await expect(page.getByRole('textbox', { name: 'TIN and branch code', exact: true })).toHaveAttribute('aria-invalid', 'true');
	await page.getByRole('textbox', { name: 'TIN and branch code', exact: true }).fill('0012345630008');
	await page.getByRole('textbox', { name: 'RDO code', exact: true }).focus();
	await expect(page.getByRole('textbox', { name: 'TIN and branch code', exact: true })).toHaveValue('001-234-563-0008');
});

test('taxpayer list keeps its empty state usable', async ({ page }) => {
	await seedWorkspace(page, 'light', 'empty');
	await page.goto('/ebirforms/taxpayers');
	await expect(page.getByText('No saved taxpayers yet. Choose New taxpayer to begin.', { exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'New taxpayer', exact: true })).toBeVisible();
});

test('keyboard retry recovers from an initial taxpayer load failure', async ({ page }) => {
	await seedWorkspace(page, 'dark', 'error-once');
	await page.goto('/ebirforms/taxpayers');
	const retry = page.getByRole('button', { name: 'Retry', exact: true });
	await expect(retry).toBeVisible();
	await retry.focus();
	await expect(retry).toBeFocused();
	await retry.press('Enter');
	await expect(page.getByRole('row', { name: /Example Services Corporation/ })).toBeVisible();
	await expect(retry).toBeHidden();
});

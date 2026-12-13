import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const taxpayersPath = '/ebirforms/taxpayers';
const returnsPath = `${taxpayersPath}/${taxpayerId}/forms`;

async function holdProfileRead(page: Page) {
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const readGate = Promise.withResolvers<void>();
		native.invoke = async (command: string, ...args: unknown[]) => {
			if (command === 'list_taxpayer_profiles') {
				Reflect.set(window, 'releaseProfileRead', readGate.resolve);
				await readGate.promise;
			}
			return invoke(command, ...args);
		};
	});
}

async function releaseProfileRead(page: Page) {
	await page.evaluate(() => Reflect.get(window, 'releaseProfileRead')?.());
}

for (const { width, theme } of [{ width: 1440, theme: 'light' }, { width: 390, theme: 'dark' }]) {
	test(`keeps taxpayers visible while Tax Returns loads at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 840 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { uiAgent: true });
		await page.goto(taxpayersPath);
		const taxpayer = page.getByRole('link', { name: 'Example Services Corporation', exact: true });
		await expect(taxpayer).toBeVisible({ timeout: 15_000 });
		await holdProfileRead(page);

		try {
			await taxpayer.press('Enter');
			await page.waitForFunction(() => typeof Reflect.get(window, 'releaseProfileRead') === 'function');
			expect(new URL(page.url()).pathname).toBe(taxpayersPath);
			await expect(taxpayer).toBeVisible();
		} finally {
			await releaseProfileRead(page);
		}

		await expect(page).toHaveURL(returnsPath);
		await expect(page.getByRole('heading', { name: 'Tax Returns', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Create return', exact: true })).toBeEnabled();
	});

	test(`keeps Tax Returns visible while taxpayers load at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 840 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { uiAgent: true });
		await page.goto(returnsPath);
		const create = page.getByRole('button', { name: 'Create return', exact: true });
		await expect(create).toBeEnabled({ timeout: 15_000 });
		await holdProfileRead(page);

		const backToTaxpayers = width === 390
			? page.getByRole('navigation', { name: 'Workspaces', exact: true }).getByRole('link', { name: 'Returns', exact: true })
			: page.getByRole('link', { name: /Back to taxpayers/ });
		try {
			await backToTaxpayers.press('Enter');
			await page.waitForFunction(() => typeof Reflect.get(window, 'releaseProfileRead') === 'function');
			expect(new URL(page.url()).pathname).toBe(returnsPath);
			await expect(create).toBeEnabled();
		} finally {
			await releaseProfileRead(page);
		}

		await expect(page).toHaveURL(taxpayersPath);
		await expect(page.getByRole('link', { name: 'Example Services Corporation', exact: true })).toBeVisible();
	});
}

test('saving a taxpayer uses the fresh directory after hovering its back link', async ({ page }) => {
	// Keep both controls in view so keyboard submission cannot scroll the pointer away from Back.
	await page.setViewportSize({ width: 1440, height: 1600 });
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { persistProfile: true });
	await page.goto(`${taxpayersPath}/${taxpayerId}/edit`);
	const updatedName = 'Renamed Example Corporation';
	await page.getByRole('textbox', { name: 'Taxpayer name', exact: true }).fill(updatedName);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = async (command: string, ...args: unknown[]) => {
			const result = await invoke(command, ...args);
			if (command === 'list_taxpayer_profiles') {
				Reflect.set(window, 'preloadedTaxpayerName', result[0]?.taxpayerName);
			}
			return result;
		};
	});

	await page.getByRole('link', { name: 'Back to taxpayers', exact: true }).hover();
	await page.waitForFunction(() => Reflect.get(window, 'preloadedTaxpayerName') === 'Example Services Corporation');
	await page.getByRole('button', { name: 'Save profile', exact: true }).press('Enter');

	await expect(page).toHaveURL(taxpayersPath);
	await expect(page.getByRole('link', { name: updatedName, exact: true })).toBeVisible();
});

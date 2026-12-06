import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('excise location controls are grouped by their purpose', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/2200Av2020?new=true`);
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 15_000 });

	const production = page.getByRole('group', { name: 'Place of production', exact: true });
	const removal = page.getByRole('group', { name: 'Place of removal for this return', exact: true });
	for (const group of [production, removal]) {
		for (const name of ['Region', 'Province', 'City or municipality']) {
			await expect(group.getByRole('combobox', { name, exact: true })).toBeVisible();
		}
	}
});

test('a keyboard user can clear a selected excise location', async ({ page }) => {
	const formCode = '2200Av2020';
	const prefix = `frm${formCode}:`;
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${formCode}?new=true`);
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 15_000 });
	const region = page.locator(`[id="${prefix}productionRegion"]`);
	const province = page.locator(`[id="${prefix}productionProvince"]`);
	const city = page.locator(`[id="${prefix}productionCity"]`);

	await region.click();
	await page.getByPlaceholder('Search or enter a location').fill('Central Luzon');
	await page.getByRole('option', { name: 'Region III (Central Luzon)', exact: true }).click();
	await expect(region).toHaveText(/Central Luzon/);
	await expect(province).toBeEnabled();
	await region.press('Delete');
	await expect(region).toHaveText(/Choose region/);
	await expect(region).toBeFocused();
	await expect(province).toBeDisabled();
	await expect(city).toBeDisabled();
});

import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

for (const formCode of ['2200AN', '2200M', '2200P']) {
	test(`${formCode} location controls stay within their columns`, async ({ page }, info) => {
		await page.routeWebSocket('**/*', socket => socket.close());
		await seedWorkspace(page, 'light', 'loaded', {}, []);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${formCode}?new=true`);
		const paper = page.locator('.business-tax-paper');
		await expect(paper).toBeVisible({ timeout: 15_000 });
		for (const width of [1280, 390]) {
			await page.setViewportSize({ width, height: 920 });
			for (const [purpose, address] of [['Place of production', 'Production address'], ['Place of removal for this return', 'Removal address']]) {
				const group = page.locator('.profile-extra-controls').filter({ has: page.getByText(purpose, { exact: true }) });
				const fields = [
					...['Region', 'Province', 'City or municipality'].map(name => group.getByRole('combobox', { name, exact: true })),
					group.getByRole('textbox', { name: address, exact: true })
				];
				const groupBox = (await group.boundingBox())!;
				let previous = groupBox;
				for (const [index, field] of fields.entries()) {
					const bounds = (await field.boundingBox())!;
					expect(bounds.x + bounds.width).toBeLessThanOrEqual(groupBox.x + groupBox.width + 1);
					if (index) {
						expect(bounds.y >= previous.y + previous.height || bounds.x >= previous.x + previous.width).toBeTruthy();
					}
					previous = bounds;
				}
				expect(previous.width).toBeGreaterThanOrEqual(Math.min(groupBox.width * 0.9, 400));
			}
			const background = page.getByRole('region', { name: 'Taxpayer information' });
			if (width === 390) await page.setViewportSize({ width, height: 1380 });
			await background.screenshot({ path: info.outputPath(`${formCode}-locations-${width}.png`) });
		}
	});
}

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

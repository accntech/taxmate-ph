import { expect, test, type Locator, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const returns = `/ebirforms/taxpayers/${taxpayerId}/forms`;
const ncr = 'National Capital Region (NCR)';
const search = 'Search or enter a location';

function chooser(page: Page, code: string, field: string) {
	return page.locator(`[id="frm${code}:${field}"]`);
}

async function choose(page: Page, field: Locator, option: string) {
	await field.click();
	await page.getByPlaceholder(search).fill(option);
	await page.getByRole('option', { name: option, exact: true }).click();
	await expect(field).toContainText(option);
	await expect(page.getByPlaceholder(search)).toHaveCount(0);
}

test('excise place selections cascade independently and preserve saved names and workpaper values', async ({ page }) => {
	const code = '2200Av2020';
	const prefix = `frm${code}:`;
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'excise-locations', taxpayerId, formCode: code, returnPeriod: '2024-01-31',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			[prefix + 'returnDate']: '2024-01-31',
			[prefix + 'productionRegion']: 'Historical Region',
			[prefix + 'productionProvince']: 'Historical Province',
			[prefix + 'productionCity']: 'Historical City',
			[prefix + 'removalRegion']: ncr,
			[prefix + 'removalProvince']: 'No province',
			[prefix + 'removalCity']: 'Pateros'
		}
	}]);
	await page.goto(returns + '/' + code + '?return=excise-locations');
	const region = chooser(page, code, 'productionRegion');
	const province = chooser(page, code, 'productionProvince');
	const city = chooser(page, code, 'productionCity');
	const removalCity = chooser(page, code, 'removalCity');
	await expect(region).toHaveRole('combobox', { timeout: 15_000 });
	await expect(region).toContainText('Historical Region');
	await expect(province).toContainText('Historical Province');
	await expect(city).toContainText('Historical City');

	await choose(page, region, 'Region III (Central Luzon)');
	await expect(province).toContainText('Choose province');
	await expect(city).toBeDisabled();
	await expect(removalCity).toContainText('Pateros');
	await choose(page, province, 'Bulacan');
	await city.click();
	await page.getByPlaceholder(search).fill('City of Cebu');
	await expect(page.getByRole('option', { name: 'City of Cebu', exact: true })).toHaveCount(0);
	await page.getByPlaceholder(search).fill('Norzagaray');
	await page.getByRole('option', { name: 'Norzagaray', exact: true }).click();

	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(returns);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await expect(region).toContainText('Region III (Central Luzon)');
	await expect(province).toContainText('Bulacan');
	await expect(city).toContainText('Norzagaray');
	await expect(removalCity).toContainText('Pateros');

	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: { request: { html: string } }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-excise-location-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'exciseWorkpaper', args.request.html);
				return { status: 'exported', path: '/tmp/taxmate-excise-location-test.pdf' };
			}
			return previous(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const workpaper = await page.evaluate(() => String(Reflect.get(window, 'exciseWorkpaper')));
	expect(workpaper).toContain('Norzagaray');
	expect(workpaper).toContain('Pateros');
	expect(workpaper).not.toContain('Historical City');
});

test('cosmetic excise opens NCR city choices directly and accepts an unlisted location', async ({ page }) => {
	const code = '2200Cv2018';
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(returns + '/' + code + '?new=true');
	const region = chooser(page, code, 'productionRegion');
	const province = chooser(page, code, 'productionProvince');
	const city = chooser(page, code, 'productionCity');
	await expect(province).toBeDisabled();
	await expect(city).toBeDisabled();
	await choose(page, region, ncr);
	await expect(province).toContainText('No province');
	await expect(city).toBeEnabled();
	await choose(page, city, 'Quezon City');

	await city.click();
	await page.getByPlaceholder(search).fill('Previous District Name');
	await page.getByText('Use unlisted location name', { exact: false }).click();
	await expect(city).toContainText('Previous District Name');
});

for (const [code, scope, ncrOnly] of [
	['2200Cv2018', 'production', true],
	['2200Av2020', 'production', false],
	['2200Av2020', 'removal', false]
] as const) {
	test(code + ' validates ' + scope + ' location in the order choices become available', async ({ page }) => {
		await page.routeWebSocket('**/*', socket => socket.close());
		await seedWorkspace(page, 'light', 'loaded', {}, []);
		await page.goto(returns + '/' + code + '?new=true');
		const prefix = `frm${code}:${scope}`;
		const region = chooser(page, code, scope + 'Region');
		const province = chooser(page, code, scope + 'Province');
		const city = chooser(page, code, scope + 'City');
		const validate = page.getByRole('button', { name: 'Validate', exact: true });
		const error = (field: string) => page.locator(`a[href="#${encodeURIComponent(prefix + field)}"]`);

		await validate.click();
		await expect(error('Region')).toBeVisible();
		await expect(province).toBeDisabled();
		await expect(error('Province')).toHaveCount(0);
		await expect(city).toBeDisabled();
		await expect(error('City')).toHaveCount(0);

		await choose(page, region, ncrOnly ? ncr : 'Region III (Central Luzon)');
		await validate.click();
		if (ncrOnly) {
			await expect(province).toContainText('No province');
			await expect(error('Province')).toHaveCount(0);
		} else {
			await expect(error('Province')).toBeVisible();
			await error('Province').press('Enter');
			await expect(province).toBeFocused();
			await expect(error('City')).toHaveCount(0);
			await choose(page, province, 'Bulacan');
			await validate.click();
		}
		await expect(error('City')).toBeVisible();
		await error('City').press('Enter');
		await expect(city).toBeFocused();
		await choose(page, city, ncrOnly ? 'Quezon City' : 'Norzagaray');
		await validate.click();
		await expect(error('City')).toHaveCount(0);
	});
}

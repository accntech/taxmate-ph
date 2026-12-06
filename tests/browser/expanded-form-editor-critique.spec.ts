import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const returns = '/ebirforms/taxpayers/' + taxpayerId + '/forms';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

test('sweetened beverage removals put sales value before volume within the same entry group', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(returns + '/2200S?new=true');
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 20_000 });
	await goToReturnPage(page, 2);
	await page.getByRole('button', { name: 'Add beverage removal', exact: true }).click();
	const drawer = page.getByRole('dialog');
	await drawer.getByRole('combobox', { name: 'ATC', exact: true }).click();
	await page.getByRole('option', { name: /^XB010\b/ }).click();

	const fields = drawer.locator('input[id$=":salesValue"], input[id$=":volume"]');
	const owners = await fields.evaluateAll(inputs => inputs.map(input => ({
		field: input.id.split(':').at(-1),
		group: input.closest('fieldset')?.querySelector('legend')?.textContent
	})));
	expect(owners).toEqual([
		{ field: 'salesValue', group: 'Sales and removals' },
		{ field: 'volume', group: 'Sales and removals' }
	]);
});

for (const [form, action, atc] of [
	['2200AN', 'Add automobile or non-essential good', 'XG022'],
	['2200ANv2018', 'Add automobile', 'XG022'],
	['2200ANv2018', 'Add non-essential good', 'XG100']
]) {
	test(`${form} ${action.toLowerCase()} groups exempt and taxable units before prices`, async ({ page }) => {
		await seedWorkspace(page, 'light', 'loaded', {}, []);
		await page.goto(`${returns}/${form}?new=true`);
		await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 20_000 });
		await goToReturnPage(page, 2);
		await page.getByRole('button', { name: action, exact: true }).click();
		const drawer = page.getByRole('dialog');
		await drawer.getByRole('combobox', { name: 'ATC', exact: true }).click();
		await page.getByRole('option', { name: new RegExp(`^${atc}\\b`) }).click();

		const fields = drawer.locator('input[id$=":exemptUnits"], input[id$=":taxableUnits"], input[id$=":exemptValue"], input[id$=":taxableValue"]');
		const owners = await fields.evaluateAll(inputs => inputs.map(input => ({
			field: input.id.split(':').at(-1),
			group: input.closest('fieldset')?.querySelector('legend')?.textContent
		})));
		expect(owners).toEqual([
			{ field: 'exemptUnits', group: 'Number of units' },
			{ field: 'taxableUnits', group: 'Number of units' },
			{ field: 'exemptValue', group: 'Selling price or market value' },
			{ field: 'taxableValue', group: 'Selling price or market value' }
		]);
	});
}

test('zero-only cosmetic procedure stays in the drawer with feedback', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(returns + '/2200Cv2018?new=true');
	await goToReturnPage(page, 2);
	const schedule = page.getByRole('region', { name: 'Schedule 1 — Cosmetic procedures performed' });
	await schedule.getByRole('button', { name: /^Add / }).click();
	const drawer = page.getByRole('dialog');
	const procedures = drawer.getByLabel('A Non-invasive procedures');
	await procedures.fill('0');
	await drawer.getByRole('button', { name: /^Add / }).click();
	await expect(drawer).toBeVisible();
	await expect(drawer.getByText('Enter a nonzero amount or other item details.')).toBeVisible();
	await expect(procedures).toBeFocused();
	await procedures.fill('1');
	await drawer.getByRole('button', { name: /^Add / }).click();
	await expect(drawer).toBeHidden();
	await expect(schedule.getByRole('heading')).toContainText('1/10');
});

test('cosmetic procedures stop at the tenth source row and Undo restores it', async ({ page }) => {
	const prefix = 'frm2200Cv2018:schedule1:';
	const values = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [prefix + (i + 1) + ':nonInvasiveCount', '1']));
	values[prefix + 'count'] = '9';
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'cosmetic-cap', formCode: '2200Cv2018', taxpayerId, status: 'Draft', finalFlag: '0',
		returnPeriod: '', updatedAt: 1794441600000, values
	}]);
	await page.goto(returns + '/2200Cv2018?return=cosmetic-cap');
	await goToReturnPage(page, 2);
	const schedule = page.getByRole('region', { name: 'Schedule 1 — Cosmetic procedures performed' });
	const add = schedule.getByRole('button', { name: 'Add procedure entry' });
	await add.click();
	const drawer = page.getByRole('dialog');
	await drawer.getByLabel('A Non-invasive procedures').fill('1');
	await drawer.getByRole('button', { name: 'Add procedure entry' }).click();
	await expect(add).toBeDisabled();
	await expect(schedule.getByText(/10 of 10 rows used/)).toBeVisible();
	const last = schedule.getByRole('button', { name: /^Edit procedure entry 10:/ });
	await last.click();
	await drawer.getByRole('button', { name: 'Delete item' }).click();
	await expect(add).toBeEnabled();
	await schedule.getByRole('button', { name: 'Undo' }).click();
	await expect(add).toBeDisabled();
	await expect(last).toBeFocused();
});

test('real-property computation no longer shows payment instrument entry', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(returns + '/1706?new=true');
	await goToReturnPage(page, 3);
	const paper = page.locator('.business-tax-paper');
	await expect(paper.getByText('Total penalties', { exact: true })).toBeVisible();
	await expect(paper.getByText('Taxpayer or authorized representative', { exact: true })).toBeVisible();
	await expect(paper.getByRole('region', { name: /details of payment/i })).toHaveCount(0);
});

test('annual stock calendar filer enters a year and reopens it as a year', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(returns + '/1707Av2021?new=true');
	const year = page.locator('input[id="frm1707Av2021:yearEnded"]:visible');
	await expect(year).toBeVisible();
	await year.fill('2025');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(returns);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await expect(year).toHaveValue('2025');
});

test('saving a return preserves historical payment details in the workpaper', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'payment-history', formCode: '1706', taxpayerId, status: 'Draft', finalFlag: '0',
		returnPeriod: '', updatedAt: 1794441600000,
		values: { 'frm1706:paymentNumber1': 'PAYMENT-EXAMPLE-4321' }
	}]);
	await page.goto(returns);
	const edit = page.getByRole('link', { name: /^Edit BIR Form / });
	await edit.click();
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(returns);
	await edit.click();
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: { request: { html: string } }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-preserved-payment-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'paymentHistoryHtml', args.request.html);
				return { status: 'exported', path: '/tmp/taxmate-preserved-payment-test.pdf' };
			}
			return previous(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	expect(await page.evaluate(() => String(Reflect.get(window, 'paymentHistoryHtml')).includes('PAYMENT-EXAMPLE-4321'))).toBe(true);
});

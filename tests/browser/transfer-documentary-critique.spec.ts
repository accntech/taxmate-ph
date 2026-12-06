import { expect, test, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';

const formsPath = '/ebirforms/taxpayers/' + taxpayerId + '/forms';

async function openDraft(page: Page, formCode: string, values: Record<string, string>) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'critique-draft', formCode, taxpayerId, returnPeriod: '', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + formCode + '?return=critique-draft');
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 15_000 });
}

test('legacy Form 2000 lists Item 12A before the base, rate, and due', async ({ page }) => {
	await openDraft(page, '2000', { 'frm2000:optSection': 'A', 'frm2000:txtATC': 'DS101' });
	const purchase = page.getByRole('region', { name: 'Section A · Documentary stamp purchase or payment' });
	await expect(purchase.locator('.paper-item-number')).toHaveText([
		'12A', '12B', '12C', '12D', '12E', '12F', '12G', '12H'
	]);
});

test('legacy Form 2000-OT keeps the property location and RDO separate from classification', async ({ page }) => {
	await openDraft(page, '2000OT', {
		'frm2000OT:NatureOfTrans': 'capital', 'frm2000OT:txtATC': 'DO122'
	});
	const property = page.getByRole('region', { name: 'Real property', exact: true });
	const location = property.locator('[data-paper-item="12"]');
	await expect(location.getByRole('textbox', { name: 'Property location', exact: true })).toBeVisible();
	await expect(location.getByRole('textbox', { name: 'RDO of property location', exact: true })).toBeVisible();
	const classification = property.locator('[data-paper-item="12A"]');
	await classification.getByRole('combobox', { name: 'Property classification', exact: true }).click();
	await page.getByRole('option', { name: 'Other', exact: true }).click();
	await expect(classification.getByRole('textbox', { name: 'Specify other classification', exact: true })).toBeVisible();
});

test('January 2018 Form 2000 places Item 19 in Section B with its collections schedule', async ({ page }) => {
	await openDraft(page, '2000v2018', {
		'frm2000:optMode': 'Mode3', dstSchedule4Rows: '1', 'frm2000:sched4:txtAmountRemitted0': '1200'
	});
	const collections = page.getByRole('region', { name: 'Section B · Loose documentary stamp collections' });
	await expect(collections.getByRole('rowheader', { name: /Total stamps sold for the month/ })).toBeVisible();
	await expect(collections.locator('output[id="frm2000:txtTax19"]')).toHaveText('1,200.00');
	await collections.getByRole('button', { name: 'Schedule 4', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Schedule 4 · Collections on sales of loose stamps', exact: true })).toBeVisible();
});

test('a legacy metered row requires a valid ATC before it consumes a slot', async ({ page }) => {
	await openDraft(page, '2000', { 'frm2000:optSection': 'B' });
	await goToReturnPage(page, 2);
	await page.getByRole('button', { name: 'Add metered transaction', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Add metered transaction' });
	const from = drawer.getByRole('group', { name: 'Inclusive month from (MM/YYYY)' });
	const to = drawer.getByRole('group', { name: 'Inclusive month to (MM/YYYY)' });
	await from.getByRole('spinbutton', { name: 'Month' }).fill('01');
	await from.getByRole('spinbutton', { name: 'Year' }).fill('2017');
	await to.getByRole('spinbutton', { name: 'Month' }).fill('02');
	await to.getByRole('spinbutton', { name: 'Year' }).fill('2017');
	await drawer.getByRole('button', { name: 'Add metered transaction' }).click();
	await expect(drawer.getByText('Choose an ATC to start.', { exact: true })).toBeVisible();
	await expect(page.locator('.drawer-entry-list li')).toHaveCount(0);
});

test('legacy metered periods reopen as month/year segments with the original values', async ({ page }) => {
	await openDraft(page, '2000', {
		'frm2000:optSection': 'B', dstLegacyMeterRows: '1',
		drpSched1ATC1: 'DS101', txtTaxBase1: '10000',
		dstMeterFrom1: '01/2017', dstMeterTo1: '02/2017'
	});
	await goToReturnPage(page, 2);
	await page.getByRole('button', { name: /Edit metered transaction 1/ }).click();
	const drawer = page.getByRole('dialog', { name: 'Edit metered transaction' });
	const from = drawer.getByRole('group', { name: 'Inclusive month from (MM/YYYY)' });
	const to = drawer.getByRole('group', { name: 'Inclusive month to (MM/YYYY)' });
	await expect(from.getByRole('spinbutton', { name: 'Month' })).toHaveValue('01');
	await expect(from.getByRole('spinbutton', { name: 'Year' })).toHaveValue('2017');
	await to.getByRole('button', { name: 'Choose month and year' }).click();
	await page.getByRole('button', { name: 'March 2017' }).click();
	await drawer.getByRole('button', { name: 'Update', exact: true }).click();
	await expect(drawer).toBeHidden();
	await expect(page.getByText(/03\/2017/)).toBeVisible();
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await goToReturnPage(page, 2);
	await page.getByRole('button', { name: /Edit metered transaction 1/ }).click();
	await expect(to.getByRole('spinbutton', { name: 'Month' })).toHaveValue('03');
	await expect(to.getByRole('spinbutton', { name: 'Year' })).toHaveValue('2017');
});

test('the fourth documentary stamp row is committed, reopened and exported with its ATC', async ({ page }) => {
	await openDraft(page, '2000v2018', {
		'frm2000:optMode': 'Mode2', 'frm2000:txtMonth': '07', 'frm2000:txtYear': '2025',
		'frm2000:txtAgency20': 'Legacy payment bank',
		dstStampRows: '3', drpATCCode0: 'DS101', drpATCCode1: 'DS102', drpATCCode2: 'DS103',
		'frm2000:sched1:txtTaxBase0': '100', 'frm2000:sched1:txtTaxBase1': '200', 'frm2000:sched1:txtTaxBase2': '300'
	});
	await expect(page.locator('.business-tax-paper').getByRole('heading', { name: 'Details of payment' })).toHaveCount(0);
	await goToReturnPage(page, 2);
	const add = page.getByRole('button', { name: 'Add taxable transaction', exact: true });
	await expect(add).toBeEnabled();
	await add.click();
	const drawer = page.getByRole('dialog', { name: 'Add taxable transaction' });
	await drawer.getByRole('combobox', { name: 'ATC', exact: true }).click();
	await page.getByRole('option', { name: /DS101/ }).click();
	await drawer.getByRole('textbox', { name: 'Tax base', exact: true }).fill('10000');
	await drawer.getByRole('button', { name: 'Add taxable transaction', exact: true }).click();
	const row = page.getByRole('button', { name: 'Edit taxable transaction 4: DS101' });
	await expect(row.locator('..').getByText('75.00', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await goToReturnPage(page, 2);
	await expect(row).toContainText('10,000.00');

	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-continuation-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'continuationWorkpaper', args.request.html);
				return { status: 'exported', path: '/tmp/taxmate-continuation-test.pdf' };
			}
			return previous(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible({ timeout: 25_000 });
	const workpaper = await page.evaluate(() => Reflect.get(window, 'continuationWorkpaper') as string);
	expect(workpaper).toContain('data-workpaper-field="drpATCCode3"');
	expect(workpaper).toContain('Legacy payment bank');
});

test('a sparse legacy donee keeps its slot when adding, deleting and undoing a different donee', async ({ page }) => {
	await openDraft(page, '1800', {
		'frm1800:txtDonee2Name': 'Saved second donee', 'frm1800:txtRelationshipDonee2': 'Child',
		'frm1800:txtDonee2TIN1': '004', 'frm1800:txtDonee2TIN2': '321',
		'frm1800:txtDonee2TIN3': '567', 'frm1800:txtDonee2BranchCode': '00001'
	});
	const savedSecond = page.getByRole('button', { name: 'Edit donee 2: Saved second donee' });
	await expect(savedSecond).toBeVisible();
	const add = page.getByRole('button', { name: 'Add donee', exact: true });
	await add.click();
	const drawer = page.getByRole('dialog', { name: 'Add donee' });
	await drawer.getByLabel(/Donee name/).fill('First donee');
	await drawer.getByLabel(/Relationship to donor/).fill('Sibling');
	const tin = drawer.getByRole('textbox', { name: '11 Donee TIN and branch code', exact: true });
	await expect(tin).toHaveAttribute('inputmode', 'numeric');
	await tin.fill('00232189000001');
	await tin.blur();
	await expect(tin).toHaveValue('002-321-890-00001');
	await drawer.getByRole('button', { name: 'Add donee', exact: true }).click();
	await expect(add).toBeDisabled();
	const addedFirst = page.getByRole('button', { name: 'Edit donee 1: First donee' });
	await addedFirst.click();
	await page.getByRole('dialog', { name: 'Edit donee' }).getByRole('button', { name: 'Delete item' }).click();
	await expect(savedSecond).toBeVisible();
	await expect(addedFirst).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(addedFirst).toBeFocused();
	await expect(savedSecond).toBeVisible();
});

for (const [slot, item] of [[1, 11], [2, 14]]) {
	test(`legacy donee ${slot} uses the numbered Item ${item} TIN label`, async ({ page }) => {
		const prefix = 'frm1800:txtDonee' + slot;
		await openDraft(page, '1800', {
			[prefix + 'Name']: 'Saved donee',
			[prefix + 'TIN1']: '004'
		});
		await page.getByRole('button', { name: `Edit donee ${slot}: Saved donee`, exact: true }).click();
		const drawer = page.getByRole('dialog', { name: 'Edit donee' });
		const tin = drawer.getByRole('textbox', { name: `${item} Donee TIN and branch code`, exact: true });
		await expect(tin).toHaveAttribute('inputmode', 'numeric');
	});
}

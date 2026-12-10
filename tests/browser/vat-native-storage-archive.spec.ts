import { expect, test, type Page } from '@playwright/test';
import { utils, write } from 'xlsx';

const taxpayer = {
	id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'SAMPLE COMPANY', taxpayerClassification: 'N', rdoCode: '040',
	address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000', category: 'P'
};
const listingsPath = `/vat-relief/taxpayers/${taxpayer.id}/listings`;
const listingKey = `${taxpayer.id}:2025-03:S`;
const storageKey = 'taxmate.vat-relief.v1';

async function importSales(page: Page) {
	await page.addInitScript(({ taxpayer, storageKey }) => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([taxpayer]));
		// Model the storage round-trip through native serde_json::Value, which sorts object keys.
		const setItem = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			const ordered = key === storageKey ? JSON.stringify(JSON.parse(value), (_key, object) =>
				object && typeof object === 'object' && !Array.isArray(object)
					? Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]))
					: object
			) : value;
			setItem.call(this, key, ordered);
		};
	}, { taxpayer, storageKey });

	await page.goto(listingsPath + '/2025-03/sales?new=true');
	await page.getByRole('button', { name: 'Import Excel', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import Sales', exact: true });
	const workbook = utils.book_new();
	utils.book_append_sheet(workbook, utils.aoa_to_sheet([
		['TIN (9 digits)', 'Branch code', 'Registered name', 'Last name', 'First name', 'Middle name',
			'Address line 1', 'Address line 2', 'VAT exempt', 'Zero rated', 'VATable sales', 'Output VAT'],
		['009002222', '00017', 'FIRST CUSTOMER', '', '', '', '', '', '', '', 1000, 120],
		['009002223', '00018', 'SECOND CUSTOMER', '', '', '', '', '', '', '', 2000, 240]
	]), 'Sales');
	await dialog.locator('input[type=file]').setInputFiles({
		name: 'sales.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
		buffer: write(workbook, { type: 'buffer', bookType: 'xlsx' })
	});
	await dialog.getByRole('button', { name: 'Import 2 entries', exact: true }).click();
	await expect(dialog.getByText('Import complete')).toBeVisible();
	await dialog.getByRole('button', { name: 'Done', exact: true }).click();
}

async function confirmArchive(page: Page) {
	const action = 'Archive listing';
	await page.getByRole('button', { name: 'More listing actions', exact: true }).click();
	await page.getByRole('menuitem', { name: action, exact: true }).click();
	const confirmation = page.getByRole('dialog', { name: action, exact: true });
	await confirmation.getByRole('button', { name: action, exact: true }).click();
	return confirmation;
}

function savedListing(page: Page) {
	return page.evaluate(({ storageKey, listingKey }) =>
		JSON.parse(localStorage.getItem(storageKey) ?? '{}').months[listingKey],
	{ storageKey, listingKey });
}

test('archives a just-imported listing across the native storage round-trip', async ({ page }) => {
	await importSales(page);
	const confirmation = await confirmArchive(page);

	await expect(confirmation).not.toBeVisible();
	await expect(page).toHaveURL(listingsPath);
	await expect(page.getByRole('status').filter({ hasText: 'Listing archived.' })).toBeVisible();
	expect(await savedListing(page)).toMatchObject({
		archived: true, rows: [{ registered: 'FIRST CUSTOMER' }, { registered: 'SECOND CUSTOMER' }]
	});
});

for (const change of ['edit', 'remove', 'reorder'] as const) {
	test(`archive still rejects an externally saved row ${change}`, async ({ page }) => {
		await importSales(page);
		await page.evaluate(({ change, storageKey, listingKey }) => {
			const workspace = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
			const rows = workspace.months[listingKey].rows;
			if (change === 'edit') rows[0].registered = 'EXTERNALLY EDITED CUSTOMER';
			else if (change === 'remove') rows.pop();
			else rows.reverse();
			localStorage.setItem(storageKey, JSON.stringify(workspace));
		}, { change, storageKey, listingKey });
		const externallySaved = await savedListing(page);

		const confirmation = await confirmArchive(page);

		await expect(confirmation.getByRole('alert')).toHaveText('This listing changed elsewhere. Reload it before trying again.');
		expect(await savedListing(page)).toEqual(externallySaved);
	});
}

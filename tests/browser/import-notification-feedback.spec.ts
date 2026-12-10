import { expect, test, type Locator, type Page } from '@playwright/test';
import { utils, write } from 'xlsx';

const profile = {
	id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'SAMPLE COMPANY', taxpayerClassification: 'N', rdoCode: '040',
	address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000', category: 'P'
};
const salesPath = `/vat-relief/taxpayers/${profile.id}/listings/2025-03/sales?new=true`;

async function openSalesImport(page: Page) {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath);
	await page.getByRole('button', { name: 'Import Excel', exact: true }).click();
	return page.getByRole('dialog', { name: 'Import Sales', exact: true });
}

function workbookBytes(tin = '009002222'): Buffer {
	const headers = ['TIN (9 digits)', 'Branch code', 'Registered name', 'Last name', 'First name',
		'Middle name', 'Address line 1', 'Address line 2', 'VAT exempt', 'Zero rated', 'VATable sales', 'Output VAT'];
	const workbook = utils.book_new();
	utils.book_append_sheet(workbook, utils.aoa_to_sheet([headers,
		[tin, '00017', 'SAMPLE CUSTOMER', '', '', '', '', '', '', '', 1000, 120]
	]), 'Sales');
	return write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function chooseWorkbook(dialog: Locator) {
	return dialog.locator('input[type=file]').setInputFiles({
		name: 'listing.xlsx',
		mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
		buffer: workbookBytes()
	});
}

test('workbook read failure stays in the dialog and choosing the same file retries', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 700 });
	const dialog = await openSalesImport(page);
	await page.evaluate(() => {
		const read = File.prototype.arrayBuffer;
		File.prototype.arrayBuffer = function () {
			File.prototype.arrayBuffer = read;
			return Promise.reject(new Error('Simulated file read failure'));
		};
	});

	await chooseWorkbook(dialog);
	await expect(dialog.getByRole('alert')).toHaveText('Could not read spreadsheet. Choose the file again to retry.');
	await chooseWorkbook(dialog);
	await expect(dialog.getByRole('alert')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Import 1 entry', exact: true }).click();
	await expect(dialog.getByText('Import complete')).toBeVisible();
});

test('template download failure is shown beside the download control and clears on retry', async ({ page }) => {
	const dialog = await openSalesImport(page);
	const template = dialog.getByRole('button', { name: 'Download blank template', exact: true });
	await page.evaluate(() => {
		const createObjectURL = URL.createObjectURL;
		URL.createObjectURL = () => {
			URL.createObjectURL = createObjectURL;
			throw new Error('Simulated download failure');
		};
	});

	await template.click();
	await expect(dialog.getByRole('alert')).toHaveText('Could not download the template. Try again.');
	const download = page.waitForEvent('download');
	await template.click();
	expect((await download).suggestedFilename()).toBe('sales-template.xlsx');
	await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('changed spreadsheet issues are announced inside the refreshed preview', async ({ page }) => {
	const dialog = await openSalesImport(page);
	await chooseWorkbook(dialog);
	const importEntry = dialog.getByRole('button', { name: 'Import 1 entry', exact: true });
	await expect(importEntry).toBeEnabled();
	await page.evaluate(bytes => {
		const read = File.prototype.arrayBuffer;
		File.prototype.arrayBuffer = async () => {
			File.prototype.arrayBuffer = read;
			return Uint8Array.from(bytes).buffer;
		};
	}, [...workbookBytes('BAD-TIN')]);

	await importEntry.click();
	await expect(dialog.getByRole('status')).toHaveText('Spreadsheet has new issues since preview. Review and try again.');
	await expect(dialog.getByRole('alert')).toContainText('Enter a 9-digit counterparty TIN.');
	await expect(dialog.getByRole('button', { name: 'Import 0 entries', exact: true })).toBeDisabled();
});

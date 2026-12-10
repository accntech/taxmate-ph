import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { read, utils } from 'xlsx';
import { seedWorkspace, taxpayerId } from './fixtures';

const forms = `/ebirforms/taxpayers/${taxpayerId}/forms`;

async function downloadSawtTemplate(page: Page, returnCode: string) {
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import records', exact: true });
	await expect(dialog.getByRole('button', { name: /^(Download 2307 template|(Change|Set) return form)$/ })).toHaveCount(0);
	const pending = page.waitForEvent('download');
	await dialog.getByRole('button', { name: `Download ${returnCode} SAWT template`, exact: true }).click();
	const download = await pending;
	expect(download.suggestedFilename()).toBe(`${returnCode}-template.xlsx`);
	const workbook = read(await readFile(await download.path()));
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	return utils.sheet_to_json<string[]>(workbook.Sheets.Instructions, { header: 1 });
}

test('opens one SAWT for a saved income return and keeps multiple entries across visits', async ({ page }) => {
	const url = `${forms}/1701A?return=income`;
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'income', taxpayerId, formCode: '1701A', returnPeriod: '2025', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: { 'frm1701A:txtYear': '2025', 'frm1701A:txtMonth': '12', 'frm1701A:txt60A': '300' }
	}], { persistReturns: true });
	await page.goto(url);
	await page.getByRole('button', { name: 'Open related SAWT', exact: true }).click({ timeout: 8_000 });
	await expect(page.getByRole('heading', { name: 'Filing totals' })).toBeVisible();
	const guide = await downloadSawtTemplate(page, '1701');
	expect(guide.flat().join(' ')).toContain('BIR Form 1701');
	expect(guide.some(row => row[0] === 'ATC' && row[2] === 'WI010')).toBe(true);
	const destination = page.url();
	for (const [name, tin, income] of [['First Client', '999002222', '10000'], ['Second Client', '999003333', '5000']]) {
		await page.getByRole('link', { name: 'Add record', exact: true }).first().click();
		const editor = page.getByRole('form', { name: 'Add record' });
		await editor.getByLabel('Registered name', { exact: true }).fill(name);
		await editor.getByLabel('TIN / branch', { exact: true }).fill(tin);
		await editor.getByRole('combobox', { name: 'ATC', exact: true }).click();
		const search = page.getByPlaceholder('Search code or income');
		await search.fill('WI010');
		await search.press('Enter');
		await editor.getByLabel('Income payment', { exact: true }).fill(income);
		await editor.getByLabel('Tax rate (%)', { exact: true }).fill('2');
		await editor.getByRole('button', { name: 'Add record', exact: true }).click();
		await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
	}
	await page.getByRole('link', { name: 'Back to return', exact: true }).click();
	await expect(page).toHaveURL(url);
	await page.getByRole('button', { name: 'Open related SAWT', exact: true }).click();
	await expect(page).toHaveURL(destination);
	await expect(page.getByRole('link', { name: 'First Client', exact: true })).toHaveCount(1);
	await expect(page.getByRole('link', { name: 'Second Client', exact: true })).toHaveCount(1);
});

test('carries two VAT credit rows into SAWT and preserves an existing matching record', async ({ page }) => {
	const url = `${forms}/2550Qv2024?return=vat`;
	await seedWorkspace(page, 'dark', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'vat', taxpayerId, formCode: '2550Qv2024', returnPeriod: '2025Q1', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: {
			'frm2550qv2024:txtYearNo2': '2025', 'frm2550qv2024:optAmend': 'Y', 'frm2550qv2024:OptQuarter': '1',
			'frm2550qv2024:AmendedRtn': 'N', 'taxmate:vat:2024:3:count': '2',
			txtNameWithHoldingAgent30: 'First Agency', txtIncomePayment30: '10000', txtTotalTaxWithHeld30: '200',
			txtNameWithHoldingAgent31: 'Second Agency', txtIncomePayment31: '5000', txtTotalTaxWithHeld31: '100'
		}
	}], { persistReturns: true });
	await page.addInitScript(({ taxpayerId }) => {
		if (localStorage.getItem('taxmate.alphalist.v1')) return;
		localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
			version: 1, recipients: [],
			profiles: [{
				id: taxpayerId, name: 'Example Services Corporation', tin: '001234563', branch: '0008', rdo: '040',
				classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
			}],
			filings: [{ id: 'prior-sawt', profileId: taxpayerId, form: 'SAWT', sawtReturn: '2550Q', year: 2025, month: 3, amended: false }],
			entries: [{ id: 'prior-agency', filingId: 'prior-sawt', schedule: 'D1', values: {
				registered_name: 'FIRST AGENCY', income_payment: '10000.00', actual_amt_wthld: '200.00', tin: '999002222'
			} }]
		}));
	}, { taxpayerId });
	await page.goto(url);
	await page.getByRole('button', { name: 'Open related SAWT', exact: true }).click();
	await expect(page).toHaveURL(/\/filings\/prior-sawt\?/);
	const desktop = page.viewportSize()!;
	await page.setViewportSize({ width: 390, height: 850 });
	const guide = await downloadSawtTemplate(page, '2550Q');
	await page.setViewportSize(desktop);
	expect(guide.flat().join(' ')).toContain('BIR Form 2550Q');
	expect(guide.some(row => row[0] === 'ATC' && row[2] === 'WV010')).toBe(true);
	const table = page.getByRole('region', { name: 'Recipient records table' });
	await expect(table.getByRole('link', { name: 'FIRST AGENCY', exact: true })).toHaveCount(1);
	await expect(table.getByRole('link', { name: 'Second Agency', exact: true })).toHaveCount(1);
	await expect(table).toContainText('999-002-222');
	await table.getByRole('link', { name: 'Second Agency', exact: true }).click();
	const editor = page.getByRole('form', { name: 'Edit record' });
	const search = page.getByPlaceholder('Search code or income');
	await editor.getByRole('combobox', { name: 'ATC', exact: true }).click();
	await search.fill('WI010');
	await search.press('Enter');
	await editor.getByLabel('Tax rate (%)', { exact: true }).fill('50');
	await expect(editor.getByLabel(/actual.*withheld/i)).toHaveValue('100.00');
	await editor.getByLabel('TIN / branch', { exact: true }).fill('999003333');
	await editor.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(table.getByRole('link', { name: 'Second Agency', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Back to return', exact: true }).click();
	await expect(page).toHaveURL(url);
	await page.getByRole('button', { name: 'Open related SAWT', exact: true }).click();
	await expect(table.getByRole('link', { name: 'Second Agency', exact: true })).toHaveCount(1);
	await expect(table).toContainText('999-003-333');
});

import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const forms = `/ebirforms/taxpayers/${taxpayerId}/forms`;

const formerSawtHeaderForms = [
	'1700', '1700v2018', '1701', '1701v2018', '1701A', '1701MS', '1701Q', '1701Qv2018',
	'1702EX', '1702EXv2018', '1702EXv2018C', '1702MX', '1702MXv2018', '1702MXv2018C',
	'1702Q', '1702Qv2008C', '1702Qv2018C', '1702RT', '1702RTv2018', '1702RTv2018C',
	'2550M', '2550Q', '2550Qv2024', '2551', '2551M', '2551Qv2018', '2553'
];

for (const code of formerSawtHeaderForms) {
	test(`${code} keeps SAWT entry out of the return header`, async ({ page }) => {
		await seedWorkspace(page);
		await page.goto(`${forms}/${code}?new=true`);
		const form = page.getByRole('region', { name: `BIR Form ${code} workspace`, exact: true });
		await expect(form.getByText('New draft', { exact: true })).toBeVisible({ timeout: 30_000 });
		await expect(form.getByRole('button', { name: /(?:open|opening).*SAWT/i })).toHaveCount(0);
		await expect(form.getByRole('region', { name: 'Withholding items', exact: true })).toHaveCount(0);
		await expect(form.getByRole('button', { name: 'Save draft', exact: true })).toBeVisible();
	});
}

test('preserves saved withholding credits and Alphalist records when editing a return', async ({ page }) => {
	const url = `${forms}/1701A?return=income`;
	const creditId = 'frm1701A:txt60A';
	const existingEntry = {
		id: 'saved-claim', filingId: 'saved-sawt', schedule: 'D1', returnCreditField: creditId,
		values: { registered_name: 'Saved Client', tin: '999002222', actual_amt_wthld: '900.00' }
	};
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'income', taxpayerId, formCode: '1701A', returnPeriod: '2025', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: { 'frm1701A:txtYear': '2025', 'frm1701A:txtMonth': '12', [creditId]: '300' }
	}], { persistReturns: true });
	await page.addInitScript(({ taxpayerId, existingEntry }) => {
		if (localStorage.getItem('taxmate.alphalist.v1')) return;
		localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
			version: 1, recipients: [],
			profiles: [{
				id: taxpayerId, name: 'Example Services Corporation', tin: '001234563', branch: '0008', rdo: '040',
				classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
			}],
			filings: [{ id: 'saved-sawt', profileId: taxpayerId, form: 'SAWT', sawtReturn: '1701', year: 2025, month: 12, amended: false }],
			entries: [existingEntry]
		}));
	}, { taxpayerId, existingEntry });
	await page.goto(url);
	await goToReturnPage(page, 2);
	const credit = page.locator(`[id="${creditId}"]`);
	await expect(credit).toBeEditable();
	await expect(credit).toHaveValue('300');
	await credit.fill('450');
	await credit.blur();
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(forms);
	const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1')!).entries);
	expect(entries).toEqual([existingEntry]);
	await page.goto(url);
	await goToReturnPage(page, 2);
	await expect(credit).toHaveValue('450');
});

test('opens the native VAT withholding entry from its schedule on mobile', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'dark', 'loaded', { taxpayerClassification: 'N' });
	await page.goto(`${forms}/2550Qv2024?new=true`);
	await expect(page.getByRole('navigation', { name: 'Return pages' })).toBeVisible({ timeout: 30_000 });
	await goToReturnPage(page, 3);
	const title = 'Schedule 3 — Creditable VAT withheld';
	const section = page.getByRole('region', { name: title, exact: true });
	await section.getByRole('button', { name: 'Add item', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: title, exact: true });
	await expect(drawer.getByRole('textbox', { name: 'Withholding agent', exact: true })).toBeEditable();
	await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(drawer).toBeHidden();
});

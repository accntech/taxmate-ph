import { expect, test, type Locator, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

async function openVat(page: Page, code: string, width: number, values?: Record<string, string>) {
	await page.setViewportSize({ width, height: 900 });
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, values ? [{
		id: 'reference-draft', taxpayerId, formCode: code, returnPeriod: '2020-03-31',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}] : []);
	await page.goto(`${formsPath}/${code}?${values ? 'return=reference-draft' : 'new=true'}`);
	const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace`, exact: true });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible();
	const sidebar = page.locator('aside.sidebar');
	if (await sidebar.getAttribute('data-mobile-open') === 'true') {
		await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
	}
	return workspace;
}

const reference = (workspace: Locator, name: string) => workspace.getByRole('button', { name, exact: true });
const follow = (workspace: Locator, name: string) => reference(workspace, name).press('Enter', { timeout: 5_000 });
const output = (workspace: Locator, id: string) => workspace.locator(`[id="${id}"]`);

async function verifyLegacyReferences(page: Page, width: number) {
	const workspace = await openVat(page, '2550Q', width, {
		'frm2550q:txtYear': '2020',
		'frm2550q:optAmend': 'Y',
		'frm2550q:OptQuarter': '1',
		'taxmate:vat:legacy:1:count': '1',
		'frm2550q:txtAtcCde1': 'VB010',
		'frm2550q:txtAmountSales1': '1500'
	});

	await follow(workspace, 'From Schedule 1, sales or receipts');
	await expect(output(workspace, 'txtmodaltxtTotal15A')).toBeFocused();
	await expect(output(workspace, 'txtmodaltxtTotal15A')).toHaveText('1,500.00');
	await follow(workspace, 'To Item 15A');
	await expect(output(workspace, 'frm2550q:txtTax15A')).toBeFocused();

	await follow(workspace, 'From Schedule 1, output tax');
	await expect(output(workspace, 'txtmodaltxtTotal15B')).toBeFocused();
	await expect(output(workspace, 'txtmodaltxtTotal15B')).toHaveText('180.00');
	await follow(workspace, 'To Item 15B');
	await expect(output(workspace, 'frm2550q:txtTax15B')).toBeFocused();

	await goToReturnPage(page, 2);
	await follow(workspace, 'From Schedule 3A');
	await expect(output(workspace, 'txtmodalTotalBalanceSched3A')).toBeFocused();
	await workspace.getByRole('region', { name: /^Schedule 3A/ }).getByRole('button', { name: 'To Item 23A' }).press('Enter');
	await expect(output(workspace, 'frm2550q:txtTax23A')).toBeFocused();
	await follow(workspace, 'From Schedule 3B');
	await expect(output(workspace, 'txtmodalTotalBalanceSched3B')).toBeFocused();
	await workspace.getByRole('region', { name: /^Schedule 3B/ }).getByRole('button', { name: 'To Item 23A' }).press('Enter');
	await expect(output(workspace, 'frm2550q:txtTax23A')).toBeFocused();
	await follow(workspace, 'From Schedule 4');
	await expect(output(workspace, 'txtTotal20BSched4')).toBeFocused();
	await follow(workspace, 'To Item 23B');
	await expect(output(workspace, 'frm2550q:txtTax23B')).toBeFocused();
	await goToReturnPage(page, 1);
	const year = workspace.getByRole('group', { name: 'Year ended', exact: true }).getByRole('spinbutton', { name: 'Year' });
	await year.fill('2024');
	await year.press('Tab');
	await goToReturnPage(page, 2);
	await expect(reference(workspace, 'From Schedule 4')).toHaveCount(0);
	await goToReturnPage(page, 3);
	await expect(reference(workspace, 'To Item 23B')).toHaveCount(0);
}

async function verifyRevisedReferences(page: Page, width: number) {
	const workspace = await openVat(page, '2550Qv2024', width);
	await follow(workspace, 'From Schedule 3');
	await expect(output(workspace, 'sched3TotalTax')).toBeFocused();
	await follow(workspace, 'To Item 16');
	await expect(output(workspace, 'frm2550qv2024:creditableVat')).toBeFocused();
	const item19 = workspace.getByRole('row').filter({
		has: page.getByRole('status', { name: '19 Other credits or payments', exact: true })
	});
	const addCredit = item19.getByRole('button', { name: 'Add credit or payment', exact: true });
	await addCredit.press('Enter');
	const itemSheet = page.getByRole('dialog', { name: '19 Other credits or payments details' });
	await expect(itemSheet.getByRole('textbox', { name: 'Details' })).toBeFocused();
	await itemSheet.getByRole('button', { name: 'Cancel' }).click();
	await expect(addCredit).toBeFocused();
	await follow(workspace, 'From Item 61B');
	await expect(output(workspace, 'frm2550qv2024:netVatPayable')).toBeFocused();
	await follow(workspace, 'To Item 15');
	await expect(output(workspace, 'frm2550qv2024:excessInputTax')).toBeFocused();
}

for (const width of [1440, 390, 320]) {
	test(`legacy VAT schedule links focus precise amounts in both directions at ${width}px`, ({ page }) => verifyLegacyReferences(page, width));
	test(`April 2024 VAT round-trips from totals and empty details at ${width}px`, ({ page }) => verifyRevisedReferences(page, width));
}

test('April 2024 VAT validates a specified credit amount before adding it to the return', async ({ page }) => {
	const workspace = await openVat(page, '2550Qv2024', 1440, {
		'frm2550qv2024:txtYearNo2': '2025',
		'frm2550qv2024:optAmend': 'Y',
		'frm2550qv2024:OptQuarter': '1'
	});
	await workspace.getByRole('button', { name: 'Add credit or payment', exact: true }).click();
	const sheet = page.getByRole('dialog', { name: '19 Other credits or payments details' });
	const amount = sheet.getByRole('textbox', { name: 'Amount', exact: true });
	const add = sheet.getByRole('button', { name: 'Add item', exact: true });
	await sheet.getByRole('textbox', { name: 'Details' }).fill('Credit certificate');
	await amount.fill('0');
	await add.click();
	await expect(sheet.getByText('Enter an amount greater than zero.')).toBeVisible();
	await expect(amount).toBeFocused();
	await amount.fill('50');
	await add.click();
	await expect(sheet).not.toBeVisible();
	await expect(output(workspace, 'frm2550qv2024:otherCreditsNo19')).toHaveText('50.00');
	await workspace.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.getByRole('link', { name: /^Edit BIR Form 2550Qv2024/ }).click();
	await expect(output(workspace, 'frm2550qv2024:otherCreditsNo19')).toHaveText('50.00');
});

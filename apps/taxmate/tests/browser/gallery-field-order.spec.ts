import { expect, test, type Locator, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

async function openDraft(page: Page, formCode: string, values: Record<string, string> = {}) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'field-order', formCode, taxpayerId, returnPeriod: '', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${formCode}?return=field-order`);
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 20_000 });
}

async function precedes(first: Locator, second: Locator) {
	const later = await second.elementHandle();
	expect(await first.evaluate((element, sibling) =>
		Boolean(element.compareDocumentPosition(sibling!) & Node.DOCUMENT_POSITION_FOLLOWING), later)).toBe(true);
}

test('1704 places tax agent details between the signatories and certificate', async ({ page }) => {
	await openDraft(page, '1704');
	await goToReturnPage(page, 3);
	const agent = page.getByRole('region', { name: 'Tax agent, if applicable' });
	await precedes(page.getByRole('region', { name: 'Signatories' }), agent);
	await precedes(agent, page.getByRole('region', { name: 'Community tax certificate' }));
});

for (const code of ['1707v2018', '1707v2021']) {
	test(`${code} places corporation type with the filing ATC`, async ({ page }) => {
		await openDraft(page, code, { [`frm${code}:atc`]: 'IC110', [`frm${code}:corporationType`]: 'domestic' });
		const item = page.getByRole('region', { name: 'Return details' }).locator('[data-paper-item="3"]');
		await expect(item.getByRole('combobox', { name: /Alphanumeric tax code/ })).toContainText('IC110');
		await expect(item.getByRole('combobox', { name: 'Corporation type' })).toContainText('Domestic', { timeout: 1000 });
		await expect(page.getByRole('region', { name: 'Taxpayer information' }).locator('dt .taxpayer-item')
			.filter({ hasText: /\S/ })).toHaveText(['5']);
	});
}

test('July 2003 Form 1801 places the saved contact fields with the executor', async ({ page }) => {
	await openDraft(page, '1801', {
		'frm1801:txtAddress': 'Saved executor address',
		'frm1801:txtZip': '0123',
		'frm1801:txtTelephone': '5550123'
	});
	const executor = page.getByRole('region', { name: 'Executor or administrator' });
	await expect(executor.locator('[data-paper-item] .paper-item-number')).toHaveText(['7', '9', '11', '12', '13', '14'], { timeout: 1000 });
	await expect(executor.getByRole('textbox', { name: 'Registered address of executor or administrator' })).toHaveValue('Saved executor address');
	await expect(executor.getByRole('textbox', { name: 'ZIP code' })).toHaveValue('0123');
	await expect(executor.getByRole('textbox', { name: 'Telephone number' })).toHaveValue('5550123');
});

for (const [code, reliefItem, mannerItem] of [['2200M', '15', '16'], ['2200P', '14', '15'], ['2200AN', '14', '15']]) {
	test(`${code} uses separate source items for the relief basis and manner of payment`, async ({ page }) => {
		await openDraft(page, code, { [`frm${code}:relief`]: 'Y', [`frm${code}:reliefBasis`]: 'law' });
		const basis = page.locator('.profile-extra').filter({ has: page.getByRole('combobox', { name: /Basis for relief/ }) });
		await expect.soft(basis.locator('.taxpayer-item')).toHaveText(reliefItem, { timeout: 1000 });
		const manner = page.getByRole('region', { name: 'Part II — Manner of payment' });
		const item = manner.locator(`[data-paper-item="${mannerItem}"]`);
		await item.getByRole('combobox', { name: 'Manner of payment', exact: true }).click({ timeout: 1000 });
		await expect(page.getByRole('option', { name: 'Payment on actual removal', exact: true })).toBeVisible();
		await page.getByRole('option', { name: 'Other scheme', exact: true }).click();
		await expect(item.getByRole('textbox', { name: 'Specify the other scheme' })).toBeVisible();
	});
}

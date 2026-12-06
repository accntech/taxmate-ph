import { expect, test, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const base = '/ebirforms/taxpayers/' + taxpayerId + '/forms';

async function openDraft(page: Page, formCode: string, values: Record<string, string> = {}) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'transfer-editor-layout', formCode, taxpayerId, returnPeriod: '', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(base + '/' + formCode + '?return=transfer-editor-layout');
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 20_000 });
}

test('legacy Form 1801 shows Item 16 once above four independently editable answers', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1040 });
	await openDraft(page, '1801', { 'frm1801:Notice': 'Y', 'frm1801:PayTax': 'Y' });
	const settlement = page.getByRole('region', { name: 'Tax relief and estate settlement' });
	const item = settlement.locator('[data-paper-item="16"]');
	await expect(item).toHaveCount(1, { timeout: 1000 });
	await expect(item.locator('.paper-item-number')).toHaveText('16');
	const questions = [
		'Has a notice of death been filed?',
		'Has the estate been settled judicially?',
		'Has an extension to file been granted?',
		'Has an extension to pay been granted?'
	];
	const groups = questions.map(name => item.getByRole('radiogroup', { name, exact: true }));
	await expect(item.getByRole('radiogroup')).toHaveCount(4);
	for (const group of groups) await expect(group).toBeVisible();

	const desktop = await Promise.all(groups.map(group => group.boundingBox()));
	expect(desktop[0]!.y).toBe(desktop[1]!.y);
	expect(desktop[2]!.y).toBe(desktop[3]!.y);
	expect(desktop[2]!.y).toBeGreaterThan(desktop[0]!.y);
	expect(desktop[1]!.x).toBeGreaterThan(desktop[0]!.x + desktop[0]!.width);
	expect(desktop[1]!.x).toBe(desktop[3]!.x);

	await page.setViewportSize({ width: 390, height: 844 });
	const mobile = await Promise.all(groups.map(group => group.boundingBox()));
	for (let index = 1; index < mobile.length; index++) {
		expect(mobile[index]!.x).toBe(mobile[0]!.x);
		expect(mobile[index]!.y).toBeGreaterThan(mobile[index - 1]!.y);
		expect(mobile[index]!.x + mobile[index]!.width).toBeLessThanOrEqual(390);
	}

	await groups[1].getByRole('radio', { name: 'Yes' }).check();
	await groups[3].getByRole('radio', { name: 'No' }).check();
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(base);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	for (const [index, answer] of ['Yes', 'Yes', 'No', 'No'].entries()) {
		await expect(groups[index].getByRole('radio', { name: answer })).toBeChecked();
	}
});

for (const [code, atcItem, atcKey, natureKey] of [
	['2000OT', '4', 'txtATC', 'NatureOfTrans'],
	['2000OTv2018', '3', 'ATC', 'rbTransNature']
] as const) {
	test(`${code} places the ATC in the numbered header and filters it by transaction type`, async ({ page }) => {
		await openDraft(page, code);
		const header = page.getByRole('region', { name: 'Return period' });
		await expect(header.locator('[data-paper-item] .paper-item-number')).toHaveText(['1', '2', '3', '4']);
		const atc = header.locator(`[data-paper-item="${atcItem}"]`).getByRole('combobox', { name: 'ATC', exact: true });
		await atc.click();
		await expect(page.getByRole('option')).toHaveCount(3);
		await page.getByRole('option', { name: /DO122/ }).click();

		await page.getByRole('combobox', { name: /Nature of transaction/ }).click();
		await page.getByRole('option', { name: 'Real property classified as a capital asset' }).click();
		await expect(atc).toContainText('DO122');
		await atc.click();
		await expect(page.getByRole('option')).toHaveCount(1);
		await page.keyboard.press('Escape');

		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(base);
		await page.getByRole('link', { name: /^Edit BIR Form / }).click();
		await expect(atc).toContainText('DO122');
		const saved = await page.evaluate(([atcKey, natureKey]) => {
			const draft = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1') ?? '{}').returns
				.find((item: { id: string }) => item.id === 'transfer-editor-layout');
			return [draft.values['frm2000OT:' + atcKey], draft.values['frm2000OT:' + natureKey]];
		}, [atcKey, natureKey]);
		expect(saved).toEqual(['DO122', 'capital']);
	});
}

test('legacy Form 2000 shows the header ATC only in constructive affixture mode', async ({ page }) => {
	await openDraft(page, '2000', { 'frm2000:optSection': 'A', 'frm2000:txtATC': 'DS101' });
	const header = page.getByRole('region', { name: 'Return period' });
	const atc = header.locator('[data-paper-item="4"]').getByRole('combobox', { name: 'ATC', exact: true });
	await expect(atc).toContainText('DS101', { timeout: 1000 });
	const mode = page.getByRole('combobox', { name: 'Mode of affixture' });
	await mode.click();
	await page.getByRole('option', { name: /Metering machine/ }).click();
	await expect(atc).toBeHidden();
	await mode.click();
	await page.getByRole('option', { name: /Constructive affixture/ }).click();
	await expect(atc).toContainText('DS101');
});

test('legacy Form 2000-OT Schedule 1 groups property values by BIR and tax declaration sources', async ({ page }) => {
	await openDraft(page, '2000OT', {
		'frm2000OT:NatureOfTrans': 'capital',
		'frm2000OT:txtATC': 'DO122',
		'frm2000OT:txtSched1A': '100000',
		'frm2000OT:txtSched1B': '150000',
		'frm2000OT:txtSched2A': '10000',
		'frm2000OT:txtSched2B': '40000'
	});
	await goToReturnPage(page, 2);
	const schedule = page.getByRole('region', { name: 'Schedule 1 · Fair market value of real property', exact: true });
	const bir = schedule.locator('.paper-row-controls').filter({ hasText: 'BIR zonal valuation' });
	await expect(bir.getByLabel(/1A Land value/)).toHaveValue('150,000.00');
	await expect(bir.getByLabel(/1B Improvement value/)).toHaveValue('40,000.00');
	const declaration = schedule.locator('.paper-row-controls').filter({ hasText: 'Latest tax declaration' });
	await expect(declaration.getByLabel(/2A Land value/)).toHaveValue('100,000.00');
	await expect(declaration.getByLabel(/2B Improvement value/)).toHaveValue('10,000.00');
	const amount = (item: string) => schedule.locator(`output[id="frm2000OT:txtSched${item}"]`);
	await expect(amount('1C')).toHaveText('190,000.00');
	await expect(amount('2C')).toHaveText('110,000.00');
	await expect(amount('3A')).toHaveText('160,000.00');
	await expect(amount('4A')).toHaveText('140,000.00');
	await expect(amount('5A')).toHaveText('190,000.00');

	await declaration.getByLabel(/2B Improvement value/).fill('60000');
	await expect(amount('5A')).toHaveText('210,000.00');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(base);
	const values = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1') ?? '{}').returns
		.find((item: { id: string }) => item.id === 'transfer-editor-layout').values);
	expect(Number(values['frm2000OT:txtSched2A'])).toBe(60000);
});

test('another taxable basis is opt-in and a populated historical basis remains visible', async ({ page }) => {
	const property = { 'frm2000OT:rbTransNature': 'capital', 'frm2000OT:ATC': 'DO122' };
	await openDraft(page, '2000OTv2018', property);
	await goToReturnPage(page, 2);
	const otherDescription = page.getByLabel(/Description of the other transaction basis/);
	await expect(otherDescription).toBeHidden();
	await page.getByRole('button', { name: 'Enter another taxable basis' }).click();
	await expect(otherDescription).toBeVisible();
	await otherDescription.fill('Existing taxable basis');
	await page.getByLabel(/Taxable amount for other transaction/).fill('55000');
	await expect(page.locator('output[id="frm2000OT:Sched2:txtTaxableBase"]')).toHaveText('55,000.00');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(base);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await goToReturnPage(page, 2);
	await expect(otherDescription).toHaveValue('Existing taxable basis');
	await expect(page.locator('output[id="frm2000OT:Sched2:txtTaxableBase"]')).toHaveText('55,000.00');
});

test('revised donors initially see only the optional tax agent heading', async ({ page }) => {
	await openDraft(page, '1800v2018');
	const accreditation = page.getByLabel('Tax agent accreditation or attorney roll number');
	await expect(accreditation).toBeHidden();
	await page.getByText('Tax agent details (optional)', { exact: true }).click();
	await expect(accreditation).toBeVisible();
});

test('legacy Form 2000-OT links its property schedule to the visible page heading', async ({ page }) => {
	await openDraft(page, '2000OT', {
		'frm2000OT:NatureOfTrans': 'capital',
		'frm2000OT:txtATC': 'DO122'
	});
	await page.getByRole('button', { name: 'Schedule 1', exact: true }).press('Enter');
	const title = page.getByRole('heading', { name: 'Schedule 1 · Fair market value of real property', level: 2, exact: true });
	await expect(page.getByRole('navigation', { name: 'Return pages' }).locator('[aria-current="page"]')).toHaveText('2');
	await expect(title).toBeFocused();
});

test('the monthly documentary stamp schedule title is displayed once', async ({ page }) => {
	await openDraft(page, '2000v2018', { 'frm2000:optMode': 'Mode2' });
	await goToReturnPage(page, 2);
	const title = 'Schedule 1 · Computation of taxes due for the month';
	await expect(page.getByRole('heading', { name: title, exact: true, level: 2 })).toBeVisible();
	const section = page.getByRole('region', { name: title, exact: true });
	await expect(section.getByRole('button', { name: 'Add taxable transaction' })).toBeVisible();
	const caption = section.locator('h3 > span').filter({ hasText: title });
	await expect(caption).toHaveCount(1);
	expect(await caption.evaluate(element => getComputedStyle(element).clipPath)).toBe('inset(50%)');
});

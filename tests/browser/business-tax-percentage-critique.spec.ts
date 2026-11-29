import { expect, test, type Page } from '@playwright/test';
import type { TaxpayerProfileInput } from '../../src/lib/profiles/profile';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

async function openDraft(page: Page, formCode: string, classification: TaxpayerProfileInput['taxpayerClassification'], values: Record<string, string>) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: classification }, [{
		id: 'percentage-layout', taxpayerId, formCode, returnPeriod: '2019-07-01', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${formCode}?return=percentage-layout`);
	const workspace = page.getByRole('region', { name: `BIR Form ${formCode} workspace`, exact: true });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible();
	if (await page.locator('aside.sidebar').getAttribute('data-mobile-open') === 'true')
		await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
	return workspace;
}

test('2551Qv2018 uses the standard quarter labels and a separate rate prompt', async ({ page }) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		'frm2551Qv2018:txtYear': '2024',
		'frm2551Qv2018:qtr': '3'
	});
	const quarter = workspace.getByRole('combobox', { name: 'Quarter', exact: true });
	const election = workspace.getByRole('combobox', { name: /Income tax rate election/i });
	await expect(quarter).toHaveText('Third Quarter');
	await expect(election).toHaveText('Select income tax rate');
	await quarter.press('Enter');
	await expect(page.getByRole('option')).toHaveText(['First Quarter', 'Second Quarter', 'Third Quarter', 'Fourth Quarter']);
	await quarter.press('ArrowDown');
	await quarter.press('Enter');
	await expect(quarter).toHaveText('Fourth Quarter');
	await expect(election).toHaveText('Select income tax rate');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	await page.getByRole('row').filter({ hasText: '2024Q4' }).getByRole('link', { name: /^Edit BIR Form / }).click();
	await expect(quarter).toHaveText('Fourth Quarter');
});

test('2551Qv2018 omits the period badge and final amount shortcut', async ({ page }) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		'frm2551Qv2018:txtYear': '2024',
		'frm2551Qv2018:qtr': '3'
	});
	await expect(workspace.locator('.page-context')).toHaveText('Return details and tax payable');
});

test('2551Qv2018 uses one year-end control for calendar and fiscal returns', async ({ page }) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		'frm2551Qv2018:txtYear': '2024',
		'frm2551Qv2018:rtnMonth': '12',
		'frm2551Qv2018:qtr': '3'
	});
	const yearEnd = workspace.getByRole('group', { name: 'Year ended', exact: true });
	const month = yearEnd.getByRole('spinbutton', { name: 'Month', exact: true });
	const year = yearEnd.getByRole('spinbutton', { name: 'Year', exact: true });
	const accounting = workspace.getByRole('radiogroup', { name: 'Accounting period' });
	await expect(year).toHaveValue('2024');
	await expect(month).toHaveCount(0);
	await expect(yearEnd).toContainText('12');
	await accounting.getByRole('radio', { name: 'Fiscal' }).check();
	await expect(month).toHaveValue('');
	await yearEnd.getByRole('button', { name: 'Choose month and year' }).click();
	await page.getByRole('dialog', { name: 'Choose month and year' }).getByRole('button', { name: /^June 2024/ }).click();
	await expect(month).toHaveValue('06');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	await page.getByRole('row').filter({ hasText: '2024Q3' }).getByRole('link', { name: /^Edit BIR Form / }).click();
	await expect(month).toHaveValue('06');
	await expect(year).toHaveValue('2024');
	await accounting.getByRole('radio', { name: 'Calendar' }).check();
	await expect(month).toHaveCount(0);
	await expect(yearEnd).toContainText('12');
});

test('2551Qv2018 aligns the labels and item numbers across its first page', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 1000 });
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		'frm2551Qv2018:txtYear': '2024',
		'frm2551Qv2018:qtr': '3',
		'frm2551Qv2018:taxTreaty': 'Y',
		'frm2551Qv2018:txt17Specify': 'Example credit',
		'frm2551Qv2018:txt17': '125',
		drpATC1: '2',
		txtATCAmt1: '4500'
	});
	const summary = workspace.getByRole('table', { name: 'Part II · Total tax payable' });
	const due = summary.getByRole('row', { name: /14 Total tax due/i });
	const other = summary.getByRole('row', { name: /17 Other tax credit or payment/i });
	const filing = workspace.locator('[data-paper-item="1"]');
	const profile = workspace.locator('[data-profile-key="tin"]');
	const reliefBasis = workspace.locator('.profile-extra').filter({
		has: page.getByRole('combobox', { name: 'Basis for relief', exact: true })
	});
	await expect(reliefBasis.locator('.taxpayer-item')).toHaveText('12A');
	await expect(summary.getByRole('row', { name: /^16 / })).toHaveCount(0);
	await expect(other.getByRole('textbox', { name: 'Specify credit or payment' })).toHaveValue('Example credit');
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: width === 1440 ? 1440 : 2400 });
		const sidebar = page.locator('aside.sidebar');
		if (width === 390) {
			if (await sidebar.getAttribute('data-mobile-open') === 'true') {
				await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
			}
			await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		}
		const itemX = (await filing.locator('.paper-item-number').boundingBox())!.x;
		const labelX = (await filing.getByRole('radiogroup', { name: 'Accounting period' }).boundingBox())!.x;
		expect(Math.abs((await profile.locator('.taxpayer-item').boundingBox())!.x - itemX)).toBeLessThanOrEqual(1);
		expect(Math.abs((await due.getByText('14', { exact: true }).boundingBox())!.x - itemX)).toBeLessThanOrEqual(1);
		expect(Math.abs((await due.getByRole('rowheader').evaluate(el => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft))) - labelX)).toBeLessThanOrEqual(1);
		const withheld = summary.getByRole('row', { name: /^15 Creditable percentage tax withheld/ });
		const number = (await withheld.getByText('15', { exact: true }).boundingBox())!;
		const description = (await withheld.getByRole('rowheader').boundingBox())!;
		expect(Math.abs((number.y + number.height / 2) - (description.y + description.height / 2))).toBeLessThanOrEqual(2);
		const creditDescription = (await other.getByRole('textbox', { name: 'Specify credit or payment' }).boundingBox())!;
		const creditAmount = (await other.locator('[id="frm2551Qv2018:txt17"]').boundingBox())!;
		expect(creditDescription.x + creditDescription.width).toBeLessThanOrEqual(creditAmount.x);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await workspace.locator('.paper-sheet').screenshot({ path: testInfo.outputPath(`2551q-${width}.png`) });
	}
	await workspace.getByRole('radiogroup', { name: 'Amended return?' }).getByRole('radio', { name: 'Yes' }).check();
	await expect(summary.getByRole('row', { name: /^16 Tax paid in previously filed return/ })).toBeVisible();
});

test('2551Qv2018 Part II starts with tax due below the section title', async ({ page }) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {});
	const section = workspace.getByRole('region', { name: 'Part II · Total tax payable' });
	const title = (await section.getByRole('heading').locator('..').boundingBox())!;
	const taxDue = (await section.getByRole('row', { name: /^14 Total tax due/ }).boundingBox())!;
	expect(taxDue.y - (title.y + title.height)).toBeLessThanOrEqual(1);
});

test('2551Qv2018 Schedule 1 shows ATC codes and saves the original option value', async ({ page }, testInfo) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		'frm2551Qv2018:txtYear': '2024',
		'frm2551Qv2018:qtr': '3',
		drpATC1: '1',
		txtATCAmt1: '4500'
	});
	await goToReturnPage(page, 2);
	const atc = workspace.getByRole('combobox', { name: 'Schedule 1, row 1 ATC', exact: true });
	await expect(atc.getByText('PT010', { exact: true })).toBeVisible();
	await atc.click();
	const search = page.getByPlaceholder('Search code or description', { exact: true });
	await expect(page.locator('[popover="manual"]').filter({ has: search })).toHaveCSS('opacity', '1');
	await page.screenshot({ path: testInfo.outputPath('2551q-atc-picker.png') });
	await search.fill('PT060');
	const gas = page.getByRole('option').filter({ hasText: 'Franchises on gas and water utilities' });
	await expect(gas.getByText('PT060', { exact: true })).toBeVisible();
	await gas.click();
	await expect(atc.getByText('PT060', { exact: true })).toBeVisible();
	await expect(workspace.getByRole('status', { name: 'Schedule 1, row 1 tax due', exact: true })).toHaveText('90.00');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns
		.find((record: { id: string }) => record.id === 'percentage-layout'));
	expect(saved.values.drpATC1).toBe('4');
});

test('2551Qv2018 aligns the Schedule 1 values with the ATC control on desktop', async ({ page }) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		drpATC1: '1',
		txtATCAmt1: '428000'
	});
	await goToReturnPage(page, 2);
	const rowNumber = workspace.getByRole('rowheader', { name: 'Row 1', exact: true });
	const row = rowNumber.locator('..');
	await page.setViewportSize({ width: 1440, height: 1000 });
	const offsets = await row.evaluate(element => {
		const center = (bounds: DOMRect) => bounds.y + bounds.height / 2;
		const atc = element.querySelector('[role="combobox"]')!;
		const controlCenter = center(atc.getBoundingClientRect());
		const text = document.createRange();
		text.selectNodeContents(element.querySelector('th')!);
		return [text.getBoundingClientRect(), ...Array.from(
			element.querySelectorAll('input, output'), value => value.getBoundingClientRect()
		)].map(bounds => Math.abs(center(bounds) - controlCenter));
	});
	expect(offsets).toHaveLength(4);
	expect(Math.max(...offsets), `Schedule 1 row alignment at 1440px: ${offsets.join(', ')}`).toBeLessThanOrEqual(2);
});

test('2551Qv2018 places the Schedule 1 total beside its item number', async ({ page }, testInfo) => {
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		drpATC1: '1',
		txtATCAmt1: '428000'
	});
	await goToReturnPage(page, 2);
	const item = workspace.getByText('7', { exact: true });
	const label = workspace.getByText('Total tax due', { exact: true });
	const firstRow = workspace.getByRole('rowheader', { name: 'Row 1', exact: true });
	function textPosition(element: Element) {
		const range = document.createRange();
		range.selectNodeContents(element);
		const { x, y } = range.getBoundingClientRect();
		return { x, y };
	}
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 1000 });
		if (width === 390) {
			const sidebar = page.locator('aside.sidebar');
			if (await sidebar.getAttribute('data-mobile-open') === 'true') {
				await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
			}
			await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		}
		await expect(item).toBeVisible({ timeout: 1500 });
		const firstBox = await firstRow.evaluate(textPosition);
		const itemBox = await item.evaluate(textPosition);
		const labelBox = await label.evaluate(textPosition);
		expect(Math.abs(itemBox.x - firstBox.x)).toBeLessThanOrEqual(1);
		expect(labelBox.x).toBeGreaterThan(itemBox.x);
		expect(Math.abs(labelBox.y - itemBox.y)).toBeLessThanOrEqual(1);
		await expect(workspace.getByRole('status', { name: '7 Total tax due' })).toHaveText('12,840.00');
		await workspace.locator('.paper-sheet').screenshot({ path: testInfo.outputPath(`2551q-item-7-${width}.png`) });
	}
});

test('2551Qv2018 aligns Item 17 description and amount', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 960 });
	const workspace = await openDraft(page, '2551Qv2018', 'I', { 'frm2551Qv2018:taxRate': '1' });
	const description = workspace.getByRole('textbox', { name: 'Specify credit or payment', exact: true });
	const amount = workspace.locator('[id="frm2551Qv2018:txt17"]');
	const row = description.locator('xpath=ancestor::tr');
	const title = row.getByText('Other tax credit or payment', { exact: true });
	const descriptionControl = description.locator('xpath=ancestor::*[@data-slot="form-item"]');
	const sidebar = page.locator('aside.sidebar');

	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: 960 });
		if (width !== 1440 && await sidebar.getAttribute('data-mobile-open') === 'true') {
			await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
		}
		if (width !== 1440) {
			await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		}
		const [details, currency] = await Promise.all([description.boundingBox(), amount.boundingBox()]);
		expect(Math.abs(details!.y - currency!.y)).toBeLessThanOrEqual(1);
		const label = await title.boundingBox();
		expect(details!.x + details!.width).toBeLessThan(currency!.x);
		expect(label!.y + label!.height).toBeLessThan(details!.y);
		const control = await descriptionControl.boundingBox();
		expect(Math.abs(label!.x - control!.x)).toBeLessThanOrEqual(1);
		await expect(row.getByRole('cell', { name: '17', exact: true })).toHaveCSS('vertical-align', 'middle');
		expect(await title.evaluate(element => {
			const text = document.createRange();
			text.selectNodeContents(element);
			return text.getClientRects().length;
		})).toBe(1);
		await expect(description).toHaveAttribute('placeholder', 'Details');
		const placeholderSpace = await description.evaluate((input: HTMLInputElement) => {
			const style = getComputedStyle(input);
			const context = document.createElement('canvas').getContext('2d')!;
			context.font = style.font;
			const padding = parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd);
			return { text: context.measureText(input.placeholder).width, available: input.clientWidth - padding };
		});
		expect(placeholderSpace.available, `Details prompt at ${width}px`).toBeGreaterThanOrEqual(placeholderSpace.text);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await row.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await row.screenshot({ path: testInfo.outputPath(`2551q-item-17-${width}.png`), animations: 'disabled' });
	}
});

for (const [code, atcId, amountId, title] of [
	['2552', 'txtATC12A', 'txtTaxBase12B', 'Stock exchange taxable base'],
	['2552v2018', 'txtPg1P2I13TaxATC', 'txtPg1P2I13TaxDue', 'Stock exchange tax due'],
] as const) {
	test(`${code} keeps the ATC code beside its amount row title on desktop`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 960 });
		const workspace = await openDraft(page, code, 'N', {});
		const atc = workspace.locator(`[id="frm2552:${atcId}"]`);
		const row = atc.locator('xpath=ancestor::tr');
		const amount = row.locator(`[id="frm2552:${amountId}"]`);
		const titleCell = row.getByRole('rowheader');
		await expect(titleCell).toContainText(title);
		await expect(atc).toHaveAccessibleName(/Stock exchange ATC/i);

		const [codeBox, valueBox, headingBox] = await Promise.all([
			atc.boundingBox(), amount.boundingBox(), titleCell.boundingBox(),
		]);
		expect(Math.abs(codeBox!.y - valueBox!.y)).toBeLessThanOrEqual(2);
		expect(codeBox!.x).toBeGreaterThan(headingBox!.x + 100);
		await row.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await row.screenshot({ path: testInfo.outputPath(`${code}-amount-row-desktop.png`), animations: 'disabled' });

		await page.setViewportSize({ width: 320, height: 960 });
		await expect(atc).toBeVisible();
		await expect(amount).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	});
}

test('2551Qv2018 groups Item 17 and restores schedule input after the 8% election', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	const workspace = await openDraft(page, '2551Qv2018', 'I', {
		'frm2551Qv2018:taxRate': '1',
		'frm2551Qv2018:txt17Specify': 'Example credit',
		'frm2551Qv2018:txt17': '125',
		drpATC1: '2',
		txtATCAmt1: '4500'
	});
	const description = workspace.locator('[id="frm2551Qv2018:txt17Specify"]');
	const amount = workspace.locator('[id="frm2551Qv2018:txt17"]');
	await expect(description.locator('xpath=ancestor::tr')).toContainText('Other tax credit or payment');
	await expect(description.locator('xpath=ancestor::tr').locator('[id="frm2551Qv2018:txt17"]')).toHaveCount(1, { timeout: 1000 });
	await expect(description).toHaveValue('Example credit');
	await expect(amount).toHaveValue('125.00');

	const election = workspace.getByRole('combobox', { name: /Income tax rate election/i });
	await election.click();
	await page.getByRole('option', { name: '8% income tax rate', exact: true }).click();
	await goToReturnPage(page, 2);
	await expect(workspace.getByRole('table', { name: 'Schedule 1 · Computation of tax' })).toHaveCount(0);
	await expect(workspace.getByText(/does not apply when you elect the 8% income tax rate/i)).toBeVisible();
	await workspace.getByRole('button', { name: 'To Item 13 · Income tax rate election' }).click();
	await expect(election).toBeFocused();
	await election.click();
	await page.getByRole('option', { name: 'Graduated income tax rate', exact: true }).click();
	await expect(description).toHaveValue('Example credit');
	await expect(amount).toHaveValue('125.00');
	await goToReturnPage(page, 2);
	await expect(workspace.getByRole('textbox', { name: 'Schedule 1, row 1 taxable amount', exact: true })).toHaveValue('4,500.00');
});

test('2552v2018 selected Primary and Secondary offering text fits a 320px viewport', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 900 });
	const workspace = await openDraft(page, '2552v2018', 'N', {
		'frm2552:txtPg1I1Month': '07',
		'frm2552:txtPg1I1Day': '01',
		'frm2552:txtPg1I1Year': '2019',
		'frm2552:rdoPg1I11Transaction': 'Primary'
	});
	const transaction = workspace.getByRole('combobox', { name: /Kinds of transaction/i });
	for (const label of ['11B Initial public offering · Primary', '11B Initial public offering · Secondary']) {
		if (label.endsWith('Secondary')) {
			await transaction.click();
			await page.getByRole('option', { name: label, exact: true }).click();
		}
		const selected = transaction.getByText(label, { exact: true });
		await expect(selected).toBeVisible();
		expect(await selected.evaluate(node => {
			const text = document.createRange();
			text.selectNodeContents(node);
			const labelBounds = node.getBoundingClientRect();
			return Array.from(text.getClientRects()).every(rect =>
				rect.left >= labelBounds.left - 1 && rect.right <= labelBounds.right + 1);
		})).toBe(true);
	}
});

test('2551M credit references focus both ends of the same-page calculation', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	const workspace = await openDraft(page, '2551M', 'N', {});
	await workspace.getByRole('button', { name: 'From Schedule 1', exact: true }).press('Enter');
	await expect(workspace.locator('[id="frm2551m:txtTotalAmount"]')).toBeFocused();
	await workspace.getByRole('button', { name: 'To Part II, Item 20A', exact: true }).press('Enter');
	await expect(workspace.locator('[id="frm2551m:txt20A"]')).toBeFocused();
});

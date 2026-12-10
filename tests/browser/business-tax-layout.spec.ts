import { expect, test, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

async function openForm(page: Page, code: string, width: number, values?: Record<string, string>, theme = 'light') {
	await page.setViewportSize({ width, height: 960 });
	await seedWorkspace(page, theme, 'loaded', { taxpayerClassification: 'N' }, values ? [{
		id: 'layout-sample', taxpayerId, formCode: code, returnPeriod: '2019-07-01',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}] : []);
	await page.goto(`${formsPath}/${code}?${values ? 'return=layout-sample' : 'new=true'}`);
	const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace`, exact: true });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible();
	if (width <= 390 && await page.locator('aside.sidebar').getAttribute('data-mobile-open') === 'true') {
		await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
	}
	return workspace;
}

for (const [code, periods] of [
	['2550M', ['Filing period']],
	['2550Q', ['Year ended']],
	['2550Qv2024', ['Year ended']],
	['2551', ['Year ended']],
	['2551Qv2018', ['Year ended']],
	['2551M', ['Year ended', 'Return period']],
	['2552', []],
	['2552v2018', []],
	['2553', ['Year ended']]
] as const) {
	test(`${code} uses the shared business tax filing layout`, async ({ page }, testInfo) => {
		const workspace = await openForm(page, code, 1440);
		await expect(workspace.locator('.page-context')).toHaveText(await workspace.locator('.page-context h2').innerText());
		await expect(workspace.getByRole('button', { name: 'Go to final amount' })).toHaveCount(0);
		await expect(workspace.locator('[data-slot="month-year-input"]')).toHaveCount(periods.length);
		for (const label of periods) {
			await expect(workspace.getByRole('group', { name: label, exact: true }).getByRole('spinbutton', { name: 'Year' })).toBeVisible();
		}
		const soleAmountHeaders = workspace.locator('.business-entry-table:has(.summary-number):not(.paired-amounts) thead');
		for (const header of await soleAmountHeaders.all()) {
			await expect(header).toHaveCSS('clip-path', 'inset(50%)');
		}
		await page.screenshot({ path: testInfo.outputPath(`${code}-desktop.png`) });
		await page.setViewportSize({ width: 390, height: 960 });
		const sidebar = page.locator('aside.sidebar');
		if (await sidebar.getAttribute('data-mobile-open') === 'true') {
			await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
		}
		await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await page.screenshot({ path: testInfo.outputPath(`${code}-narrow.png`) });
	});
}

for (const [code, label, monthId, yearId, values] of [
	['2550Qv2024', 'Year ended', 'frm2550qv2024:selectedMonthNo2', 'frm2550qv2024:txtYearNo2', {
		'frm2550qv2024:optAmend': 'N'
	}],
	['2551M', 'Return period', 'frm2551m:ReturnMonth', 'frm2551m:txtNo3Year', {
		'frm2551M:optYrType': 'Y', 'frm2551m:YearEndedMonth': '12', 'frm2551m:txtYear': '2019'
	}]
] as const) {
	test(`${code} saves an edited combined period under the original field IDs`, async ({ page }) => {
		const workspace = await openForm(page, code, 1440, { ...values, [monthId]: '06', [yearId]: '2019' });
		const period = workspace.getByRole('group', { name: label, exact: true });
		await expect(period.getByRole('spinbutton', { name: 'Month' })).toHaveValue('06');
		await period.getByRole('button', { name: 'Choose month and year' }).click();
		await page.getByRole('dialog', { name: 'Choose month and year' }).getByRole('button', { name: 'September 2019', exact: true }).click();
		await expect(period.getByRole('spinbutton', { name: 'Month' })).toHaveValue('09');
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(formsPath);
		const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns
			.find((record: { id: string }) => record.id === 'layout-sample').values);
		expect(saved).toMatchObject({ ...values, [monthId]: '09', [yearId]: '2019' });
		await openSavedReturn(page);
		await expect(period.getByRole('spinbutton', { name: 'Month' })).toHaveValue('09');
	});
}

test('legacy VAT filing dividers span the grid when the return period wraps', async ({ page }, testInfo) => {
	const workspace = await openForm(page, '2550Q', 1440, {
		'frm2550q:txtYear': '2022',
		'frm2550q:optAmend': 'Y',
		'frm2550q:OptQuarter': '3'
	});
	const filing = workspace.locator('.return-filing');
	for (const width of [1440, 900, 390]) {
		await page.setViewportSize({ width, height: 960 });
		if (width === 390) {
			const sidebar = page.locator('aside.sidebar');
			if (await sidebar.getAttribute('data-mobile-open') === 'true') {
				await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
			}
			await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		}
		const dividers = await filing.evaluate(grid => {
			return Array.from(grid.children, cell => {
				const rule = getComputedStyle(cell, '::after');
				return rule.content !== 'none' && parseFloat(rule.width) >= grid.clientWidth && rule.height === '1px';
			});
		});
		expect(dividers).toEqual(Array(6).fill(true));
		await filing.screenshot({ path: testInfo.outputPath(`2550q-filing-borders-${width}.png`) });
	}
});

test('revised quarterly VAT presents the filing fields in BIR item order', async ({ page }) => {
	const workspace = await openForm(page, '2550Qv2024', 390);
	const filing = workspace.locator('.return-filing');
	const itemNumbers = () => filing.locator('[data-paper-item]').evaluateAll(rows => rows.map(row => row.getAttribute('data-paper-item')));
	expect(await itemNumbers()).toEqual(['1', '2', '3', '4', '5', '6']);
	await filing.getByRole('radiogroup', { name: 'Short period return?' }).getByRole('radio', { name: 'Yes' }).check();
	expect(await itemNumbers()).toEqual(['1', '2', '3', '4', '5', '6']);
	await expect(filing.locator('[data-paper-item="4"] [data-slot="date-input"]')).toHaveCount(2);
});

test('revised quarterly VAT Item 4 places dates below their filing labels', async ({ page }, testInfo) => {
	const workspace = await openForm(page, '2550Qv2024', 1440, {
		'frm2550qv2024:txtYearNo2': '2026',
		'frm2550qv2024:optAmend': 'Y',
		'frm2550qv2024:OptQuarter': '3',
	});
	const period = workspace.locator('.return-filing [data-paper-item="4"]');
	const from = period.getByRole('status', { name: 'Return period from', exact: true });
	const to = period.getByRole('status', { name: 'Return period to', exact: true });

	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: 960 });
		const sidebar = page.locator('aside.sidebar');
		if (width <= 390 && await sidebar.getAttribute('data-mobile-open') === 'true') {
			await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
		}
		if (width <= 390) await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		for (const [output, label] of [[from, 'Return period from'], [to, 'Return period to']] as const) {
			const caption = (await period.getByText(label, { exact: true }).boundingBox())!;
			const value = (await output.boundingBox())!;
			expect(caption.y + caption.height).toBeLessThan(value.y);
			expect(Math.abs(caption.x - value.x)).toBeLessThanOrEqual(1);
			await expect(output).toHaveCSS('text-align', 'start');
		}
		await expect(from).toHaveText('07 / 01 / 2026');
		await expect(to).toHaveText('09 / 30 / 2026');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await period.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
		const preview = width === 1440 ? workspace.locator('.return-filing') : period;
		await preview.screenshot({ path: testInfo.outputPath(`2550q-v2024-item-4-${width}.png`), animations: 'disabled' });
	}

	const short = workspace.getByRole('radiogroup', { name: 'Short period return?' });
	await short.getByRole('radio', { name: 'Yes' }).check();
	await expect(period.locator('[data-slot="date-input"]')).toHaveCount(2);
	await short.getByRole('radio', { name: 'No' }).check();
	await expect(from).toHaveText('07 / 01 / 2026');
	await expect(to).toHaveText('09 / 30 / 2026');
});

test('revised quarterly VAT keeps sales and output VAT in numbered amount rows', async ({ page }) => {
	const workspace = await openForm(page, '2550Qv2024', 1440);
	await goToReturnPage(page, 2);
	const sales = workspace.getByRole('table', { name: 'Part IV — Sales and output tax' });
	await expect(sales.getByRole('columnheader', { name: 'Sales', exact: true })).toBeVisible({ timeout: 1500 });
	await expect(sales.getByRole('columnheader', { name: 'Output VAT', exact: true })).toBeVisible();
	const taxable = sales.getByRole('row').filter({ hasText: '31A' });
	const entry = taxable.getByRole('textbox', { name: '31A VATable sales', exact: true });
	const output = taxable.getByRole('status', { name: '31B Output VAT on VATable sales', exact: true });
	await entry.fill('100000');
	await expect(output).toHaveText('12,000.00');
	const inputBox = (await entry.boundingBox())!;
	const resultBox = (await output.boundingBox())!;
	expect(Math.abs(inputBox.y + inputBox.height / 2 - resultBox.y - resultBox.height / 2)).toBeLessThan(4);
	const adjusted = sales.getByRole('status', { name: '37B Total adjusted output tax due', exact: true });
	const adjustedBox = (await adjusted.boundingBox())!;
	expect(Math.abs(adjustedBox.x + adjustedBox.width - resultBox.x - resultBox.width)).toBeLessThan(2);
	const adjustment = (await sales.getByRole('textbox', { name: /^35B / }).boundingBox())!;
	expect(Math.abs(adjustment.x + adjustment.width - resultBox.x - resultBox.width)).toBeLessThan(2);
	await expect(adjusted).toHaveText('12,000.00');
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 960 });
		await expect(taxable.getByText('31A VATable sales', { exact: true }).filter({ visible: true }).first()).toBeVisible();
		await expect(output).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		expect((await output.boundingBox())!.width).toBeLessThan(width);
	}
});

test('revised quarterly percentage tax uses shared schedule column headings', async ({ page }) => {
	const workspace = await openForm(page, '2551Qv2018', 1440);
	await goToReturnPage(page, 2);
	const schedule = workspace.getByRole('table', { name: 'Schedule 1 · Computation of tax' });
	await expect(schedule.getByRole('columnheader', { name: 'Taxable amount', exact: true })).toBeVisible({ timeout: 1500 });
	const amount = schedule.getByRole('textbox', { name: 'Schedule 1, row 1 taxable amount', exact: true });
	await amount.fill('4500');
	const rowTaxDue = schedule.getByRole('status', { name: 'Schedule 1, row 1 tax due', exact: true });
	const totalTaxDue = schedule.getByRole('status', { name: '7 Total tax due', exact: true });
	const rowAmount = (await rowTaxDue.boundingBox())!;
	const totalAmount = (await totalTaxDue.boundingBox())!;
	expect(Math.abs(rowAmount.x + rowAmount.width - totalAmount.x - totalAmount.width)).toBeLessThan(2);
	await page.setViewportSize({ width: 320, height: 960 });
	await expect(amount).toBeVisible();
	await expect(schedule.getByRole('rowheader', { name: 'Row 1', exact: true })).toBeVisible();
	await expect(schedule.getByText('Taxable amount', { exact: true }).filter({ visible: true }).first()).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('revised stock schedule links focus the active calculation and link back', async ({ page }) => {
	const workspace = await openForm(page, '2552v2018', 390, {
		'frm2552:txtPg1I1Month': '07', 'frm2552:txtPg1I1Day': '01', 'frm2552:txtPg1I1Year': '2019',
		'frm2552:rdoPg1I11Transaction': 'LSE'
	});
	const source = workspace.getByRole('button', { name: 'From Part V, Schedule 1, Item 6', exact: true });
	await expect(source).toBeVisible({ timeout: 1500 });
	await expect(workspace.getByRole('button', { name: 'From Part V, Schedule 2, Item 6', exact: true })).toHaveCount(0);
	await source.press('Enter');
	const scheduleTotal = workspace.locator('[id="frm2552:txtPg2Pt5Sch1TaxDueTot"]');
	await expect(scheduleTotal).toBeFocused();
	await expect(page.getByRole('navigation', { name: 'Return pages' })).toContainText('Page 2 of 2');
	await workspace.getByRole('button', { name: 'To Part II, Item 13', exact: true }).press('Enter');
	await expect(workspace.locator('[id="frm2552:txtPg1P2I13TaxDue"]')).toBeFocused();
});

test('revised VAT links directly to a source total and adds credits from Item 19', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 320, height: 960 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, []);
	await page.goto(`${formsPath}/2550Qv2024?new=true`);
	const workspace = page.locator('.business-tax-paper');
	const credit = workspace.getByRole('button', { name: 'From Schedule 3', exact: true });
	await expect(credit).toBeVisible({ timeout: 1500 });
	await credit.press('Enter');
	await expect(workspace.locator('#sched3TotalTax')).toBeFocused();
	await expect(page.getByRole('navigation', { name: 'Return pages' })).toContainText('Page 3 of 3');
	await goToReturnPage(page, 1);
	const summary = workspace.getByRole('table', { name: 'Part II — Total tax payable' });
	const total = summary.getByRole('status', { name: '19 Other credits or payments', exact: true });
	const item19 = summary.getByRole('row').filter({
		has: page.getByRole('status', { name: '19 Other credits or payments', exact: true })
	});
	const add = item19.getByRole('button', { name: 'Add credit or payment' });
	await expect(workspace.getByRole('heading', { name: '19 Other credits or payments details', exact: true })).toHaveCount(0);
	const addBox = (await add.boundingBox())!;
	const totalBox = (await total.boundingBox())!;
	expect(addBox.x + addBox.width).toBeLessThanOrEqual(totalBox.x);
	await add.press('Enter', { timeout: 2000 });
	const drawer = page.getByRole('dialog', { name: '19 Other credits or payments details' });
	await drawer.getByRole('textbox', { name: 'Details' }).fill('Credit example');
	await drawer.getByRole('textbox', { name: 'Amount' }).fill('250');
	await drawer.getByRole('button', { name: 'Add item' }).click();
	await expect(total).toHaveText('250.00');
	await expect(add).toBeFocused();
	const details = summary.getByRole('group', { name: 'Credit or payment 1' });
	await expect(details.getByRole('textbox', { name: 'Details' })).toHaveValue('Credit example');
	await details.getByRole('button', { name: 'Remove credit or payment 1' }).click();
	await expect(total).toHaveText('0.00');
	await summary.getByRole('button', { name: 'Undo' }).click();
	await expect(total).toHaveText('250.00');
	await expect(details.getByRole('textbox', { name: 'Details' })).toBeFocused();
	await add.click();
	await drawer.getByRole('textbox', { name: 'Details' }).fill('Payment example');
	await drawer.getByRole('textbox', { name: 'Amount' }).fill('75');
	await drawer.getByRole('button', { name: 'Add item' }).click();
	await expect(total).toHaveText('325.00');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await openSavedReturn(page);
	await expect(total).toHaveText('325.00');
	await expect(details.getByRole('textbox', { name: 'Details' })).toHaveValue('Credit example');
	await expect(summary.getByRole('group', { name: 'Credit or payment 2' }).getByRole('textbox', { name: 'Details' })).toHaveValue('Payment example');
	await page.setViewportSize({ width: 320, height: 1600 });
	await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
	const detailInput = details.getByRole('textbox', { name: 'Details' });
	const amountControl = details.getByRole('textbox', { name: 'Amount', exact: true });
	const surcharge = summary.getByRole('textbox', { name: /Surcharge/i });
	const narrowDescription = (await detailInput.boundingBox())!;
	const narrowAmount = (await amountControl.boundingBox())!;
	expect(narrowDescription.y + narrowDescription.height).toBeLessThan(narrowAmount.y);
	expect(narrowAmount.width).toBeCloseTo((await surcharge.boundingBox())!.width, 1);
	await summary.screenshot({ path: testInfo.outputPath('2550q-item19-narrow.png') });
	await page.setViewportSize({ width: 1440, height: 960 });
	await details.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
	await details.screenshot({ path: testInfo.outputPath('2550q-item19-detail-desktop.png') });
	const desktopDescription = (await detailInput.boundingBox())!;
	const detailAmount = (await amountControl.boundingBox())!;
	expect(detailAmount.width).toBeCloseTo((await surcharge.boundingBox())!.width, 1);
	expect(desktopDescription.x + desktopDescription.width).toBeLessThan(detailAmount.x);
	expect(Math.abs(desktopDescription.y - detailAmount.y)).toBeLessThanOrEqual(1);
	const remove = (await details.getByRole('button', { name: 'Remove credit or payment 1' }).boundingBox())!;
	expect(detailAmount.x + detailAmount.width).toBeLessThanOrEqual(remove.x);
	await summary.screenshot({ path: testInfo.outputPath('2550q-item19-desktop.png') });
});

test('business tax amount tables use the June 2013 Form 1701 paper summary layout', async ({ page, context }) => {
	const reference = await context.newPage();
	await reference.routeWebSocket('**/*', socket => socket.close());
	await reference.setViewportSize({ width: 1440, height: 960 });
	await seedWorkspace(reference, 'light', 'loaded', { taxpayerClassification: 'I', taxpayerType: 'professional' }, []);
	await reference.goto(`${formsPath}/1701?new=true`);
	const summary = reference.getByRole('table', { name: 'Calculated tax amounts' });
	await expect(summary).toBeVisible();
	const vat = await openForm(page, '2550Qv2024', 1440);
	const amounts = vat.getByRole('table', { name: 'Part II — Total tax payable' });
	await expect(amounts.getByRole('columnheader', { name: 'Description' })).toHaveCount(1);
	await expect(amounts.locator('thead')).toHaveCSS('clip-path', 'inset(50%)');

	for (const width of [1440, 390, 320]) {
		await reference.setViewportSize({ width, height: 960 });
		await page.setViewportSize({ width, height: 960 });
		const tableMetrics = (element: HTMLElement) => {
			const styles = getComputedStyle(element);
			return [styles.tableLayout, styles.borderCollapse, styles.fontSize];
		};
		expect(await amounts.evaluate(tableMetrics)).toEqual(await summary.evaluate(tableMetrics));
		const amountWidth = (table: HTMLElement) => table.querySelector('tbody tr > :last-child')!.getBoundingClientRect().width;
		expect(await amounts.evaluate(amountWidth)).toBeCloseTo(await summary.evaluate(amountWidth), 0);
		const total = amounts.getByRole('row', { name: /Total amount payable or excess credits/i });
		const referenceTotal = summary.getByRole('row', { name: /Amount payable upon filing/i });
		const tone = (element: HTMLElement) => getComputedStyle(element).backgroundColor;
		expect(await total.evaluate(tone)).toBe(await referenceTotal.evaluate(tone));
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	}
	await reference.close();
});

test('stock tax uses a paper computation and a sidebar for selected transactions', async ({ page }) => {
	const workspace = await openForm(page, '2552v2018', 390, {
		'frm2552:txtPg1I1Month': '07', 'frm2552:txtPg1I1Day': '01', 'frm2552:txtPg1I1Year': '2019',
		'frm2552:rdoPg1I11Transaction': 'LSE'
	});
	const computation = workspace.getByRole('table', { name: 'Part II · Computation of tax' });
	await expect(computation.locator('thead').getByRole('columnheader', { name: 'Amount' })).toBeVisible({ timeout: 1500 });
	await goToReturnPage(page, 2);
	const schedule = workspace.getByRole('region', { name: /^Part V · Details of taxable transactions · Schedule 1 ·/ });
	await expect(schedule.getByText('No items added')).toBeVisible();
	const add = schedule.getByRole('button', { name: 'Add item', exact: true });
	await add.click();
	const drawer = page.getByRole('dialog', { name: /^Part V · Details of taxable transactions · Schedule 1 ·/ });
	await expect(drawer.getByRole('textbox', { name: 'Seller', exact: true })).toBeEditable();
	const base = drawer.getByRole('textbox', { name: 'Tax base', exact: true });
	await base.fill('250000');
	await base.blur();
	await expect(base).toHaveValue('250,000.00');
	const fits = await base.evaluate((input: HTMLInputElement) => {
		const text = document.createElement('canvas').getContext('2d')!;
		text.font = getComputedStyle(input).font;
		return text.measureText(input.value).width <= input.clientWidth;
	});
	expect(fits).toBe(true);
	await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(add).toBeFocused();
	await expect(schedule.getByText('No items added')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('creditable VAT drawer pairs amounts on desktop and stacks them at narrow widths', async ({ page }, info) => {
	const workspace = await openForm(page, '2550Q', 1440);
	await goToReturnPage(page, 4);
	const title = 'Schedule 6 — Creditable VAT withheld';
	const schedule = workspace.getByRole('region', { name: title, exact: true });
	const add = schedule.getByRole('button', { name: 'Add item', exact: true });
	await add.click();
	const drawer = page.getByRole('dialog');
	await expect(drawer).toHaveAttribute('data-size', 'lg');
	await expect(drawer).toHaveAccessibleName(title);
	await expect(drawer.getByRole('group', { name: 'Item 1', exact: true })).toBeVisible();
	await expect(drawer.getByRole('button', { name: 'Add item', exact: true })).toBeInViewport();
	await drawer.evaluate(async element => {
		await Promise.all(element.getAnimations().map(animation => animation.finished));
	});

	const agent = drawer.getByRole('textbox', { name: 'Withholding agent', exact: true })
		.locator('xpath=ancestor::*[@data-slot="form-item"]');
	const amounts = ['Income payment', 'Total tax withheld', 'Applied in previous two months', 'Applied in this return']
		.map(name => drawer.getByRole('textbox', { name, exact: true }));
	const currencyBoxes = () => Promise.all(amounts.map(amount => amount.locator('xpath=ancestor::*[@data-slot="currency-input"]').boundingBox()));
	const [first, second, third, fourth] = await currencyBoxes();
	expect(first!.y).toBeCloseTo(second!.y, 0);
	expect(third!.y).toBeCloseTo(fourth!.y, 0);
	expect(first!.x).toBeCloseTo(third!.x, 0);
	expect(second!.x).toBeCloseTo(fourth!.x, 0);
	expect(first!.width).toBeCloseTo(second!.width, 0);
	await page.screenshot({ path: info.outputPath('2550q-drawer-desktop.png') });
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 640 });
		const agentBox = (await agent.boundingBox())!;
		const boxes = (await currencyBoxes()).map(box => box!);
		for (const [index, box] of boxes.entries()) {
			expect(box.width).toBeCloseTo(agentBox.width, 0);
			expect(box.x).toBeCloseTo(agentBox.x, 0);
			if (index > 0) expect(box.y).toBeGreaterThan(boxes[index - 1].y);
		}
		expect(await drawer.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
		await expect(drawer.getByRole('button', { name: 'Add item', exact: true })).toBeInViewport();
		if (width === 390) await page.screenshot({ path: info.outputPath('2550q-drawer-narrow.png') });
	}
	await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(add).toBeFocused();
});

test('VAT schedule totals stay on the amount rail when a credit row is edited or removed', async ({ page }, testInfo) => {
	const workspace = await openForm(page, '2550M', 1440, {
		'frm2550m:txtYear': '2020', 'frm2550m:RtnYear': '06', 'taxmate:vat:legacy:6:count': '1',
		txtPeriodCovered0: '2020-06-15', txtNameAgent0: 'Example Withholding Agent',
		txtIncomePayment0: '1000', txtTotalWithheld0: '100', txtAppliedCurr0: '25'
	});
	await goToReturnPage(page, 4);
	const credit = workspace.getByRole('region', { name: 'Schedule 6 — Creditable VAT withheld', exact: true });
	const advance = workspace.getByRole('region', { name: 'Schedule 7 — Advance VAT payments', exact: true });
	const creditTotal = credit.getByRole('status', { name: 'Total applied in this return', exact: true });
	const advanceTotal = advance.getByRole('status', { name: 'Total applied in this return', exact: true });
	await expect(advance.getByText('No items added')).toBeVisible();
	await expect(creditTotal).toHaveText('25.00');
	const edge = async (amount: typeof creditTotal) => amount.evaluate(element => element.getBoundingClientRect().right);
	expect(await edge(creditTotal)).toBeCloseTo(await edge(advanceTotal), 0);

	const edit = credit.getByRole('button', { name: 'Edit item 1: Example Withholding Agent' });
	await expect(credit.getByRole('listitem')).toContainText('25.00');
	await expect(credit.getByRole('textbox')).toHaveCount(0);
	await credit.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
	await credit.screenshot({ path: testInfo.outputPath('2550m-credit-summary-desktop.png'), animations: 'disabled' });
	await edit.click();
	const drawer = page.getByRole('dialog', { name: 'Schedule 6 — Creditable VAT withheld' });
	await drawer.getByRole('textbox', { name: 'Applied in this return', exact: true }).fill('50');
	await drawer.getByRole('button', { name: 'Update' }).click();
	await expect(edit).toBeFocused();
	await expect(creditTotal).toHaveText('50.00');

	await edit.click();
	await drawer.getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(credit.getByText('No items added')).toBeVisible();
	await expect(creditTotal).toHaveText('0.00');
	expect(await edge(creditTotal)).toBeCloseTo(await edge(advanceTotal), 0);
	await credit.getByRole('button', { name: 'Undo' }).click();
	await expect(creditTotal).toHaveText('50.00');
});


for (const { title, nameFields, firstField, secondField, theme } of [
	{
		title: 'Schedule 3 — Creditable VAT withheld',
		nameFields: ['Withholding agent'],
		firstField: 'Income payment',
		secondField: 'Tax withheld',
		theme: 'dark',
	},
	{
		title: 'Schedule 4 — Advance VAT payments',
		nameFields: ['Name of miller', 'Name of taxpayer'],
		firstField: 'Official receipt number',
		secondField: 'Amount paid',
		theme: 'light',
	},
]) {
	test(`revised VAT lays out ${title} entry fields`, async ({ page }, testInfo) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const workspace = await openForm(page, '2550Qv2024', 1440, undefined, theme);
		await goToReturnPage(page, 3);
		const schedule = workspace.getByRole('region', { name: title, exact: true });
		const add = schedule.getByRole('button', { name: 'Add item', exact: true });
		await add.click();

		const drawer = page.getByRole('dialog', { name: title });
		const from = drawer.getByRole('group', { name: 'Period covered from', exact: true });
		const to = drawer.getByRole('group', { name: 'Period covered to', exact: true });
		const names = nameFields.map(name => drawer.getByRole('textbox', { name, exact: false }));
		const first = drawer.getByRole('textbox', { name: firstField });
		const second = drawer.getByRole('textbox', { name: secondField });
		await expect(from.getByRole('spinbutton', { name: 'Month' })).toBeFocused();

		await drawer.screenshot({ path: testInfo.outputPath('2550q-v2024-drawer-empty.png'), animations: 'disabled' });
		for (const name of names) await name.fill('Example Agricultural Processing and Distribution Corporation');
		await first.fill(firstField === 'Official receipt number' ? '000012345678901' : '1234567.89');
		await second.fill('12345.67');
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: 960 });
			const [start, end, left, right] = (await Promise.all(
				[from, to, first.locator('..'), second.locator('..')]
					.map(control => control.boundingBox())
			)).map(rect => rect!);
			if (width === 1440) {
				expect(Math.abs(start.y - end.y)).toBeLessThanOrEqual(1);
				expect(start.x + start.width).toBeLessThan(end.x);
				expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1);
				expect(Math.abs(left.x - start.x)).toBeLessThanOrEqual(1);
				expect(Math.abs(right.x - end.x)).toBeLessThanOrEqual(1);
				expect(Math.abs(left.width - start.width)).toBeLessThanOrEqual(1);
				expect(Math.abs(right.width - end.width)).toBeLessThanOrEqual(1);
				for (const name of names) {
					const box = (await name.locator('..').boundingBox())!;
					expect(Math.abs(box.x - start.x)).toBeLessThanOrEqual(1);
					expect(Math.abs(box.x + box.width - end.x - end.width)).toBeLessThanOrEqual(1);
				}
			} else {
				expect(start.y + start.height).toBeLessThan(end.y);
				expect(left.y + left.height).toBeLessThan(right.y);
				expect(Math.abs(start.width - right.width)).toBeLessThanOrEqual(1);
			}
			expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
			await expect(drawer.getByRole('button', { name: 'Add item', exact: true })).toBeInViewport();
			await drawer.screenshot({ path: testInfo.outputPath(`2550q-v2024-drawer-${width}.png`), animations: 'disabled' });
		}

		await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect(add).toBeFocused();
		await expect(schedule.getByText('No items added', { exact: true })).toBeVisible();
	});
}

test('revised VAT advance payments use the two printed lines and keep older entries accessible', async ({ page }) => {
	const workspace = await openForm(page, '2550Qv2024', 1440, {
		'taxmate:vat:2024:4:count': '3',
		txtNameOfMiller40: 'Example Miller 1', txtAmountPaid40: '100',
		txtNameOfMiller41: 'Example Miller 2', txtAmountPaid41: '200',
		txtNameOfMiller42: 'Example Miller 3', txtAmountPaid42: '300'
	});
	await goToReturnPage(page, 3);
	const schedule = workspace.getByRole('region', { name: 'Schedule 4 — Advance VAT payments', exact: true });
	const heading = schedule.getByRole('heading', { level: 3 });
	const add = schedule.getByRole('button', { name: 'Add item', exact: true });
	await expect(heading).toContainText('(3/2)');
	await expect(add).toBeDisabled();
	await expect(schedule.getByRole('status', { name: 'Total advance VAT payments' })).toHaveText('600.00');

	const edit = schedule.getByRole('button', { name: 'Edit item 3: Example Miller 3' });
	await edit.click();
	const drawer = page.getByRole('dialog', { name: 'Schedule 4 — Advance VAT payments' });
	await expect(drawer.getByRole('textbox', { name: 'Amount paid' })).toHaveValue('300.00');
	await drawer.getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(heading).toContainText('(2/2)');
	await expect(add).toBeDisabled();
	await schedule.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(edit).toBeFocused();
	await expect(schedule.getByRole('status', { name: 'Total advance VAT payments' })).toHaveText('600.00');
});

test('monthly percentage tax edits saved withholding credits in the sidebar', async ({ page }, testInfo) => {
	const workspace = await openForm(page, '2551M', 390, {
		'frm2551m:txtPeriodCovered1': '2020-06-15',
		'frm2551m:txtNameOfWithAgent1': 'Example Withholding Agent',
		'frm2551m:txtIncomePayments1': '1000',
		'frm2551m:txtTaxWithheld1': '100',
		'frm2551m:txtApplied1': '25',
	});
	const schedule = workspace.getByRole('region', { name: 'Schedule 1 · Tax withheld claimed as tax credit', exact: true });
	await expect(schedule.getByRole('heading', { level: 3 })).toContainText('(1/4)');
	const edit = schedule.getByRole('button', { name: 'Edit item 1: Example Withholding Agent' });
	await expect(schedule.getByRole('listitem')).toContainText('25.00');
	await expect(schedule.getByRole('textbox')).toHaveCount(0);
	await schedule.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
	await schedule.screenshot({ path: testInfo.outputPath('2551m-credit-summary-narrow.png'), animations: 'disabled' });
	await edit.click();
	const drawer = page.getByRole('dialog', { name: 'Schedule 1 · Tax withheld claimed as tax credit' });
	await expect(drawer).toHaveAttribute('data-side', 'right');
	await drawer.getByRole('textbox', { name: 'Applied to current period' }).fill('40');
	await drawer.getByRole('button', { name: 'Update', exact: true }).click();
	await expect(edit).toBeFocused();
	await expect(schedule.getByRole('listitem')).toContainText('40.00');
	await expect(schedule.getByRole('status', { name: 'Total applied to the current period' })).toHaveText('40.00');
});

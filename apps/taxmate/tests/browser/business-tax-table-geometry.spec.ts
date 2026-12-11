import { expect, test, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

async function openForm(page: Page, code: string, values?: Record<string, string>) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await page.setViewportSize({ width: 1440, height: 960 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, values ? [{
		id: 'table-geometry', taxpayerId, formCode: code, returnPeriod: '2019-07-01',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}] : []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?${values ? 'return=table-geometry' : 'new=true'}`);
	const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace`, exact: true });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible();
	return workspace;
}

async function narrowViewport(page: Page, width: number) {
	await page.setViewportSize({ width, height: 960 });
	if (await page.locator('aside.sidebar').getAttribute('data-mobile-open') === 'true') {
		await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
	}
}

test('BIR item suffixes stay attached at desktop and narrow widths', async ({ page }) => {
	const workspace = await openForm(page, '2550Qv2024');
	await goToReturnPage(page, 2);
	const item = workspace.getByRole('table', { name: /allowable input tax/i })
		.getByRole('cell', { name: '38B', exact: true });
	await expect(item).toBeVisible();

	for (const width of [1440, 390, 320]) {
		if (width < 1440) await narrowViewport(page, width);
		const lines = await item.evaluate(cell => {
			const range = document.createRange();
			range.selectNodeContents(cell);
			return new Set(Array.from(range.getClientRects(), rect => rect.top)).size;
		});
		expect(lines, `item 38B at ${width}px`).toBe(1);
	}
});

test('paired VAT input and result are both in the visible mobile table', async ({ page }) => {
	const workspace = await openForm(page, '2550Qv2024');
	await goToReturnPage(page, 2);
	await narrowViewport(page, 320);
	const table = workspace.getByRole('table', { name: 'Part IV — Sales and output tax' });
	const result = table.getByRole('status', { name: '31B Output VAT on VATable sales', exact: true });
	await expect(table.getByRole('textbox', { name: '31A VATable sales', exact: true })).toBeVisible();
	await expect(result).toBeVisible();
	const fits = await result.evaluate(output => {
		const pane = output.closest<HTMLElement>('.schedule-viewport')!;
		return pane.scrollWidth <= pane.clientWidth && output.getBoundingClientRect().right <= pane.getBoundingClientRect().right;
	});
	expect(fits).toBe(true);
});

test('stock entry summaries and their numbered total fit a narrow editor', async ({ page }) => {
	const workspace = await openForm(page, '2552v2018', {
		'frm2552:txtPg1I1Month': '07', 'frm2552:txtPg1I1Day': '01', 'frm2552:txtPg1I1Year': '2019',
		'frm2552:rdoPg1I11Transaction': 'LSE',
		'frm2552:txtPg2Pt5Sch1Seller1': 'Example seller',
		'frm2552:txtPg2Pt5Sch1TaxBase1': '250000'
	});
	await goToReturnPage(page, 2);
	const schedule = workspace.getByRole('region', { name: /^Part V · Details of taxable transactions · Schedule 1 ·/ });
	const total = workspace.locator('[id="frm2552:txtPg2Pt5Sch1TaxDueTot"]');
	await expect(total).toHaveCount(1);
	await expect(schedule.getByRole('listitem')).toContainText('Example seller');

	await narrowViewport(page, 390);
	const fits = () => total.evaluate(output => {
		const paper = output.closest('.paper-sheet')!.getBoundingClientRect();
		const position = output.getBoundingClientRect();
		return position.left >= paper.left && position.right <= paper.right;
	});
	await expect.poll(fits).toBe(true);

	const row = schedule.getByRole('listitem');
	const first = (await row.getByText('1', { exact: true }).boundingBox())!.x;
	const footer = total.locator('xpath=ancestor::div[contains(@class,"drawer-entry-total")]');
	const item = footer.getByText('6', { exact: true });
	await expect(footer.getByText(/^Total tax due/)).toBeVisible();
	expect(Math.abs((await item.boundingBox())!.x - first)).toBeLessThanOrEqual(1);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('revised VAT Schedule 2 aligns unnumbered amounts with the section heading', async ({ page }, testInfo) => {
	const workspace = await openForm(page, '2550Qv2024');
	await goToReturnPage(page, 3);
	const heading = workspace.getByRole('heading', { name: 'Schedule 2 — Input tax attributable to exempt sales', exact: true });
	const table = workspace.getByRole('table', { name: 'Schedule 2 — Input tax attributable to exempt sales' });
	const row = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Directly attributable input tax', exact: true }) });

	for (const width of [1440, 390, 320]) {
		if (width < 1440) await narrowViewport(page, width);
		await expect(row.getByRole('cell')).toHaveCount(1);
		const labelInset = await row.getByRole('rowheader').evaluate(label =>
			label.getBoundingClientRect().left + parseFloat(getComputedStyle(label).paddingInlineStart)
		);
		expect(labelInset).toBeCloseTo((await heading.boundingBox())!.x, 0);
		await table.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await table.screenshot({ path: testInfo.outputPath(`2550q-2024-schedule-2-${width}.png`), animations: 'disabled' });
	}
});

test('2553 shows one rate column for both fixed and editable rates', async ({ page }, testInfo) => {
	const workspace = await openForm(page, '2553', {
		'frm2553:txt14B': 'OT012', 'frm2553:txt14C': '1000', 'frm2553:txt14DOverride': '5',
		'frm2553:txt15B': 'OT010', 'frm2553:txt15C': '1000',
	});
	const table = workspace.getByRole('table', { name: 'Part II · Taxable transactions', exact: true });
	await expect(table.getByRole('columnheader')).toHaveText(['Item', 'ATC', 'Taxable amount', 'Rate (%)', 'Tax due']);
	const editable = table.locator('[id="frm2553:txt14DOverride"]');
	await expect(editable).toHaveValue('5');
	await expect(editable).toHaveCSS('text-align', 'end');
	await expect(table.locator('[id="frm2553:txt14D"]')).toHaveCount(0);
	await expect(table.locator('[id="frm2553:txt15D"]')).toBeVisible();
	await editable.fill('7');
	await expect(table.locator('[id="frm2553:txt14E"]')).toHaveText('70.00');
	for (const width of [1440, 390]) {
		if (width !== 1440) await narrowViewport(page, width);
		const viewport = table.locator('xpath=..');
		await viewport.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await viewport.screenshot({ path: testInfo.outputPath(`2553-rate-column-${width}.png`), animations: 'disabled' });
	}
});


for (const [code, menuPage, title, values] of [
	['2551', 1, 'Part II · Taxable transactions', { 'frm2551:txtTax14B': 'PT010', 'frm2551:txtTax14C': '12345678.90' }],
	['2551M', 1, 'Part II · Taxable transactions', { percentageAtcRows: '2', atcCode1: 'PT010', txtTaxableAmount1: '12345678.90' }],
	['2551Qv2018', 2, 'Schedule 1 · Computation of tax', { drpATC1: '1', txtATCAmt1: '12345678.90' }],
	['2553', 1, 'Part II · Taxable transactions', { 'frm2553:txt14B': 'OT012', 'frm2553:txt14C': '12345678.90', 'frm2553:txt14DOverride': '5' }],
] as const) {
	test(`${code} keeps the entire ATC entry visible on mobile`, async ({ page }, testInfo) => {
		const workspace = await openForm(page, code, values as Record<string, string>);
		if (menuPage !== 1) await goToReturnPage(page, menuPage);
		const viewport = workspace.getByRole('region', { name: `${title} columns`, exact: true });
		const table = viewport.getByRole('table', { name: title, exact: true });
		const row = table.getByRole('row').filter({ has: page.getByRole('combobox', { name: /(?:row 1|item 14) ATC$/i }) });
		for (const width of [390, 320]) {
			await narrowViewport(page, width);
			await expect.poll(() => viewport.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
			await expect(row.getByRole('combobox', { name: /ATC$/i })).toBeVisible();
			await expect(row.getByText('Taxable amount', { exact: true })).toBeVisible();
			await expect(row.getByText('Rate (%)', { exact: true })).toBeVisible();
			await expect(row.getByText('Tax due', { exact: true })).toBeVisible();
			await expect(row.getByRole('status', { name: /tax due$/i })).toBeVisible();
			if (code === '2551Qv2018') {
				const atc = row.getByRole('combobox', { name: /ATC$/i });
				const amount = row.getByRole('textbox', { name: /taxable amount$/i });
				await atc.press('Tab');
				await expect(amount).toBeFocused();
				await amount.press('Shift+Tab');
				await expect(atc).toBeFocused();
				const bounds = (await atc.boundingBox())!;
				expect(bounds.x).toBeGreaterThanOrEqual(0);
				expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
				await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
			}
			if (code === '2551M') await expect(table.getByRole('button', { name: 'Remove row 2' })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			await row.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
			await row.screenshot({ path: testInfo.outputPath(`${code}-mobile-atc-${width}.png`), animations: 'disabled' });
		}
	});
}

import { expect, test, type Page } from '@playwright/test';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { seedWorkspace, taxpayerId } from './fixtures';

async function openPackagedPrint(page: Page, code: string, fields: Record<string, string>) {
	const values = Object.fromEntries(Object.entries(fields).map(([field, value]) => [`frm${code}:${field}`, value]));
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'schedule-grid', taxpayerId, formCode: code, returnPeriod: '', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=schedule-grid`);
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const delegate = bridge.invoke;
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-schedule-grid-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'scheduleGridPrint', args.request);
				return { status: 'exported', path: '/tmp/taxmate-schedule-grid-test.pdf' };
			}
			return delegate(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'scheduleGridPrint') as PdfExportRequest);
	const print = await page.context().newPage();
	await print.setContent(html);
	await print.emulateMedia({ media: 'print' });
	return print;
}

test('petroleum continuation shows the printed product and aligns the nested tax due total', async ({ page }) => {
	const print = await openPackagedPrint(page, '2200Pv2020', {
		returnDate: '2024-03-10',
		paymentManner: 'actual',
		'schedule1:count': '2',
		'schedule1:1:atc': 'XP010',
		'schedule1:1:place': 'Training Bulk Terminal C',
		'schedule1:1:local': '2125',
		'schedule1:1:rateOverride': '10.1',
		'schedule1:1:imported': '420',
		'schedule1:2:atc': 'XP140',
		'schedule1:2:place': 'Training Bulk Terminal D',
		'schedule1:2:local': '4810',
		'schedule1:2:rateOverride': '6.1'
	});
	const schedule = print.locator('.packaged-schedule-continuation');
	const first = schedule.locator('tr[data-packaged-schedule-record="1"]');
	for (const value of ['XP010', 'Lubricating oils', 'Litre']) {
		await expect(first.getByText(value, { exact: true })).toBeVisible();
	}
	await expect(first.locator('[data-workpaper-field$=":effectiveRate"]')).toHaveText('10.1');
	const due = await first.getByText('25,704.50', { exact: true }).locator('..').boundingBox();
	const total = await schedule.locator('td[data-package-total]').boundingBox();
	expect(due).not.toBeNull();
	expect(total).not.toBeNull();
	expect(Math.abs(due!.x - total!.x)).toBeLessThan(3);
	expect(Math.abs(due!.width - total!.width)).toBeLessThan(3);
	const overflowingHeadings = await schedule.locator('thead :is(td, th)').evaluateAll(cells => cells.flatMap(cell => {
		const bounds = cell.getBoundingClientRect();
		const text = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, {
			acceptNode: node => node.textContent?.trim() && node.parentElement?.closest('td, th') === cell
				? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
		});
		const overflowing: string[] = [];
		while (text.nextNode()) {
			const range = document.createRange();
			range.selectNodeContents(text.currentNode);
			if ([...range.getClientRects()].some(box => box.left < bounds.left - 1 || box.right > bounds.right + 1)) {
				overflowing.push(text.currentNode.textContent!.trim());
			}
		}
		return overflowing;
	}));
	expect(overflowingHeadings).toEqual([]);
});

test('mineral continuation keeps the source product identity visible in both bands', async ({ page }) => {
	const print = await openPackagedPrint(page, '2200Mv2018', {
		returnDate: '2019-03-10',
		paymentManner: 'actual',
		'schedule1:count': '1',
		'schedule1:1:atc': 'XM020',
		'schedule1:1:place': 'Training Site 03',
		'schedule1:1:localTaxableValue': '155000',
		'schedule1:1:importedTaxableValue': '75500',
		'schedule1:1:importedRate': '4'
	});
	const schedule = print.locator('.packaged-schedule-continuation');
	for (const band of ['0', '1']) {
		const row = schedule.locator(`[data-packaged-schedule-band="${band}"] tr[data-packaged-schedule-record="1"]`);
		await expect(row.getByText('XM020', { exact: true })).toBeVisible();
		await expect(row.getByText('Non-metallic minerals and quarry resources', { exact: true })).toBeVisible();
	}
	const taxableInput = print.locator('[id="frm2200M:txtSched1_VOMRITaxableA9"]');
	await expect(taxableInput).toHaveCount(1);
	expect(await taxableInput.evaluate(element => element.closest('table')?.id)).toBe('sched1VOMRITaxable');
});

test('October 2002 mineral schedules keep headings, ATC, and tax totals within their tracks', async ({ page }) => {
	const print = await openPackagedPrint(page, '2200M', {
		returnDate: '2015-03-10',
		'schedule1:count': '1',
		'schedule1:1:atc': 'XM020',
		'schedule1:1:place': 'Training Site 03',
		'schedule1:1:localTaxableValue': '155000',
		'schedule1:1:importedTaxableValue': '75500'
	});
	const source = print.locator('[data-packaged-code="2200M"][data-source-page="2"]');
	const headings = source.getByText('Adjustment per Final', { exact: true });
	await expect(headings).toHaveCount(2);
	const attachment = print.locator('.packaged-schedule-continuation');
	const record = attachment.locator('tr[data-packaged-schedule-record="1"]');
	const attachmentAdjustment = attachment.getByText('Adjustment per Final', { exact: true });
	const recordValues = ['XM020', '155,000.00', '75,500.00'].map(value => record.getByText(value, { exact: true }));
	for (const label of [...await headings.all(), attachmentAdjustment, ...recordValues]) {
		const gap = await label.evaluate(element => {
			const cell = element.closest('td')!.getBoundingClientRect();
			const text = document.createRange();
			text.selectNodeContents(element);
			const bounds = text.getBoundingClientRect();
			return Math.min(bounds.left - cell.left, cell.right - bounds.right);
		});
		expect.soft(gap).toBeGreaterThan(1);
	}
	const firstDue = (await source.locator('[id="frm2200M:txtL2"]').boundingBox())!;
	const otherDue = (await source.locator('[id="frm2200M:txtsched1L0"]').boundingBox())!;
	const total = (await source.locator('[id="frm2200M:totalTaxDue"]').boundingBox())!;
	for (const due of [firstDue, otherDue]) {
		expect.soft(Math.abs(due.x - total.x)).toBeLessThan(1);
		expect.soft(Math.abs(due.width - total.width)).toBeLessThan(1);
	}
});

for (const paperSize of ['letter', 'legal']) {
	test(`October 2002 mineral attachment fits large amounts on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
		const print = await openPackagedPrint(page, '2200M', {
			returnDate: '2015-03-10',
			paymentManner: 'actual',
			'schedule1:count': '1',
			'schedule1:1:atc': 'XM020',
			'schedule1:1:place': 'Training Site 03',
			'schedule1:1:localTaxableValue': '15500000',
			'schedule1:1:importedTaxableValue': '7550000',
			'schedule1:1:importedRate': '4'
		});
		const schedule = print.locator('[data-workpaper-code="2200M"] .packaged-source-schedule');
		const row = schedule.locator('tr[data-packaged-schedule-record="1"]');
		for (const amount of ['15,500,000.00', '7,550,000.00', '310,000.00', '302,000.00', '612,000.00']) {
			const value = row.getByText(amount, { exact: true });
			await expect(value).toBeVisible();
			const [left, right] = await value.evaluate(element => {
				const cell = element.closest('td')!.getBoundingClientRect();
				const range = document.createRange();
				range.selectNodeContents(element);
				const text = range.getBoundingClientRect();
				return [text.left - cell.left, cell.right - text.right];
			});
			expect.soft(left, amount).toBeGreaterThan(0);
			expect.soft(right, amount).toBeGreaterThan(0);
		}
		await expect(schedule.locator('tfoot').getByText('612,000.00', { exact: true })).toBeVisible();
	});
}

test('January 2018 mineral schedule aligns every imported tax due field with its total', async ({ page }) => {
	const print = await openPackagedPrint(page, '2200Mv2018', {
		returnDate: '2019-03-10',
		'schedule1:count': '2',
		'schedule1:1:atc': 'XM010',
		'schedule1:1:taxableVolume': '2',
		'schedule1:2:atc': 'XM020',
		'schedule1:2:localTaxableValue': '5000',
		'schedule1:2:importedTaxableValue': '2500'
	});
	const source = print.locator('[data-packaged-code="2200Mv2018"][data-source-page="2"]');
	const total = (await source.locator('[id="frm2200M:TotalExciseTaxDue"]').boundingBox())!;
	const dues = source.locator('#sched1TableCont [id^="frm2200M:txtSched1_TotalTaxDue"]');
	await expect(dues).toHaveCount(11);
	for (const due of await dues.all()) {
		const box = (await due.boundingBox())!;
		expect.soft(Math.abs(box.x - total.x)).toBeLessThan(1);
		expect.soft(Math.abs(box.width - total.width)).toBeLessThan(1);
		expect.soft(await due.evaluate(element => getComputedStyle(element).textAlign)).toBe('right');
	}
});

test('automobile continuation keeps the hybrid row within the headed excise column', async ({ page }) => {
	const print = await openPackagedPrint(page, '2200ANv2018', {
		returnDate: '2024-03-10',
		paymentManner: 'actual',
		'schedule1a:count': '2',
		'schedule1a:1:atc': 'XG022',
		'schedule1a:1:taxableValue': '700000',
		'schedule1a:1:taxableUnits': '1',
		'schedule1a:1:rateOverride': '11',
		'schedule1a:2:atc': 'XG065',
		'schedule1a:2:taxableValue': '1100000',
		'schedule1a:2:taxableUnits': '2',
		'schedule1a:2:rateOverride': '3'
	});
	const schedule = print.locator('.packaged-schedule-continuation');
	const duty = schedule.locator('tr[data-packaged-schedule-record] .workpaper-number[data-workpaper-field$=":due"]');
	await expect(duty).toHaveText(['77,000.00', '33,000.00']);
	const header = await schedule.getByText('Basic Excise Tax Due', { exact: true }).locator('..').boundingBox();
	expect(header).not.toBeNull();
	for (const amount of await duty.all()) {
		const box = await amount.boundingBox();
		expect(box).not.toBeNull();
		expect(box!.x + box!.width).toBeLessThanOrEqual(header!.x + header!.width);
		expect(Math.abs(box!.x + box!.width - header!.x - header!.width)).toBeLessThan(6);
	}
});

test('July 1999 stock return prints clean stock and expense tables on pages 3 and 4', async ({ page }) => {
	const print = await openPackagedPrint(page, '1707', {
		transactionDate: '2017-08-29',
		atc: 'II030',
		transactionKind: 'cash',
		stockRows: '2',
		stockName1: 'Illustrative Share Issuer 1 Renewable Infrastructure and Logistics Holdings Corporation',
		stockQuantity1: '250',
		stockCertificate1: 'SAMPLE-SC-01',
		stockValue1: '168000',
		stockName2: 'Illustrative Share Issuer 2',
		stockQuantity2: '500',
		stockCertificate2: 'SAMPLE-SC-02',
		stockValue2: '82500',
		costRows: '2',
		costParticulars1: 'Illustrative transfer and acquisition cost allocation 1 for the sample share portfolio',
		costAmount1: '40000',
		costParticulars2: 'Illustrative transfer and acquisition cost allocation 2 for the sample share portfolio',
		costAmount2: '14500'
	});
	const pages = print.locator('.withholding-print-page');
	await expect(pages).toHaveCount(4);
	const sourceSchedule = pages.nth(1).locator('#formPaper');
	const frameInsets = (paper: typeof sourceSchedule) => paper.evaluate(element => {
		const bounds = element.getBoundingClientRect();
		const frame = element.closest('.withholding-print-page')!.getBoundingClientRect();
		return { left: bounds.left - frame.left, right: frame.right - bounds.right };
	});
	const sourceInsets = await frameInsets(sourceSchedule);
	for (const [index, name, amountColumn, total] of [
		[2, /Schedule 1 Description of Shares of Stock/, 3, '250,500.00'],
		[3, /Schedule 2 Schedule of Cost and Other Allowable Expenses/, 1, '54,500.00']
	] as const) {
		const continuation = pages.nth(index).locator('.return-workpaper');
		const title = continuation.getByRole('heading', { name });
		await expect(title).toBeVisible();
		await expect(continuation.getByRole('heading', { level: 1 })).toBeHidden();
		const insets = await frameInsets(continuation);
		expect(Math.abs(insets.left - sourceInsets.left)).toBeLessThan(1);
		expect(Math.abs(insets.right - sourceInsets.right)).toBeLessThan(1);
		expect((await title.boundingBox())!.y - (await continuation.boundingBox())!.y).toBeLessThan(3);

		const schedule = continuation.locator('.packaged-schedule-band');
		const records = schedule.locator('tr[data-packaged-schedule-record]');
		const subtotal = schedule.locator('[data-package-total]');
		await expect(records).toHaveCount(2);
		await expect(schedule.locator('thead tr:first-child > td')).toHaveCount(4);
		await expect(records.first().locator(':scope > td')).toHaveCount(4);
		await expect(subtotal).toHaveText(total);
		await expect(subtotal).toHaveCSS('background-color', 'rgb(220, 220, 220)');
		const rightEdge = await records.first().locator(`[data-package-column="${amountColumn}"]`).evaluate(cell => cell.getBoundingClientRect().right);
		const subtotalEdge = await subtotal.evaluate(cell => cell.getBoundingClientRect().right);
		expect(Math.abs(subtotalEdge - rightEdge)).toBeLessThan(1);
	}
	const sourceAmount = await sourceSchedule.locator('#tblSched2 thead td').filter({ hasText: /^\s*Amount\s*$/ }).boundingBox();
	const continuationAmount = await pages.nth(3).locator('#tblSched2 thead td').filter({ hasText: /^\s*Amount\s*$/ }).boundingBox();
	expect(Math.abs(sourceAmount!.x - continuationAmount!.x)).toBeLessThan(2);
	expect(Math.abs(sourceAmount!.width - continuationAmount!.width)).toBeLessThan(2);
});

test('January 2018 stock return fits schedule headings and keeps declaration fields on page one', async ({ page }) => {
	const print = await openPackagedPrint(page, '1707v2018', {
		transactionDate: '2020-08-29',
		atc: 'IC110',
		corporationType: 'foreign',
		transactionKind: 'cash',
		signatory: 'Jordan Sample',
		designation: 'Authorized Representative',
		stockRows: '1',
		stockName1: 'Illustrative Share Issuer',
		stockQuantity1: '250',
		stockCertificate1: 'SAMPLE-SC-01',
		stockValue1: '215000',
		costRows: '1',
		costParticulars1: 'Illustrative transfer and acquisition costs',
		costAmount1: '59500'
	});
	const pages = print.locator('.withholding-print-page');
	await expect(pages).toHaveCount(2);
	await expect(pages.nth(1)).not.toContainText('Return continuation');
	await expect(pages.nth(0).locator('[id="frm1707:txtPg1Pt4NonIndiv"]')).toHaveValue('Jordan Sample');
	await expect(pages.nth(0).locator('[data-packaged-field="frm1707v2018:designation"]')).toHaveText('Authorized Representative');
	await expect(pages.nth(0).locator('[data-packaged-field="frm1707v2018:corporationType"]')).toHaveText('Foreign');
	const stockName = pages.nth(1).locator('[id="frm1707:txtPg2P4Sch2NameOfCorpStock1"]');
	await expect(stockName).toHaveValue('Illustrative Share Issuer');
	await expect(stockName.locator('xpath=ancestor::tr[1]/td')).toHaveCount(2);
	const nameBox = await stockName.boundingBox();
	const paper = await pages.nth(1).locator('#formPaper').boundingBox();
	expect(nameBox!.x + nameBox!.width).toBeLessThanOrEqual(paper!.x + paper!.width);
	const stockBody = pages.nth(1).locator('table:has(> :is(tbody, tr) [id="frm1707:txtPg2P4Sch2NoOfShares1"])').last();
	const stockHeader = stockBody.locator('xpath=preceding-sibling::table[1]');
	await expect(stockHeader.locator('tr > td')).toHaveCount(4);
	const sharesHeading = await stockHeader.getByText('No. of Shares', { exact: true }).locator('..').boundingBox();
	const sharesInput = await stockBody.locator('[id="frm1707:txtPg2P4Sch2NoOfShares1"]').locator('..').boundingBox();
	expect(Math.abs(sharesHeading!.x - sharesInput!.x)).toBeLessThan(1);
	const installmentEdges = await pages.nth(1).locator('input[id^="frm1707:txtPg2P4Sch1"]').evaluateAll(inputs =>
		inputs.map(input => input.getBoundingClientRect().right)
	);
	expect(installmentEdges).toHaveLength(9);
	expect(Math.max(...installmentEdges) - Math.min(...installmentEdges)).toBeLessThan(1);
});

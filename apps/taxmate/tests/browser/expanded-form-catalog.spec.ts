import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

const formsPath = '/ebirforms/taxpayers/' + taxpayerId + '/forms';
const capitalPaymentArtwork = new Map([
	['1706', 'Part III - Details of Payment'],
	['1707', 'Part III - Details of Payment'],
	['1707v2018', 'Part III - Details of Payment, items 19–22']
]);
const legacyExciseArtwork = new Map([
	['2200A', 'for-printing-2200-a-pg1.png'],
	['2200S', 'for-printing-2200-s-pg1.png'],
	['2200T', 'for-printing-2200-t-pg1.png']
]);
const newRevisions = [
	'1704', '1706', '1707', '1707v2018', '1707v2021', '1707A', '1707Av2021',
	'1800', '1800v2018', '1801', '1801v2018', '2000', '2000v2018', '2000OT', '2000OTv2018',
	'2200A', '2200Av2020', '2200AN', '2200ANv2018', '2200Cv2018', '2200M', '2200Mv2018',
	'2200P', '2200Pv2020', '2200S', '2200T', '2200Tv2020'
];

async function capturePdfRequest(page: Page) {
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-expanded-form-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'expandedFormPdf', args.request);
				return { status: 'exported', path: '/tmp/taxmate-expanded-form-test.pdf' };
			}
			return previous(command, args);
		};
	});
}

async function verifyEditorPages(page: Page, path: (index: number) => string) {
	const editor = page.locator('.business-tax-paper');
	const pager = page.getByRole('navigation', { name: 'Return pages' });
	const next = pager.getByRole('button', { name: 'Next page' });
	const previous = pager.getByRole('button', { name: 'Previous page' });
	for (let index = 1; index <= 30; index++) {
		await expect(editor.getByRole('heading', { level: 2 }).first()).toBeVisible();
		await expect(editor.getByRole('region', { name: /details of payment/i })).toHaveCount(0);
		const geometry = await editor.evaluate(element => ({
			paper: element.getBoundingClientRect().width,
			scroll: element.scrollWidth,
			document: document.documentElement.scrollWidth,
			viewport: window.innerWidth
		}));
		expect(geometry.scroll).toBeLessThanOrEqual(geometry.paper + 2);
		expect(geometry.document).toBeLessThanOrEqual(geometry.viewport + 1);
		if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') await editor.screenshot({ path: path(index) });
		if (!(await next.isVisible()) || !(await next.isEnabled())) {
			for (let remaining = index - 1; remaining > 0; remaining--) {
				const url = page.url();
				await previous.click();
				await expect(page).not.toHaveURL(url);
			}
			return;
		}
		const url = page.url();
		await next.click();
		await expect(page).not.toHaveURL(url);
	}
	throw new Error('The editor did not reach its last page.');
}

test.describe.configure({ mode: 'parallel' });
test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

for (const code of newRevisions) {
	test(code + ' opens, validates, saves, reopens and prints its own packaged template', async ({ page, context }, info) => {
		test.setTimeout(90_000);
		await seedWorkspace(page, 'light', 'loaded', {}, []);
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto(formsPath);
		await page.getByRole('button', { name: 'Create return', exact: true }).click();
		await page.getByRole('combobox', { name: 'Search BIR forms' }).fill(code);
		await page.getByRole('option').and(page.locator('[data-taxmate-agent="BIR Form ' + code + '"]')).click();
		const editor = page.locator('.business-tax-paper');
		await expect(editor).toBeVisible({ timeout: 15_000 });
		const sheets = editor.getByLabel(/sheets? attached/i).first();
		await expect(sheets).toBeVisible();
		await sheets.fill('7');
		await sheets.press('Tab');
		await page.getByRole('button', { name: 'Validate', exact: true }).click();
		await expect(page.locator('.eq-errors')).toBeVisible();
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(formsPath);
		await openSavedReturn(page);
		await expect(sheets).toHaveValue('7');
		await verifyEditorPages(page, i => info.outputPath(code + '-desktop-' + i + '.png'));
		await page.setViewportSize({ width: 390, height: 844 });
		const sidebar = page.locator('aside.sidebar');
		if (await sidebar.getAttribute('data-mobile-open') === 'true') {
			await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
		}
		await page.keyboard.press('Escape');
		await expect.poll(async () => (await sidebar.boundingBox())?.x ?? 0).toBeLessThan(-245);
		await verifyEditorPages(page, i => info.outputPath(code + '-narrow-' + i + '.png'));
		await capturePdfRequest(page);
		await page.getByRole('button', { name: 'More return actions', exact: true }).click();
		await page.getByRole('menuitem', { name: 'Print PDF', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible({ timeout: 25_000 });
		const request = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
		expect(request.formCode).toBe(code);
		if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') await writeFile(info.outputPath(code + '-request.json'), JSON.stringify(request));

		const print = await context.newPage();
		await print.setViewportSize({ width: 1000, height: 1350 });
		try {
			await print.setContent(request.html);
			await print.emulateMedia({ media: 'print' });
			await print.evaluate(() => document.fonts.ready);
			const content = print.locator(`[data-packaged-code="${code}"]`);
			const frames = print.locator('.withholding-print-page');
			expect(await content.count()).toBeGreaterThan(0);
			await expect(content.first().locator('img').first()).toHaveAttribute('src', /^data:image\//);
			const paymentArtwork = code === '1800v2018' ? 'Part III - Details of Payment, items 20–23' : capitalPaymentArtwork.get(code);
			if (paymentArtwork) {
				await expect(content.first().getByRole('img', { name: paymentArtwork, exact: true })).toBeVisible();
			} else if (code === '1707v2021') {
				await expect(content.first().getByText(/details of payment/i)).toBeVisible();
			} else {
				await expect(print.locator('[data-package-payment]:visible')).toHaveCount(0);
			}
			const artworkName = legacyExciseArtwork.get(code);
			if (artworkName) {
				const pageArtwork = content.first().locator('.packaged-image-coordinate-layer > img');
				const bundled = await readFile(new URL(`../../static/forms/excise/${code.toLowerCase()}/${artworkName}`, import.meta.url));
				await expect(pageArtwork).toHaveCount(1);
				await expect(pageArtwork).toBeVisible();
				expect((await pageArtwork.getAttribute('src'))?.split(',')[1] === bundled.toString('base64')).toBe(true);
				await expect(content.first().locator('[data-packaged-artwork-slice]')).toHaveCount(0);
			}
			await expect(print.locator('script, iframe, object, embed')).toHaveCount(0);
			const exportedValues = await print.locator('[data-packaged-field], [data-workpaper-field]').evaluateAll(fields =>
				fields.map(field => field instanceof HTMLInputElement ? field.value : field.textContent?.trim()));
			expect(exportedValues).toContain('7');
			const bounds = await frames.evaluateAll(pages => pages.map(frame => {
				const area = frame.getBoundingClientRect();
				const workpaper = frame.querySelector('.return-workpaper, .packaged-print-page')!.getBoundingClientRect();
				const header = frame.querySelector('.withholding-page-header')!.getBoundingClientRect();
				const footer = frame.querySelector('.withholding-page-footer')!.getBoundingClientRect();
				return { left: workpaper.left - area.left, right: area.right - workpaper.right,
					top: workpaper.top - header.bottom, bottom: footer.top - workpaper.bottom };
			}));
			for (const pageBounds of bounds) {
				for (const inset of Object.values(pageBounds)) expect(inset).toBeGreaterThanOrEqual(-1);
			}
			const path = info.outputPath(code + '.pdf');
			await print.pdf({ path, preferCSSPageSize: true, printBackground: true, tagged: true });
			const extracted = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' });
			expect(extracted).toContain('Page 1 of ');
			expect(extracted).not.toContain('file://');
			expect(extracted.trimEnd().split('\f').length).toBe(await frames.count());
		} finally {
			await print.close();
		}
	});
}

const documentaryCases: { code: string; due: string; surchargeId: string; values: Record<string, string> }[] = [
	{
		code: '2000', due: '55.00', surchargeId: 'frm2000:txtTax18A',
		values: {
			'frm2000:txtMonth1': '06', 'frm2000:txtDate': '30', 'frm2000:txtForYr': '2017',
			'frm2000:optSection': 'A', 'frm2000:txtATC': 'DS101', 'frm2000:txt12B': '10000'
		}
	},
	{
		code: '2000v2018', due: '80.00', surchargeId: 'frm2000:txtTax17A',
		values: {
			'frm2000:txtMonth': '07', 'frm2000:txtYear': '2025', 'frm2000:optMode': 'Mode2',
			dstStampRows: '1', drpATCCode0: 'DS101', 'frm2000:sched1:txtTaxBase0': '10000'
		}
	},
	{
		code: '2000OT', due: '42.50', surchargeId: 'frm2000OT:txtTax19A',
		values: {
			'frm2000_OT:txtDateMonth': '06', 'frm2000_OT:txtDateDay': '30', 'frm2000_OT:txtDateYear': '2017',
			'frm2000OT:txtATC': 'DO102', 'frm2000OT:NatureOfTrans': 'shares',
			'frm2000OT:txtSeller': 'Example Seller', 'frm2000OT:txtTINS': '001-234-567-00008',
			'frm2000OT:txtBuyer': 'Example Buyer', 'frm2000OT:txtTINB': '002-345-678-00009',
			'frm2000OT:txt12G': 'Example Holdings', 'frm2000OT:txt12I': '100', 'frm2000OT:txt12K': '10000'
		}
	},
	{
		code: '2000OTv2018', due: '2,270.00', surchargeId: 'frm2000OT:txtTax20A',
		values: {
			'frm2000OT:txtTransactionDate': '2024-06-30', 'frm2000OT:ATC': 'DO122',
			'frm2000OT:txtRDOCode': '040', 'frm2000OT:optParty': '2', 'frm2000OT:txtOtherName': 'Example Buyer',
			'frm2000OT:txtOtherTIN': '002-345-678-00009', 'frm2000OT:rbTransNature': 'capital',
			'frm2000OT:txtRealLocation': 'Example Street, Example City', dstOnceRealRows: '1',
			'frm2000OT:sched1A:txtLoc0': 'Example Street', 'frm2000OT:sched1A:txtFMVCol10': '100000',
			'frm2000OT:sched1A:txtFMVCol20': '150001', 'frm2000OT:Sched2:txtGrossSellingPrice': '130000'
		}
	}
];

for (const { code, due, surchargeId, values } of documentaryCases) {
	test(code + ' validates and prints a calculated amount from a populated draft', async ({ page, context }, info) => {
		await seedWorkspace(page, 'dark', 'loaded', {}, [{
			id: 'populated-return', formCode: code, taxpayerId, status: 'Draft',
			finalFlag: '0', updatedAt: 1794441600000, returnPeriod: '', values
		}]);
		await page.goto(formsPath);
		await openSavedReturn(page);
		const surcharge = page.locator(`.business-tax-paper input[id="${surchargeId}"]`);
		await surcharge.fill('5');
		await surcharge.press('Tab');
		await page.getByRole('button', { name: 'Validate', exact: true }).click();
		await expect(page.getByRole('region', { name: `BIR Form ${code} workspace` }).getByText('Return passed validation.', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(formsPath);
		await openSavedReturn(page);
		await expect(surcharge).toHaveValue(/5/);
		await capturePdfRequest(page);
		await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible({ timeout: 25_000 });
		const { html } = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
		const print = await context.newPage();
		try {
			await print.setContent(html);
			await print.emulateMedia({ media: 'print' });
			const pdf = info.outputPath(code + '-populated.pdf');
			await print.pdf({ path: pdf, preferCSSPageSize: true });
			expect(execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' })).toContain(due);
		} finally {
			await print.close();
		}
	});
}

test('packaged excise copy prints archived payment values and aligns the amount', async ({ page, context }) => {
	const code = '2200ANv2018';
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'archived-payment',
		formCode: code,
		taxpayerId,
		status: 'Draft',
		finalFlag: '0',
		updatedAt: 1794441600000,
		returnPeriod: '',
		values: {
			'frm2200ANv2018:returnDate': '2024-04-18',
			'taxmate:vat-payment:26:bank': 'Fictional Bank',
			'taxmate:vat-payment:26:number': 'SAMPLE-CHECK',
			'taxmate:vat-payment:26:amount': '1234.50'
		}
	}]);
	await page.goto(formsPath + '/' + code + '?return=archived-payment');
	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
	const print = await context.newPage();
	try {
		await print.setContent(html);
		await print.emulateMedia({ media: 'print' });
		const front = print.locator('[data-packaged-code="2200ANv2018"][data-source-page="1"]');
		const image = front.getByRole('img', { name: 'Part IV - Details of Payment, items 25–28', exact: true });
		await expect(image).toBeVisible();
		const payment = image.locator('..');
		await expect(payment.locator('[data-packaged-field="taxmate:vat-payment:26:bank"]')).toHaveText('Fictional Bank');
		await expect(payment.locator('[data-packaged-field="taxmate:vat-payment:26:number"]')).toHaveText('SAMPLE-CHECK');
		const amount = payment.locator('[data-packaged-field="taxmate:vat-payment:26:amount"]');
		await expect(amount).toBeVisible();
		await expect(amount).toHaveText('1,234.50');
		await expect(amount).toHaveCSS('justify-content', 'end');
		const pdf = await print.pdf({ preferCSSPageSize: true, printBackground: true });
		const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' });
		expect(text).toMatch(/26A +Fictional Bank +26B +SAMPLE-CHECK +26C +26D +1,234\.50/);
	} finally {
		await print.close();
	}
});

test('monthly DST overflow uses the packaged Schedule 1 columns and keeps values together', async ({ page, context }) => {
	const code = '2000v2018';
	const values: Record<string, string> = {
		'frm2000:txtMonth': '07', 'frm2000:txtYear': '2025', 'frm2000:optMode': 'Mode2', dstStampRows: '64'
	};
	for (let row = 0; row < 64; row++) {
		values[`drpATCCode${row}`] = 'DS101';
		values[`frm2000:sched1:txtTaxBase${row}`] = String((row + 1) * 10000);
	}
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'dst-schedule-overflow', taxpayerId, formCode: code, returnPeriod: '',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + code + '?return=dst-schedule-overflow');
	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
	const print = await context.newPage();
	try {
		await print.setContent(html);
		await print.emulateMedia({ media: 'print' });
		const schedule = print.locator('table[data-packaged-schedule-source="#tblSched1"]');
		const panel = schedule.last().locator('xpath=..');
		const sourceHeaders = panel.locator('thead th');
		await expect(sourceHeaders).toHaveText(['ATC', 'Tax Base', 'Tax Rate', 'Tax Due']);
		await expect(sourceHeaders.first().locator('font')).toHaveText('ATC');
		await expect(sourceHeaders.first()).toHaveAttribute('colspan', '2');
		expect(await schedule.count()).toBeGreaterThan(1);
		const attachmentRows = await schedule.locator('tr[data-packaged-schedule-record]').evaluateAll(rows =>
			rows.map(row => Number(row.getAttribute('data-packaged-schedule-record')))
		);
		expect(attachmentRows).toEqual(Array.from({ length: 61 }, (_, index) => index + 4));
		const entry = schedule.last().locator('tbody tr', { hasText: '640,000.00' });
		await expect(entry).toContainText('4,800.00');
		await expect(entry.getByText('640,000.00')).toHaveCSS('text-align', 'right');
		await expect(entry.getByText('640,000.00')).toHaveCSS('white-space', 'nowrap');
		await expect(panel.locator('tfoot, table[data-package-footer]:not(:has(tfoot))').getByText('156,000.00', { exact: true })).toBeVisible();
		await expect(panel.locator('tfoot, table[data-package-footer]:not(:has(tfoot))')).toContainText('(To Item 14)');
		const pdf = await print.pdf({ preferCSSPageSize: true, printBackground: true });
		const pages = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' }).split('\f');
		expect(pages.some(text => text.includes('640,000.00') && text.includes('4,800.00') && text.includes('156,000.00'))).toBe(true);
	} finally {
		await print.close();
	}
});

test('April 2021 stock schedule prints the fourth-slot rollup and both native attachment tables', async ({ page, context }) => {
	const code = '1707v2021';
	const prefix = `frm${code}:`;
	const values: Record<string, string> = {
		[prefix + 'transactionDate']: '2024-08-29', [prefix + 'atc']: 'II030',
		[prefix + 'transactionKind']: 'cash', [prefix + 'stockRows']: '5'
	};
	for (let row = 1; row <= 5; row++) {
		values[prefix + 'stockName' + row] = `Sample Issuer ${row}`;
		values[prefix + 'stockQuantity' + row] = String(row * 100);
		values[prefix + 'stockCertificate' + row] = `CERT-SAMPLE-${row}`;
		values[prefix + 'stockValue' + row] = String(row * 10000 + 0.25);
	}
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'stock-schedule-overflow', taxpayerId, formCode: code, returnPeriod: '',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + code + '?return=stock-schedule-overflow');
	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
	const print = await context.newPage();
	try {
		await print.setContent(html);
		await print.emulateMedia({ media: 'print' });
		await expect(print.locator('[data-packaged-field="frm1707v2021:stockName4"]')).toHaveValue('OTHERS');
		await expect(print.locator('[data-packaged-field="frm1707v2021:stockValue4"]')).toHaveValue('90,000.50');
		const tables = print.locator('table[data-packaged-schedule-source="#Pg2Pt4S2Pop"]');
		await expect(tables).toHaveCount(2);
		await expect(tables.first().locator('tbody tr[data-packaged-schedule-record]')).toHaveCount(2);
		await expect(tables.first()).toContainText('D.1');
		await expect(tables.first()).toContainText('Sample Issuer 4');
		await expect(tables.last()).toContainText('CERT-SAMPLE-5');
		await expect(tables.last().locator('xpath=..').locator('tfoot, table[data-package-footer]:not(:has(tfoot))')).toContainText('90,000.50');
	} finally {
		await print.close();
	}
});

test('July 1999 donor schedules start on distinct source attachment pages', async ({ page }) => {
	const code = '1800';
	const values = {
		'frm1800:txtDateMonth': '06', 'frm1800:txtDateDay': '16', 'frm1800:txtDateYear': '2017',
		'frm1800:txtDonee1Name': 'Sample Recipient', 'frm1800:txtRelationshipDonee1': 'Child',
		'frm1800:scheduleA:1:particulars': 'Shares in Sample Orchard Cooperative', 'frm1800:scheduleA:1:relative': '260000',
		'frm1800:scheduleB:1:location': 'Sample Orchard Road, Example City',
		'frm1800:scheduleB:1:classification': 'Residential regular', 'frm1800:scheduleB:1:area': '120',
		'frm1800:scheduleB:1:taxDeclaration': 'DEMO-TD-001', 'frm1800:scheduleB:1:relative': '100000'
	};
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'donor-attachment-breaks', taxpayerId, formCode: code, returnPeriod: '',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + code + '?return=donor-attachment-breaks');
	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const sectionsByPage = await page.evaluate(() => {
		const { html } = Reflect.get(window, 'expandedFormPdf') as PdfExportRequest;
		const doc = new DOMParser().parseFromString(html, 'text/html');
		return [...doc.querySelectorAll('.withholding-print-page')].map(frame =>
			[...frame.querySelectorAll<HTMLElement>('[data-packaged-schedule]')].map(section => section.dataset.packagedSchedule));
	});
	expect(sectionsByPage).toEqual([[], [], [], ['Schedule A – Personal properties'], ['Schedule B – Real properties']]);
});

test('April 2021 annual gains attachment keeps nine long issuers and its subtotal on one sheet', async ({ page }) => {
	const code = '1707Av2021';
	const prefix = 'frm1707Av2021:';
	const values: Record<string, string> = {
		[prefix + 'yearEnded']: '2024-12-31', [prefix + 'periodKind']: 'C',
		[prefix + 'atc']: 'II030', [prefix + 'gainsRows']: '12'
	};
	for (let row = 1; row <= 12; row++) {
		values[prefix + 'gainsDate' + row] = `2024-${String(row).padStart(2, '0')}-15`;
		values[prefix + 'gainsStock' + row] = `Sample Growth Issuer ${row} Agricultural Equipment and Industrial Materials Holdings Corporation`;
		values[prefix + 'gainsPrice' + row] = String(62000 + row * 4500);
		values[prefix + 'gainsCost' + row] = String(33500 + row * 3500);
		values[prefix + 'gainsPaid' + row] = String(800 + row * 55);
	}
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'annual-attachment-breaks', taxpayerId, formCode: code, returnPeriod: '',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + code + '?return=annual-attachment-breaks');
	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const output = await page.evaluate(() => {
		const { html } = Reflect.get(window, 'expandedFormPdf') as PdfExportRequest;
		const doc = new DOMParser().parseFromString(html, 'text/html');
		return [...doc.querySelectorAll('.withholding-print-page')].map(frame => ({
			rows: frame.querySelectorAll('tr[data-packaged-schedule-record]').length,
			totals: [...frame.querySelectorAll('[data-package-total]')].map(slot => slot.textContent?.trim())
		}));
	});
	expect(output).toEqual([
		{ rows: 0, totals: [] }, { rows: 0, totals: [] },
		{ rows: 9, totals: ['882,000.00', '553,500.00', '328,500.00', '11,160.00'] }
	]);
	const issuer = await page.evaluate(() => {
		const { html } = Reflect.get(window, 'expandedFormPdf') as PdfExportRequest;
		const doc = new DOMParser().parseFromString(html, 'text/html');
		return doc.querySelector('.packaged-print-wrapped-value')?.textContent;
	});
	expect(issuer).toBe(values[prefix + 'gainsStock1']);
});

test('image-based beverage print clears package examples and mirrors actual schedule data', async ({ page, context }) => {
	const code = '2200S';
	const prefix = 'frm2200S:';
	const values = {
		[prefix + 'returnDate']: '2024-03-10',
		[prefix + 'schedule1:count']: '1',
		[prefix + 'schedule1:1:atc']: 'XB020',
		[prefix + 'schedule1:1:volume']: '2200',
		[prefix + 'schedule1:1:salesValue']: '102000'
	};
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'beverage-print-artwork', taxpayerId, formCode: code, returnPeriod: '',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + code + '?return=beverage-print-artwork');
	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
	const print = await context.newPage();
	try {
		await print.setContent(html);
		const pageTwo = print.locator('[data-package-page="image-schedule"]');
		await expect(pageTwo).not.toContainText(/ACE DELA CRUZ|99,999,999,999\.00/);
		await expect(pageTwo.locator('#txtSched1TaxpayerName')).toHaveText('Example Services Corporation');
		await expect(pageTwo.locator('#txtSalesValue1')).toHaveText('102,000.00');
		await expect(pageTwo.locator('#txtVolumeRemovals1')).toHaveText('2,200');
		await expect(pageTwo.locator('#txtBasicTaxDue1')).toHaveText('13,200.00');
		await expect(print.locator('[data-package-page="image"]')).not.toContainText(/1234567890|ACD EDKASL|PLEASE SPECIFY/);
	} finally {
		await print.close();
	}
});

for (const code of ['1706', '1707', '1707v2018', '1707v2021']) {
	test(`${code} prints its payment details on the base page`, async ({ page, context }) => {
		const id = 'capital-payment-print';
		const key = 'frm' + code + ':';
		const values = Object.fromEntries(Object.entries({
			paymentBank1: 'Example Bank',
			paymentNumber1: 'CHK-2049',
			paymentDate1: '2018-11-25',
			paymentAmount1: '1450.75'
		}).map(([field, value]) => [key + field, value]));
		await seedWorkspace(page, 'light', 'loaded', {}, [{
			id, taxpayerId, formCode: code, returnPeriod: '',
			status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
		}]);
		await page.goto(formsPath + '/' + code + '?return=' + id);
		await capturePdfRequest(page);
		await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
		const { html } = await page.evaluate(() => Reflect.get(window, 'expandedFormPdf') as PdfExportRequest);
		const print = await context.newPage();
		try {
			await print.setContent(html);
			await print.emulateMedia({ media: 'print' });
			const form = print.locator('[data-package-page="form"]').first();
			const artworkName = capitalPaymentArtwork.get(code);
			const legacyArtwork = code === '1706' || code === '1707';
			const paymentField = (name: string) => form.locator(`[data-packaged-field="${key}payment${name}1"]`);
			if (artworkName) {
				await expect(form.getByRole('img', { name: artworkName, exact: true })).toBeVisible();
				await expect(paymentField('Bank')).toHaveText('Example Bank');
				await expect(paymentField('Number')).toHaveText('CHK-2049');
				await expect(paymentField('Date')).toHaveText(['11', '25', '2018']);
				await expect(paymentField('Amount')).toHaveText(legacyArtwork ? ['1,450', '75'] : '1,450.75');
			} else {
				await expect(form.getByText(/details of payment/i)).toBeVisible();
				await expect(paymentField('Bank')).toHaveValue('Example Bank');
				await expect(paymentField('Number')).toHaveValue('CHK-2049');
				await expect(paymentField('Date')).toHaveValue('11/25/2018');
				await expect(paymentField('Amount')).toHaveValue('1,450.75');
			}
			if (code === '1706' || code === '1707v2018') {
				const frame = form.locator('#formPaper');
				await expect(frame).toHaveCSS('border-right-style', 'solid');
				expect(await frame.evaluate(element => parseFloat(getComputedStyle(element).borderRightWidth))).toBeGreaterThan(1);
			}
			if (code === '1706') {
				const frame = form.locator('#formPaper');
				const box = await frame.boundingBox();
				const rows = await frame.locator('.property-row').evaluateAll(nodes =>
					nodes.map(node => node.getBoundingClientRect().right));
				expect(rows.length).toBeGreaterThan(0);
				for (const edge of rows) expect(box!.x + box!.width).toBeGreaterThan(edge);
			}
			const pdf = await print.pdf({ preferCSSPageSize: true });
			const pages = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' }).split('\f');
			const text = pages[0];
			expect(text).toContain('Example Bank');
			expect(text).toContain('CHK-2049');
			if (artworkName) {
				expect(text).toMatch(/11\s+25\s+2018/);
			} else {
				expect(text).toContain('Details of Payment');
				expect(text).toContain('11/25/2018');
			}
			expect(text).toMatch(legacyArtwork ? /1,450\s+75/ : /1,450\.75/);
			expect(pages.slice(1).join('')).not.toContain('CHK-2049');
		} finally {
			await print.close();
		}
	});
}

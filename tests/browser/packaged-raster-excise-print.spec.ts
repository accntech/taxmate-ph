import { execFileSync } from 'node:child_process';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { PdfExportProgress, PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { seedWorkspace, taxpayerId } from './fixtures';

async function openDraftPrint(page: Page, code: string, values: Record<string, string>) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'raster-excise', taxpayerId, formCode: code, returnPeriod: '', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
			key.startsWith('taxmate:') ? key : `frm${code}:${key}`, value
		]))
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=raster-excise`);
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const delegate = bridge.invoke;
		type ChannelEvent = { index: number; message: PdfExportProgress } | { index: number; end: true };
		const callbacks = new Map<number, (event: ChannelEvent) => void>();
		const closedChannels: number[] = [];
		let nextCallbackId = 0;
		bridge.transformCallback = (callback: (event: ChannelEvent) => void) => {
			const id = ++nextCallbackId;
			callbacks.set(id, callback);
			return id;
		};
		bridge.unregisterCallback = (id: number) => {
			if (callbacks.delete(id)) closedChannels.push(id);
		};
		Reflect.set(window, 'rasterExciseClosedChannels', closedChannels);
		bridge.invoke = async (command: string, args: { request: PdfExportRequest; onProgress?: { id: number } }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-raster-excise-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'rasterExcisePrint', args.request);
				const id = args.onProgress?.id;
				const progress = id === undefined ? undefined : callbacks.get(id);
				if (!progress) throw new Error('Missing the native PDF progress channel.');
				progress({ index: 0, message: { completedSteps: 7, totalSteps: 7, stage: 'PDF saved' } });
				progress({ index: 1, end: true });
				return { status: 'exported', path: '/tmp/taxmate-raster-excise-test.pdf' };
			}
			return delegate(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'rasterExciseClosedChannels'))).toHaveLength(1);
	const { html } = await page.evaluate(() => Reflect.get(window, 'rasterExcisePrint') as PdfExportRequest);
	const print = await page.context().newPage();
	await print.setContent(html);
	await print.emulateMedia({ media: 'print' });
	await print.evaluate(() => document.fonts.ready);
	return print;
}

async function pdfText(print: Page, info: TestInfo, filename: string) {
	const path = info.outputPath(filename);
	await print.pdf({ path, preferCSSPageSize: true, printBackground: true });
	return execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' });
}

test('2200A prints a represented alcohol removal once in its dated artwork row', async ({ page }, info) => {
	const print = await openDraftPrint(page, '2200A', {
		returnDate: '2016-03-10', paymentManner: 'actual', 'schedule1-2:count': '1',
		'schedule1-2:1:atc': 'XA035', 'schedule1-2:1:taxableValue': '1000', 'schedule1-2:1:rateOverride': '20'
	});
	const front = print.locator('[data-packaged-code="2200A"][data-source-page="1"]');
	const artwork = front.locator('.packaged-image-coordinate-layer > img');
	await expect(artwork).toBeVisible();
	await expect(artwork).toHaveAttribute('src', /^data:image\/png;base64,/);
	await expect(front.locator('[data-packaged-artwork-slice]')).toHaveCount(0);
	await expect(front.locator('#txtTax18')).toHaveText('200');
	await expect(front.locator('#txtTax18_2')).toHaveText('00');
	const gaps = await artwork.evaluate(image => {
		const frame = image.closest('.withholding-print-page')!;
		const { top, height } = image.getBoundingClientRect();
		const header = frame.querySelector('.withholding-page-header')!.getBoundingClientRect();
		const footer = frame.querySelector('.withholding-page-footer')!.getBoundingClientRect();
		return {
			top: top + height * 48 / 2600 - header.bottom,
			bottomClearance: footer.top - (top + height * 2522 / 2600),
			footerInset: frame.getBoundingClientRect().bottom - footer.bottom
		};
	});
	expect(gaps.top).toBeGreaterThan(6);
	expect(gaps.top).toBeLessThan(24);
	expect(gaps.bottomClearance).toBeGreaterThan(6);
	expect(gaps.footerInset).toBeCloseTo(0, 0);
	const schedule = print.locator('[data-package-page="image-schedule"]');
	const scheduleArtwork = schedule.locator('.packaged-image-coordinate-layer > img');
	const scheduleWidth = (await scheduleArtwork.boundingBox())!.width;
	expect(scheduleWidth).toBeCloseTo((await artwork.boundingBox())!.width, 0);
	await expect(scheduleArtwork).toHaveCSS('clip-path', 'inset(58px 30px 72px 28px)');
	const scheduleFooterInset = await schedule.evaluate(section => {
		const frame = section.closest('.withholding-print-page')!;
		const footer = frame.querySelector('.withholding-page-footer')!;
		return frame.getBoundingClientRect().bottom - footer.getBoundingClientRect().bottom;
	});
	expect(scheduleFooterInset).toBeCloseTo(0, 0);
	await expect(schedule.locator('#xa1_taxable12016')).toHaveText('1,000.00');
	await expect(schedule.locator('#xa1_exciseTaxDue12016')).toHaveText('200.00');
	await expect(schedule.locator('#totalTaxDue')).toHaveText('200.00');
	await expect(print.locator('.withholding-print-page')).toHaveCount(2);
	expect(await pdfText(print, info, '2200A-populated.pdf')).toContain('200.00');
});

test('2200T prints a represented tobacco base and duty once in the artwork', async ({ page }, info) => {
	const print = await openDraftPrint(page, '2200T', {
		returnDate: '2016-03-10', paymentManner: 'actual', 'schedule1-2:count': '1',
		'schedule1-2:1:atc': 'XT035', 'schedule1-2:1:taxableValue': '1355'
	});
	const schedule = print.locator('[data-package-page="image-schedule"]');
	await expect(schedule.locator('#txtProTaxable42016')).toContainText('1,355');
	await expect(schedule.locator('#txtProBasicTaxDue42016')).toHaveText('271.00');
	await expect(print.locator('.withholding-print-page')).toHaveCount(2);
	expect(await pdfText(print, info, '2200T-populated.pdf')).toContain('271.00');
});

test('2200S keeps fixed-rate rows in the artwork and rate overrides together on the attachment', async ({ page }, info) => {
	const print = await openDraftPrint(page, '2200S', {
		returnDate: '2024-03-10', paymentManner: 'actual', 'schedule1:count': '2',
		'schedule1:1:atc': 'XB020', 'schedule1:1:volume': '200', 'schedule1:1:salesValue': '102000',
		'schedule1:2:atc': 'XB090', 'schedule1:2:volume': '100', 'schedule1:2:salesValue': '3000', 'schedule1:2:rateOverride': '8'
	});
	const schedule = print.locator('[data-package-page="image-schedule"]');
	await expect(schedule.locator('#txtSched1TaxpayerName')).toHaveText('Example Services Corporation');
	await expect(schedule.locator('#txtSalesValue1')).toHaveText('102,000.00');
	await expect(schedule.locator('#txtVolumeRemovals1')).toHaveText('200');
	await expect(schedule.locator('#txtBasicTaxDue1')).toHaveText('1,200.00');
	await expect(schedule.locator('#txtBasicTaxDue8')).toHaveText('0.00');
	await expect(schedule.locator('#totalTaxDue')).toHaveText('2,000.00');
	await expect(schedule).toContainText('The grand total includes the entries in the Schedule 1 attachment.');
	const continuation = print.locator('.return-workpaper');
	await expect(continuation).toContainText('Subtotal of entries on this attachment');
	await expect(continuation.locator('[data-workpaper-field="frm2200S:schedule1:2:due"]')).toHaveText('800.00');
	await expect(continuation.locator('[data-workpaper-field="frm2200S:schedule1:total"]')).toHaveText('800.00');
	await expect(continuation).not.toContainText('102,000.00');
	expect(await pdfText(print, info, '2200S-populated.pdf')).toContain('800.00');
});

test('2200S prints an override-only removal on the attachment without an empty artwork schedule', async ({ page }) => {
	const print = await openDraftPrint(page, '2200S', {
		returnDate: '2024-03-10', paymentManner: 'actual', 'schedule1:count': '1',
		'schedule1:1:atc': 'XB020', 'schedule1:1:volume': '100', 'schedule1:1:rateOverride': '8'
	});
	await expect(print.locator('[data-package-page="image-schedule"]')).toHaveCount(0);
	await expect(print.locator('[data-workpaper-field="frm2200S:schedule1:1:due"]')).toHaveText('800.00');
});

test('2200S prints saved payment details in the original Part IV artwork', async ({ page }, info) => {
	const print = await openDraftPrint(page, '2200S', {
		returnDate: '2024-03-10', paymentManner: 'actual',
		'taxmate:vat-payment:27:bank': 'Cash Collection Bank',
		'taxmate:vat-payment:27:number': '0000123',
		'taxmate:vat-payment:27:date': '2024-01-02',
		'taxmate:vat-payment:27:amount': '250.20',
		'taxmate:vat-payment:28:bank': 'Sample Collection Bank',
		'taxmate:vat-payment:28:number': '0002468',
		'taxmate:vat-payment:28:date': '2024-03-04',
		'taxmate:vat-payment:28:amount': '1618.53',
		'taxmate:vat-payment:29:number': '0003521',
		'taxmate:vat-payment:29:date': '2024-05-06',
		'taxmate:vat-payment:29:amount': '420.00',
		'taxmate:vat-payment:30:description': 'Electronic deposit',
		'taxmate:vat-payment:30:bank': 'Other Collection Bank',
		'taxmate:vat-payment:30:number': '0004312',
		'taxmate:vat-payment:30:date': '2024-07-08',
		'taxmate:vat-payment:30:amount': '0.00'
	});
	const main = print.locator('[data-package-page="image"]');
	await expect(main.locator('.packaged-image-coordinate-layer > img')).toHaveCount(1);
	await expect(main.locator('[data-packaged-artwork-slice]')).toHaveCount(0);
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:28:bank"]')).toHaveText('Sample Collection Bank');
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:28:number"]')).toHaveText('0002468');
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:28:date"]')).toHaveText(['03', '04', '2024']);
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:28:amount"]')).toHaveText(['1,618', '53']);
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:30:description"]')).toHaveText('Electronic deposit');
	await expect(print.locator('.return-workpaper')).toHaveCount(0);
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:29:amount"]')).toHaveText(['420', '00']);
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:30:amount"]')).toHaveCount(0);
	const text = await pdfText(print, info, '2200S-payment-artwork.pdf');
	for (const number of ['0000123', '0002468', '0003521', '0004312']) expect(text).toContain(number);
	expect(text).toMatch(/Sample Collection Bank\s+0002468\s+03\s+04\s+2024\s+1,618\s+53/);
});

test('2200S retains unplaceable archived payment values without duplicating the artwork fields', async ({ page }, info) => {
	const longBank = 'Illustrative Very Long Accredited Government Payment Bank Name';
	const print = await openDraftPrint(page, '2200S', {
		returnDate: '2024-03-10', paymentManner: 'actual',
		'taxmate:vat-payment:27:bank': longBank,
		'taxmate:vat-payment:27:number': '0009123',
		'taxmate:vat-payment:29:bank': 'Archived Memo Agency',
		'taxmate:vat-payment:29:number': '0009789',
		'taxmate:vat-payment:29:date': '2024-03-04',
		'taxmate:vat-payment:29:amount': '1618.53'
	});
	const main = print.locator('[data-package-page="image"]');
	await expect(main.locator('.packaged-image-coordinate-layer > img')).toHaveCount(1);
	await expect(main.locator('[data-packaged-field="taxmate:vat-payment:29:number"]')).toHaveText('0009789');
	const attachment = print.locator('.return-workpaper');
	const formLabel = attachment.locator('header > p').nth(1);
	await expect(formLabel).toBeVisible();
	await expect(formLabel).toHaveText('BIR Form 2200-S');
	await expect(attachment).toContainText('Supplemental payment details');
	await expect(attachment).toContainText(longBank);
	await expect(attachment).toContainText('Archived Memo Agency');
	await expect(attachment).not.toContainText(/0009123|0009789|1,618.53/);
	const text = await pdfText(print, info, '2200S-supplemental-payment.pdf');
	expect(text).toContain('Archived Memo Agency');
});

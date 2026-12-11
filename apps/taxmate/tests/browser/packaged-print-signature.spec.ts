import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { seedWorkspace, taxpayerId } from './fixtures';

const revisions = [
	'1704', '1707', '1707Av2021', '1800', '1801', '2000', '2000OT', '2000OTv2018',
	'2200AN', '2200M', '2200Mv2018', '2200P', '2200Pv2020', '2200Tv2020'
];
const excisePaymentImages: Partial<Record<string, string>> = {
	'2200M': 'Part V - Details of Payment, items 28–31',
	'2200P': 'Part V - Details of Payment, items 27–30',
	'2200Mv2018': 'Part IV - Details of Payment, items 25–28',
	'2200Pv2020': 'Part IV - Details of Payment, items 25–28',
	'2200Tv2020': 'Part IV - Details of Payment, items 25–28'
};
const samples = [
	...revisions.map(code => ({ code, hasArchivedPayment: false })),
	{ code: '1707Av2021', hasArchivedPayment: true }
];

for (const { code, hasArchivedPayment } of samples) {
	const detail = hasArchivedPayment ? 'with archived payment details'
		: (['1704', '1707', '1707Av2021'].includes(code) || excisePaymentImages[code]) ? 'with the payment grid' : 'with blank payment details hidden';
	test(`${code} prints its certification and receipt ${detail}`, async ({ page, context }, testInfo) => {
		const values: Record<string, string> = code === '1707'
			? { 'frm1707:signatory': 'Sample Signatory', 'frm1707:designation': 'Sample Representative' }
			: {};
		if (code === '1704') {
			values['frm1704:taxableIncome'] = '100000';
			values['frm1704:president'] = 'Sample Signatory';
		}
		if (hasArchivedPayment) {
			values['frm1707Av2021:paymentBank1'] = 'Fictional Bank';
			values['frm1707Av2021:paymentAmount1'] = '1234.50';
			values['frm1707Av2021:paymentBank2'] = 'Archived Memo Bank';
			values['frm1707Av2021:paymentOtherType'] = 'Archived Other Payment';
		}
		await seedWorkspace(page, 'light', 'loaded', {}, [{
			id: 'certification-review', taxpayerId, formCode: code, returnPeriod: '',
			status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
		}]);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=certification-review`);
		await page.evaluate(() => {
			const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
			bridge.transformCallback = () => 1;
			bridge.unregisterCallback = () => {};
			const previous = bridge.invoke;
			bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
				if (command === 'plugin:dialog|save') return '/tmp/taxmate-certification-review.pdf';
				if (command === 'export_form_pdf') {
					Reflect.set(window, 'certificationPdfRequest', args.request);
					return { status: 'exported', path: '/tmp/taxmate-certification-review.pdf' };
				}
				return previous(command, args);
			};
		});
		await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
		const request = await page.evaluate(() => Reflect.get(window, 'certificationPdfRequest') as PdfExportRequest);
		const print = await context.newPage();
		try {
			await print.setContent(request.html);
			await print.emulateMedia({ media: 'print' });
			const form = print.locator('[data-package-page="form"]').first();
			await expect(form.getByText(/under the penalties of perjury/i).first()).toBeVisible();
			await expect(form.getByText(/machine validation/i).first()).toBeVisible();
			const excisePaymentImage = excisePaymentImages[code];
			if (excisePaymentImage) await expect(form.getByRole('img', { name: excisePaymentImage })).toBeVisible();
			if (code === '1707Av2021') {
				await expect(form.getByRole('img', { name: 'Part III - Details of Payment, items 22–25' })).toBeVisible();
			}
			if (hasArchivedPayment) {
				const amount = form.locator('[data-packaged-field="frm1707Av2021:paymentAmount1"]');
				await expect(amount).toBeVisible();
				await expect(amount).toHaveText('1,234.50');
				await expect(print.getByText('Archived Memo Bank', { exact: true })).toBeVisible();
				await expect(print.getByText('Archived Other Payment', { exact: true })).toBeVisible();
			} else {
				await expect(print.locator('[data-package-payment]:visible')).toHaveCount(0);
			}
			if (code === '1707') {
				await expect(form.getByRole('img', { name: 'Part III - Details of Payment', exact: true })).toBeVisible();
				await expect(form.getByText('Sample Signatory', { exact: true })).toBeVisible();
				await expect(form.getByText('Sample Representative', { exact: true })).toBeVisible();
			}
			if (code === '1704') {
				const artwork = form.getByRole('img', { name: 'Part III - Details of Payment' });
				await expect(artwork).toBeVisible();
				await expect(artwork).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
				const image = (await artwork.getAttribute('src'))!.split(',')[1];
				expect(Buffer.from(image, 'base64')).toEqual(
					readFileSync('static/forms/corporate-income/1704/jurat-1704-bottom-new.jpg')
				);
			}
			const pdfPath = testInfo.outputPath('certification.pdf');
			await print.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
			const poppler = { encoding: 'utf8', timeout: 15_000 } as const;
			const text = execFileSync('pdftotext', ['-layout', pdfPath, '-'], poppler);
			expect(text).toMatch(/under the penalties of perjury/i);
			expect(text).toMatch(/machine validation/i);
			if (code === '1704') {
				expect(text).toContain('Sample Signatory');
				const images = execFileSync('pdfimages', ['-f', '1', '-l', '1', '-list', pdfPath], poppler);
				expect(images).toMatch(/^\s*1\s+\d+\s+image\s+809\s+139\s/m);
			}
			if (hasArchivedPayment) expect(text).toContain('1,234.50');
		} finally {
			await print.close();
		}
	});
}

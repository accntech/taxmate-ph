import { expect, test } from '@playwright/test';
import { inspectPdf } from './helpers/pdf-inspection';

for (const paper of ['letter', 'legal'] as const) {
	test(`2552 January 2018 continuation matches the original ${paper} PDF pages`, async ({ page, context }, info) => {
		await page.goto('/');
		const html = await page.evaluate(async paper => {
			const catalogPath = '/src/lib/forms/index.ts';
			const reportPath = '/src/lib/printing/return-report.ts';
			const { getFormDefinition } = await import(catalogPath) as typeof import('../../src/lib/forms');
			const { buildReturnReport } = await import(reportPath) as typeof import('../../src/lib/printing/return-report');
			const form = getFormDefinition('2552v2018')!;
			const values: Record<string, string> = {
				'frm2552:txtPg1I1Month': '07',
				'frm2552:txtPg1I1Day': '02',
				'frm2552:txtPg1I1Year': '2025',
				'frm2552:rdoPg1I11Transaction': 'LSE',
				stockTradeRows1: '6'
			};
			for (const row of [1, 6]) Object.assign(values, {
				[`frm2552:txtPg2Pt5Sch1Date${row}`]: '2025-07-02',
				[`frm2552:txtPg2Pt5Sch1Seller${row}`]: 'Example Additional Seller',
				[`frm2552:txtPg2Pt5Sch1Buyer${row}`]: 'Example Additional Buyer',
				[`frm2552:txtPg2Pt5Sch1Corp${row}`]: 'Example Listed Issuing Corporation',
				[`frm2552:txtPg2Pt5Sch1NumShares${row}`]: '30',
				[`frm2552:txtPg2Pt5Sch1TaxBase${row}`]: '30000'
			});
			return buildReturnReport(form, values, 'Draft', paper);
		}, paper);

		const print = await context.newPage();
		try {
			await print.setContent(html);
			await print.emulateMedia({ media: 'print' });
			await expect(print.locator('.withholding-print-page')).toHaveCount(3);
			const original = print.locator('[data-business-tax-print-page="2"]');
			const continuation = print.locator('.original-continuation');
			const overflowRow = continuation.getByRole('row', { name: /Example Additional Seller/ });
			await expect(overflowRow).toContainText('30,000.00');

			const originalFrame = original.locator('#formPaper');
			const continuationFrame = continuation.locator('#formPaper');
			const originalBounds = (await originalFrame.boundingBox())!;
			await expect(continuationFrame).toBeVisible({ timeout: 2_000 });
			const continuationBounds = (await continuationFrame.boundingBox())!;
			expect(Math.abs(continuationBounds.x - originalBounds.x)).toBeLessThanOrEqual(1);
			expect(Math.abs(continuationBounds.width - originalBounds.width)).toBeLessThanOrEqual(1);
			for (const side of ['top', 'right', 'bottom', 'left']) {
				const border = await originalFrame.evaluate((frame, side) =>
					getComputedStyle(frame).getPropertyValue(`border-${side}`), side);
				await expect(continuationFrame).toHaveCSS(`border-${side}`, border);
			}

			const originalAmount = original.locator('[id="frm2552:txtPg2Pt5Sch1TaxBase1"]');
			const continuationAmount = overflowRow.getByRole('cell', { name: '30,000.00', exact: true });
			for (const property of ['font-family', 'font-size', 'text-align']) {
				const value = await originalAmount.evaluate((amount, property) =>
					getComputedStyle(amount).getPropertyValue(property), property);
				await expect(continuationAmount).toHaveCSS(property, value);
			}

			const pdfPath = info.outputPath(`2552v2018-${paper}.pdf`);
			const pdf = await print.pdf({ path: pdfPath, preferCSSPageSize: true });
			const pages = await inspectPdf(pdf);
			expect(pages).toHaveLength(3);
			expect(pages[2].words.some(word => word.text === '30,000.00')).toBe(true);
		} finally {
			await print.close();
		}
	});
}

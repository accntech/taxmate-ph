import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const codes = [
	'1600PTv2018', '1600VTv2018', '1604C', '1604CF', '1604E',
	'1702EXv2018', '1702EXv2018C', '1702Q', '1702Qv2008C',
	'2550M', '2550Q', '2551', '2551M', '2552', '2552v2018', '2553'
];

for (const code of codes) {
	test(`${code} connects the declaration divider to both form borders in the PDF`, async ({ page, context }, testInfo) => {
		await page.goto('/');
		const html = await page.evaluate(async code => {
			const base = '/src/lib';
			const { getFormDefinition } = await import(`${base}/forms/index.ts`);
			const { createInitialFormValues } = await import(`${base}/forms/form-runtime.ts`);
			const { buildReturnReport } = await import(`${base}/printing/return-report.ts`);
			const profile = {
				tin1: '123', tin2: '456', tin3: '789', branchCode: '00008', rdoCode: '047',
				taxpayerName: 'SAMPLE DIVIDER REVIEW', address: '28 NARRA STREET', address2: 'MAKATI CITY',
				zipCode: '1209', contactNumber: '0285550148', category: 'P', email: 'sample@example.com',
				lineOfBusiness: 'WHOLESALE TRADE', taxpayerClassification: 'N'
			};
			return buildReturnReport(getFormDefinition(code), createInitialFormValues(profile, code), 'Finalized', 'long');
		}, code);
		const print = await context.newPage();
		await print.setContent(html);
		await print.emulateMedia({ media: 'print' });
		const divider = print.locator('[data-print-connected-divider]');
		if (code !== '2550M') await expect(divider).toHaveCount(1);
		const range = await print.locator('.withholding-print-page').first().evaluate(page => {
			const frame = page.querySelector('#formPaper, .corporate-source-frame')!;
			const bounds = page.getBoundingClientRect();
			const { left, right } = frame.getBoundingClientRect();
			const scale = Number((page as HTMLElement).style.getPropertyValue('--withholding-page-scale'));
			const css = getComputedStyle(frame);
			const rule = page.querySelector('[data-print-connected-divider]')?.getBoundingClientRect();
			const marginX = 0.45 * 72;
			const marginY = 0.55 * 72;
			const from = marginX + (left - bounds.left + parseFloat(css.borderLeftWidth) * scale) * 0.75;
			const to = marginX + (right - bounds.left - parseFloat(css.borderRightWidth) * scale) * 0.75;
			return rule ? [from, to, marginY + (rule.top + rule.height / 2 - bounds.top) * 0.75] : [from, to];
		});
		const pdf = testInfo.outputPath(`${code}.pdf`);
		await print.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
		const result = JSON.parse(execFileSync('python3', [
			'tests/browser/helpers/pdf-divider-coverage.py', pdf, ...range.map(String)
		], { encoding: 'utf8' }));
		expect(result.unpaintedPoints, JSON.stringify(result)).toBeLessThanOrEqual(0.75);
	});
}

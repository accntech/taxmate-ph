import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';

const buildReport = (page: Page, values: Record<string, string>) =>
	page.evaluate(async (draft) => {
		const base = '/src/lib';
		const { getFormDefinition } = await import(`${base}/forms/index.ts`);
		const { buildReturnReport } = await import(`${base}/printing/return-report.ts`);
		return buildReturnReport(getFormDefinition('1701'), { 'frm1701:txtPg1I1Year': '2017', ...draft }, 'Draft', 'a4');
	}, values);

test.beforeEach(async ({ page }) => {
	await seedLegacyPrintArtwork(page);
	await page.route('**/__june-1701-attachment-print', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
	await page.goto('/__june-1701-attachment-print');
});

test('June 2013 Form 1701 prints five pages for each elected activity in regime order', async ({ page, context }, info) => {
	test.setTimeout(60_000);
	const html = await buildReport(page, {
		'frm1701:rdoPg1Pt1I14Status': 'Married',
		'frm1701:rdoPg1Pt1I15Income': 'WithIncome',
		'frm1701:rdoPg1Pt1I16FilingStatus': 'Joint',
		'frm1701:rdoPg1Pt1I22IncomeExempt': 'Yes',
		'frm1701:rdoPg4Pt7I108YesNo': 'Yes',
		'frm1701:txtPg1mRegisteredNameTYPE': 'SAMPLE FILER',
		'frm1701:txtPg1mBranchCodeTYPE': '00008',
		'frm1701:txtPg1mScAI3RegisteredActivityC1EX1': 'FIRST EXEMPT',
		'frm1701:txtPg1mScAI3RegisteredActivityC1EX2': 'NEXT EXEMPT',
		'frm1701:txtPg1mScAI3RegisteredActivityC2SP1': 'SPOUSE RATE',
		'frm1701:txtPg1mScAI3RegisteredActivityC2EX1': 'STALE SPOUSE',
		'frm1701:txtPg1mScAI3RegisteredActivityC1SP1': 'STALE FILER',
		'frm1701:txtPg1mScAI4ISpecialTaxRateC2SP1': '5.0',
		'frm1701:txtPg2mScDI1TotalSalesC1EX1': '12000',
		'frm1701:txtPg2mScDI1TotalSalesC1EX2': '34000'
	});
	const print = await context.newPage();
	await print.setContent(html);
	await print.emulateMedia({ media: 'print' });
	await expect(print.locator('.withholding-print-page')).toHaveCount(27);
	await expect(print.locator('[data-legacy-print-id="txtPg1Pt2I33PagesFilled"]')).toHaveText('27');
	for (const slot of ['EX1', 'EX2', 'SP1']) {
		await expect(print.locator(`[id="frm1701:txtPg1mRegisteredName${slot}"]`)).toHaveValue('SAMPLE FILER');
		await expect(print.locator(`[id="frm1701:txtPg1mBranchCode${slot}"]`)).toHaveValue('00008');
	}
	await expect(print.locator('[id="frm1701:rdoPg1mExemptEX1"]')).toBeChecked();
	await expect(print.locator('[id="frm1701:rdoPg1mExemptEX2"]')).toBeChecked();
	await expect(print.locator('[id="frm1701:rdoPg1mSpecialRateSP1"]')).toBeChecked();
	const pdf = await print.pdf({ path: info.outputPath('june-1701-activities.pdf'), preferCSSPageSize: true, printBackground: true });
	const geometry = execFileSync('pdfinfo', ['-f', '1', '-l', '27', '-'], { input: pdf }).toString();
	const pageText = (number: number) => execFileSync(
		'pdftotext', ['-f', String(number), '-l', String(number), '-layout', '-', '-'], { input: pdf }
	).toString();
	expect(geometry).toMatch(/^Pages:\s+27$/m);
	expect(pageText(13)).toContain('FIRST EXEMPT');
	expect(pageText(13)).not.toContain('STALE SPOUSE');
	expect(pageText(14)).toContain('12,000');
	expect(pageText(18)).toContain('NEXT EXEMPT');
	expect(pageText(19)).toContain('34,000');
	expect(pageText(23)).toContain('SPOUSE RATE');
	expect(pageText(23)).not.toContain('STALE FILER');
	expect(pageText(23)).toContain('5.0');
});

test('June 2013 Form 1701 still prints the one worksheet from an older draft', async ({ page, context }) => {
	const html = await buildReport(page, {
		'frm1701:rdoPg1Pt1I22IncomeExempt': 'Yes',
		'frm1701:rdoPg1mTaxRegimeTYPE': 'Exempt',
		'frm1701:txtPg1mScAI3RegisteredActivityC1TYPE': 'OLDEST DRAFT'
	});
	const print = await context.newPage();
	await print.setContent(html);
	await print.emulateMedia({ media: 'print' });
	await expect(print.locator('.withholding-print-page')).toHaveCount(17);
	await expect(print.locator('[id="frm1701:txtPg1mScAI3RegisteredActivityC1TYPE"]')).toHaveValue('OLDEST DRAFT');
});

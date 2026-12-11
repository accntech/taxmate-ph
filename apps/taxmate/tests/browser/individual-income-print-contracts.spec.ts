import { expect, test } from '@playwright/test';

test('individual income paper loaders retain legacy base pages and active activity schedules', async ({ page }) => {
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	const result = await page.evaluate(async () => {
		const index = '/src/lib/forms/index.ts';
		const individual = '/src/lib/forms/individual-income/index.ts';
		const reports = '/src/lib/printing/return-report.ts';
		const { getFormDefinition } = await import(index) as typeof import('../../src/lib/forms');
		const { getIndividualIncomeForm, createIndividualIncomeValues } = await import(individual) as typeof import('../../src/lib/forms/individual-income');
		const { buildReturnReport } = await import(reports) as typeof import('../../src/lib/printing/return-report');
		const profile = {
			id: 'synthetic-print', tin1: '123', tin2: '456', tin3: '789', branchCode: '00123', rdoCode: '043',
			taxpayerName: 'EXAMPLE TAXPAYER', address: 'Synthetic address', address2: '', zipCode: '1200',
			contactNumber: '09123456789', email: 'example@example.test', category: 'I'
		};
		const overrides: Record<string, Record<string, string>> = {
			'1700': { 'frm1700:txtYear': '2017', 'frm1700:txtPg1Pt1I10DOB': '06/15/1980' },
			'1701': {
				'frm1701:txtPg1I1Year': '2017', 'frm1701:rdoPg1Pt1I22IncomeExempt': 'Yes',
				'frm1701:rdoPg1mTaxRegimeTYPE': 'Exempt', 'frm1701:txtPg1mScAI1InvestmentPromotionC1TYPE': 'EXAMPLE JUNE ACTIVITY'
			},
			'1701v2018': {
				'frm1701:txtPg1I1Year': '2024', 'frm1701:rdoPg1I19IncomeExempt': 'Yes',
				'frm1701:rdoPg1m': '2', 'frm1701:Pg3mTaxRegimeTYPE': 'Exempt'
			},
			'1701MS': { 'frm1701MS:txtYearNo1': '2024', 'frm1701MS:txtToBeRefunded': '1', 'frm1701MS:txtToBeRefunded1': '10' }
		};
		const summaries = [];
		for (const code of Object.keys(overrides)) {
			const form = getIndividualIncomeForm(code)!;
			const values = { ...createIndividualIncomeValues(form, profile), ...overrides[code] };
			const html = await buildReturnReport(getFormDefinition(code)!, values, 'Draft', 'long');
			const report = new DOMParser().parseFromString(html, 'text/html');
			summaries.push({
				code,
				pages: report.querySelectorAll('.withholding-print-page').length,
				legacyArtwork: report.querySelector('.legacy-1700-print-background, .legacy-1701-print-background') !== null,
				header: report.querySelector('.pdf-report-header')?.textContent
			});
		}
		return summaries;
	});
	expect(result).toHaveLength(4);
	for (const record of result) {
		expect(record.pages).toBeGreaterThan(0);
		expect(record.header).toContain('BIR Form No.');
	}
	expect(result[0].legacyArtwork).toBe(true);
	expect(result[1].legacyArtwork).toBe(true);
	expect(result[2].pages).toBeGreaterThan(4);
});

test('individual income paper loaders keep missing-template and resource errors', async ({ page }) => {
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	await page.route(url => url.pathname.endsWith('/templates/form-1701q.html') && url.searchParams.has('raw'), route => route.abort());
	const result = await page.evaluate(async () => {
		const paper = '/src/lib/forms/individual-income/printing/paper.ts';
		const { loadIndividualIncomePaper } = await import(paper) as typeof import('../../src/lib/forms/individual-income/printing/paper');
		const failures = [];
		for (const code of ['unavailable', '1701Q']) {
			try {
				await loadIndividualIncomePaper(code);
				failures.push(null);
			} catch (error) {
				failures.push(error instanceof Error ? { name: error.name, message: error.message } : null);
			}
		}
		return failures;
	});
	expect(result[0]).toEqual({ name: 'Error', message: 'No printable layout is available for unavailable.' });
	expect(result[1]).toEqual({ name: 'TypeError', message: expect.stringContaining('form-1701q.html') });
});

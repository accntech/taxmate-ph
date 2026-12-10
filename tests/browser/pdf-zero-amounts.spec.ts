import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';

test('1601-EQ prints empty tax and payment amounts as zeros', async ({ page, context }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedLegacyPrintArtwork(page);
	await page.goto('/');
	const html = await page.evaluate(async () => {
		const { getFormDefinition } = await import(`${'/src/lib'}/forms/index.ts`) as typeof import('../../src/lib/forms');
		const { buildReturnReport } = await import(`${'/src/lib'}/printing/return-report.ts`) as typeof import('../../src/lib/printing/return-report');
		return buildReturnReport(getFormDefinition('1601EQ')!, {
			'frm1601EQ:txtRemittanceFirstMonth': '123.45',
			'frm1601EQ:txtSurcharge': '  '
		}, 'Draft', 'letter');
	});
	const report = await context.newPage();
	try {
		await report.setContent(html);
		const values = await report.locator('.legacy-payment-input.legacy-right').evaluateAll(
			elements => elements.map(element => (element as HTMLInputElement).value)
		);
		expect.soft(values).toEqual(Array(4).fill('0.00'));
		const bytes = await report.pdf({ preferCSSPageSize: true, printBackground: true });
		const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes, encoding: 'utf8' });
		expect(text).toContain('123.45');
		expect(text.match(/\b0\.00\b/g)?.length ?? 0).toBeGreaterThanOrEqual(24);
	} finally {
		await report.close();
	}
});


test('renders zero amounts across the registered return PDFs', async ({ page, context }) => {
	test.setTimeout(600_000);
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedLegacyPrintArtwork(page);
	await page.goto('/');
	const forms = await page.evaluate(async () => {
		const { listForms } = await import(`${'/src/lib'}/forms/index.ts`) as typeof import('../../src/lib/forms');
		return listForms().filter(form => form.status === 'ready').map(form => form.code);
	});
	const report = await context.newPage();
	const issues: string[] = [];
	try {
		for (const paper of process.env.TAXMATE_PDF_EVIDENCE ? ['letter', 'legal'] as const : ['letter'] as const) {
			for (const code of forms) {
				const output = await page.evaluate(async ({ code, paper }) => {
					const { getFormDefinition } = await import(`${'/src/lib'}/forms/index.ts`) as typeof import('../../src/lib/forms');
					const { buildReturnReport } = await import(`${'/src/lib'}/printing/return-report.ts`) as typeof import('../../src/lib/printing/return-report');
					const institution = '/src/lib/forms';
					const corporate = await import(`${institution}/corporate-income/index.ts`) as typeof import('../../src/lib/forms/corporate-income');
					const income = await import(`${institution}/individual-income/index.ts`) as typeof import('../../src/lib/forms/individual-income');
					const business = await import(`${institution}/business-tax/index.ts`) as typeof import('../../src/lib/forms/business-tax');
					const withholding = await import(`${institution}/withholding/withholding-definitions.ts`) as typeof import('../../src/lib/forms/withholding/withholding-definitions');
					const definition = getFormDefinition(code)!;
					const corporateForm = corporate.getCorporateIncomeForm(code);
					const incomeForm = income.getIndividualIncomeForm(code);
					const businessForm = business.getBusinessTaxForm(code);
					const withholdingForm = withholding.getWithholdingDefinition(code);
					const amountIds = corporateForm ? corporate.corporateFields(corporateForm).filter(field => field.kind === 'money').map(field => field.id)
						: incomeForm ? definition.fields.filter(field => income.isIncomeAmount(incomeForm, field.id)).map(field => field.id)
						: businessForm ? business.businessTaxFields(businessForm).filter(field => field.type === 'money').map(field => field.id)
						: withholdingForm ? withholding.withholdingFields(withholdingForm, {}).filter(field => field.type === 'money').map(field => field.id)
						: [];
					const html = await buildReturnReport(definition, {}, 'Draft', paper);
					return { html, amountIds };
				}, { code, paper }).catch(error => {
					issues.push(`${code}/${paper}: ${error.message}`);
					return undefined;
				});
				if (!output) continue;
				await report.setContent(output.html);
				const blanks = await report.evaluate(ids => {
					const amounts = new Set(ids);
					return [...document.querySelectorAll<HTMLElement>('input, [data-print-value], [data-legacy-print-id], [data-workpaper-field], [data-packaged-field]')]
						.filter(element => element.getClientRects().length > 0 &&
							[element.id, element.dataset.fieldId, element.dataset.incomeField, element.dataset.corporateField,
								element.dataset.packagedField, element.dataset.workpaperField].some(id => id && amounts.has(id)))
						.filter(element => !(element instanceof HTMLInputElement ? element.value : element.textContent)?.trim())
						.map(element => element.id || element.dataset.fieldId || element.dataset.packagedField || element.dataset.workpaperField);
				}, output.amountIds);
				for (const id of blanks) issues.push(`${code}/${paper}: empty amount ${id}`);
				const path = process.env.TAXMATE_PDF_EVIDENCE && `${process.env.TAXMATE_PDF_EVIDENCE}/${code}-${paper}.pdf`;
				const bytes = await report.pdf({ path, preferCSSPageSize: true, printBackground: true });
				const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes, encoding: 'utf8' });
				if (!/(?<![\d.,-])0(?:\.00)?(?![\d.,-])/.test(text)) issues.push(`${code}/${paper}: no selectable zero amount`);
			}
		}
		expect(issues).toEqual([]);
	} finally {
		await report.close();
	}
});

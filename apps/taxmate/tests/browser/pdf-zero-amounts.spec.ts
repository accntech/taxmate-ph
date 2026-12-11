import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';

test('1601-EQ leaves payment amounts blank and prints zero tax amounts', async ({ page, context }) => {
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
		expect.soft(values).toEqual(Array(4).fill(''));
		const bytes = await report.pdf({ preferCSSPageSize: true, printBackground: true });
		const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes, encoding: 'utf8' });
		expect(text).toContain('123.45');
		expect(text.match(/\b0\.00\b/g)?.length ?? 0).toBeGreaterThanOrEqual(20);
	} finally {
		await report.close();
	}
});


test('prints blank payment amounts and zero tax amounts across registered return PDFs', async ({ page, context }) => {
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
					const isPayment = (title: string) => /\b(?:details of payment|payment details)\b/i.test(title);
					const paymentIds = corporateForm ? corporateForm.pages.flatMap(page => page.sections
						.filter(section => isPayment(section.title)).flatMap(section => section.rows.flatMap(row => row.fields.map(field => field.id))))
						: incomeForm ? [...income.incomePaymentFieldIds(code)]
						: businessForm ? businessForm.sections.filter(section => isPayment(section.title))
							.flatMap(section => business.businessTaxSectionFields(section).map(field => field.id))
						: [];
					const html = await buildReturnReport(definition, {}, 'Draft', paper);
					return { html, amountIds, paymentIds };
				}, { code, paper }).catch(error => {
					issues.push(`${code}/${paper}: ${error.message}`);
					return undefined;
				});
				if (!output) continue;
				await report.setContent(output.html);
				const amountIssues = await report.evaluate(({ amountIds, paymentIds }) => {
					const amounts = new Set(amountIds);
					const payments = new Set(paymentIds);
					const issues: string[] = [];
					const selector = 'input, [data-print-value], [data-legacy-print-id], [data-workpaper-field], [data-packaged-field], [data-form-1621-field]';
					for (const element of document.querySelectorAll<HTMLElement>(selector)) {
						if (!element.getClientRects().length) continue;
						const ids = [element.id, element.dataset.fieldId, element.dataset.incomeField, element.dataset.corporateField,
							element.dataset.packagedField, element.dataset.workpaperField, element.dataset.businessTaxPrintField,
							element.dataset.legacyPrintId && `frm1701:${element.dataset.legacyPrintId}`];
						const payment = ids.some(id => id && payments.has(id)) ||
							/^txtPaymentAmount/.test(element.dataset.form1621Field ?? '');
						const value = (element instanceof HTMLInputElement ? element.value : element.textContent)?.trim();
						if (payment && /^[+-]?0+(?:\.0+)?$/.test(value ?? '')) issues.push(`zero payment amount ${ids.find(Boolean) ?? element.dataset.form1621Field}`);
						if (!payment && !value && ids.some(id => id && amounts.has(id))) issues.push(`empty amount ${ids.find(Boolean)}`);
					}
					return issues;
				}, { amountIds: output.amountIds, paymentIds: output.paymentIds });
				for (const issue of amountIssues) issues.push(`${code}/${paper}: ${issue}`);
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

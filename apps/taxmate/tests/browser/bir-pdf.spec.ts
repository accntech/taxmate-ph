import { expect, test } from '@playwright/test';
import { captureTestPdfs, seedWorkspace, taxpayerId } from './fixtures';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';
import { inspectPdf } from './helpers/pdf-inspection';
import { assertPdfFormSideRules, assertPdfReportMargins, temporaryPdfUrl } from './helpers/pdf-page-layout';

test.beforeEach(async ({ page }) => { await seedLegacyPrintArtwork(page); });

const cases = [
	{ status: 'Draft', paperSize: 'long' },
	{ status: 'Draft', paperSize: 'letter', showHeaderFooter: true },
	{ status: 'Draft', paperSize: 'a4' },
	{ status: 'Draft', paperSize: 'legal' },
	{ status: 'Draft', paperSize: 'legal', showHeaderFooter: false },
	{ status: 'Final', paperSize: 'long' },
	{ status: 'Submitted', paperSize: 'long' },
	{ status: 'For resubmission', paperSize: 'long' }
];

for (const { status, paperSize, showHeaderFooter } of cases) {
	const description = showHeaderFooter === undefined ? '' : showHeaderFooter ? ' with header and footer shown' : ' with header and footer hidden';
	test(`${status} ${paperSize} PDF${description} preserves the BIR layout and marks only drafts`, async ({ page }, testInfo) => {
		await seedWorkspace(page);
		await page.addInitScript(({ status, paperSize }) => {
			const key = 'ebirforms-created-returns-v1';
			const saved = JSON.parse(localStorage.getItem(key)!);
			saved.returns[0].status = status;
			localStorage.setItem(key, JSON.stringify(saved));
			if (!localStorage.getItem('taxmate-ph-prefs')) {
				localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize }));
			}
		}, { status, paperSize });
		if (showHeaderFooter !== undefined) {
			await page.goto('/settings');
			const toggle = page.getByRole('switch', { name: 'Show PDF header and footer' });
			await expect(toggle).toBeChecked();
			await toggle.press('Space');
			await expect(toggle).not.toBeChecked();
			if (showHeaderFooter) await toggle.press('Space');
			await page.reload();
			await expect(toggle).toBeChecked({ checked: showHeaderFooter });
		}
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
		const actions = page.getByRole('button', { name: /^More actions for BIR Form/ });
		// A cold Vite server compiles the UI modules before the page can hydrate.
		await expect(actions).toBeEnabled({ timeout: 15_000 });
		await page.evaluate(() => {
			const native = (window as any).__TAURI_INTERNALS__;
			native.transformCallback = () => 1;
			native.unregisterCallback = () => {};
			const previous = native.invoke;
			native.invoke = async (command: string, args: any) => {
				if (command === 'plugin:dialog|save') return '/tmp/1601eq.pdf';
				if (command === 'export_form_pdf') {
					(window as any).pdfRequest = args.request;
					return { path: '/tmp/1601eq.pdf', message: 'Saved' };
				}
				return previous(command, args);
			};
		});
		await actions.click();
		await page.getByRole('menuitem', { name: 'Print PDF', exact: true }).click();
		await expect.poll(() => page.evaluate(() => (window as any).pdfRequest?.html || '')).toContain('Quarterly Remittance Return');
		const request = await page.evaluate(() => (window as any).pdfRequest);
		expect(request.html).toContain('1601-EQ');
		expect(request.html).toContain('Machine Validation/Revenue Official Receipt Details');
		expect(request.html).toContain('Example Services Corporation');
		expect(request.html).toContain('2,000.00');
		expect(request.html).toContain('765.44');
		expect(request.html).toContain('data:image/png;base64,');
		expect(request.html).not.toContain('Return details');
		expect(request.suggestedFilename).toBe('00123456300008-1601EQ-2026Q2.pdf');
		expect(request.paperSize).toBe(paperSize);
		const paperInset = paperSize === 'a4' ? 10 / 25.4 : 0.45;
		const paperWidth = paperSize === 'a4' ? 210 / 25.4 : 8.5;
		await page.setViewportSize({ width: Math.round((paperWidth - 2 * paperInset) * 96), height: 960 });
		const footerPlaceholder = '<span class="pdf-report-source" data-pdf-path="">TaxMate PH</span>';
		expect(request.html.includes(footerPlaceholder)).toBe(showHeaderFooter !== false);
		await page.setContent(request.html.replaceAll(footerPlaceholder,
			`<span class="pdf-report-source pdf-report-path">${temporaryPdfUrl}</span>`));
		await page.emulateMedia({ media: 'print' });
		const reportChrome = page.locator('.pdf-report-header:visible, .pdf-report-footer:visible');
		await expect(reportChrome).toHaveCount(showHeaderFooter === false ? 0 : 2);
		if (showHeaderFooter === true) {
			const path = page.locator('.pdf-report-path');
			await expect(path).toHaveCSS('font-size', '16px');
			const longPath = 'file:///tmp/' + 'nested-directory/'.repeat(20) + 'return.pdf';
			await path.evaluate((element, value) => { element.textContent = value; }, longPath);
			const clippedPdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
			const [printedPage] = await inspectPdf(clippedPdf);
			const printedPathStart = printedPage.words.findIndex(word => word.text.startsWith('file:///tmp/'));
			expect(printedPathStart).toBeGreaterThanOrEqual(0);
			const printedFooter = printedPage.words.slice(printedPathStart).map(word => word.text).join(' ');
			expect(printedFooter).toMatch(/(?:…|\.\.\.)\s+\d{1,2}\/\d{1,2}\/\d{4}$/);
			expect(printedFooter).not.toContain('return.pdf');
			await path.evaluate((element, value) => { element.textContent = value; }, temporaryPdfUrl);
		}
		await page.evaluate(() => document.fonts.ready);
		const sideMargins = await page.locator('.legacy-root-table').evaluate(table => {
			const box = table.getBoundingClientRect();
			const pageArea = table.closest('.legacy-container')!.getBoundingClientRect();
			return [box.left - pageArea.left, pageArea.right - box.right];
		});
		expect(Math.abs(sideMargins[0] - sideMargins[1]), JSON.stringify(sideMargins)).toBeLessThan(1);
		expect(Math.min(...sideMargins)).toBeGreaterThanOrEqual(-0.5);
		await expect(page.locator('.pdf-form-border')).toBeVisible();
		const watermark = page.locator('.pdf-draft-watermark');
		await expect(watermark).toHaveCount(status === 'Draft' ? 1 : 0);
		if (status === 'Draft') {
			await expect(watermark).toHaveText('DRAFT');
			await expect(watermark).toBeVisible();
		}
		const pdf = await page.pdf({ path: captureTestPdfs ? testInfo.outputPath('1601eq.pdf') : undefined,
			preferCSSPageSize: true, printBackground: true });
		const inspectedPdf = await inspectPdf(pdf);
		assertPdfFormSideRules(inspectedPdf, paperSize);
		if (showHeaderFooter === false) {
			expect(inspectedPdf).toHaveLength(1);
			const reportText = inspectedPdf[0].words.map(word => word.text).join(' ');
			expect(reportText).not.toContain('Page 1 of 1');
			expect(reportText).not.toContain(temporaryPdfUrl);
			expect(reportText).not.toContain(new Intl.DateTimeFormat('en-US').format(new Date()));
		} else {
			assertPdfReportMargins(inspectedPdf, paperSize, temporaryPdfUrl);
		}
		if (captureTestPdfs) {
			await page.screenshot({ path: testInfo.outputPath('1601eq.png'), fullPage: true });
		}
	});
}

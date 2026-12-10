import { expect, test } from '@playwright/test';

for (const code of ['1603Qv2018','2550M','2550Qv2024','2552v2018']) {
	test(`${code} exports a standalone draft and removes the temporary print surface`, async ({page}) => {
		await page.routeWebSocket('**/*', socket => socket.close());
		await page.goto('/');
		const report = await page.evaluate(async formCode => {
			const base = '/src/lib';
			const { getFormDefinition } = await import(`${base}/forms/index.ts`) as typeof import('../../src/lib/forms');
			const { buildReturnReport } = await import(`${base}/printing/return-report.ts`) as typeof import('../../src/lib/printing/return-report');
			const stages: string[] = [];
			const values: Record<string, string> = {};
			if (formCode === '2552v2018') {
				values.stockTradeRows1 = '6';
				values['frm2552:rdoPg1I11Transaction'] = 'LSE';
				for (let row = 1; row <= 6; row++) {
					values['frm2552:txtPg2Pt5Sch1Seller' + row] = 'Stock seller ' + row;
					values['frm2552:txtPg2Pt5Sch1NumShares' + row] = '100';
					values['frm2552:txtPg2Pt5Sch1TaxBase' + row] = '100000';
				}
			}
			const html = await buildReturnReport(getFormDefinition(formCode)!,values,'Draft','legal',{
				onProgress: (step,stage) => stages.push(step+' '+stage)
			});
			const result = new DOMParser().parseFromString(html,'text/html');
			return {
				continuation: result.querySelector('.wh-continuation-page')?.textContent?.includes('Stock seller 6'),
				stages, paper: result.documentElement.dataset.paperSize, title: result.title,
				pages: result.querySelectorAll('.withholding-print-page').length,
				watermarks: result.querySelectorAll('.withholding-print-draft').length,
				hosts: document.querySelectorAll('.withholding-render-host').length
			};
		},code);
		expect(report.stages).toEqual(['1 Embedding print assets','2 Laying out pages','3 Preparing document']);
		expect(report.paper).toBe('legal');
		expect(report.title).toContain('BIR Form');
		expect(report.pages).toBeGreaterThan(0);
		if (code === '2552v2018') expect(report.continuation).toBe(true);
		expect(report.watermarks).toBe(report.pages);
		expect(report.hosts).toBe(0);
	});
}

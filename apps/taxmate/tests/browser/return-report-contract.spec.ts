import { expect, test, type Page } from '@playwright/test';
import { rasterizePdfPage } from './helpers/pdf-raster';

async function openPrintTestPage(page: Page) {
	await page.route('**/__return-print-test', route =>
		route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><body></body></html>' })
	);
	await page.goto('/__return-print-test');
}

async function buildDraftPrint(page: Page, code: string, paperSize: 'letter' | 'legal' | 'long' | 'a4') {
	await page.bringToFront();
	return page.evaluate(async ({ code, paperSize }) => {
		const base = '/src/lib';
		const { getFormDefinition } = await import(`${base}/forms/index.ts`) as typeof import('../../src/lib/forms');
		const { buildReturnReport } = await import(`${base}/printing/return-report.ts`) as typeof import('../../src/lib/printing/return-report');
		return buildReturnReport(getFormDefinition(code)!, {}, 'Draft', paperSize);
	}, { code, paperSize });
}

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

for (const paperSize of ['letter', 'legal', 'long', 'a4'] as const) {
	test(`BIR mastheads are centered over their form frames on ${paperSize}`, async ({ page, context }) => {
		await openPrintTestPage(page);
		const print = await context.newPage();
		await print.emulateMedia({ media: 'print' });
		const forms = [
			['1702MXv2018', '.corporate-source-frame', 'img[width="210"]', 1],
			['1702MXv2018C', '.corporate-source-frame', 'img[width="210"]', 1],
			['1701Qv2018', '.individual-income-sheet', 'img[width="210"][height="50px"]', 2],
			['1604C', '#formPaper', 'img[width="210"]', 1],
			['0619E', '.remittance-box.outer', '.remittance-logo', 1],
			['1707v2018', '#formPaper', 'img[width="210"]', 1],
			['2551Qv2018', '#formPaper', 'img[width="168"]', 1]
		] as const;
		for (const [code, frame, logo, expectedCount] of forms) {
			await print.setContent(await buildDraftPrint(page, code, paperSize));
			const offsets = await print.locator(logo).evaluateAll((images, frameSelector) => images.map(image => {
				const form = image.closest('.withholding-print-page-content')!;
				const frame = (form.matches(frameSelector) ? form : form.querySelector(frameSelector))!;
				const logoBounds = image.getBoundingClientRect();
				const frameBounds = frame.getBoundingClientRect();
				return (logoBounds.left + logoBounds.right - frameBounds.left - frameBounds.right) / 2;
			}), frame);
			expect(offsets, code).toHaveLength(expectedCount);
			for (const offset of offsets) expect.soft(Math.abs(offset), code).toBeLessThan(2);
		}
	});
}

// At 144 dpi, these bands isolate the agency mark and the full-width rule beneath it.
for (const { code, masthead, ruleY } of [
	{ code: '1621', masthead: { x: 450, y: 178, width: 320, height: 53 }, ruleY: 236 },
	{ code: '2200S', masthead: { x: 460, y: 152, width: 330, height: 59 }, ruleY: 218 }
]) {
	test(`${code} centers the artwork masthead in the exported PDF`, async ({ page, context }) => {
		test.skip(page.context().browser()?.browserType().name() !== 'chromium', 'PDF export requires Chromium');
		await openPrintTestPage(page);
		const print = await context.newPage();
		await print.setContent(await buildDraftPrint(page, code, 'long'));
		const pdf = await print.pdf({ preferCSSPageSize: true, printBackground: true });
		const inkCenter = (crop: NonNullable<Parameters<typeof rasterizePdfPage>[3]>) => {
			const { pixels, width } = rasterizePdfPage(pdf, 1, 144, crop, true);
			let left = width;
			let right = -1;
			for (const [index, pixel] of pixels.entries()) {
				if (pixel >= 180) continue;
				const x = index % width;
				left = Math.min(left, x);
				right = Math.max(right, x);
			}
			expect(right).toBeGreaterThan(left);
			return crop.x + (left + right) / 2;
		};
		expect(Math.abs(inkCenter(masthead) - inkCenter({ x: 0, y: ruleY, width: 1224, height: 2 }))).toBeLessThan(2);
	});
}

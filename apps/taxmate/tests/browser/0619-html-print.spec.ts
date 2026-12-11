import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { seedWorkspace } from './fixtures';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';

test.beforeEach(async ({ page }) => { await seedLegacyPrintArtwork(page); });

for (const code of ['0619E', '0619F']) {
	for (const paper of ['letter', 'a4', 'long', 'legal']) {
		test(`${code} ${paper} prints selectable HTML labels and preserves populated fields`, async ({ page, context }, testInfo) => {
			await seedWorkspace(page);
			await page.route('**/__specialized-print-test', route => route.fulfill({
				contentType: 'text/html', body: '<!doctype html><title>Remittance print test</title>'
			}));
			await page.goto('/__specialized-print-test');
			const longName = 'Example Audit Services and International Technical Advisory, Research, Consulting, Logistics, Training and Business Process Management Corporation';
			const taxpayerName = code === '0619E' ? longName : 'Harborview Trading And Services, Inc.';
			const html = await page.evaluate(async ({ code, paper, taxpayerName }) => {
				const base = '/src/lib';
				const catalog = await import(`${base}/forms/index.ts`);
				const rules = await import(`${base}/forms/withholding/withholding-rules.ts`);
				const reports = await import(`${base}/printing/return-report.ts`);
				const values = rules.createWithholdingValues(code, {
					tin1: '123', tin2: '456', tin3: '789', branchCode: '0000', rdoCode: '047',
					taxpayerName, address: '28 Narra Street, Barangay Bel-Air',
					address2: 'Makati City, Metro Manila', zipCode: '1209', contactNumber: '0285550148',
					category: 'P', email: 'accounts@harborview.example'
				});
				Object.assign(values, {
					[`frm${code}:txtYear`]: '2025', [`frm${code}:txtMonth`]: '06',
					[`frm${code}:dueDate`]: '2025-07-10', [`frm${code}:optAmend`]: code === '0619E' ? 'Y' : 'N',
					[`frm${code}:optWithheld`]: 'Y', [`frm${code}:txtTax14`]: '18500.25',
					[`frm${code}:txtTax15`]: code === '0619E' ? '500.00' : '0',
					...(code === '0619F' ? { 'frm0619F:txtTaxTypeCode': 'WF' } : {})
				});
				return reports.buildReturnReport(catalog.getFormDefinition(code), values, 'Finalized', paper);
			}, { code, paper, taxpayerName });
			const print = await context.newPage();
			await print.setContent(html);
			await print.emulateMedia({ media: 'print' });
			await print.evaluate(() => document.fonts.ready);
			await expect(print.locator('.withholding-print-page')).toHaveCount(1);
			const sourceWidth = await print.locator('.withholding-print-page').evaluate(element =>
				Number.parseFloat((element as HTMLElement).style.getPropertyValue('--withholding-source-width')));
			expect(sourceWidth, 'static labels must stay inside the original 850px source frame').toBe(850);
			const frame = await print.locator('.withholding-print-page').evaluate(element => {
				const page = element.getBoundingClientRect();
				const border = element.querySelector('.pdf-form-border')!.getBoundingClientRect();
				const sections = [...element.querySelectorAll('.remittance-box.outer')].map(section => section.getBoundingClientRect());
				const accreditation = [...element.querySelectorAll('.remittance-accreditation')].map(label => label.getBoundingClientRect());
				return {
					centerGap: Math.abs(border.left - page.left - (page.right - border.right)),
					sideGaps: sections.map(section => Math.max(Math.abs(section.left - border.left), Math.abs(section.right - border.right))),
					accreditationClearance: sections[2].bottom - Math.max(...accreditation.map(label => label.bottom))
				};
			});
			expect(frame.centerGap, 'the remittance form is horizontally centered').toBeLessThan(1);
			for (const gap of frame.sideGaps) {
				expect(gap, 'the outline aligns with the sides of each remittance section').toBeLessThan(1);
			}
			expect(frame.accreditationClearance, 'accreditation and date labels clear the bottom rule').toBeGreaterThan(1);
			// The printed layout must remain readable/selectable even without raster artwork.
			await expect(print.locator('.withholding-print')).toContainText('Monthly Remittance Form');
			await expect(print.locator('.withholding-print')).toContainText('Part I');
			await expect(print.locator('.withholding-print')).toContainText('Details of Payment');
			const largeImages = await print.locator('.withholding-print img').evaluateAll(images => images.filter(image => {
				const box = image.getBoundingClientRect();
				return box.width > 300 && box.height > 500;
			}).length);
			expect(largeImages, 'the form frame and labels must not be a full-page image').toBe(0);
			await expect(print.locator('[id="txtTaxpayerName"]')).toContainText(taxpayerName);
			await expect(print.locator('[id="txtTax14"]')).toHaveText('18,500');
			await expect(print.locator('[id="txtTax14_2"]')).toHaveText('25');
			const total = code === '0619E' ? 'txtTax18' : 'txtTax19';
			await expect(print.locator(`[id="${total}"]`)).toHaveText(code === '0619E' ? '18,000' : '18,500');
			await expect(print.locator(`[id="${total}_2"]`)).toHaveText('25');
			const taxpayerPosition = await print.locator('[id="txtTaxpayerName"]').evaluate(element => {
				const wrapper = element.closest('#wrapper')!;
				const frame = wrapper.closest<HTMLElement>('.withholding-print-page')!;
				const scale = Number(frame.style.getPropertyValue('--withholding-page-scale'));
				const field = element.parentElement!.getBoundingClientRect();
				const bounds = wrapper.getBoundingClientRect();
				return { x: (field.left - bounds.left) / scale, y: (field.top - bounds.top) / scale };
			});
			expect(taxpayerPosition.x).toBeCloseTo(14, 0);
			expect(taxpayerPosition.y).toBeCloseTo(code === '0619E' ? 257 : 227, 0);
			await expect(print.locator('.withholding-print-draft')).toHaveCount(0);
			const path = testInfo.outputPath(`${code}-${paper}.pdf`);
			await print.pdf({ preferCSSPageSize: true, printBackground: true, path });
			const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' });
			expect(info.match(/^Pages:\s+(\d+)/m)?.[1]).toBe('1');
			const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
			if (code === '0619E') {
				expect(text.replace(/\s+/g, '')).toContain(longName.toUpperCase().replace(/\s+/g, ''));
			}
			for (const label of ['Monthly Remittance Form', 'Details of Payment', 'Machine Validation/Revenue Official Receipt Details', 'BIR Data Privacy Policy']) {
				expect(text).toContain(label);
			}
			await print.screenshot({ path: testInfo.outputPath(`${code}-${paper}.png`), fullPage: true });
			await print.close();
		});
	}
}

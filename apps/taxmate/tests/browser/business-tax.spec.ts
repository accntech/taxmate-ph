import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { goToReturnPage, seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';
import { findPdfText, inspectPdf } from './helpers/pdf-inspection';
import { assertPdfFormSideRules, assertPdfReportMargins, temporaryPdfUrl } from './helpers/pdf-page-layout';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;
async function capturePdfRequest(page: Page) {
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
			if (command === 'plugin:dialog|save') return '/tmp/business-tax-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'businessTaxPdf', args.request);
				return { status: 'exported', path: '/tmp/business-tax-test.pdf' };
			}
			return previous(command, args);
		};
	});
}

async function expectAlignedAmount(amount: Locator) {
	await expect(amount).toHaveCSS('text-align', 'right');
	const geometry = await amount.evaluate(element => {
		const input = element.getBoundingClientRect();
		const cell = element.closest('td')!.getBoundingClientRect();
		return {
			rightInset: cell.right - input.right,
			verticalOffset: Math.abs((cell.top + cell.bottom - input.top - input.bottom) / 2)
		};
	});
	expect(geometry.rightInset).toBeGreaterThanOrEqual(-1);
	expect(geometry.rightInset).toBeLessThanOrEqual(4);
	expect(geometry.verticalOffset).toBeLessThanOrEqual(2);
}

async function expectColumnEdges(inputs: Locator) {
	const edges = await inputs.evaluateAll(elements => elements.map(element => {
		const { left, right } = element.getBoundingClientRect();
		return { left, right };
	}));
	expect(edges.length).toBeGreaterThan(1);
	for (const edge of edges) {
		expect(edge.right - edge.left).toBeGreaterThan(30);
		expect(Math.abs(edge.left - edges[0].left)).toBeLessThanOrEqual(0.5);
		expect(Math.abs(edge.right - edges[0].right)).toBeLessThanOrEqual(0.5);
	}
}

const cases = [
	['2550M', /monthly value.added tax/i, 4],
	['2550Q', /quarterly value.added tax/i, 4, { value: 'letter', label: /^Letter/, pdfSize: [612, 792] }],
	['2550Qv2024', /quarterly value.added tax/i, 3],
	['2551', /quarterly percentage tax/i, 1],
	['2551Qv2018', /quarterly percentage tax/i, 2, { value: 'legal', label: /^Legal/, pdfSize: [612, 1008] }],
	['2551M', /monthly percentage tax/i, 1],
	['2552', /percentage tax/i, 1],
	['2552v2018', /percentage tax/i, 2, { value: 'a4', label: /^A4/, pdfSize: [595.28, 841.89] }],
	['2553', /percentage tax/i, 1]
] as const;

for (const [code, title, pageCount, paper] of cases) {
	test(`${code} can be selected, saved, reopened and exported`, async ({ page, context }, info) => {
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, []);
		if (paper) {
			await page.goto('/settings');
			await page.getByRole('combobox').filter({ hasText: 'Long / Folio' }).click();
			await page.getByRole('option', { name: paper.label }).click();
		}
		await page.goto(formsPath);
		await page.getByRole('button', { name: 'Create return', exact: true }).click();
		const chooser = page.getByRole('combobox', { name: 'Search BIR forms' });
		await chooser.fill(code);
		await page.getByRole('option').and(page.locator(`[data-taxmate-agent="BIR Form ${code}"]`)).click();
		const heading = page.getByRole('heading', { name: title, level: 1 });
		await expect(heading).toBeVisible({ timeout: 15_000 });
		const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace` });
		if (code === '2552v2018') await expect(workspace).not.toContainText(/Annex\s+[“"']?A\b/i);
		const firstEditable = workspace.locator('input:not([readonly]):not([type=radio]):not([type=checkbox]):not([type=hidden])').first();
		const value = await firstEditable.inputValue();
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(formsPath);
		await openSavedReturn(page);
		await expect(heading).toBeVisible({ timeout: 15_000 });
		expect(await firstEditable.inputValue()).toBe(value);

		const excludedSections = workspace.getByRole('heading', { name: /details of payment|signatur|tax agent|signatory/i });
		await expect(excludedSections).toHaveCount(0);
		for (let formPage = 2; formPage <= pageCount; formPage++) {
			await goToReturnPage(page, formPage);
			await expect(excludedSections).toHaveCount(0);
		}
		if (pageCount > 1) await goToReturnPage(page, 1);

		await capturePdfRequest(page);
		await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible({ timeout: 15_000 });
		const request = await page.evaluate(() => Reflect.get(window, 'businessTaxPdf') as PdfExportRequest);
		expect(request.formCode).toBe(code);
		const expectedPaper = paper?.value ?? 'long';
		expect(request.paperSize).toBe(expectedPaper);
		expect(request.html).toContain(`data-paper-size="${expectedPaper}"`);
		if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') await writeFile(info.outputPath(`${code}-workpaper.html`), request.html);

		const print = await context.newPage();
		try {
			const footerPath = code === '2550Qv2024' ? temporaryPdfUrl : undefined;
			const printHtml = footerPath
				? request.html.replaceAll('<span class="pdf-report-source" data-pdf-path="">TaxMate PH</span>',
					`<span class="pdf-report-source pdf-report-path">${footerPath}</span>`)
				: request.html;
			await print.setContent(printHtml);
			await print.emulateMedia({ media: 'print' });
			await expect(print.locator('html')).toHaveCSS('--pdf-paper-margin', expectedPaper === 'a4' ? '12mm 10mm' : '0.55in 0.45in');
			const frames = print.locator('.withholding-print-page');
			const total = await frames.count();
			expect(total).toBeGreaterThan(0);
			const formNumber = code === '2550Qv2024' ? '2550Qv2024-Q'
				: (code === '2551' ? '2551Q' : code.replace(/v\d+$/, '')).replace(/^(\d{4})([A-Z]+)/, '$1-$2');
			await expect(print.locator('body > .pdf-report-header, body > .pdf-report-footer').filter({ visible: true })).toHaveCount(0);
			for (let index = 0; index < total; index++) {
				const header = frames.nth(index).locator('.pdf-report-header');
				const footer = frames.nth(index).locator('.pdf-report-footer');
				await expect(header).toBeVisible();
				await expect(header.locator('span').first()).toHaveText(`BIR Form No. ${formNumber}`);
				await expect(header).toContainText(`Page ${index + 1} of ${total}`);
				await expect(footer).toBeVisible();
				await expect(footer.locator('.pdf-report-source')).toHaveText(footerPath ?? 'TaxMate PH');
				await expect(footer.locator('span').last()).toHaveText(/^\d{1,2}\/\d{1,2}\/\d{4}$/);
			}
			const pages = print.locator('.withholding-print-page [data-business-tax-print-page]');
			const sideMargins = await pages.locator('[id="formPaper"]').evaluateAll(forms => forms.map(form => {
				const border = form.getBoundingClientRect();
				const sheet = form.closest('.withholding-print-page')!.getBoundingClientRect();
				return [border.left - sheet.left, sheet.right - border.right];
			}).flat());
			expect(Math.max(...sideMargins) - Math.min(...sideMargins), JSON.stringify(sideMargins)).toBeLessThan(1);
			await expect(pages.first().locator('[id="formPaper"] table').first()).toBeVisible();
			if (code === '2552v2018') await expect(pages.first()).not.toContainText(/Annex\s+[“"']?A\b/i);
			expect(await pages.locator('img').count()).toBeGreaterThan(0);
			expect(await pages.locator('img').evaluateAll(images => images.every(image =>
				image instanceof HTMLImageElement && image.complete && image.src.startsWith('data:image/')
			))).toBe(true);
			expect(await pages.evaluateAll(sheets => sheets.every(sheet => {
				const frame = sheet.closest<HTMLElement>('.withholding-print-page');
				return Number(frame?.style.getPropertyValue('--withholding-page-scale')) >= 0.45;
			}))).toBe(true);
			const fields = await print.locator('.withholding-print-page input').evaluateAll(inputs =>
				inputs.map(input => (input as HTMLInputElement).value)
			);
			expect(fields.some(value => /Example Services Corporation/i.test(value))).toBe(true);
			const clippedInputs = await pages.locator('input:not([type="hidden"])').evaluateAll(inputs => {
				const canvas = document.createElement('canvas').getContext('2d')!;
				return inputs.flatMap(element => {
					const input = element as HTMLInputElement;
					const box = input.getBoundingClientRect();
					if (!box.width || !box.height) return [];
					const cell = input.closest('td')?.getBoundingClientRect();
					if (cell && Math.max(cell.left - box.left, box.right - cell.right, cell.top - box.top, box.bottom - cell.bottom) > 1.5) {
						return [input.id || input.name];
					}
					if (!input.value || input.type === 'checkbox' || input.type === 'radio') return [];
					const scale = Number(input.closest<HTMLElement>('.withholding-print-page')!.style.getPropertyValue('--withholding-page-scale'));
					const style = getComputedStyle(input);
					const inset = [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth]
						.reduce((sum, width) => sum + parseFloat(width), 0);
					canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
					const value = style.textTransform === 'uppercase' ? input.value.toUpperCase() : input.value;
					return (canvas.measureText(value).width + inset) * scale > box.width + 2 ? [input.id || input.name] : [];
				});
			});
			expect(clippedInputs).toEqual([]);
			const tin = pages.locator('input').filter({ visible: true }).and(print.locator('input[value="001"]')).first();
			await expect(tin).toBeVisible();
			expect(await tin.evaluate(element => {
				const frame = element.closest<HTMLElement>('.withholding-print-page');
				const scale = Number(frame?.style.getPropertyValue('--withholding-page-scale'));
				const sizeInPoints = parseFloat(getComputedStyle(element).fontSize) * scale * 0.75;
				return Number(sizeInPoints.toFixed(3));
			})).toBeGreaterThanOrEqual(6.5);
			const pdfPath = info.outputPath(`${code}-workpaper.pdf`);
			await print.pdf({ path: pdfPath, preferCSSPageSize: true });
			const inspectedPdf = await inspectPdf(pdfPath);
			assertPdfReportMargins(inspectedPdf, expectedPaper, footerPath);
			assertPdfFormSideRules(inspectedPdf, expectedPaper);
			const geometry = execFileSync('pdfinfo', ['-f', '1', '-l', String(total), pdfPath]).toString();
			const pageSizes = [...geometry.matchAll(/^Page\s+\d+\s+size:\s+([\d.]+) x ([\d.]+) pts/gm)];
			expect(geometry).toMatch(new RegExp(`^Pages:\\s+${total}$`, 'm'));
			expect(pageSizes).toHaveLength(total);
			const [width, height] = paper?.pdfSize ?? [612, 936];
			for (const [, actualWidth, actualHeight] of pageSizes) {
				expect(Math.abs(Number(actualWidth) - width)).toBeLessThan(1);
				expect(Math.abs(Number(actualHeight) - height)).toBeLessThan(1);
			}
		} finally {
			await print.close();
		}
	});
}

const populatedCases = [
	['2550M', {
		'taxmate:vat:legacy:1:count': '1', 'frm2550m:txtAtcCde1': 'VB010', 'frm2550m:txtAmountSales1': '10000',
		'taxmate:vat-payment:27:number': 'BDM-007'
	}, 'frm2550m:txtTax26', '1,200.00'],
	['2550Q', {
		'frm2550q:txtTax16A': '10000', 'frm2550q:txtYear': '2019', 'frm2550q:OptQuarter': '1',
		'txtinputtaxSched4': '500', 'txtInputTaxnotDirectSched4': '200',
		'frm2550q:OptShortPrd': 'Y', 'taxmate:vat:short-period-from': '2019-02-01', 'taxmate:vat:short-period-to': '2019-03-15'
	}, 'frm2550q:txtTax29', '1,200.00'],
	['2550Qv2024', {
		'frm2550qv2024:optAmend': 'N', 'frm2550qv2024:selectedMonthNo2': '11',
		'frm2550qv2024:txtYearNo2': '2025', 'frm2550qv2024:OptQuarter': '4',
		'frm2550qv2024:vatableSales': '10000', 'taxmate:vat:2024:19:count': '2',
		'frm2550qv2024:totalTaxPayableNo19Description0': 'Example first VAT credit',
		'frm2550qv2024:totalTaxPayableNo19Amount0': '30',
		'frm2550qv2024:totalTaxPayableNo19Description1': 'Example second VAT credit',
		'frm2550qv2024:totalTaxPayableNo19Amount1': '40'
	}, 'frm2550qv2024:totalPayable', '1,130.00'],
	['2551', { 'frm2551:txtTax14B': 'PT040', 'frm2551:txtTax14C': '10000' }, 'frm2551:txtTax23', '300.00'],
	['2551Qv2018', { drpATC1: '2', txtATCAmt1: '10000' }, 'frm2551Qv2018:txt24', '300.00'],
	['2551M', { atcCode1: 'PT040', txtTaxableAmount1: '10000' }, 'frm2551m:txtTotalAmountPayable_24', '300.00'],
	['2553', { 'frm2553:txt14B': 'OT010', 'frm2553:txt14C': '10000' }, 'frm2553:txt23', '500.00']
] as const;

for (const [code, values, due, total] of populatedCases) {
	test(`${code} prints its calculated amount from a saved draft`, async ({ page, context }, info) => {
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
			id: 'populated-print', taxpayerId, formCode: code, returnPeriod: '2019-03',
			status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values
		}]);
		await page.goto(`${formsPath}/${code}?return=populated-print`);
		const printButton = page.getByRole('button', { name: 'Print PDF', exact: true });
		await expect(printButton).toBeVisible();
		await capturePdfRequest(page);
		await printButton.click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible({ timeout: 15_000 });
		const request = await page.evaluate(() => Reflect.get(window, 'businessTaxPdf') as PdfExportRequest);

		const print = await context.newPage();
		try {
			await print.setContent(request.html);
			await print.emulateMedia({ media: 'print' });
			const payable = print.locator(`.withholding-print-page input[data-business-tax-print-field="${due}"]`);
			await expect(payable).toHaveValue(total);
			await expectAlignedAmount(payable);
			if (code === '2550M' || code === '2550Q') {
				const prefix = code === '2550M' ? 'frm2550m:txtTax' : 'frm2550q:txtTax';
				const first = code === '2550M' ? '12' : '15';
				const penalties = code === '2550M' ? '25' : '28';
				const misaligned = await payable.evaluate((control, { prefix, first, penalties }) => {
					const grid = control.closest('table')!;
					const columns = ['A', 'B'].map(side =>
						document.getElementById(prefix + first + side)!.getBoundingClientRect()
					);
					return Array.from(grid.querySelectorAll<HTMLInputElement>(`input[id^="${prefix}"]`)).flatMap(input => {
						if (['A', 'B', 'C'].some(side => input.id === prefix + penalties + side)) return [];
						const box = input.getBoundingClientRect();
						const column = box.right < (columns[0].right + columns[1].right) / 2 ? columns[0] : columns[1];
						return Math.abs(box.left - column.left) <= 0.5 && Math.abs(box.right - column.right) <= 0.5
							? [] : [input.id];
					});
				}, { prefix, first, penalties });
				expect(misaligned).toEqual([]);
			}
			if (code === '2551') {
				await expectColumnEdges(print.locator('input[id="frm2551:txtTax22D"], input[id="frm2551:txtTax23"]'));
				const description = print.locator('[id="frm2551:txtTax14A"]');
				await expect(description).toHaveText('Domestic carriers and keepers of garages (sec. 117)');
				await expect(description).toHaveCSS('text-align', 'left');
				expect(await description.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(8);
			}
			if (code === '2551Qv2018') {
				await expectColumnEdges(print.locator('input:is([id^="frm2551Qv2018:txt1"], [id^="frm2551Qv2018:txt2"]):not([id$="Specify"])').filter({ visible: true }));
				await expectColumnEdges(print.locator('input[id^="txtATCDue"], #txtTotalSched1'));
				const rate = print.locator('#txtATCRate1');
				await expect(rate).toHaveValue('3.00%');
				await expectAlignedAmount(rate);
				expect(await rate.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(10);
			}
			if (code === '2551M') {
				await expectColumnEdges(print.locator('input[id^="txtTaxDue"]'));
				await expectColumnEdges(print.locator('input[id="frm2551m:txt23D"], input[id="frm2551m:txtTotalAmountPayable_24"]'));
			}
			if (code === '2553') {
				for (const column of ['C', 'D', 'E']) {
					await expectColumnEdges(print.locator([14, 15, 16, 17, 18]
						.map(row => `input[id="frm2553:txt${row}${column}"]`).join(', ')));
				}
			}
			if (code === '2550M') {
				const undersizedLabels = await print.locator('.vat-legacy-print #formPaper').evaluateAll(papers =>
					papers.flatMap(paper => {
						const labels = [];
						const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
						for (let node = walker.nextNode(); node; node = walker.nextNode()) {
							const label = node.textContent?.trim();
							const parent = node.parentElement;
							if (label && parent?.getClientRects().length && getComputedStyle(parent).fontSize === '10px') {
								labels.push(label);
							}
						}
						return labels;
					})
				);
				expect(undersizedLabels).toEqual([]);
				const declaration = print.getByText('I declare, under the penalties of perjury', { exact: false });
				const separator = await declaration.evaluate(element => {
					const table = element.closest('table')!;
					const frame = table.closest<HTMLElement>('#formPaper')!;
					const frameBounds = frame.getBoundingClientRect();
					const content = frame.firstElementChild!.getBoundingClientRect();
					const border = table.getBoundingClientRect();
					return {
						leftGap: Math.abs(border.left - content.left),
						rightGap: Math.abs(border.right - (frameBounds.right - (content.left - frameBounds.left))),
						style: getComputedStyle(table).borderTopStyle
					};
				});
				expect(separator.style).toBe('solid');
				expect(separator.leftGap, 'separator joins the left form border').toBeLessThanOrEqual(0.5);
				expect(separator.rightGap, 'separator joins the right form border').toBeLessThanOrEqual(0.5);
				await expect(print.locator('[data-print-rows="taxmate:vat:legacy:1:count"]')).toContainText('VB010');
				const salesSchedule = print.locator('#modalSched1');
				const salesTotal = salesSchedule.locator('[id="frm2550M:txtmodaltxtTotal12A"]');
				const outputTotal = salesSchedule.locator('[id="frm2550M:txtmodaltxtTotal12B"]');
				await expect(salesTotal).toHaveValue('10,000.00');
				await expect(outputTotal).toHaveValue('1,200.00');
				for (const [column, total] of [[2, salesTotal], [3, outputTotal]] as const) {
					const detail = salesSchedule.locator(`[data-print-rows] tr > td:nth-child(${column})`);
					const detailBox = await detail.boundingBox();
					const totalBox = await total.locator('xpath=ancestor::td').boundingBox();
					expect(detailBox!.x).toBeCloseTo(totalBox!.x, 1);
					expect(detailBox!.width).toBeCloseTo(totalBox!.width, 1);
				}
				await expect(print.locator('[data-business-tax-print-field="taxmate:vat-payment:27:number"]')).toHaveValue('BDM-007');
				await expect(print.locator('[data-business-tax-print-page="6"]')).toHaveCount(0);
			} else if (code === '2550Q') {
				await expect(print.locator('[data-business-tax-print-field="frm2550q:RtnPeriodFrom"]')).toHaveValue('02/01/2019');
				await expect(print.locator('[data-business-tax-print-field="frm2550q:RtnPeriodTo"]')).toHaveValue('03/15/2019');
				const governmentSchedule = print.locator('[data-business-tax-print-page="5"]');
				await expect(governmentSchedule).toBeVisible();
				await expect(governmentSchedule.locator('#txtinputtaxSched4')).toHaveValue('500.00');
				await expect(governmentSchedule.locator('#txtTotalSaleSched4')).toHaveValue('10,000.00');
				await expect(governmentSchedule.locator('#txtTotalInputSaletoGovernmentSched4')).toHaveValue('700.00');
				const amountWidths = await governmentSchedule.locator('input').evaluateAll(inputs =>
					inputs.map(input => input.getBoundingClientRect().width)
				);
				expect(amountWidths).toHaveLength(8);
				expect(Math.min(...amountWidths)).toBeGreaterThan(65);
				await expectColumnEdges(governmentSchedule.locator('#txtinputtaxSched4, #txtTotalInputTaxnotDirectSched4, #txtTotalInputSaletoGovernmentSched4, #txtlessStdTaxSched4, #txtTotal20BSched4'));
				await expect(print.locator('[data-business-tax-print-page="6"]')).toHaveCount(0);
			} else if (code === '2550Qv2024') {
				const quarters = print.locator('input[name="frm2550qv2024:OptQuarter"]');
				await expect(quarters).toHaveCount(4);
				await expect(quarters.and(print.locator(':checked'))).toHaveCount(1);
				await expect(quarters.last()).toBeChecked();
				const marks = await quarters.evaluateAll(inputs => inputs.map(element => {
					const input = element as HTMLInputElement;
					const mark = input.parentElement!.getBoundingClientRect();
					const label = input.labels![0];
					const range = document.createRange();
					range.selectNodeContents(label);
					const text = Array.from(range.getClientRects()).at(-1)!;
					const cell = input.closest('td')!.getBoundingClientRect();
					return { center: (mark.top + mark.bottom) / 2, labelCenter: (text.top + text.bottom) / 2, labelRight: text.right, cellRight: cell.right };
				}));
				for (const mark of marks) {
					expect(Math.abs(mark.center - marks[0].center)).toBeLessThanOrEqual(1);
					expect(Math.abs(mark.labelCenter - mark.center)).toBeLessThanOrEqual(2);
					expect(mark.labelRight).toBeLessThan(mark.cellRight);
				}
				for (const group of [
					'#txtInputTax10, #txtInputTax11, #sched1TotalBalPrev',
					'#txtBalanceInputTax10, #txtBalanceInputTax11, #sched1TotalBalNext',
					'#txtIncomePayment30, #txtIncomePayment31, #sched3TotalIncome',
					'#txtTotalTaxWithHeld30, #txtTotalTaxWithHeld31, #sched3TotalTax',
					'#txtAmountPaid40, #txtAmountPaid41, #sched4AmountPaid'
				]) await expectColumnEdges(print.locator(group));
				await expect(print.locator('[id="frm2550qv2024:branchCode"]')).toHaveValue('00008');
				await expect(print.locator('[id="frm2550qv2024:txtPg2BranchCode"]')).toHaveValue('00008');
				await expect(print.locator('[data-business-tax-print-field="frm2550qv2024:addSpecifyNo19"]')).toHaveValue('VARIOUS');
				await expect(print.locator('[id="frm2550qv2024:otherCreditsNo19"]')).toHaveValue('70.00');
				const exempt = await print.locator('[id="frm2550qv2024:sched2VatExemptSale"]').boundingBox();
				const sales = await print.locator('[id="frm2550qv2024:sched2TotalSales"]').boundingBox();
				expect(Math.abs(exempt!.x - sales!.x)).toBeLessThanOrEqual(1);
				expect(Math.abs(exempt!.width - sales!.width)).toBeLessThanOrEqual(1);

				await expect(print.locator('.withholding-print-page')).toHaveCount(3);
				const details = print.locator('.wh-continuation-page');
				await expect(details).toContainText('Example first VAT credit');
				await expect(details).toContainText('Example second VAT credit');
			}
			if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') {
				await writeFile(info.outputPath(`${code}-filled.html`), request.html);
			}
			if (code === '2550Qv2024' || process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') {
				const pdfPath = info.outputPath(`${code}-filled.pdf`);
				await print.pdf({ path: pdfPath, preferCSSPageSize: true });
				if (code === '2550Qv2024') expect(await inspectPdf(pdfPath)).toHaveLength(3);
			}
		} finally {
			await print.close();
		}
	});
}

for (const paper of ['legal', 'letter'] as const) {
	test(`April 2024 VAT prints every schedule row in order on ${paper}`, async ({ page, context }, info) => {
		const values = {
			'frm2550qv2024:txtYearNo2': '2025',
			'frm2550qv2024:OptQuarter': '1',
			'frm2550qv2024:optAmend': 'N',
			'frm2550qv2024:vatableSales': '1000000',
			'frm2550qv2024:sched2InputTaxDirect': '150',
			'taxmate:vat:2024:1:count': paper === 'legal' ? '5' : '65',
			'taxmate:vat:2024:3:count': '4',
			'taxmate:vat:2024:4:count': '3'
		} as Record<string, string>;
		const assetCount = Number(values['taxmate:vat:2024:1:count']);
		for (let i = 0; i < assetCount; i++) {
			Object.assign(values, {
				[`txtDatePurchase1${i}`]: '2021-12-01', [`txtSourceCode1${i}`]: 'D',
				[`txtDescription1${i}`]: `Asset ${String(i + 1).padStart(3, '0')}`,
				[`txtAmountPurchase1${i}`]: '1250000', [`txtInputTax1${i}`]: '6000',
				[`txtEstimatedLife1${i}`]: '60', [`txtRecognizedLife1${i}`]: '24'
			});
		}
		for (let i = 0; i < 4; i++) {
			Object.assign(values, {
				[`txtDateCovered3${i}`]: '2025-01-01', [`txtDateCovered3To${i}`]: '2025-03-31',
				[`txtNameWithHoldingAgent3${i}`]: `Agent ${i + 1}`,
				[`txtIncomePayment3${i}`]: '10000', [`txtTotalTaxWithHeld3${i}`]: '500'
			});
		}
		for (let i = 0; i < 3; i++) {
			Object.assign(values, {
				[`txtDate4${i}`]: '2025-02-01', [`txtDate4To${i}`]: '2025-02-28',
				[`txtNameOfMiller4${i}`]: `Miller ${i + 1}`,
				[`txtNameOfTaxpayer4${i}`]: 'Example Services Corp.',
				[`txtOfficialReceiptNumber4${i}`]: `OR-00${i + 1}`, [`txtAmountPaid4${i}`]: '300'
			});
		}
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
			id: 'schedule-print', taxpayerId, formCode: '2550Qv2024', returnPeriod: '2025-03-31',
			status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values
		}]);
		await page.goto('/settings');
		await page.getByRole('combobox').filter({ hasText: 'Long / Folio' }).click();
		await page.getByRole('option', { name: paper === 'legal' ? /^Legal/ : /^Letter/ }).click();
		await page.goto(`${formsPath}/2550Qv2024?return=schedule-print`);
		await goToReturnPage(page, 3);
		const paymentSchedule = page.getByRole('region', { name: 'Schedule 4 — Advance VAT payments', exact: true });
		await paymentSchedule.getByRole('button', { name: 'Add item', exact: true }).click();
		const drawer = page.getByRole('dialog', { name: 'Schedule 4 — Advance VAT payments' });
		for (const [edge, day] of [['from', '01'], ['to', '28']]) {
			const date = drawer.getByRole('group', { name: `Period covered ${edge}`, exact: true });
			await date.getByRole('spinbutton', { name: 'Month' }).fill('02');
			await date.getByRole('spinbutton', { name: 'Day' }).fill(day);
			await date.getByRole('spinbutton', { name: 'Year' }).fill('2025');
		}
		await drawer.getByRole('textbox', { name: 'Name of miller' }).fill('Miller 4');
		await drawer.getByRole('textbox', { name: 'Name of taxpayer' }).fill('Example Services Corp.');
		await drawer.getByRole('textbox', { name: 'Official receipt number' }).fill('OR-004');
		await drawer.getByRole('textbox', { name: 'Amount paid' }).fill('300');
		await drawer.getByRole('button', { name: 'Add item', exact: true }).click();
		await expect(drawer).not.toBeVisible();
		await expect(paymentSchedule.getByRole('status', { name: 'Total advance VAT payments' })).toHaveText('1,200.00');
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(formsPath);
		await openSavedReturn(page, /^Edit BIR Form 2550Qv2024/);
		await capturePdfRequest(page);
		await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
		const request = await page.evaluate(() => Reflect.get(window, 'businessTaxPdf') as PdfExportRequest);
		const pdfPath = info.outputPath(`2550q-2024-schedules-${paper}.pdf`);
		expect(request.paperSize).toBe(paper);
		const print = await context.newPage();
		try {
			await print.setContent(request.html);
			await print.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
		} finally {
			await print.close();
		}
		const pages = await inspectPdf(pdfPath);
		const position = (text: string) => {
			const matches = pages.flatMap((page, index) => findPdfText(page, text).map(box => ({ page: index, ...box })));
			expect(matches, text).toHaveLength(1);
			return matches[0].page * 2_000 + matches[0].y0;
		};
		const entries = [
			...Array.from({ length: assetCount }, (_, i) => `Asset ${String(i + 1).padStart(3, '0')}`),
			'Schedule 2 - Input Tax',
			...Array.from({ length: 4 }, (_, i) => `Agent ${i + 1}`),
			...Array.from({ length: 4 }, (_, i) => `Miller ${i + 1}`)
		].map(position);
		expect(entries).toEqual([...entries].sort((a, b) => a - b));
		expect(pages.length).toBe(paper === 'legal' ? 3 : 4);
		expect(pages.every(page => page.text.length > 0)).toBe(true);
	});
}

test('monthly VAT preserves an inactive prior payment through draft save and recalculates when amended', async ({ page }, info) => {
	await seedWorkspace(page, 'dark', 'loaded', { taxpayerClassification: 'N' }, []);
	await page.goto(`${formsPath}/2550M?new=true`);
	await expect(page.getByRole('heading', { level: 1, name: /monthly value.added tax/i })).toBeVisible();
	const field = (id: string) => page.locator(`[id="frm2550m:${id}"]`);
	const amendment = page.getByRole('radiogroup', { name: /amended/i });
	await field('txtTax13A').fill('10000');
	await amendment.getByRole('radio', { name: 'Yes', exact: true }).check();
	await goToReturnPage(page, 2);
	await field('txtTax23D').fill('200');
	await expect(field('txtTax26')).toContainText(/1,?000\.00/);
	await goToReturnPage(page, 1);
	await amendment.getByRole('radio', { name: 'No', exact: true }).check();
	await goToReturnPage(page, 2);
	await expect(field('txtTax26')).toContainText(/1,?200\.00/);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await openSavedReturn(page);
	await amendment.getByRole('radio', { name: 'Yes', exact: true }).check();
	await goToReturnPage(page, 2);
	await expect(field('txtTax23D')).toHaveValue('200.00');
	await expect(field('txtTax26')).toContainText(/1,?000\.00/);
	for (const width of [1280, 390]) {
		await page.setViewportSize({ width, height: 900 });
		if (width === 390) {
			const sidebar = page.locator('aside.sidebar');
			if (await sidebar.getAttribute('data-mobile-open') === 'true') {
				await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
			}
			await expect.poll(async () => (await sidebar.boundingBox())!.x).toBeLessThan(-245);
		}
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await page.screenshot({ path: info.outputPath(`monthly-vat-${width}.png`) });
	}
});

test('monthly VAT sends the calculated eBIRForms payload through the existing filing action', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {
		taxpayerClassification: 'N',
		lineOfBusiness: 'Consulting'
	}, [{
		id: 'vat-submission', taxpayerId, formCode: '2550M', returnPeriod: '2026-10',
		status: 'Draft', updatedAt: 1794441600000, finalFlag: '0',
		values: {
			'frm2550m:txtYear': '2026', 'frm2550m:RtnYear': '10',
			'frm2550m:OptAmendedYN': 'Y', 'frm2550m:OptSpecialTax': 'N', 'frm2550m:txtTax13A': '10000', 'frm2550m:txtTax23D': '200',
			'taxmate:vat:legacy:6:count': '1', txtNameAgent0: 'Example Agency', txtPeriodCovered0: '2026-10-10',
			txtIncomePayment0: '1000', txtTotalWithheld0: '100', txtAppliedCurr0: '100'
		}
	}]);
	await page.goto(formsPath);
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: unknown) => {
			if (command !== 'submit_return') return previous(command, args);
			Reflect.set(window, 'businessTaxSent', args);
			return {
				status: 'submitted', finalFlag: '1', submittedAt: 1794441600000,
				savePath: 'draft.xml', sendPath: 'rdo.xml', message: 'Return uploaded. BIR acknowledgment is still required.'
			};
		};
	});
	await page.getByRole('button', { name: /More actions for BIR Form 2550M/ }).click();
	await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'businessTaxSent'))).toMatchObject({
		request: {
			formCode: '2550M',
			mode: 'legacy_sftp',
			history: { amended: true, amountDue: '900.00' },
			filingSnapshot: {
				periodEnd: '2026-10-31', hasCreditableWithholding: true,
				sawtRows: [{ key: expect.any(String), values: {
					registered_name: 'Example Agency', income_payment: '1000.00', actual_amt_wthld: '100.00'
				} }]
			},
			rdoFilename: '00123456300008-2550M-102026.xml',
			rdoXml: expect.stringContaining('<div>frm2550m:txtTax26=900.00frm2550m:txtTax26=</div>')
		}
	});
	await expect(page.getByRole('row', { name: /BIR Form 2550M/ })).toContainText('Submitted');
});

test('monthly VAT updates schedule totals when a row is removed and restored', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 960 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, []);
	await page.goto(`${formsPath}/2550M?new=true`);
	await expect(page.getByRole('heading', { level: 1, name: /monthly value.added tax/i })).toBeVisible({ timeout: 15_000 });
	await goToReturnPage(page, 3);
	const schedule = page.getByRole('heading', { name: /schedule 1.+vatable private sales/i }).locator('../..');
	const row = schedule.getByRole('group', { name: 'Row 1' });
	const add = schedule.getByRole('button', { name: 'Add item', exact: true });
	const drawer = page.getByRole('dialog', { name: /Schedule 1.+VATable private sales/i });
	const heading = schedule.getByRole('heading', { name: /schedule 1.+vatable private sales/i });
	await expect(heading).toContainText('(0/12)');
	await add.click();
	await drawer.getByRole('textbox', { name: /sales or receipts exclusive of vat/i }).fill('1200');
	await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(add).toBeFocused();
	await expect(row).toHaveCount(0);

	await add.click();
	const sales = drawer.getByRole('textbox', { name: /sales or receipts exclusive of vat/i });
	await expect(sales).toHaveValue('');
	await drawer.getByRole('combobox', { name: /alphanumeric tax code/i }).click();
	const service = page.getByRole('option', { name: 'VB010 Business services', exact: true });
	await expect(service).toHaveCount(1);
	await service.click();
	await sales.fill('2500');
	await expect(drawer.getByRole('status', { name: 'Output tax' })).toContainText('300.00');
	await drawer.getByRole('button', { name: 'Add item', exact: true }).click();
	await expect(drawer).not.toBeVisible();
	await expect(add).toBeFocused();
	await expect(row.getByRole('status', { name: 'Output tax' })).toContainText('300.00');
	await expect(heading).toContainText('(1/12)');
	const centers = await row.evaluate(element => Array.from(
		element.querySelectorAll('[role="combobox"], input, output'), control => {
			const bounds = control.getBoundingClientRect();
			return bounds.y + bounds.height / 2;
		}
	));
	expect(centers).toHaveLength(3);
	expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
	await row.getByRole('button', { name: 'Remove row 1' }).click();
	await expect(row).toHaveCount(0);
	await expect(heading).toContainText('(0/12)');
	await schedule.getByRole('button', { name: 'Undo' }).click();
	await expect(row.getByRole('status', { name: 'Output tax' })).toContainText('300.00');
	await expect(heading).toContainText('(1/12)');
	await goToReturnPage(page, 2);
	await expect(page.locator('[id="frm2550m:txtTax26"]')).toContainText('300.00');
});

const stockSubmissionCases: { code: string; suffix: string; total: string; values: Record<string, string> }[] = [
	{
		code: '2552', suffix: '_LSE', total: 'frm2552:txt15',
		values: {
			'frm2552:txtMonth1': '06', 'frm2552:txtDate': '30', 'frm2552:txtForYr': '2025',
			'frm2552:PayPenalties': 'Y', 'frm2552AmendedRtn': 'N', 'frm2552OptSpecialTax': 'N',
			txtDate1: '2025-06-30', txtSeller1: 'Example Seller', txtBuyer1: 'Example Buyer',
			txtIssuingCorp1: 'Example Issuer', txtNumberShares1: '100', txtTaxableBase1: '100000'
		}
	},
	{
		code: '2552v2018', suffix: '', total: 'frm2552:txtPg1P2I13TaxDue',
		values: {
			'frm2552:txtPg1I1Month': '06', 'frm2552:txtPg1I1Day': '30', 'frm2552:txtPg1I1Year': '2025',
			'frm2552:rdoPg1I2Amended': 'N', 'frm2552:rdoPg1I10TaxRelief': 'N', 'frm2552:rdoPg1I11Transaction': 'LSE',
			'frm2552:txtPg2Pt5Sch1Date1': '2025-06-30', 'frm2552:txtPg2Pt5Sch1Seller1': 'Example Seller',
			'frm2552:txtPg2Pt5Sch1Buyer1': 'Example Buyer', 'frm2552:txtPg2Pt5Sch1Corp1': 'Example Issuer',
			'frm2552:txtPg2Pt5Sch1NumShares1': '100', 'frm2552:txtPg2Pt5Sch1TaxBase1': '100000'
		}
	}
];

async function captureStockSubmission(page: Page) {
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = bridge.invoke;
		bridge.invoke = async (command: string, args: unknown) => {
			if (command !== 'submit_return') return invoke(command, args);
			Reflect.set(window, 'stockSubmission', args);
			return {
				status: 'submitted', finalFlag: '1', submittedAt: 1794441600000,
				savePath: 'draft.xml', sendPath: 'rdo.xml', message: 'Return uploaded. BIR acknowledgment is still required.'
			};
		};
	});
}

for (const { code, suffix, total, values } of stockSubmissionCases) {
	test(`${code} submits an eligible stock transaction from Tax Returns`, async ({ page }) => {
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
			id: code, taxpayerId, formCode: code, returnPeriod: '2025-06-30', status: 'Draft',
			finalFlag: '0', updatedAt: 1794441600000, values
		}]);
		await page.goto(formsPath);
		await captureStockSubmission(page);
		await page.getByRole('button', { name: `More actions for BIR Form ${code}, 2025-06-30`, exact: true }).click();
		await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
		await expect.poll(() => page.evaluate(() => Reflect.get(window, 'stockSubmission'))).toMatchObject({
			request: {
				formCode: code, mode: 'legacy_sftp', history: { amountDue: '600.00' },
				rdoFilename: `00123456300008-${code}-06302025${suffix}.xml`,
				rdoXml: expect.stringContaining(`<div>${total}=600.00${total}=</div>`)
			}
		});
		await expect(page.getByRole('row', { name: new RegExp(`BIR Form ${code}`) })).toContainText('Submitted');
	});
}

for (const [revision, market, atc] of [[0, 'LSE', 'PT200'], [0, 'FSE', 'PT203'], [1, 'LSE', 'PT200'], [1, 'FSE', 'PT203']] as const) {
	test(`prints Form 2552 revision ${revision} for manual filing with ${atc}`, async ({ page, context }, info) => {
		const { code, values } = stockSubmissionCases[revision];
		const current: Record<string, string> = revision === 0
			? { 'frm2552:txtMonth1': '07', 'frm2552:txtDate': '01', txtDate1: '2025-07-01' }
			: { 'frm2552:txtPg1I1Month': '07', 'frm2552:txtPg1I1Day': '01', 'frm2552:txtPg2Pt5Sch1Date1': '2025-07-01' };
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
			id: code, taxpayerId, formCode: code, returnPeriod: '2025-07-01', status: 'Draft',
			finalFlag: '0', updatedAt: 1794441600000, values: { ...values, ...current }
		}]);
		if (market === 'FSE') {
			await page.goto(`${formsPath}/${code}?return=${code}`);
			await page.getByRole('combobox', { name: 'Stock exchange', exact: true }).click();
			await page.getByRole('option', { name: /Foreign stock exchange.*PT203/i }).click();
			await page.getByRole('button', { name: 'Save draft', exact: true }).click();
			await expect(page).toHaveURL(new RegExp(`/forms$`));
		} else {
			await page.goto(formsPath);
		}
		await captureStockSubmission(page);
		await capturePdfRequest(page);
		await page.getByRole('button', { name: new RegExp(`^More actions for BIR Form ${code},`) }).click();
		await expect(page.getByRole('menuitem', { name: 'Print for manual filing', exact: true })).toBeVisible({ timeout: 3000 });
		await expect(page.getByRole('menuitem', { name: 'Submit to BIR', exact: true })).toHaveCount(0);
		await page.getByRole('menuitem', { name: 'Print for manual filing', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
		expect(await page.evaluate(() => Reflect.get(window, 'stockSubmission'))).toBeUndefined();
		const request = await page.evaluate(() => Reflect.get(window, 'businessTaxPdf')) as PdfExportRequest;
		const print = await context.newPage();
		try {
			await print.setContent(request.html);
			await expect(print.locator('.withholding-print-draft')).toHaveCount(0, { timeout: 1000 });
			const field = (id: string) => print.locator(`[id="${id}"]`);
			await expect(field(revision === 0 ? 'frm2552:txtATC12A' : 'frm2552:txtPg1P2I13TaxATC')).toHaveValue(atc);
			await expect(field(revision === 0 ? 'frm2552:txtTaxDue12D' : 'frm2552:txtPg1P2I13TaxDue')).toHaveValue('100.00');
			if (revision === 0) {
				await expect(print.locator('[data-stock-lse-rate]')).toHaveText('0.1%');
			} else {
				await expect(field('frm2552:txtPg2Pt5Sch1TaxRate1')).toHaveValue('0.1%');
				await expect(print.locator('.stock-atc-reference')).toContainText('0.1%');
				await expect(print.locator('.stock-atc-reference')).not.toContainText('6/10 of 1%');
			}
			if (market === 'FSE') await expect(print.getByText(/domestic corporation.*foreign stock exchange/i).first()).toBeVisible();
			await print.pdf({ path: info.outputPath(`manual-filing-${atc}.pdf`), preferCSSPageSize: true });
		} finally {
			await print.close();
		}
	});
}

test('2552v2018 prints a saved transaction using the packaged eBIRForms layout', async ({ page, context }, info) => {
	const code = '2552v2018';
	const field = (id: string) => page.locator(`[id="frm2552:${id}"]`);
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'official-stock', taxpayerId, formCode: code, returnPeriod: '2025-07-01',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			'frm2552:txtPg1I1Month': '07',
			'frm2552:txtPg1I1Day': '01',
			'frm2552:txtPg1I1Year': '2025',
			'frm2552:rdoPg1I2Amended': 'N',
			'frm2552:rdoPg1I10TaxRelief': 'N',
			'frm2552:rdoPg1I11Transaction': 'LSE',
			'frm2552:txtPg1Pt3I31OthersC1': 'Wire transfer',
			'frm2552:txtPg1Pt3I31OthersC2': 'Sample bank',
			'frm2552:txtPg1Pt3I31OthersC3': 'ACK-219',
			'frm2552:txtPg1Pt3I31Date': '2025-07-02',
			'frm2552:txtPg1Pt3I31OthersC4': '280',
			'frm2552:txtPg2Pt5Sch1Date1': '2025-07-01',
			'frm2552:txtPg2Pt5Sch1Seller1': 'Example Stock Seller Corporation',
			'frm2552:txtPg2Pt5Sch1Buyer1': 'Example Stock Buyer Corporation',
			'frm2552:txtPg2Pt5Sch1Corp1': 'Example Listed Issuing Corporation',
			'frm2552:txtPg2Pt5Sch1NumShares1': '100',
			'frm2552:txtPg2Pt5Sch1TaxBase1': '100000',
			stockTradeRows1: '6',
			'frm2552:txtPg2Pt5Sch1Date6': '2025-07-02',
			'frm2552:txtPg2Pt5Sch1Seller6': 'Example Additional Seller',
			'frm2552:txtPg2Pt5Sch1Buyer6': 'Example Additional Buyer',
			'frm2552:txtPg2Pt5Sch1Corp6': 'Example Listed Issuing Corporation',
			'frm2552:txtPg2Pt5Sch1NumShares6': '30',
			'frm2552:txtPg2Pt5Sch1TaxBase6': '30000'
		}
	}]);
	await page.goto(`${formsPath}/${code}?return=official-stock`);
	const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace` });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
	await expect(workspace).not.toContainText(/Annex\s+[“"']?A\b/i);
	await expect(field('txtPg1P2I13TaxDue')).toHaveText('130.00');
	await goToReturnPage(page, 2);
	await expect(workspace.getByRole('heading', { name: /^Part IV.*not subject to tax/i })).toBeVisible();
	const schedule = workspace.getByRole('region', { name: /^Part V · Details of taxable transactions · Schedule 1 ·/ });
	await schedule.getByRole('button', { name: /^Edit item 1:/ }).click();
	const drawer = page.getByRole('dialog', { name: /^Part V · Details of taxable transactions · Schedule 1 ·/ });
	await drawer.getByRole('textbox', { name: 'Tax base', exact: true }).fill('250000');
	await drawer.getByRole('button', { name: 'Update', exact: true }).click();
	await expect(field('txtPg2Pt5Sch1TaxDueTot')).toHaveText('280.00');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await openSavedReturn(page, /^Edit BIR Form 2552v2018/);
	await expect(field('txtPg1P2I13TaxDue')).toHaveText('280.00');

	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	const savedPdf = page.getByRole('dialog', { name: 'Open generated PDF?' });
	await expect(savedPdf).toBeVisible({ timeout: 15_000 });
	const request = await page.evaluate(() => Reflect.get(window, 'businessTaxPdf') as PdfExportRequest);
	await savedPdf.getByRole('button', { name: 'Not now' }).click();
	const print = await context.newPage();
	try {
		await print.setContent(request.html);
		await print.emulateMedia({ media: 'print' });
		await expect(print.locator('[id="frm2552:txtPg1Pt1I6Name"]')).toHaveValue(/Example Services Corporation/i);
		const particulars = print.locator('[id="frm2552:txtPg1Pt3I31OthersC1"]');
		await expect(particulars).toHaveValue('Wire transfer');
		const agency = print.locator('[id="frm2552:txtPg1Pt3I31OthersC2"]');
		await expect(agency).toHaveValue('Sample bank');
		const payment = print.locator('[id="frm2552:txtPg1Pt3I31OthersC4"]');
		await expect(payment).toHaveValue('280.00');
		await expectAlignedAmount(payment);
		const paymentBox = (await payment.boundingBox())!;
		for (const input of [particulars, agency]) {
			const box = (await input.boundingBox())!;
			expect(Math.abs((box.y + box.height / 2) - (paymentBox.y + paymentBox.height / 2))).toBeLessThanOrEqual(2);
		}
		const schedule = print.locator('[data-business-tax-print-page="2"]');
		await expectColumnEdges(print.locator('input[id^="frm2552:txtPg1P2I"]:not([id$="ATC"])'));
		await expectAlignedAmount(schedule.locator('[id="frm2552:txtPg2Pt5Sch1TaxBase1"]'));
		await expectAlignedAmount(schedule.locator('[id="frm2552:txtPg2Pt5Sch1TaxDueTot"]'));
		const columnOffsets = await schedule.locator('#Part4to5 table').evaluateAll(tables =>
			tables.flatMap((element, index) => {
				const row = (element as HTMLTableElement).rows[0];
				const header = (tables[index - 1] as HTMLTableElement | undefined)?.rows[0];
				if (!row?.querySelector('input[id*="Sch"][id*="Corp1"]') || !header) return [];
				return Array.from(row.cells, (cell, column) =>
					Math.abs(cell.getBoundingClientRect().left - header.cells[column].getBoundingClientRect().left)
				);
			})
		);
		expect(columnOffsets).toHaveLength(18);
		expect(Math.max(...columnOffsets)).toBeLessThanOrEqual(1);

		await expect(schedule.locator('[id="frm2552:txtPg2Pt5Sch1Seller1"]')).toHaveValue('Example Stock Seller Corporation');
		await expect(schedule.locator('[id="frm2552:txtPg2Pt5Sch1TaxBase1"]')).toHaveValue('250,000.00');
		await expect(schedule.locator('[id="frm2552:txtPg2Pt5Sch1TaxDueTot"]')).toHaveValue('280.00');
		await expect(schedule.getByRole('img', { name: /page 2 barcode/i })).toHaveAttribute('src', /^data:image\/png;base64,/);
		await expect(print.getByRole('heading', { name: /additional transactions/i })).toBeVisible();
		await expect(print.getByRole('row', { name: /Example Additional Seller/ })).toContainText('30,000.00');
		await print.pdf({ path: info.outputPath('2552v2018-filled.pdf'), preferCSSPageSize: true });
		if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') await writeFile(info.outputPath('2552v2018-filled.html'), request.html);
	} finally {
		await print.close();
	}

	for (const width of [1280, 390]) {
		await page.setViewportSize({ width, height: 900 });
		if (width === 390) {
			const sidebar = page.locator('aside.sidebar');
			if (await sidebar.getAttribute('data-mobile-open') === 'true') {
				await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
			}
			await expect.poll(async () => (await sidebar.boundingBox())!.x).toBeLessThan(-245);
		}
		for (const formPage of [1, 2]) {
			await goToReturnPage(page, formPage);
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
			await workspace.screenshot({ animations: 'disabled', path: info.outputPath(`2552-page-${formPage}-${width}.png`) });
		}
	}
});

test('2552 July 1999 prints saved amounts and the packaged transaction schedules', async ({ page, context }, info) => {
	const code = '2552';
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'legacy-stock-source', taxpayerId, formCode: code, returnPeriod: '2017-07-01',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000, values: {
			'frm2552:txtMonth1': '07', 'frm2552:txtDate': '01', 'frm2552:txtForYr': '2017',
			'frm2552:PayPenalties': 'Y',
			stockSummaryRows: '6', txtTranClassPartIII1: 'Example Non-taxable Classification', txtAmountInvolvePartIII1: '10',
			txtTranClassPartIII6: 'Additional Classification', txtAmountInvolvePartIII6: '60',
			stockTradeRows1: '10',
			txtDate1: '2017-07-01', txtSeller1: 'Example Legacy Seller',
			txtBuyer1: 'Example Legacy Buyer', txtIssuingCorp1: 'Example Listed Issuer', txtNumberShares1: '10',
			txtTaxableBase1: '200000',
			txtDate10: '2017-07-01', txtSeller10: 'Example Legacy Continuation Seller',
			txtBuyer10: 'Example Legacy Buyer', txtIssuingCorp10: 'Example Listed Issuer', txtNumberShares10: '3',
			txtTaxableBase10: '30000'
		}
	}]);
	await page.goto(`${formsPath}/${code}?return=legacy-stock-source`);
	const workspace = page.getByRole('region', { name: 'BIR Form 2552 workspace' });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
	await expect(workspace.locator('[id="frm2552:txt19"]')).toHaveText('1,150.00');

	await capturePdfRequest(page);
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible({ timeout: 15_000 });
	const request = await page.evaluate(() => Reflect.get(window, 'businessTaxPdf') as PdfExportRequest);

	const print = await context.newPage();
	try {
		if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') await writeFile(info.outputPath('2552-1999-filled.html'), request.html);
		await print.setContent(request.html);
		await print.emulateMedia({ media: 'print' });
		await expect(print).toHaveTitle('BIR Form 2552');
		await expect(print.getByText('July 1999 (ENCS)', { exact: true })).toBeVisible();
		await expectColumnEdges(print.locator('input[id^="frm2552:txtTaxBase"]'));
		await expectColumnEdges(print.locator('input:is([id^="frm2552:txtTaxDue"], [id="frm2552:txt15"], [id^="frm2552:txt16"], [id="frm2552:txt17"], [id="frm2552:txt18D"], [id="frm2552:txt19"])'));
		await expectAlignedAmount(print.locator('[id="frm2552:txtTaxBase12B"]'));
		await expectAlignedAmount(print.locator('[id="frm2552:txt19"]'));
		await expect(print.locator('[data-business-tax-print-page]')).toHaveCount(2);
		await expect(print.locator('[data-business-tax-print-page="1"]')).toContainText('Example Non-taxable Classification');
		await expect(print.locator('[data-stock-lse-rate]')).toHaveText('0.5%');
		await expect(print.locator('[data-stock-rows="stockTradeRows1"]')).toContainText('Example Legacy Seller');
		await expect(print.locator('[data-stock-rows="stockTradeRows1"] tr').filter({ hasText: 'Example Legacy Continuation Seller' })).toContainText('30,000.00');
		const firstTrade = print.locator('[data-stock-rows="stockTradeRows1"] tr').first();
		for (const value of ['07/01/2017', '200,000.00', '1,000.00']) {
			const cell = firstTrade.getByRole('cell', { name: value, exact: true });
			expect(await cell.evaluate(element => {
				const range = document.createRange();
				range.selectNodeContents(element);
				return range.getClientRects().length;
			})).toBe(1);
		}
		const [total, due] = await Promise.all([
			print.locator('[id="TaxabletxtTotal"]').boundingBox(),
			firstTrade.getByRole('cell', { name: '1,000.00', exact: true }).boundingBox()
		]);
		expect(total && due && Math.abs(total.x + total.width - due.x - due.width)).toBeLessThan(8);
		await expect(print.locator('[data-stock-rows="stockSummaryRows"] tr').filter({ hasText: 'Additional Classification' })).toContainText('60.00');
		await print.pdf({ path: info.outputPath('2552-1999-filled.pdf'), preferCSSPageSize: true });
	} finally {
		await print.close();
	}
});

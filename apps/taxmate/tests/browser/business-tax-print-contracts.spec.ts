import { expect, test } from '@playwright/test';

test('business-tax print helpers keep overflow rows, wrapped amounts and legacy slots', async ({ page }) => {
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	const result = await page.evaluate(async () => {
		const formsPath = '/src/lib/forms/business-tax/index.ts';
		const printPath = '/src/lib/forms/business-tax/printing/';
		const { getBusinessTaxForm } = await import(formsPath) as typeof import('../../src/lib/forms/business-tax');
		const { renderPackagedTaxPaper, fitPackagedImageTextToFrame } = await import(printPath + 'packaged-tax-print.ts') as typeof import('../../src/lib/forms/business-tax/printing/packaged-tax-print');
		const { prepareStockDeclaration } = await import(printPath + 'packaged-stock-print.ts') as typeof import('../../src/lib/forms/business-tax/printing/packaged-stock-print');
		const { fillStructuredExciseSchedules } = await import(printPath + 'packaged-structured-excise-print.ts') as typeof import('../../src/lib/forms/business-tax/printing/packaged-structured-excise-print');
		const { scheduleLayout, scheduleRecords, scheduleRollup } = await import(printPath + 'packaged-schedule-layout.ts') as typeof import('../../src/lib/forms/business-tax/printing/packaged-schedule-layout');
		const { alignPackagedSchedule } = await import(printPath + 'packaged-schedule-grid.ts') as typeof import('../../src/lib/forms/business-tax/printing/packaged-schedule-grid');
		const { appendPackagedSchedule, loadScheduleTemplates } = await import(printPath + 'packaged-schedule-print.ts') as typeof import('../../src/lib/forms/business-tax/printing/packaged-schedule-print');
		const { renderBusinessTaxPaper } = await import(printPath + 'business-tax-print.ts') as typeof import('../../src/lib/forms/business-tax/printing/business-tax-print');
		const { renderReturnWorkpaper } = await import(printPath + 'return-workpaper.ts') as typeof import('../../src/lib/forms/business-tax/printing/return-workpaper');
		const stage = document.createElement('div');
		stage.style.cssText = 'position:absolute;top:0;left:0;visibility:hidden;width:1000px;';
		document.body.append(stage);
		const form = getBusinessTaxForm('1707Av2021')!;
		const p = 'frm1707Av2021:';
		const input = { [p + 'yearEnded']: '2024-12-31', [p + 'gainsRows']: '5' };
		for (let row = 1; row <= 5; row++) Object.assign(input, {
			[p + 'gainsDate' + row]: '2024-08-30',
			[p + 'gainsStock' + row]: 'Example Stock ' + row,
			[p + 'gainsPrice' + row]: '1000',
			[p + 'gainsCost' + row]: '100'
		});
		const values = form.calculate(input);
		const rollup = scheduleRollup(form.code, form.sections, values);
		const annual = document.createElement('div');
		stage.append(annual);
		await renderPackagedTaxPaper(annual, form, values, 900, 1200);

		const nested = document.createElement('div');
		nested.innerHTML = `
			<table data-package-header><thead><tr><th>Row</th><th colspan="3">Amounts</th></tr></thead></table>
			<table data-package-header><thead><tr><th>Row</th><th colspan="3"><table><tbody><tr>
				<td style="width: 40%">Taxable</td><td style="width: 60%" colspan="2">Exempt</td>
			</tr></tbody></table></th></tr></thead></table>
			<table data-rows><tbody><tr data-row><td data-package-column="0">Row</td><td><table><tbody>
				<tr><td data-package-column="1">Taxable</td><td data-package-column="2">Exempt</td><td data-package-column="3">Due</td></tr>
				<tr><td colspan="3">Total</td></tr>
			</tbody></table></td></tr></tbody></table>
		`;
		const grid = nested.querySelector<HTMLTableElement>('[data-rows]')!;
		const prototype = nested.querySelector<HTMLTableRowElement>('[data-row]')!;
		const columns = [
			{ label: 'Row', fields: [], rowNumber: true },
			{ label: 'Taxable amount', fields: [] },
			{ label: 'Exempt amount', fields: [] },
			{ label: 'Amount due', fields: [] }
		];
		const proportional = nested.cloneNode(true) as HTMLElement;
		proportional.querySelector<HTMLTableCellElement>('[data-package-header] table td:nth-child(2)')!.colSpan = 1;
		const proportionalBody = proportional.querySelector<HTMLTableElement>('[data-rows]')!;
		const proportionalRow = proportional.querySelector<HTMLTableRowElement>('[data-row]')!;
		const spacer = proportionalRow.insertCell();
		spacer.colSpan = 2;
		spacer.textContent = 'Spacer';
		for (const row of [proportionalRow, ...proportional.querySelectorAll<HTMLTableRowElement>('[data-package-header] > thead > tr')]) {
			const first = document.createElement('td');
			row.prepend(first);
			row.insertCell();
		}
		alignPackagedSchedule(nested, grid, prototype, columns);
		alignPackagedSchedule(proportional, proportionalBody, proportionalRow, columns, undefined, true);

		const workpaper = document.createElement('div');
		stage.append(workpaper);
		renderReturnWorkpaper(workpaper, form, values, 900, 1200);
		const anchor = { id: 'taxmate:date', label: '1 Transaction date', type: 'date' as const,
			editorDateSegments: { month: 'm', day: 'd', year: 'y' } };
		const printField = { id: 'kind', type: 'text' as const, label: 'Type' };
		const scheduleSection = form.sections.find(section => scheduleLayout(form.code, section.title)?.rollup)!;
		const sourceSchedule = { ...scheduleSection, scheduleRecords: scheduleRecords(scheduleSection, values) };
		const paginatedWorkpaper = document.createElement('div');
		stage.append(paginatedWorkpaper);
		renderReturnWorkpaper(paginatedWorkpaper, { ...form, sections: [sourceSchedule] }, values, 900, 135,
			{ scheduleTemplates: await loadScheduleTemplates(form.code) });
		renderReturnWorkpaper(workpaper, {
			...form,
			sections: [{
				title: 'Detail block', fields: [anchor, printField], printKeepTogetherFrom: printField.id
			}, {
				title: 'Required row block', fields: [],
				rows: [[{ ...printField, id: 'required', required: true }]]
			}]
		}, { m: '02', d: '29', y: '2024', kind: 'Sample type' }, 900, 1200);

		const schedule = document.createElement('template');
		schedule.innerHTML = '<table data-package-table><tbody><tr data-package-row><td data-package-column="0"></td></tr></tbody></table>';
		const extra = { id: 'basis', label: 'Unit of measure or price bracket', type: 'text' as const, computed: true };
		const totals = { id: 'total', label: 'Grand total', type: 'money' as const };
		const renderedSchedule = document.createElement('section');
		stage.append(renderedSchedule);
		const scheduleValues = { kind: 'Sample row', basis: 'Market value', total: '100.00' };
		appendPackagedSchedule(renderedSchedule, () => renderedSchedule, { title: 'Sample schedule', fields: [] },
			{ source: '#sample', columns: [{ label: 'Type', fields: ['Type'] }] },
			[schedule.content], [{ number: 1, fields: [printField, extra] }], [totals], scheduleValues, 1000, field => {
				const value = document.createElement('span');
				value.textContent = scheduleValues[field.id as keyof typeof scheduleValues] ?? '';
				return value;
			});

		const legacy = getBusinessTaxForm('2552')!;
		const legacySurface = document.createElement('div');
		stage.append(legacySurface);
		await renderBusinessTaxPaper(legacySurface, {
			...legacy,
			sections: [{
				title: 'Stock rows',
				fields: [{ id: 'taxmate:vat-payment:test', type: 'text', label: 'Additional payment' }],
				repeat: { countKey: 'stockTradeRows1', initial: 1, printRows: 1, row: () => [printField] }
			}]
		}, { kind: 'Sample stock type', 'taxmate:vat-payment:test': 'Archived payment note' });

		const stock = document.createElement('div');
		stock.innerHTML = '<input id="frm1707:txtPg1Pt4Indiv"><table><tbody><tr><td><input id="frm1707:txtPg1I3Corp"></td><td><span>Type</span></td></tr></tbody></table>';
		prepareStockDeclaration(stock, '1707v2021', { 'frm1707v2021:atc': 'II030' });

		const fit = document.createElement('div');
		fit.style.width = '35px';
		const text = document.createElement('span');
		text.className = 'packaged-image-fitted-text';
		text.style.whiteSpace = 'nowrap';
		text.textContent = '123,456,789.00';
		fit.append(text);
		stage.append(fit);
		fitPackagedImageTextToFrame(stage);

		const excise = getBusinessTaxForm('2200Av2020')!;
		const e = 'frm2200Av2020:';
		const amount = document.createElement('template');
		amount.innerHTML = '<table><tbody><tr><td>Tax due</td><td><input></td></tr></tbody></table>';
		const total = amount.content.querySelector('input')!;
		const due = e + 'txtSched1_TotalDue';
		const exciseValues = {
			[e + 'returnDate']: '2024-04-10',
			[e + 'paymentManner']: 'actual',
			[e + 'schedule1-2:count']: '1',
			[e + 'schedule1-2:1:atc']: 'other',
			[e + 'schedule1-2:1:due']: '35',
			[e + 'schedule1-2:total']: '35'
		};
		const continuation = fillStructuredExciseSchedules(excise, exciseValues,
			new Map([[due.toLowerCase(), [total]]]), new Set(), (_field, target, value) => {
				if (target === due) total.value = value ?? '';
			});
		const output = {
			rollup: rollup.sourceValues[p + 'gainsPrice4'],
			overflow: annual.textContent?.includes('Example Stock 5'),
			nestedGrid: nested.querySelector('.packaged-schedule-nested colgroup') !== null,
			proportionalGrid: proportional.querySelector('.packaged-schedule-nested colgroup') !== null,
			workpaperRow: workpaper.textContent?.includes('Example Stock 5'),
			workpaperDate: workpaper.textContent?.includes('02/29/2024'),
			workpaperContinued: paginatedWorkpaper.children.length > 1 && paginatedWorkpaper.textContent?.includes('(continued)'),
			scheduleFooter: renderedSchedule.textContent?.includes('Grand total100.00'),
			legacyKind: legacySurface.textContent?.includes('Sample stock type'),
			legacyPayment: legacySurface.textContent?.includes('Archived payment note'),
			designation: stock.querySelector('[id="frm1707v2021:designation"]') !== null,
			corporateType: stock.querySelector('[id="frm1707v2021:corporationType"]') !== null,
			fitted: text.style.transform.startsWith('scaleX('),
			continuationAmount: continuation[e + 'schedule1-2:total'],
			continuationNote: amount.content.textContent?.includes('Includes 35.00 on the Schedule 1 continuation.')
		};
		stage.remove();
		return output;
	});
	expect(result).toMatchObject({
		rollup: '2000.00',
		overflow: true,
		nestedGrid: true,
		proportionalGrid: true,
		workpaperRow: true,
		workpaperDate: true,
		workpaperContinued: true,
		scheduleFooter: true,
		legacyKind: true,
		legacyPayment: true,
		designation: true,
		corporateType: true,
		fitted: true,
		continuationAmount: '35.00',
		continuationNote: true
	});
});

import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { seedWorkspace, taxpayerId } from './fixtures';

test('Form 1707-A keeps the complete eBIRForms 7.9.6.2 artwork', async ({ page }) => {
	const print = await printDraft(page, '1707A', {
		'frm1707A:yearEnded': '2020-12-31', 'frm1707A:gainsRows': '1',
		'frm1707A:gainsPrice1': '220000', 'frm1707A:gainsCost1': '100000'
	});
	const front = print.locator('[data-packaged-code="1707A"][data-source-page="1"]');
	const image = front.locator('.packaged-image-coordinate-layer > img');
	await expect(image).toHaveCount(1);
	await expect(front.locator('[data-packaged-artwork-slice]')).toHaveCount(0);
	const bundled = await readFile(new URL('../../static/forms/capital-gains/1707a/for-printing-bir-form-1707a-1.png', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === bundled.toString('base64')).toBe(true);
	await expect(front.locator('[id="Print_txtS1C3SellingPriceI1"]')).toHaveText('220,000.00');
});

test('April 2021 Form 1707-A aligns the header and background fields', async ({ page }) => {
	const print = await printDraft(page, '1707Av2021', {
		'frm1707Av2021:yearEnded': '2024-12-31', 'frm1707Av2021:periodKind': 'C',
		'frm1707Av2021:atc': 'IC110', 'frm1707Av2021:paymentNumber1': 'CHK-2021',
		'frm1707Av2021:paymentDate1': '2025-01-10', 'frm1707Av2021:paymentAmount1': '2000'
	});
	const front = print.locator('[data-packaged-code="1707Av2021"][data-source-page="1"]');
	const alignment = await front.evaluate(element => {
		const paper = element.querySelector('#formPaper')!.getBoundingClientRect();
		const header = element.querySelector('img[width="220"]')!.closest('table')!.getBoundingClientRect();
		const fields = ['txtI8RegisteredName', 'txtI10ZipCode', 'txtI11Email'].map(id =>
			element.querySelector(`[id="frm1707Av2021:${id}"]`)!.getBoundingClientRect().right
		);
		return { headerInset: paper.right - header.right, fieldSpread: Math.max(...fields) - Math.min(...fields),
			fieldInset: paper.right - Math.min(...fields) };
	});
	expect(alignment.headerInset).toBeLessThan(4);
	expect(alignment.fieldSpread).toBeLessThan(2);
	expect(alignment.fieldInset).toBeLessThan(5);
	const artwork = front.getByRole('img', { name: 'Part III - Details of Payment, items 22–25' });
	const bundledArtwork = await readFile(new URL('../../static/forms/business-tax/2550m/2550M_new.jpg', import.meta.url));
	expect((await artwork.getAttribute('src'))?.split(',')[1] === bundledArtwork.toString('base64')).toBe(true);
	await expect(artwork.locator('..').locator('[data-packaged-field="frm1707Av2021:paymentNumber1"]')).toHaveText('CHK-2021');
	const validationInset = await front.getByText(/Machine Validation\/Revenue Official Receipt/).evaluate(element =>
		element.closest('#formPaper')!.getBoundingClientRect().right - element.closest('table')!.getBoundingClientRect().right
	);
	expect(validationInset).toBeLessThan(5);
	const amountBoxes = await front.locator('.annual-stock-computation :is(input.txtAmount, [id$="ApplicableTaxRate"])')
		.evaluateAll(inputs => inputs.map(input => {
			const { right, width } = input.getBoundingClientRect();
			return { right, width };
		}));
	expect(amountBoxes).toHaveLength(14);
	for (const box of amountBoxes) {
		expect(Math.abs(box.right - amountBoxes[0].right)).toBeLessThan(1);
	}
	expect(amountBoxes[3].width).toBeLessThan(amountBoxes[0].width / 2);
});

for (const paperSize of ['letter', 'legal']) {
	for (const populated of [false, true]) {
		test(`April 2021 Form 1707-A aligns both original frames on ${paperSize} with a ${populated ? 'populated' : 'default'} schedule`, async ({ page }) => {
			await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
			const print = await printDraft(page, '1707Av2021', populated ? {
				'frm1707Av2021:yearEnded': '2024-12-31', 'frm1707Av2021:gainsRows': '1',
				'frm1707Av2021:gainsDate1': '2024-08-30', 'frm1707Av2021:gainsStock1': 'Example Corporation',
				'frm1707Av2021:gainsPrice1': '220000', 'frm1707Av2021:gainsCost1': '100000'
			} : {});
			const insets = await print.locator('[data-packaged-code="1707Av2021"][data-package-page="form"] #formPaper').evaluateAll(papers =>
				papers.map(paper => {
					const bounds = paper.getBoundingClientRect();
					const frame = paper.closest('.withholding-print-page')!.getBoundingClientRect();
					return { left: bounds.left - frame.left, right: frame.right - bounds.right };
				})
			);
			expect(insets).toHaveLength(2);
			expect(Math.abs(insets[1].left - insets[0].left)).toBeLessThan(1);
			expect(Math.abs(insets[1].right - insets[0].right)).toBeLessThan(1);
		});
	}
}

test('April 2021 Form 1707-A aligns its three schedule columns and totals', async ({ page }) => {
	const print = await printDraft(page, '1707Av2021', {
		'frm1707Av2021:yearEnded': '2024-12-31',
		'frm1707Av2021:gainsRows': '1', 'frm1707Av2021:gainsDate1': '2024-08-30',
		'frm1707Av2021:gainsStock1': 'Example Corporate Holdings and Investment Services',
		'frm1707Av2021:gainsPrice1': '220000', 'frm1707Av2021:gainsCost1': '100000',
		'frm1707Av2021:lossesRows': '1', 'frm1707Av2021:lossesDate1': '2024-09-10',
		'frm1707Av2021:lossesStock1': 'Example Trading Corporation',
		'frm1707Av2021:lossesPrice1': '55000', 'frm1707Av2021:lossesCost1': '75000'
	});
	const schedule = print.locator('[data-packaged-code="1707Av2021"][data-source-page="2"]');
	const stockName = schedule.getByText('Example Corporate Holdings and Investment Services');
	await expect(stockName).toBeVisible();
	await expect(stockName).toHaveCSS('white-space', 'nowrap');
	await expect(stockName).toHaveCSS('overflow-x', 'hidden');
	expect(await stockName.evaluate(field => field.scrollWidth > field.clientWidth)).toBe(true);
	const columns = await schedule.evaluate(element => [
		['S1C1DateOfTransactionI1', 'S1C2NameOfCorporateStockI1', 'S1C3SellingPriceI1'],
		['S1C4CostI1', 'S1C5CapitalGainsI1', 'S1C6TaxPaidI1'],
		['S2C3SellingPriceI1', 'S2C4CostI1', 'S2C5CapitalLossI1'],
		['S2C3SellingPriceI4', 'S1I20TotalCapitalGains', 'S2I21TotalCapitalLoss'],
		['S1C4CostI4', 'S1C5CapitalGainsI4', 'S1I20TotalTaxPaid']
	].map(row => row.map(id => {
		const { left, right } = element.querySelector(`[id="frm1707Av2021:txt${id}"]`)!.getBoundingClientRect();
		return { left, right };
	})));
	const firstWidth = columns[0][0].right - columns[0][0].left;
	for (const row of columns) {
		for (const [index, field] of row.entries()) {
			expect(Math.abs(field.right - field.left - firstWidth)).toBeLessThan(1);
			expect(Math.abs(field.left - columns[0][index].left)).toBeLessThan(1);
			expect(Math.abs(field.right - columns[0][index].right)).toBeLessThan(1);
		}
	}
	const lossNames = await schedule.locator('[id*="txtS2C2NameOfCorporateStockI"]').evaluateAll(fields =>
		fields.map(field => field.getBoundingClientRect().left)
	);
	expect(lossNames).toHaveLength(4);
	for (const left of lossNames) {
		expect(Math.abs(left - columns[0][1].left)).toBeLessThan(1);
	}
	const rateColumn = await schedule.getByText('Tax Rate', { exact: true }).evaluate(heading =>
		[heading, ...['taxClassIndiv', 'taxClassCorpDomestic', 'taxClassCorpForeign']
			.map(id => heading.ownerDocument.getElementById(id)!)].map(label => {
			const cell = label.closest('td, th')!;
			const { left, right } = cell.getBoundingClientRect();
			return { left, right };
		})
	);
	for (const rate of rateColumn.slice(1)) {
		expect(Math.abs(rate.left - rateColumn[0].left)).toBeLessThan(1);
		expect(Math.abs(rate.right - rateColumn[0].right)).toBeLessThan(1);
	}
	const rateTable = await schedule.getByText('Tax Rate', { exact: true }).evaluate(heading => {
		const table = heading.closest('table')!;
		const frame = table.parentElement!.getBoundingClientRect();
		const { left, right } = table.getBoundingClientRect();
		return { leftInset: left - frame.left, rightInset: frame.right - right };
	});
	expect(Math.abs(rateTable.leftInset - rateTable.rightInset)).toBeLessThan(1);
});

test('July 1999 Form 1800 prints the payment grid and aligns computation fields', async ({ page }) => {
	const print = await printDraft(page, '1800', {
		'frm1800:txtDateMonth': '07', 'frm1800:txtDateDay': '20', 'frm1800:txtDateYear': '2017',
		'frm1800:txtDonee1Name': 'Sample Recipient', 'frm1800:txtRelationshipDonee1': 'Child',
		'frm1800:scheduleA:1:particulars': 'Sample shares', 'frm1800:scheduleA:1:relative': '300000',
		'frm1800:scheduleB:1:location': 'Sample Orchard Road', 'frm1800:scheduleB:1:relative': '400000'
	});
	const front = print.locator('[data-packaged-code="1800"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part III - Details of Payment, items 32–35' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/transfer-tax/1800/jurat-1800-new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const positions = await front.evaluate(element => [
		['18A', '19A', '20A', '21B', '21E', '21H', '21K', '22A', '23A', '24A', '25A'],
		['18B', '19B', '20B', '21C', '21F', '21I', '21L', '22B', '23B', '24B', '25B', 'TotalPenalties'],
		['25C', '26A', '26B', '26C', '26D', '27', '29']
	].map(column => column.map(id => {
		const { left, right } = element.querySelector(`[id="frm1800:txt${id}"]`)!.getBoundingClientRect();
		return { left, right };
	})));
	for (const column of positions) {
		for (const field of column.slice(1)) {
			expect(Math.abs(field.left - column[0].left)).toBeLessThan(1);
			expect(Math.abs(field.right - column[0].right)).toBeLessThan(1);
		}
	}
	const frame = await front.locator('#formPaper').boundingBox();
	for (const id of ['tblSchedA', 'tblSchedB']) {
		const table = await print.locator(`[data-packaged-code="1800"] #${id}`).boundingBox();
		expect(table!.x).toBeCloseTo(frame!.x, 0);
		expect(table!.x + table!.width).toBeCloseTo(frame!.x + frame!.width, 0);
	}
	for (const [tableId, title, entry] of [
		['tblSchedA', 'Schedule A Description of Donated Personal Property', 'Sample shares'],
		['tblSchedB', 'Schedule B Description of Donated Real Property', 'Sample Orchard Road']
	]) {
		const attachment = print.locator('[data-workpaper-code="1800"]')
			.filter({ has: print.locator(`[data-packaged-schedule-source="#${tableId}"]`) });
		await expect(attachment.locator('header')).toBeHidden();
		await expect(attachment.getByRole('heading', { name: title })).toBeVisible();
		await expect(attachment.locator('[data-packaged-schedule-record]')).toContainText(entry);
		const attachmentFrame = await attachment.boundingBox();
		expect(attachmentFrame!.x).toBeCloseTo(frame!.x, 0);
		expect(attachmentFrame!.x + attachmentFrame!.width).toBeCloseTo(frame!.x + frame!.width, 0);
	}
});

test('January 2018 Form 1800 prints its full-width header, frame, and populated payment artwork', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: 'letter' })));
	const print = await printDraft(page, '1800v2018', {
		'frm1800v2018:txtMonth': '08', 'frm1800v2018:txtDate': '30', 'frm1800v2018:txtYear': '2020',
		'frm1800v2018:txtAgency21': 'Sample Bank', 'frm1800v2018:txtNumber21': 'CHK-1800',
		'frm1800v2018:txtDate21': '2020-08-30', 'frm1800v2018:txtAmount21': '2000',
		'frm1800v2018:txtParticular36': 'Other payment note',
		'frm1800v2018:txtDeductionTitle28': 'Sample deduction', 'frm1800v2018:txtDeductionAmount28': '1500'
	});
	const front = print.locator('[data-packaged-code="1800v2018"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part III - Details of Payment, items 20–23' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/business-tax/2550m/2550M_new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="frm1800v2018:txtNumber21"]')).toHaveText('CHK-1800');
	await expect(artwork.locator('[data-packaged-field="frm1800v2018:txtAmount21"]')).toHaveText('2,000.00');
	await expect(print.getByText('Other payment note', { exact: true })).toBeVisible();
	const metrics = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const barcode = section.querySelector('img[src][alt="1800 01/18ENCS P1"]')!;
		const headingBox = barcode.closest('table')!.getBoundingClientRect();
		const frameBox = frame.getBoundingClientRect();
		return {
			leftInset: headingBox.left - frameBox.left, rightInset: frameBox.right - headingBox.right,
			border: getComputedStyle(frame, '::after').borderTopStyle
		};
	});
	expect(metrics.border).toBe('solid');
	expect(metrics.leftInset).toBeGreaterThanOrEqual(0);
	expect(metrics.rightInset).toBeGreaterThanOrEqual(0);
	expect(Math.abs(metrics.leftInset - metrics.rightInset)).toBeLessThan(2);
	const computation = await front.evaluate(section => {
		const rate = section.querySelector('#appDonorsTaxRate')!;
		const table = rate.closest('table')!;
		return {
			rightInset: section.querySelector('#formPaper')!.getBoundingClientRect().right - table.getBoundingClientRect().right,
			rightEdges: [...table.querySelectorAll('input, #appDonorsTaxRate')].map(field => field.getBoundingClientRect().right),
			rate: rate.textContent?.trim()
		};
	});
	expect(computation.rate).toBe('6%');
	expect(computation.rightEdges).toHaveLength(13);
	expect(Math.max(...computation.rightEdges) - Math.min(...computation.rightEdges)).toBeLessThan(1);
	expect(computation.rightInset).toBeLessThan(5);
	const secondPage = print.locator('[data-packaged-code="1800v2018"][data-source-page="2"]');
	const firstFrame = (await front.locator('#formPaper').boundingBox())!;
	const secondFrame = (await secondPage.locator('#formPaper').boundingBox())!;
	expect(secondFrame.x).toBeCloseTo(firstFrame.x, 0);
	expect(secondFrame.width).toBeCloseTo(firstFrame.width, 0);
	const headerAlignment = await secondPage.evaluate(section => {
		const image = section.querySelector('img[width="220"]')!;
		const cell = image.closest('td')!.getBoundingClientRect();
		const box = image.getBoundingClientRect();
		const heading = image.closest('table')!.getBoundingClientRect();
		const identity = section.querySelector('[id="frm1800v2018:txtPg2TIN1"]')!.closest('table')!.getBoundingClientRect();
		return {
			barcodeOffset: Math.abs((box.left + box.right - cell.left - cell.right) / 2),
			leftOffset: Math.abs(heading.left - identity.left), rightOffset: Math.abs(heading.right - identity.right)
		};
	});
	expect(headerAlignment.barcodeOffset).toBeLessThan(1);
	expect(headerAlignment.leftOffset).toBeLessThan(1);
	expect(headerAlignment.rightOffset).toBeLessThan(1);
	const description = secondPage.locator('[id="frm1800v2018:txtDeductionTitle28"]');
	const amount = secondPage.locator('[id="frm1800v2018:txtDeductionAmount28"]');
	const exemption = secondPage.locator('#lessExemptGift');
	await expect(description).toHaveValue('Sample deduction');
	await expect(description).toHaveCSS('text-align', /^(left|start)$/);
	await expect(amount).toHaveValue('1,500.00');
	await expect(exemption).toHaveCSS('font-size', '12px');
	for (const locator of [amount, exemption]) {
		await expect(locator).toHaveCSS('font-family', /^Arial/);
		await expect(locator).toHaveCSS('text-align', 'right');
	}
	const descriptionBox = (await description.boundingBox())!;
	const amountBox = (await amount.boundingBox())!;
	const exemptionBox = (await exemption.boundingBox())!;
	expect(Math.abs(descriptionBox.y - amountBox.y)).toBeLessThan(1);
	expect(amountBox.x - descriptionBox.x - descriptionBox.width).toBeGreaterThan(1);
	expect(Math.abs(exemptionBox.x + exemptionBox.width - amountBox.x - amountBox.width)).toBeLessThan(1);
	const scheduleAlignment = await secondPage.evaluate(section => {
		const edges = (suffix: string) => {
			const { left, right } = section.querySelector(`[id="frm1800v2018:${suffix}"]`)!.getBoundingClientRect();
			return { left, right };
		};
		const insets = [...section.querySelectorAll('tbody:is(#tblSchedA, #tblSchedB1, #tblSchedB2) input[type="text"]')]
			.map(input => {
				const box = input.getBoundingClientRect();
				const cell = input.closest('td')!.getBoundingClientRect();
				return [box.left - cell.left, cell.right - box.right];
			});
		return {
			insets,
			totals: [
				[edges('schedA:txtFairMarketValue0'), edges('schedA:txtTotalPayment1')],
				[edges('schedB2:txtFairMarketValue0'), edges('schedB2:txtTotal')]
			]
		};
	});
	for (const [field, total] of scheduleAlignment.totals) {
		expect(Math.abs(field.left - total.left)).toBeLessThan(1);
		expect(Math.abs(field.right - total.right)).toBeLessThan(1);
	}
	expect(scheduleAlignment.insets).toHaveLength(55);
	for (const [left, right] of scheduleAlignment.insets) {
		expect(left).toBeGreaterThan(0);
		expect(right).toBeGreaterThan(0);
		expect(Math.abs(left - right)).toBeLessThan(1);
		expect(left).toBeLessThan(5);
	}
});

for (const paperSize of ['letter', 'legal']) {
	test(`January 2018 Form 1800 centers the Schedule B checkboxes on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
		const print = await printDraft(page, '1800v2018', {
			'frm1800v2018:scheduleB:1:location': 'Sample Orchard Road'
		});
		const checkboxes = print.locator(':is(#tblSchedB1, #tblSchedB2) input[type="checkbox"]');
		await expect(checkboxes).toHaveCount(10);
		for (const [left, right] of await checkboxes.evaluateAll(inputs => inputs.map(input => {
			const box = input.getBoundingClientRect();
			const cell = input.closest('td')!.getBoundingClientRect();
			return [box.left - cell.left, cell.right - box.right];
		}))) {
			expect(left).toBeGreaterThan(1);
			expect(right).toBeGreaterThan(1);
			expect(Math.abs(left - right)).toBeLessThan(1);
		}
	});
}

test('July 2003 Form 1801 frames the original payment artwork on page 1', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: 'letter' })));
	const print = await printDraft(page, '1801', {
		'frm1801:txtDateMonth': '07', 'frm1801:txtDateDay': '20', 'frm1801:txtDateYear': '2017',
		'frm1801:schedule1:1:location': 'Sample estate property', 'frm1801:schedule1:1:exclusive': '2000000'
	});
	const front = print.locator('[data-packaged-code="1801"][data-source-page="1"]');
	const artwork = front.getByRole('img', { name: 'Part III - Details of Payment, items 38–41' });
	await expect(artwork).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/transfer-tax/1801/jurat-1801-new.jpg', import.meta.url));
	expect((await artwork.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const frame = front.locator('#formPaper');
	expect(await frame.evaluate(element => getComputedStyle(element, '::after').borderTopStyle)).toBe('solid');
	const outer = (await frame.boundingBox())!;
	const image = (await artwork.boundingBox())!;
	const receipt = (await front.getByText(/Machine Validation\/Revenue Official Receipt/).boundingBox())!;
	expect(image.x).toBeGreaterThanOrEqual(outer.x);
	expect(image.x + image.width).toBeLessThan(outer.x + outer.width + 1);
	expect(image.y + image.height).toBeLessThanOrEqual(receipt.y + 1);
	const schedule = (await print.locator('[data-packaged-code="1801"][data-source-page="2"] #formPaper').boundingBox())!;
	expect(schedule.x).toBeCloseTo(outer.x, 0);
	expect(schedule.width).toBeCloseTo(outer.width, 0);
	const attachment = print.locator('[data-workpaper-code="1801"]')
		.filter({ has: print.locator('[data-packaged-schedule-source="#tblSched1"]') });
	await expect(attachment.locator('header')).toBeHidden();
	await expect(attachment.getByRole('heading', { name: /Details of Property Schedule 1 - Real Properties/i })).toBeVisible();
	const property = attachment.locator('[data-packaged-schedule-record]');
	await expect(property).toContainText('Sample estate property');
	const gutter = (await property.locator('td').first().boundingBox())!;
	const propertyRow = (await property.boundingBox())!;
	expect(gutter.width / propertyRow.width).toBeLessThan(0.03);
	const locationLineCount = await property.getByText('Sample estate property').evaluate(element => {
		const text = document.createRange();
		text.selectNodeContents(element);
		return text.getClientRects().length;
	});
	expect(locationLineCount).toBe(1);
	const attachmentFrame = (await attachment.boundingBox())!;
	expect(attachmentFrame.x).toBeCloseTo(outer.x, 0);
	expect(attachmentFrame.width).toBeCloseTo(outer.width, 0);
});

test('January 2018 Form 1801 aligns its page one header with the form frame', async ({ page }) => {
	const print = await printDraft(page, '1801v2018', {
		'frm1801v2018:txtDateMonth': '07', 'frm1801v2018:txtDateDay': '20', 'frm1801v2018:txtDateYear': '2019'
	});
	const front = print.locator('[data-packaged-code="1801v2018"][data-source-page="1"]');
	await expect(front.locator('img').nth(2)).toBeVisible();
	const header = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const [, logoImage, barcode] = section.querySelectorAll('img');
		const heading = barcode.closest('table')!.getBoundingClientRect();
		const logo = logoImage.getBoundingClientRect();
		return {
			leftInset: heading.left - bounds.left,
			rightInset: bounds.right - heading.right,
			logoOffset: (logo.left + logo.right - bounds.left - bounds.right) / 2,
			frameStyle: getComputedStyle(frame, '::after').borderTopStyle
		};
	});
	expect(header.leftInset).toBeGreaterThanOrEqual(0);
	expect(header.rightInset).toBeGreaterThanOrEqual(0);
	expect(Math.abs(header.leftInset - header.rightInset)).toBeLessThan(2);
	expect(Math.abs(header.logoOffset)).toBeLessThan(2);
	expect(header.frameStyle).toBe('solid');
	await expect(front.getByText('Estate Tax Return', { exact: true })).toBeVisible();
	await expect(front.getByText(/one held by the Taxpayer/)).toBeVisible();
	await expect(front.getByRole('img', { name: 'Part III - Details of Payment, items 25–28' })).toBeVisible();
});

test('January 2018 Form 1801 prints populated payments in the shared Part III artwork', async ({ page }) => {
	const print = await printDraft(page, '1801v2018', {
		'frm1801v2018:checkBank': 'Sample Bank', 'frm1801v2018:checkNum': 'EST-26',
		'frm1801v2018:checkDate': '2024-07-20', 'frm1801v2018:checkAmt': '60000',
		'frm1801v2018:taxNum': 'TDM-27', 'frm1801v2018:othersDetails': 'Other estate payment'
	});
	const front = print.locator('[data-packaged-code="1801v2018"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part III - Details of Payment, items 25–28' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/business-tax/2550m/2550M_new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="frm1801v2018:checkBank"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="frm1801v2018:checkNum"]')).toHaveText('EST-26');
	await expect(artwork.locator('[data-packaged-field="frm1801v2018:checkDate"]')).toHaveText(['07', '20', '2024']);
	await expect(artwork.locator('[data-packaged-field="frm1801v2018:checkAmt"]')).toHaveText('60,000.00');
	await expect(artwork.locator('[data-packaged-field="frm1801v2018:taxNum"]')).toHaveText('TDM-27');
	await expect(front.getByText('Machine Validation', { exact: true })).toBeVisible();
	await expect(front.getByText(/Stamp of Authorized Agent Bank and Date of Receipt/)).toHaveCount(0);
	await expect(print.getByText('Other estate payment', { exact: true })).toBeVisible();
	const frame = (await front.locator('#formPaper').boundingBox())!;
	const picture = (await image.boundingBox())!;
	expect(picture.x).toBeGreaterThanOrEqual(frame.x);
	expect(picture.x + picture.width).toBeLessThanOrEqual(frame.x + frame.width);
	expect(frame.width - picture.width).toBeLessThan(10);
});

test('January 2018 Form 1801 aligns the Part II amounts and rate at the right edge', async ({ page }) => {
	const print = await printDraft(page, '1801v2018', {
		'frm1801v2018:categoryNonResident': 'N',
		'frm1801v2018:schedule1:1:location': 'Sample estate property',
		'frm1801v2018:schedule1:1:exclusive': '6000000',
		'frm1801v2018:txtPen_Surcharge': '125'
	});
	const front = print.locator('[data-packaged-code="1801v2018"][data-source-page="1"]');
	const rate = front.locator('[id="frm1801v2018:txtTaxRate"]');
	await expect(rate).toHaveValue('6.0%');
	await expect(front.locator('[id="frm1801v2018:txtTotPayable"]')).toHaveValue('60,125.00');
	const alignment = await rate.evaluate(input => {
		const table = input.closest('table')!;
		const frame = input.closest('#formPaper')!.getBoundingClientRect();
		const fields = [...table.querySelectorAll('input[type="text"]')]
			.filter(field => field.id !== 'frm1801v2018:txtInstallmentYear');
		return fields.map(field => ({
			inset: frame.right - field.getBoundingClientRect().right,
			textAlign: getComputedStyle(field).textAlign
		}));
	});
	expect(alignment).toHaveLength(14);
	expect(alignment.every(field => field.inset >= 0 && field.inset < 10)).toBe(true);
	expect(new Set(alignment.map(field => field.textAlign))).toEqual(new Set(['right']));
});

for (const paperSize of ['legal', 'letter']) {
	test(`January 2018 Form 1801 aligns the page two frame and header on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => {
			localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size }));
		}, paperSize);
		const print = await printDraft(page, '1801v2018', {
			'frm1801v2018:categoryNonResident': 'N',
			'frm1801v2018:schedule1:1:location': 'Sample estate property',
			'frm1801v2018:schedule1:1:exclusive': '6000000',
			'frm1801v2018:checkBank': 'Sample Bank', 'frm1801v2018:checkNum': 'EST-26',
			'frm1801v2018:checkDate': '2024-07-20', 'frm1801v2018:checkAmt': '60000'
		});
		const first = (await print.locator('[data-packaged-code="1801v2018"][data-source-page="1"] #formPaper').boundingBox())!;
		const second = print.locator('[data-packaged-code="1801v2018"][data-source-page="2"]');
		const frame = second.locator('#formPaper');
		const bounds = (await frame.boundingBox())!;
		expect(bounds.x).toBeCloseTo(first.x, 0);
		expect(bounds.width).toBeCloseTo(first.width, 0);
		expect(await frame.evaluate(element => getComputedStyle(element, '::after').borderRightStyle)).toBe('solid');
		const header = await second.evaluate(section => {
			const image = section.querySelector('img')!;
			const barcode = image.getBoundingClientRect();
			const cell = image.closest('td')!.getBoundingClientRect();
			const heading = image.closest('table')!.getBoundingClientRect();
			const identity = section.querySelector('[id="frm1801v2018:tinA_2"]')!.closest('table')!.getBoundingClientRect();
			return {
				leftInset: Math.abs(heading.left - identity.left),
				rightInset: Math.abs(heading.right - identity.right),
				barcodeOffset: Math.abs((barcode.left + barcode.right - cell.left - cell.right) / 2)
			};
		});
		expect(header.leftInset).toBeLessThan(1);
		expect(header.rightInset).toBeLessThan(1);
		expect(header.barcodeOffset).toBeLessThan(1);
		await expect(second.getByRole('img', { name: '1801 01/18ENCS P2' })).toBeVisible();
		await expect(second.locator('[id="frm1801v2018:txtNetTaxEst_C"]')).toHaveValue('1,000,000.00');
		const amounts = await second.locator('table.rightInput input[type="text"]:not(.defaultTb), table[id^="tbl_"] input[type="text"]:not(.defaultTb)').evaluateAll(fields =>
			fields.map(field => {
				const box = field.getBoundingClientRect();
				const cell = field.closest('td')!.getBoundingClientRect();
				return {
					leftInset: box.left - cell.left, rightInset: cell.right - box.right,
					textAlign: getComputedStyle(field).textAlign
				};
			})
		);
		expect(amounts.length).toBeGreaterThan(50);
		expect(amounts.every(amount => amount.leftInset >= 0 && amount.rightInset >= 0 &&
			Math.abs(amount.leftInset - amount.rightInset) < 1 && amount.rightInset < 4 &&
			amount.textAlign === 'right')).toBe(true);

		const attachment = print.locator('[data-workpaper-code="1801v2018"]').filter({
			has: print.locator('[data-packaged-schedule-source="#tbl_RealProp"]')
		});
		const attachmentFrame = (await attachment.boundingBox())!;
		expect(attachmentFrame.x).toBeCloseTo(first.x, 0);
		expect(attachmentFrame.width).toBeCloseTo(first.width, 0);
		await expect(attachment.locator('header')).toBeHidden();
		const attachmentBands = attachment.locator('.packaged-schedule-table');
		await expect(attachmentBands).toHaveCount(2);
		for (const [band, source] of ['tbl_RealProp', 'tbl_RealProp_2'].entries()) {
			const original = second.locator(`[id="${source}"]`);
			const copy = attachmentBands.nth(band);
			await expect(copy.getByText('Schedule 1 - Details of Property (REAL PROPERTIES)', { exact: true })).toBeVisible();
			const tracks = (table: Element) => Array.from(table.querySelectorAll('col'), col => col.getBoundingClientRect().width);
			const originalWidths = await original.evaluate(tracks);
			const copiedWidths = await copy.evaluate(tracks);
			expect(copiedWidths).toHaveLength(originalWidths.length);
			for (const [column, originalWidth] of originalWidths.entries()) {
				expect(Math.abs(copiedWidths[column] - originalWidth)).toBeLessThan(1);
			}
		}
		await expect(attachment.getByText('Sample estate property', { exact: true })).toBeVisible();
		await expect(attachment.locator('[data-package-total="2"]')).toHaveText('6,000,000.00');
		await expect(attachment.getByText(/Supplemental payment details/)).toHaveCount(0);
	});
}

async function printDraft(page: Page, code: string, values: Record<string, string>) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'pdf-readability', taxpayerId, formCode: code, status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, returnPeriod: '', values
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=pdf-readability`);
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = bridge.invoke;
		type FinishChannel = (event: { index: number; end: true }) => void;
		const channel: { finish?: FinishChannel } = {};
		bridge.transformCallback = (callback: FinishChannel) => {
			channel.finish = callback;
			return 1;
		};
		bridge.unregisterCallback = (id: number) => {
			if (id === 1) channel.finish = undefined;
		};
		bridge.invoke = async (command: string, args: { request: { html: string } }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-pdf-readability.pdf';
			if (command === 'export_form_pdf') {
				const finish = channel.finish;
				if (!finish) throw new Error('Missing the PDF progress channel.');
				finish({ index: 0, end: true });
				if (channel.finish) throw new Error('The PDF progress channel callback was retained.');
				Reflect.set(window, 'readabilityPrint', args.request.html);
				return { status: 'exported', path: '/tmp/taxmate-pdf-readability.pdf' };
			}
			return invoke(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const print = await page.context().newPage();
	await print.emulateMedia({ media: 'print' });
	await print.setContent(await page.evaluate(() => Reflect.get(window, 'readabilityPrint')));
	await print.evaluate(() => document.fonts.ready);
	return print;
}

test('June 2006 Form 2000 prints full-width sections and original payment details', async ({ page }) => {
	const print = await printDraft(page, '2000', {
		'frm2000:txtMonth1': '06', 'frm2000:txtDate': '30', 'frm2000:txtForYr': '2017',
		'frm2000:optSection': 'A', 'frm2000:txt12A': 'Original issue of shares',
		'frm2000:txt12B': '10000', 'frm2000:txt12C': '1 / 200',
		'frm2000:txtAgency21': 'Sample Bank', 'frm2000:txtNumber21': 'DST-23',
		'frm2000:txtDate21': '2017-06-30', 'frm2000:txtAmount21': '50'
	});
	const front = print.locator('[data-packaged-code="2000"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part IV - Details of Payment, items 22–25' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/documentary-stamp/2000/jurat-2000-new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="frm2000:txtAgency21"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="frm2000:txtNumber21"]')).toHaveText('DST-23');
	await expect(artwork.locator('[data-packaged-field="frm2000:txtDate21"]')).toHaveText(['06', '30', '2017']);
	await expect(artwork.locator('[data-packaged-field="frm2000:txtAmount21"]')).toHaveText(['50', '00']);
	await expect(front.getByText(/Machine Validation/)).toBeVisible();
	await expect(print.getByText(/Supplemental payment details/)).toHaveCount(0);
	const geometry = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const parts = [...section.querySelectorAll('.tblFormTdPart1801')].map(cell => ({
			rightInset: bounds.right - cell.getBoundingClientRect().right,
			separator: getComputedStyle(cell).borderTopStyle
		}));
		const amounts = ['15', '16', '17', '18D', '19'].map(item =>
			section.querySelector(`[id="frm2000:txtTax${item}"]`)!.getBoundingClientRect().right
		);
		return { frame: getComputedStyle(frame, '::after').borderRightStyle, parts, amounts };
	});
	expect(geometry.frame).toBe('solid');
	expect(geometry.parts).toHaveLength(3);
	expect(geometry.parts.every(part => part.rightInset >= 0 && part.rightInset < 5 && part.separator === 'solid')).toBe(true);
	expect(Math.max(...geometry.amounts) - Math.min(...geometry.amounts)).toBeLessThan(1);
	await expect(front.locator('[data-print-connected-divider]')).toHaveCount(4);
});

test('June 2006 Form 2000-OT aligns the computation and prints the original payment artwork', async ({ page }) => {
	const print = await printDraft(page, '2000OT', {
		'frm2000_OT:txtDateMonth': '06', 'frm2000_OT:txtDateDay': '30', 'frm2000_OT:txtDateYear': '2017',
		'frm2000OT:NatureOfTrans': 'shares', 'frm2000OT:txtATC': 'DO102',
		'frm2000OT:txt12G': 'Example Holdings', 'frm2000OT:txt12I': '100', 'frm2000OT:txt12K': '10000',
		'frm2000OT:txtAgency23': 'Sample Bank', 'frm2000OT:txtNumber23': 'OT-24',
		'frm2000OT:txtDate23': '2017-06-30', 'frm2000OT:txtAmount23': '37.50'
	});
	const front = print.locator('[data-packaged-code="2000OT"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part IV - Details of Payment, items 23–26' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/documentary-stamp/2000ot/jurat-2000ot-new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtAgency23"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtNumber23"]')).toHaveText('OT-24');
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtDate23"]')).toHaveText(['06', '30', '2017']);
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtAmount23"]')).toHaveText('37.50');
	await expect(front.getByText(/Machine Validation/)).toBeVisible();
	await expect(print.getByText(/Supplemental payment details/)).toHaveCount(0);
	await expect(front.locator('[data-print-connected-divider]')).toHaveCount(4);
	const geometry = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const right = frame.getBoundingClientRect().right;
		const edges = ['txtTax13', 'txtTax14', 'txtTax16', 'txtLess', 'txtTaxDue', 'txtTax19D', 'txtTax20'].map(suffix =>
			section.querySelector(`[id="frm2000OT:${suffix}"]`)!.getBoundingClientRect().right
		);
		const rate = section.querySelector('[id="frm2000OT:txtTax15"]')!;
		const rateBox = rate.getBoundingClientRect();
		const above = section.querySelector('[id="frm2000OT:txtTax14"]')!.getBoundingClientRect();
		const below = section.querySelector('[id="frm2000OT:txtTax16"]')!.getBoundingClientRect();
		return {
			frame: getComputedStyle(frame, '::after').borderRightStyle, right, edges,
			rateAboveOffset: Math.abs(rateBox.left - above.left),
			rateBelowOffset: Math.abs(rateBox.left - below.left),
			rateWidth: rateBox.width, amountWidth: above.width, rateAlignment: getComputedStyle(rate).textAlign
		};
	});
	expect(geometry.frame).toBe('solid');
	expect(geometry.right - Math.min(...geometry.edges)).toBeLessThan(10);
	expect(Math.max(...geometry.edges) - Math.min(...geometry.edges)).toBeLessThan(1);
	expect(geometry.rateAboveOffset).toBeLessThan(0.02);
	expect(geometry.rateBelowOffset).toBeLessThan(0.02);
	expect(geometry.rateWidth).toBeLessThan(geometry.amountWidth);
	expect(geometry.rateAlignment).toBe('right');
});

for (const paperSize of ['legal', 'letter']) {
	test(`June 2006 Form 2000-OT frames the property schedule on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => {
			localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size }));
		}, paperSize);
		const print = await printDraft(page, '2000OT', {
			'frm2000_OT:txtDateMonth': '06', 'frm2000_OT:txtDateDay': '30', 'frm2000_OT:txtDateYear': '2017',
			'frm2000OT:NatureOfTrans': 'capital', 'frm2000OT:txtATC': 'DO122',
			'frm2000OT:txtSched1A': '100000', 'frm2000OT:txtSched1B': '150000',
			'frm2000OT:txtSched2A': '10000', 'frm2000OT:txtSched2B': '40000'
		});
		const front = await print.locator('[data-packaged-code="2000OT"][data-source-page="1"] #formPaper').boundingBox();
		const schedule = print.locator('[data-packaged-code="2000OT"][data-source-page="2"] #formPaper');
		const frame = (await schedule.boundingBox())!;
		expect(frame.x).toBeCloseTo(front!.x, 0);
		expect(frame.width).toBeCloseTo(front!.width, 0);
		expect(await schedule.evaluate(node => getComputedStyle(node, '::after').borderTopStyle)).toBe('solid');
		const fields = await schedule.evaluate(node => {
			const take = (suffix: string) => node.querySelector(`[id="frm2000OT:txtSched${suffix}"]`)!.getBoundingClientRect().right;
			return {
				rows: ['A', 'B', 'C'].map(suffix => Math.abs(take('1' + suffix) - take('2' + suffix))),
				totals: ['3A', '4A', '5A'].map(take),
				right: node.getBoundingClientRect().right
			};
		});
		expect(Math.max(...fields.rows)).toBeLessThan(1);
		expect(Math.max(...fields.totals) - Math.min(...fields.totals)).toBeLessThan(1);
		expect(fields.right - Math.min(...fields.totals)).toBeLessThan(10);
		const heading = schedule.getByText('Fair Market Value of Property Sold', { exact: true });
		const subtitle = schedule.getByText('(Attach additional sheets if necessary)', { exact: true });
		for (const line of [heading, subtitle]) {
			const bounds = (await line.boundingBox())!;
			expect(Math.abs(bounds.x + bounds.width / 2 - (frame.x + frame.width / 2))).toBeLessThan(1);
		}
		for (const [item, value] of Object.entries({
			'1A': '150,000.00', '1B': '40,000.00', '1C': '190,000.00',
			'2A': '100,000.00', '2B': '10,000.00', '2C': '110,000.00',
			'3A': '160,000.00', '4A': '140,000.00', '5A': '190,000.00'
		})) {
			await expect(schedule.locator(`[id="frm2000OT:txtSched${item}"]`)).toHaveValue(value);
		}
	});
}

test('January 2018 Form 2000 frames page one and prints its payment artwork', async ({ page }) => {
	const print = await printDraft(page, '2000v2018', {
		'frm2000:txtMonth': '07', 'frm2000:txtYear': '2025', 'frm2000:optMode': 'Mode2',
		dstStampRows: '1', drpATCCode0: 'DS101', 'frm2000:sched1:txtTaxBase0': '10000',
		'frm2000:txtAgency21': 'Sample Bank', 'frm2000:txtNumber21': 'DST-21',
		'frm2000:txtDate21': '2025-07-20', 'frm2000:txtAmount21': '75'
	});
	const front = print.locator('[data-packaged-code="2000v2018"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part III - Details of Payment, items 20–23' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/business-tax/2550m/2550M_new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="frm2000:txtAgency21"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="frm2000:txtNumber21"]')).toHaveText('DST-21');
	await expect(artwork.locator('[data-packaged-field="frm2000:txtDate21"]')).toHaveText(['07', '20', '2025']);
	await expect(artwork.locator('[data-packaged-field="frm2000:txtAmount21"]')).toHaveText('75.00');
	await expect(front.getByText(/Machine Validation/)).toBeVisible();
	await expect(front.getByText(/Stamp of Receiving Office/)).toHaveCount(0);
	const measures = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const header = section.querySelector('img[alt="2000 01/18ENCS P1"]')!.closest('table')!.getBoundingClientRect();
		const amounts = ['14', '15A', '15B', '15C', '15D', '16', '17A', '17B', '17C', '17D', '18', '19'].map(item =>
			section.querySelector(`[id="frm2000:txtTax${item}"]`)!.getBoundingClientRect().right
		);
		return {
			frame: getComputedStyle(frame, '::after').borderTopStyle,
			headerInset: bounds.right - header.right, amounts, rightEdge: bounds.right
		};
	});
	expect(measures.frame).toBe('solid');
	expect(measures.headerInset).toBeLessThan(5);
	expect(measures.rightEdge - Math.min(...measures.amounts)).toBeLessThan(10);
	expect(Math.max(...measures.amounts) - Math.min(...measures.amounts)).toBeLessThan(1);
});

test('Form 2000 Schedule 1 prints the selected ATC without unused dropdown arrows', async ({ page }) => {
	const print = await printDraft(page, '2000v2018', {
		'frm2000:txtMonth': '07', 'frm2000:txtYear': '2025', 'frm2000:optMode': 'Mode2',
		dstStampRows: '1', drpATCCode0: 'DS101', 'frm2000:sched1:txtTaxBase0': '10000'
	});
	await expect(print.locator('[data-source-page="1"]').getByRole('img', { name: 'Part III - Details of Payment, items 20–23' })).toBeVisible();
	await expect(print.locator('[id="drpATCCode0"]')).toHaveText('DS101');
	await expect(print.locator('select[id^="drpATCCode"]:visible')).toHaveCount(0);
});

for (const paperSize of ['legal', 'letter']) {
	test(`January 2018 Form 2000 matches page two to page one on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => {
			localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size }));
		}, paperSize);
		const print = await printDraft(page, '2000v2018', {
			'frm2000:txtMonth': '07', 'frm2000:txtYear': '2025', 'frm2000:optMode': 'Mode2',
			dstStampRows: '1', drpATCCode0: 'DS101', 'frm2000:sched1:txtTaxBase0': '10000'
		});
		const first = (await print.locator('[data-packaged-code="2000v2018"][data-source-page="1"] #formPaper').boundingBox())!;
		const second = print.locator('[data-packaged-code="2000v2018"][data-source-page="2"]');
		const paper = second.locator('#formPaper');
		const frame = (await paper.boundingBox())!;
		expect(frame.x).toBeCloseTo(first.x, 0);
		expect(frame.width).toBeCloseTo(first.width, 0);
		expect(await paper.evaluate(element => getComputedStyle(element, '::after').borderRightStyle)).toBe('solid');
		const barcode = second.getByRole('img', { name: '2000 01/18ENCS P2' });
		await expect(barcode).toBeVisible();
		const header = await barcode.evaluate(image => {
			const box = image.getBoundingClientRect();
			const cell = image.closest('td')!.getBoundingClientRect();
			const heading = image.closest('table')!.getBoundingClientRect();
			const frame = image.closest('#formPaper')!.getBoundingClientRect();
			return {
				barcodeOffset: Math.abs((box.left + box.right - cell.left - cell.right) / 2),
				leftInset: heading.left - frame.left, rightInset: frame.right - heading.right
			};
		});
		expect(header.barcodeOffset).toBeLessThan(1);
		expect(header.leftInset).toBeGreaterThanOrEqual(0);
		expect(header.rightInset).toBeLessThan(5);
		expect(Math.abs(header.leftInset - header.rightInset)).toBeLessThan(1);
		await expect(second.locator('[id="drpATCCode0"]')).toHaveText('DS101');
		await expect(second.getByText('Fidelity Bonds and Other Insurance Policies')).toBeVisible();
		const reference = second.getByText('DS 108', { exact: true }).locator('xpath=ancestor::tr[1]');
		const description = reference.getByText('Foreign Bills of Exchange and Letters of Credit');
		const rate = reference.getByText('P0.60/200');
		const descriptionGap = await description.evaluate(text =>
			text.closest('td')!.getBoundingClientRect().right - text.getBoundingClientRect().right);
		const rateGap = await rate.evaluate(text =>
			text.getBoundingClientRect().left - text.closest('td')!.getBoundingClientRect().left);
		expect(descriptionGap).toBeGreaterThan(1);
		expect(rateGap).toBeGreaterThan(1);
		const tracks = await second.evaluate(section => {
			const fieldBounds = (field: Element) => {
				const { left, right } = field.getBoundingClientRect();
				return [left, right];
			};
			return ['TaxDue', 'AmountPaid', 'AmountPaid', 'AmountRemitted'].map((item, index) => {
				const number = index + 1;
				const rows = [...section.querySelectorAll<HTMLTableRowElement>(`#tblSched${number} tr`)];
				const totals = ['TotalDue', 'TotalPayment', 'TotalPayment', 'TotalRemittance'];
				const total = section.querySelector(`[id="frm2000:sched${number}:txt${totals[index]}1"]`)!;
				const fields = rows.map(row => row.querySelector(`input[id*=":txt${item}"]`)!);
				return {
					amounts: [...fields, total].map(fieldBounds),
					alignment: [...fields, total].map(field => getComputedStyle(field).textAlign),
					controlInsets: rows.map(row => {
						const checkbox = row.querySelector('input[type="checkbox"]')!;
						const [left, right] = fieldBounds(checkbox);
						const [cellLeft, cellRight] = fieldBounds(checkbox.closest('td')!);
						return [left - cellLeft, cellRight - right];
					}),
					rowFields: rows.map(row => [...row.querySelectorAll('input:not([type="checkbox"]), select, .packaged-print-choice')].map(fieldBounds))
				};
			});
		});
		for (const { amounts, alignment, controlInsets, rowFields } of tracks) {
			expect(amounts).toHaveLength(4);
			for (const [left, right] of amounts) {
				expect(left).toBeCloseTo(amounts[0][0], 0);
				expect(right).toBeCloseTo(amounts[0][1], 0);
			}
			expect(alignment).toEqual(['right', 'right', 'right', 'right']);
			for (const [left, right] of controlInsets) {
				expect(left).toBeGreaterThan(0);
				expect(left).toBeCloseTo(right, 0);
			}
			for (const fields of rowFields.slice(1)) {
				expect(fields).toHaveLength(rowFields[0].length);
				for (const [index, [left, right]] of fields.entries()) {
					expect(left).toBeCloseTo(rowFields[0][index][0], 0);
					expect(right).toBeCloseTo(rowFields[0][index][1], 0);
				}
			}
		}
		expect(tracks[0].amounts[0][1]).toBeCloseTo(tracks[1].amounts[0][1], 0);
		expect(tracks[1].amounts[0][1]).toBeCloseTo(tracks[2].amounts[0][1], 0);

	});
}

test('January 2018 Form 2000-OT frames page one and prints its payment artwork', async ({ page }) => {
	const print = await printDraft(page, '2000OTv2018', {
		'frm2000OT:txtTransactionDate': '2024-06-30', 'frm2000OT:ATC': 'DO122',
		'frm2000OT:rbTransNature': 'capital', 'frm2000OT:txtRealLocation': 'Example Street, Example City',
		dstOnceRealRows: '1', 'frm2000OT:sched1A:txtLoc0': 'Example Street',
		'frm2000OT:sched1A:txtFMVCol10': '100000', 'frm2000OT:sched1A:txtFMVCol20': '150001',
		'frm2000OT:Sched2:txtGrossSellingPrice': '130000',
		'frm2000OT:txtAgency23': 'Sample Bank', 'frm2000OT:txtNumber23': 'OT-23',
		'frm2000OT:txtDate23': '2024-06-30', 'frm2000OT:txtAmount23': '2265'
	});
	const front = print.locator('[data-packaged-code="2000OTv2018"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part III - Details of Payment, items 22–25' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/business-tax/2550m/2550M_new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtAgency23"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtNumber23"]')).toHaveText('OT-23');
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtDate23"]')).toHaveText(['06', '30', '2024']);
	await expect(artwork.locator('[data-packaged-field="frm2000OT:txtAmount23"]')).toHaveText('2,265.00');
	await expect(front.getByText('Machine Validation', { exact: true })).toBeVisible();
	await expect(front.getByText(/Stamp of Authorized Agent Bank/)).toHaveCount(0);
	await expect(print.getByText(/Supplemental payment details/)).toHaveCount(0);
	await expect(front.locator('[data-print-connected-divider]')).toHaveCount(3);
	const metrics = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const header = section.querySelector('img[alt="2000-OT 01/18ENCS P1"]')!.closest('table')!.getBoundingClientRect();
		const positions = ['14', '15', '16', '17', '18', '19', '20A', '20B', '20C', '20D', '21'].map(item =>
			section.querySelector(`[id="frm2000OT:txtTax${item}"]`)!.getBoundingClientRect().right
		);
		return { frame: getComputedStyle(frame, '::after').borderRightStyle, inset: bounds.right - header.right, positions };
	});
	expect(metrics.frame).toBe('solid');
	expect(metrics.inset).toBeLessThan(5);
	expect(Math.max(...metrics.positions) - Math.min(...metrics.positions)).toBeLessThan(1);
	const schedule = print.locator('[data-packaged-code="2000OTv2018"][data-source-page="2"]');
	const barcode = schedule.getByRole('img', { name: '2000-OT 01/18ENCS P2' });
	await expect(barcode).toBeVisible();
	await expect(schedule.locator('[id="frm2000OT:Sched2:txtTaxableBase"]')).toHaveValue('150,001.00');
	const scheduleMetrics = await schedule.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const frontBounds = document.querySelector('[data-packaged-code="2000OTv2018"][data-source-page="1"] #formPaper')!.getBoundingClientRect();
		const header = section.querySelector('.transfer-revised-heading')!.getBoundingClientRect();
		const amount = section.querySelector('[id="frm2000OT:sched1A:txtFMVSubTot0"]')!;
		const total = section.querySelector('[id="frm2000OT:sched1A:txtFMVTotal"]')!;
		return {
			border: getComputedStyle(frame, '::after').borderRightStyle,
			rails: Math.max(Math.abs(bounds.left - frontBounds.left), Math.abs(bounds.right - frontBounds.right)),
			headerInset: bounds.right - header.right,
			totalOffset: Math.abs(amount.getBoundingClientRect().right - total.getBoundingClientRect().right)
		};
	});
	expect(scheduleMetrics.border).toBe('solid');
	expect(scheduleMetrics.rails).toBeLessThan(1);
	expect(scheduleMetrics.headerInset).toBeLessThan(5);
	expect(scheduleMetrics.totalOffset).toBeLessThan(1);
});

test('January 2020 Form 2200-A frames page one and prints payment artwork for items 25–28', async ({ page }) => {
	const print = await printDraft(page, '2200Av2020', {
		'frm2200Av2020:returnDate': '2024-01-31', 'frm2200Av2020:paymentManner': 'actual',
		'frm2200Av2020:schedule1-3:count': '1', 'frm2200Av2020:schedule1-3:1:atc': 'XA056',
		'frm2200Av2020:schedule1-3:1:taxableQuantity': '10',
		'taxmate:vat-payment:25:bank': 'Sample Bank', 'taxmate:vat-payment:25:amount': '50',
		'taxmate:vat-payment:26:number': 'CHECK-26', 'taxmate:vat-payment:26:date': '2024-01-31',
		'taxmate:vat-payment:27:number': 'TDM-27', 'taxmate:vat-payment:27:amount': '75',
		'taxmate:vat-payment:28:number': 'OTHER-28',
		'taxmate:vat-payment:28:description': 'Archived payment description'
	});
	const front = print.locator('[data-packaged-code="2200Av2020"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part IV - Details of Payment, items 25–28' });
	await expect(image).toBeVisible();
	const artwork = image.locator('..');
	await expect(artwork.getByText('Part IV', { exact: true })).toBeVisible();
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:25:bank"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:26:date"]')).toHaveText(['01', '31', '2024']);
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:27:number"]')).toHaveText('TDM-27');
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:28:number"]')).toHaveText('OTHER-28');
	await expect(print.getByText('Part IV — Supplemental payment details')).toBeVisible();
	await expect(print.getByText('Archived payment description')).toBeVisible();
	await expect(front.locator('[data-package-payment-stamp]')).toHaveCount(0);
	const geometry = await front.evaluate(section => {
		const paper = section.querySelector('#formPaper')!;
		const header = section.querySelector('.transfer-revised-heading')!;
		const inputs = [...section.querySelectorAll('.excise-alcohol-computation input')];
		return {
			frame: getComputedStyle(paper, '::after').borderRightStyle,
			headerInset: paper.getBoundingClientRect().right - header.getBoundingClientRect().right,
			amountInsets: inputs.map(input => input.parentElement!.getBoundingClientRect().right - input.getBoundingClientRect().right)
		};
	});
	expect(geometry.frame).toBe('solid');
	expect(geometry.headerInset).toBeLessThan(5);
	expect(geometry.amountInsets).toHaveLength(16);
	expect(Math.max(...geometry.amountInsets)).toBeLessThan(4);
});

test('January 2020 Form 2200-A matches its first schedule page to the front-page frame', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: 'letter' })));
	const print = await printDraft(page, '2200Av2020', {
		'frm2200Av2020:returnDate': '2024-01-31', 'frm2200Av2020:paymentManner': 'actual',
		'frm2200Av2020:schedule1-2:count': '1', 'frm2200Av2020:schedule1-2:1:atc': 'XA055',
		'frm2200Av2020:schedule1-2:1:taxableQuantity': '1234.5'
	});
	const schedule = print.locator('[data-packaged-code="2200Av2020"][data-source-page="2"]');
	await expect(schedule.getByRole('img', { name: '2200-A 01/20ENCS P2' })).toBeVisible();
	const due = schedule.locator('[id="frm2200Av2020:txtSched1_3A_2024_Due"]');
	await expect(due).toHaveValue('53,083.50');
	await expect(due).toHaveCSS('text-align', 'right');
	const metrics = await schedule.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const front = document.querySelector('[data-packaged-code="2200Av2020"][data-source-page="1"] #formPaper')!.getBoundingClientRect();
		const header = section.querySelector('.transfer-revised-heading')!.getBoundingClientRect();
		const sectionEdges = [...section.querySelectorAll('#scheduleOne > tbody > tr > td > table')]
			.map(table => table.getBoundingClientRect().right);
		return {
			border: getComputedStyle(frame, '::after').borderRightStyle,
			frameOffset: Math.max(Math.abs(bounds.left - front.left), Math.abs(bounds.right - front.right)),
			headerInset: bounds.right - header.right,
			minSectionInset: bounds.right - Math.max(...sectionEdges)
		};
	});
	expect(metrics.border).toBe('solid');
	expect(metrics.frameOffset).toBeLessThan(1);
	expect(metrics.headerInset).toBeLessThan(5);
	expect(metrics.minSectionInset).toBeGreaterThan(1);
});

test('January 2020 Form 2200-A aligns its schedule continuation, total, and instructions', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: 'letter' })));
	const print = await printDraft(page, '2200Av2020', {
		'frm2200Av2020:returnDate': '2024-01-31', 'frm2200Av2020:paymentManner': 'actual',
		'frm2200Av2020:schedule1-2:count': '1', 'frm2200Av2020:schedule1-2:1:atc': 'XA055',
		'frm2200Av2020:schedule1-2:1:taxableQuantity': '12',
		'frm2200Av2020:schedule1-3:count': '1', 'frm2200Av2020:schedule1-3:1:atc': 'XA056',
		'frm2200Av2020:schedule1-3:1:taxableQuantity': '3'
	});
	const schedule = print.locator('[data-packaged-code="2200Av2020"][data-source-page="3"]');
	await expect(schedule.getByRole('img', { name: '2200-A 01/20ENCS P3' })).toBeVisible();
	await expect(schedule.locator('[id="frm2200Av2020:txtSched1_3A_2024B_Due"]')).toHaveValue('129.00');
	await expect(schedule.locator('[id="frm2200Av2020:txtSched1_TotalDue"]')).toHaveValue('645.00');
	await expect(schedule.getByText('Who Shall File', { exact: true })).toBeVisible();
	const metrics = await schedule.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const previous = document.querySelector('[data-packaged-code="2200Av2020"][data-source-page="2"] #formPaper')!.getBoundingClientRect();
		const header = section.querySelector('.transfer-revised-heading')!.getBoundingClientRect();
		const tables = [...section.querySelectorAll('#scheduleOneContinuation, #scheduleOneContinuation table')];
		const due = section.querySelector('[id="frm2200Av2020:txtSched1_3A_2024B_Due"]')!.getBoundingClientRect();
		const total = section.querySelector('[id="frm2200Av2020:txtSched1_TotalDue"]')!.getBoundingClientRect();
		return {
			border: getComputedStyle(frame, '::after').borderRightStyle,
			frameOffset: Math.max(Math.abs(bounds.left - previous.left), Math.abs(bounds.right - previous.right)),
			headerInset: bounds.right - header.right,
			minTableInset: bounds.right - Math.max(...tables.map(table => table.getBoundingClientRect().right)),
			totalOffset: Math.abs(due.right - total.right)
		};
	});
	expect(metrics.border).toBe('solid');
	expect(metrics.frameOffset).toBeLessThan(1);
	expect(metrics.headerInset).toBeLessThan(5);
	expect(metrics.minTableInset).toBeGreaterThan(1);
	expect(metrics.totalOffset).toBeLessThan(1);
});

test('October 2002 Form 2200-AN frames page one and prints the original Part V payment grid', async ({ page }) => {
	const print = await printDraft(page, '2200AN', {
		'frm2200AN:returnDate': '2015-03-10', 'frm2200AN:paymentManner': 'actual',
		'frm2200AN:productionAddress': '1 Example Production Road', 'frm2200AN:removalAddress': '2 Example Removal Road',
		'frm2200AN:schedule1:count': '1', 'frm2200AN:schedule1:1:atc': 'XG022',
		'frm2200AN:schedule1:1:taxableUnits': '2', 'frm2200AN:schedule1:1:taxableValue': '1400000'
	});
	const front = print.locator('[data-packaged-code="2200AN"][data-source-page="1"]');
	await expect(front.locator('[id="frm2200AN:txtPlaceofProd"]')).toHaveValue('1 Example Production Road');
	await expect(front.locator('[id="frm2200AN:txtPlaceofRem"]')).toHaveValue('2 Example Removal Road');
	const image = front.getByRole('img', { name: 'Part V - Details of Payment, items 27–30' });
	await expect(image).toBeVisible();
	const asset = await readFile(new URL('../../static/forms/excise/2200an/jurat-2200an-new.jpg', import.meta.url));
	expect((await image.getAttribute('src'))?.split(',')[1] === asset.toString('base64')).toBe(true);
	await expect(front.locator('[id="frm2200AN:txtTax16"]')).toHaveValue('64,000.00');
	await expect(front.getByText(/Machine Validation/)).toBeVisible();
	const metrics = await front.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const leftAmounts = ['17A', '17B', '23A', '23B'];
		const rightAmounts = ['16', '17C', '18', '19', '20', '21D', '22', '23C', '24'];
		const spread = (items: string[]) => {
			const edges = items.map(item => section.querySelector(`[id="frm2200AN:txtTax${item}"]`)!.getBoundingClientRect().right);
			return Math.max(...edges) - Math.min(...edges);
		};
		return {
			border: getComputedStyle(frame, '::after').borderRightStyle,
			headerInset: bounds.right - section.querySelector('.excise-legacy-heading')!.getBoundingClientRect().right,
			paymentInset: bounds.right - section.querySelector('.packaged-legacy-payment-artwork img')!.getBoundingClientRect().right,
			leftSpread: spread(leftAmounts),
			rightSpread: spread(rightAmounts)
		};
	});
	expect(metrics.border).toBe('solid');
	expect(metrics.headerInset).toBeLessThan(5);
	expect(metrics.paymentInset).toBeGreaterThan(0);
	expect(metrics.paymentInset).toBeLessThan(5);
	expect(metrics.leftSpread).toBeLessThan(1);
	expect(metrics.rightSpread).toBeLessThan(1);
});

test('January 2018 Form 2200-AN frames page one and prints payment items 25–28', async ({ page }) => {
	const print = await printDraft(page, '2200ANv2018', {
		'frm2200ANv2018:returnDate': '2024-03-10', 'frm2200ANv2018:paymentManner': 'actual',
		'frm2200ANv2018:schedule1a:count': '1', 'frm2200ANv2018:schedule1a:1:atc': 'XG022',
		'frm2200ANv2018:schedule1a:1:taxableUnits': '1', 'frm2200ANv2018:schedule1a:1:taxableValue': '700000',
		'taxmate:vat-payment:25:bank': 'Sample Bank', 'taxmate:vat-payment:25:amount': '50',
		'taxmate:vat-payment:26:number': 'CHECK-26', 'taxmate:vat-payment:26:date': '2024-03-10',
		'taxmate:vat-payment:27:number': 'TDM-27', 'taxmate:vat-payment:28:number': 'OTHER-28',
		'taxmate:vat-payment:28:description': 'Archived payment description'
	});
	const front = print.locator('[data-packaged-code="2200ANv2018"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part IV - Details of Payment, items 25–28' });
	await expect(image).toBeVisible();
	const artwork = image.locator('..');
	await expect(artwork.getByText('Part IV', { exact: true })).toBeVisible();
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:25:bank"]')).toHaveText('Sample Bank');
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:26:date"]')).toHaveText(['03', '10', '2024']);
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:27:number"]')).toHaveText('TDM-27');
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:28:number"]')).toHaveText('OTHER-28');
	await expect(print.getByText('Part IV — Supplemental payment details')).toBeVisible();
	await expect(print.getByText('Archived payment description')).toBeVisible();
	await expect(front.locator('[data-package-payment-stamp]')).toHaveCount(0);
	const geometry = await front.evaluate(section => {
		const paper = section.querySelector('#formPaper')!;
		const bounds = paper.getBoundingClientRect();
		const header = section.querySelector('.transfer-revised-heading')!.getBoundingClientRect();
		const inputs = [...section.querySelectorAll('.excise-automobile-computation input')];
		return {
			frame: getComputedStyle(paper, '::after').borderRightStyle,
			headerInset: bounds.right - header.right,
			amountInsets: inputs.map(input => bounds.right - input.getBoundingClientRect().right)
		};
	});
	expect(geometry.frame).toBe('solid');
	expect(geometry.headerInset).toBeLessThan(5);
	expect(geometry.amountInsets).toHaveLength(16);
	expect(Math.max(...geometry.amountInsets)).toBeLessThan(5);
	expect(Math.min(...geometry.amountInsets)).toBeGreaterThan(0);
});

test('January 2018 Form 2200-C aligns page one and prints payment items 25–28', async ({ page }) => {
	const print = await printDraft(page, '2200Cv2018', {
		'frm2200Cv2018:returnDate': '2024-03-10',
		'frm2200Cv2018:productionCity': 'Manila',
		'taxmate:vat-payment:25:amount': '10',
		'taxmate:vat-payment:26:number': 'CHECK-26', 'taxmate:vat-payment:26:date': '2024-03-10',
		'taxmate:vat-payment:27:number': 'TDM-27',
		'taxmate:vat-payment:28:amount': '15', 'taxmate:vat-payment:28:description': 'Payment reference note'
	});
	const front = print.locator('[data-packaged-code="2200Cv2018"][data-source-page="1"]');
	const image = front.getByRole('img', { name: 'Part IV - Details of Payment, items 25–28' });
	await expect(image).toBeVisible();
	const artwork = image.locator('..');
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:25:amount"]')).toHaveText('10.00');
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:26:date"]')).toHaveText(['03', '10', '2024']);
	await expect(artwork.getByText('TDM-27')).toBeVisible();
	await expect(artwork.locator('[data-packaged-field="taxmate:vat-payment:28:amount"]')).toHaveText('15.00');
	await expect(print.getByText('Payment reference note')).toBeVisible();
	await expect(front.locator('[data-package-payment-stamp]')).toHaveCount(0);
	await expect(front.locator('[id="frm2200C:txtPg1Pt1I11City"]')).toHaveValue('Manila');

	const geometry = await front.evaluate(section => {
		const paper = section.querySelector('#formPaper')!;
		const edge = paper.getBoundingClientRect().right;
		const rightEdges = [...section.querySelectorAll('.transfer-revised-heading, [data-package-payment-receipt], td.ContentRight > input[id*=":txtPg1P3I"]')]
			.map(element => element.getBoundingClientRect().right);
		const places = [...section.querySelectorAll('.excise-cosmetic-place')].map(input => input.getBoundingClientRect().top);
		return { frame: getComputedStyle(paper, '::after').borderRightStyle, insets: rightEdges.map(right => edge - right), places };
	});
	expect(geometry.frame).toBe('solid');
	expect(geometry.places).toHaveLength(3);
	expect(Math.max(...geometry.places) - Math.min(...geometry.places)).toBeLessThan(1);
	expect(geometry.insets).toHaveLength(18);
	expect(Math.max(...geometry.insets)).toBeLessThan(6);
	expect(Math.min(...geometry.insets)).toBeGreaterThan(0);
});

for (const paperSize of ['legal', 'letter']) {
	test(`January 2018 Form 2200-C aligns its schedule and page two frame on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
		const print = await printDraft(page, '2200Cv2018', {
			'frm2200Cv2018:schedule1:count': '1',
			'frm2200Cv2018:schedule1:1:excisableReceipts': '1000',
			'frm2200Cv2018:schedule1:1:vatExemptReceipts': '500'
		});
		const schedule = print.locator('[data-packaged-code="2200Cv2018"][data-source-page="2"]');
		await expect(schedule.locator('[id="frm2200C:ACexcise1"]')).toHaveValue('75.00');
		await expect(schedule.locator('[id="frm2200C:ACexciseTotal"]')).toHaveValue('75.00');
		const layout = await schedule.evaluate(page => {
			const frontFrame = page.ownerDocument.querySelector('[data-packaged-code="2200Cv2018"][data-source-page="1"] #formPaper')!.getBoundingClientRect();
			const paper = page.querySelector('#formPaper')!;
			const frame = paper.getBoundingClientRect();
			const header = page.querySelector('.FormHeader')!.getBoundingClientRect();
			const right = (id: string) => page.querySelector(`[id="${id}"]`)!.getBoundingClientRect().right;
			return {
				border: getComputedStyle(paper, '::after').borderRightStyle,
				leftSpread: Math.abs(frontFrame.left - frame.left),
				rightSpread: Math.abs(frontFrame.right - frame.right),
				headerInset: frame.right - header.right,
				totalSpread: Math.abs(right('frm2200C:ACexcise1') - right('frm2200C:ACexciseTotal'))
			};
		});
		expect(layout.border).toBe('solid');
		expect(layout.leftSpread).toBeLessThan(2);
		expect(layout.rightSpread).toBeLessThan(2);
		expect(layout.headerInset).toBeLessThan(5);
		expect(layout.totalSpread).toBeLessThan(1);
	});
}

test('Form 2200-AN does not print the inactive treaty dropdown', async ({ page }) => {
	const print = await printDraft(page, '2200AN', {
		'frm2200AN:returnDate': '2015-03-10', 'frm2200AN:paymentManner': 'actual',
		'frm2200AN:relief': 'N', 'frm2200AN:reliefBasis': 'treaty',
		'frm2200AN:schedule1:count': '1', 'frm2200AN:schedule1:1:atc': 'XG022',
		'frm2200AN:schedule1:1:taxableUnits': '2', 'frm2200AN:schedule1:1:taxableValue': '1400000'
	});
	await expect(print.locator('[id="frm2200AN:optTreaty_2"]')).toBeVisible();
	await expect(print.locator('[id="frm2200AN:lstTaxTreaty"]:visible')).toHaveCount(0);
});

const densePages = [
	{
		code: '1707v2021', paperPage: '1', label: '(Indicate complete address. If branch,',
		values: {
			transactionDate: '2024-03-10', atc: 'IC110', transactionKind: 'cash',
			sellerRows: '1', sellerName1: 'Example Services Corporation', sellerAddress1: '123 Example Street, Example City',
			sellerTin1: '001-234-567-00008', buyerRows: '1', buyerName1: 'Sample Share Buyer Company',
			buyerAddress1: '45 Sample Street, Sample City', buyerTin1: '002-345-678-00009',
			stockRows: '1', stockName1: 'Sample Holdings', stockQuantity1: '100', stockValue1: '300000',
			signatory: 'Jordan Example', designation: 'Authorized Representative'
		}
	},
	{
		code: '1800v2018', paperPage: '1', label: "Donor's Name (Last Name",
		values: { scheduleARows: '1', 'scheduleA:1:description': 'Parcel donated to a relative', 'scheduleA:1:fmv': '600000' }
	},
	{
		code: '1801v2018', paperPage: '2', label: 'Fair Market Value (FMV) per TD',
		values: { 'schedule1:1:location': 'Example estate property', 'schedule1:1:exclusive': '6000000', txtDateYear: '2024' }
	},
	{
		code: '2200Cv2018', paperPage: '2', label: 'This return shall be filed in triplicate',
		values: { returnDate: '2024-03-10', paymentManner: 'actual', 'schedule1:count': '1', 'schedule1:1:excisableReceipts': '1500' }
	}
] satisfies { code: string; paperPage: string; label: string; values: Record<string, string> }[];

for (const { code, paperPage, label, values } of densePages) {
	test(`${code} keeps dense printed text readable within its physical page`, async ({ page }) => {
		const print = await printDraft(page, code,
			Object.fromEntries(Object.entries(values).map(([key, value]) => [`frm${code}:${key}`, value])));
		const sheet = print.locator(`[data-packaged-code="${code}"][data-source-page="${paperPage}"]`);
		const target = sheet.getByText(label, { exact: false }).first();
		const metrics = await target.evaluate(element => {
			const paper = element.closest<HTMLElement>('.packaged-print-page')!;
			const frame = element.closest<HTMLElement>('.withholding-print-page')!;
			const scale = Number(frame.style.getPropertyValue('--withholding-page-scale'));
			const bounds = paper.getBoundingClientRect();
			const footer = frame.querySelector('.withholding-page-footer')!.getBoundingClientRect();
			const frameBounds = frame.getBoundingClientRect();
			return {
				pointSize: Number.parseFloat(getComputedStyle(element).fontSize) * scale * .75,
				leftInset: bounds.left - frameBounds.left, rightInset: frameBounds.right - bounds.right,
				bottomInset: footer.top - bounds.bottom
			};
		});
		expect(metrics.pointSize).toBeGreaterThanOrEqual(6.6);
		expect(metrics.leftInset).toBeGreaterThanOrEqual(-1);
		expect(metrics.rightInset).toBeGreaterThanOrEqual(-1);
		expect(metrics.bottomInset).toBeGreaterThanOrEqual(-1);
	});
}

test('Form 1704 prints a dark frame and keeps subtotal labels beside the amounts', async ({ page }) => {
	const print = await printDraft(page, '1704', {
		'frm1704:yearEnded': '2020', 'frm1704:taxableIncome': '100000',
		'frm1704:finalTaxIncome1Amount': '5000', 'frm1704:nolco': '3000'
	});
	const sheet = print.locator('[data-packaged-code="1704"][data-source-page="1"]');
	await expect(sheet.locator('[id="frm1704:txt17B"]')).toHaveValue('8,000.00');
	await expect(sheet.locator('[id="frm1704:txt18"]')).toHaveValue('108,000.00');
	const layout = await sheet.evaluate(element => {
		const paper = element.querySelector('#formPaper')!;
		const border = (node: Element) => {
			const style = getComputedStyle(node);
			return { width: parseFloat(style.borderTopWidth), color: style.borderTopColor, kind: style.borderTopStyle };
		};
		const field = (item: string) => element.querySelector(`[id="frm1704:txt${item}"]`)!;
		const amountRows = ['17B', '18'].map(item => {
			const amount = field(item);
			const label = amount.closest('td')!.querySelector('b')!.getBoundingClientRect();
			const box = amount.getBoundingClientRect();
			return {
				labelGap: box.left - label.right,
				verticalOffset: Math.abs((label.y + label.height / 2) - (box.y + box.height / 2)),
				amountRight: box.right
			};
		});
		return {
			frame: border(paper), section: border(element.querySelector('.tblFormTdPart')!),
			description: border(field('14A')), amountRows
		};
	});
	// Chromium snaps border widths after fitting the form to the page.
	expect(layout.frame).toMatchObject({ color: 'rgb(0, 0, 0)', kind: 'solid' });
	expect(layout.frame.width).toBeGreaterThan(2);
	expect(layout.section).toMatchObject({ color: 'rgb(0, 0, 0)', kind: 'solid' });
	expect(layout.section.width).toBeGreaterThanOrEqual(1);
	expect(layout.description).toMatchObject({ color: 'rgb(51, 51, 51)', kind: 'solid' });
	expect(layout.description.width).toBeGreaterThanOrEqual(1);
	for (const { labelGap, verticalOffset } of layout.amountRows) {
		expect(labelGap).toBeGreaterThanOrEqual(0);
		expect(labelGap).toBeLessThan(7);
		expect(verticalOffset).toBeLessThan(2);
	}
	expect(Math.abs(layout.amountRows[0].amountRight - layout.amountRows[1].amountRight)).toBeLessThan(1);
});

test('Form 1704 Schedule 1 matches the front page width', async ({ page }) => {
	const print = await printDraft(page, '1704', {
		'frm1704:yearEnded': '2020', 'frm1704:taxableIncome': '100000',
		'frm1704:capitalPaidUp': '9000', 'frm1704:priorRetainedEarnings': '4000',
		'frm1704:corporateExpansion': '2000'
	});
	const front = print.locator('[data-packaged-code="1704"][data-source-page="1"] #formPaper');
	const schedule = print.locator('[data-packaged-code="1704"][data-source-page="2"] #formPaper');
	await expect(schedule.locator('[id="frm1704:sched1Txt9"]')).toHaveValue('7,000.00');
	const pageInsets = (paper: typeof front) => paper.evaluate(element => {
		const bounds = element.getBoundingClientRect();
		const frame = element.closest('.withholding-print-page')!.getBoundingClientRect();
		return { left: bounds.left - frame.left, right: frame.right - bounds.right };
	});
	const frontInsets = await pageInsets(front);
	const scheduleInsets = await pageInsets(schedule);
	expect(Math.abs(frontInsets.left - scheduleInsets.left)).toBeLessThan(1);
	expect(Math.abs(frontInsets.right - scheduleInsets.right)).toBeLessThan(1);
});

for (const size of ['letter', 'a4', 'long', 'legal']) {
	test('Form 1706 preserves the signed return layout on ' + size, async ({ page }) => {
		await page.addInitScript(paperSize => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize })), size);
		const print = await printDraft(page, '1706', {
			'frm1706:transactionKind': 'cash', 'frm1706:sellingPrice': '1250000',
			'frm1706:signatory': 'Nora Santos', 'frm1706:designation': 'Agent'
		});
		const paper = print.locator('[data-packaged-code="1706"][data-source-page="1"]');
		await expect(paper.locator('.packaged-signatory')).toHaveText(['Nora Santos', 'Agent']);
		await expect(paper.locator('[id="frm1706:txtTax"]')).toHaveValue('1,250,000.00');
		await expect(paper.locator('#mainContent > table').first()).toHaveCount(0);
		await expect(paper.locator('.property-row').first()).toHaveCount(1);
		const signature = await paper.locator('.packaged-signatory').first().boundingBox();
		const payment = await paper.locator('.packaged-legacy-payment-artwork img').boundingBox();
		expect(signature!.y + signature!.height).toBeLessThan(payment!.y);
	});
}

for (const size of ['letter', 'a4']) {
	for (const signed of [false, true]) {
		test(`Form 1706 prints relief ${signed ? 'with' : 'without'} a signature on ${size}`, async ({ page }) => {
			await page.addInitScript(paperSize => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize })), size);
			const print = await printDraft(page, '1706', {
				'frm1706:transactionKind': signed ? 'installment' : 'cash',
				'frm1706:relief': 'Y', 'frm1706:reliefDetails': 'Sample relief',
				'frm1706:signatory': signed ? 'Nora Santos' : '',
				'frm1706:designation': signed ? 'Agent' : ''
			});
			const paper = print.locator('.property-return #formPaper');
			await expect(paper.locator('#mainContent > table')).toHaveCount(0);
			await expect(paper.locator('[id="frm1706:selTreaty"]')).toHaveText('Sample relief');
			await expect(paper.locator('.packaged-signatory')).toHaveText(signed ? ['Nora Santos', 'Agent'] : ['', '']);
			const frame = await paper.boundingBox();
			const payment = await paper.locator('.packaged-legacy-payment-artwork img').boundingBox();
			expect(payment!.y + payment!.height).toBeLessThan(frame!.y + frame!.height);
			expect(Math.abs(payment!.width - frame!.width)).toBeLessThan(3);
		});
	}
}

test('Form 1706 aligns the tax amounts through item 36', async ({ page }) => {
	const print = await printDraft(page, '1706', {
		'frm1706:transactionDate': '2020-03-10', 'frm1706:transactionKind': 'cash',
		'frm1706:propertyRdo': '047',
		'frm1706:sellingPrice': '1250000', 'frm1706:surcharge': '1000'
	});
	const sheet = print.locator('[data-packaged-code="1706"][data-source-page="1"]');
	await expect(sheet.locator('[id="rdoSelect3"]')).toHaveText('047');
	await expect(sheet.locator('[id="frm1706:txtTax"]')).toHaveValue('1,250,000.00');
	const amounts = await sheet.evaluate(element =>
		['txtTax', 'txtRate', 'txtLess', 'txtTaxDue', 'txtTotalPenalties', 'txtTotal'].map(id => {
			const input = element.querySelector(`[id="frm1706:${id}"]`)!;
			const { left, right } = input.getBoundingClientRect();
			return { left, right, border: getComputedStyle(input).borderStyle };
		})
	);
	for (const { left, right, border } of amounts) {
		expect(border).toBe('solid');
		expect(Math.abs(left - amounts[0].left)).toBeLessThan(1);
		expect(Math.abs(right - amounts[0].right)).toBeLessThan(1);
	}
});

test('Form 1706 prints populated details on its eBIRForms payment artwork', async ({ page }) => {
	const print = await printDraft(page, '1706', {
		'frm1706:transactionDate': '2020-03-10', 'frm1706:transactionKind': 'cash',
		'frm1706:sellingPrice': '1250000', 'frm1706:paymentBank1': 'Example Bank',
		'frm1706:paymentNumber1': 'CHK-2049', 'frm1706:paymentDate1': '2020-03-12',
		'frm1706:paymentAmount1': '75000.25', 'frm1706:paymentNumber0': 'CASH-582'
	});
	const artwork = print.getByRole('img', { name: 'Part III - Details of Payment' });
	await expect(artwork).toBeVisible();
	const details = artwork.locator('..');
	await expect(details.locator('[data-packaged-field="frm1706:paymentBank1"]')).toHaveText('Example Bank');
	await expect(details.locator('[data-packaged-field="frm1706:paymentNumber1"]')).toHaveText('CHK-2049');
	await expect(details.locator('[data-packaged-field="frm1706:paymentDate1"]')).toHaveText(['03', '12', '2020']);
	await expect(details.locator('[data-packaged-field="frm1706:paymentAmount1"]')).toHaveText(['75,000', '25']);
	await expect(print.getByText('Part III — Supplemental payment details', { exact: true })).toBeVisible();
	await expect(print.getByText('CASH-582', { exact: true })).toBeVisible();
});

test('Form 1707 aligns and borders the page-one tax amount boxes', async ({ page }) => {
	const print = await printDraft(page, '1707', {
		'frm1707:transactionDate': '2017-08-30', 'frm1707:transactionKind': 'cash',
		'frm1707:stockRows': '1', 'frm1707:stockValue1': '350000',
		'frm1707:costRows': '1', 'frm1707:costAmount1': '125000'
	});
	const sheet = print.locator('[data-packaged-code="1707"][data-source-page="1"]');
	await expect(sheet.locator('[id="frm1707:txtTax"]')).toHaveValue('350,000.00');
	const amounts = await sheet.evaluate(element =>
		['txtTax', 'txtLess', 'txtNetCap', 'txtTaxDue', 'txtTaxDue2', 'txtLess2',
			'txtTaxPayable', 'txtTotalPenalties', 'txtTotal'].map(id => {
			const field = element.querySelector(`[id="frm1707:${id}"]`)!;
			const { left, right } = field.getBoundingClientRect();
			const style = getComputedStyle(field);
			return { left, right, borders: [style.borderTopStyle, style.borderRightStyle,
				style.borderBottomStyle, style.borderLeftStyle] };
		})
	);
	for (const { left, right, borders } of amounts) {
		expect(Math.abs(left - amounts[0].left)).toBeLessThan(1);
		expect(Math.abs(right - amounts[0].right)).toBeLessThan(1);
		expect(borders).toEqual(['solid', 'solid', 'solid', 'solid']);
	}
});

for (const paperSize of ['letter', 'legal']) {
	for (const code of ['1706', '1707']) {
		test(`Form ${code} joins the payment rules and section grid to a uniform frame on ${paperSize}`, async ({ page }) => {
			await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
			const print = await printDraft(page, code, {});
			const front = print.locator(`[data-packaged-code="${code}"][data-source-page="1"]`);
			const geometry = await front.evaluate(element => {
				const paper = element.querySelector('#formPaper')!;
				const bounds = paper.getBoundingClientRect();
				const overlay = getComputedStyle(paper, '::after');
				const artwork = element.querySelector('.packaged-legacy-payment-artwork img')!.getBoundingClientRect();
				const inner = element.querySelector('#mainContent')!.getBoundingClientRect();
				const section = element.querySelector('.tblFormTdPart')!;
				return {
					frame: [overlay.borderTopWidth, overlay.borderRightWidth, overlay.borderBottomWidth, overlay.borderLeftWidth],
					color: overlay.borderColor, sectionGap: bounds.right - section.getBoundingClientRect().right,
					cellBottom: getComputedStyle(element.querySelector('.tblFormTd')!).borderBottomWidth,
					sectionOverflow: Math.max(...[...element.querySelectorAll('#mainContent table.tblForm, #mainContent .property-row')].map(table =>
						table.getBoundingClientRect().right - bounds.right)),
					leftJoin: artwork.left - inner.left, rightJoin: inner.right - artwork.right,
					leftEdge: Math.abs(artwork.left - bounds.left), rightEdge: Math.abs(artwork.right - bounds.right)
				};
			});
			expect(geometry.leftJoin).toBeLessThan(-0.5);
			expect(geometry.rightJoin).toBeLessThan(-0.5);
			expect(Math.max(geometry.leftEdge, geometry.rightEdge)).toBeLessThan(1);
			expect(geometry.color).toBe('rgb(0, 0, 0)');
			expect(new Set(geometry.frame).size).toBe(1);
			expect(parseFloat(geometry.frame[0])).toBeGreaterThan(1);
			expect(geometry.sectionGap).toBeLessThan(3);
			expect(geometry.cellBottom).toBe('0px');
			expect(geometry.sectionOverflow).toBeLessThan(0.5);
		});
	}
	for (const code of ['1707v2018', '1707v2021']) {
		test(`Form ${code} keeps the amount boxes clear of the frame and spans the schedule header on ${paperSize}`, async ({ page }) => {
			await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
			const print = await printDraft(page, code, {});
			const pages = print.locator(`[data-packaged-code="${code}"] #formPaper`);
			const front = pages.first();
			const clearance = await front.locator('[id="frm1707:txtPg1P2I10TaxBase"]').evaluate(input => {
				const paper = input.closest('#formPaper')!;
				const scale = Number(paper.closest<HTMLElement>('.withholding-print-page')!.style.getPropertyValue('--withholding-page-scale'));
				return (paper.getBoundingClientRect().right - input.getBoundingClientRect().right) / scale - parseFloat(getComputedStyle(paper).borderRightWidth);
			});
			expect(clearance).toBeGreaterThanOrEqual(2);
			const scheduleInset = await pages.nth(1).evaluate(paper =>
				paper.getBoundingClientRect().right - paper.querySelector('.FormHeader')!.getBoundingClientRect().right);
			expect(scheduleInset).toBeLessThan(4);
		});
	}
}

test('Form 1707 prints payment details on its eBIRForms artwork', async ({ page }) => {
	const print = await printDraft(page, '1707', {
		'frm1707:transactionDate': '2017-08-30', 'frm1707:paymentBank1': 'Example Bank',
		'frm1707:paymentNumber1': 'CHK-3707', 'frm1707:paymentDate1': '2017-08-31',
		'frm1707:paymentAmount1': '10500.25', 'frm1707:paymentOtherType': 'Other payment note'
	});
	const artwork = print.getByRole('img', { name: 'Part III - Details of Payment' });
	await expect(artwork).toBeVisible();
	const details = artwork.locator('..');
	await expect(details.locator('[data-packaged-field="frm1707:paymentBank1"]')).toHaveText('Example Bank');
	await expect(details.locator('[data-packaged-field="frm1707:paymentNumber1"]')).toHaveText('CHK-3707');
	await expect(details.locator('[data-packaged-field="frm1707:paymentDate1"]')).toHaveText(['08', '31', '2017']);
	await expect(details.locator('[data-packaged-field="frm1707:paymentAmount1"]')).toHaveText(['10,500', '25']);
	await expect(print.getByText('Other payment note', { exact: true })).toBeVisible();
});

for (const paperSize of ['letter', 'legal']) {
	test(`Form 1707 Schedule 2 matches the front page width and aligns the total on ${paperSize}`, async ({ page }) => {
		await page.addInitScript(size => localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ paperSize: size })), paperSize);
		const print = await printDraft(page, '1707', {
			'frm1707:transactionDate': '2017-08-30', 'frm1707:transactionKind': 'cash',
			'frm1707:stockRows': '1', 'frm1707:stockValue1': '350000',
			'frm1707:costRows': '1', 'frm1707:costAmount1': '125000'
		});
		const front = print.locator('[data-packaged-code="1707"][data-source-page="1"] #formPaper');
		const schedule = print.locator('[data-packaged-code="1707"][data-source-page="2"] #formPaper');
		await expect(schedule.locator('[id="frm1707:totalAmount"]')).toHaveValue('125,000.00');
		const pageInsets = (paper: typeof front) => paper.evaluate(element => {
			const bounds = element.getBoundingClientRect();
			const frame = element.closest('.withholding-print-page')!.getBoundingClientRect();
			return { left: bounds.left - frame.left, right: frame.right - bounds.right };
		});
		const frontInsets = await pageInsets(front);
		const scheduleInsets = await pageInsets(schedule);
		expect(Math.abs(frontInsets.left - scheduleInsets.left)).toBeLessThan(1);
		expect(Math.abs(frontInsets.right - scheduleInsets.right)).toBeLessThan(1);
		const { amount, total } = await schedule.evaluate(element => {
			const amount = element.querySelector('#tblSched2 thead tr')!.children[2].getBoundingClientRect();
			const total = element.querySelector('[id="frm1707:totalAmount"]')!.getBoundingClientRect();
			return { amount: { left: amount.left, right: amount.right }, total: { left: total.left, right: total.right } };
		});
		expect(total.left - amount.left).toBeGreaterThan(0);
		expect(amount.right - total.right).toBeGreaterThan(0);
		expect(Math.abs(total.left - amount.left - (amount.right - total.right))).toBeLessThan(1);
	});
}

test('January 2018 Form 1707 prints a full-width header and populated payment artwork', async ({ page }) => {
	const print = await printDraft(page, '1707v2018', {
		'frm1707v2018:transactionDate': '2020-08-30', 'frm1707v2018:atc': 'IC110',
		'frm1707v2018:transactionKind': 'cash', 'frm1707v2018:stockRows': '1',
		'frm1707v2018:stockValue1': '1250000', 'frm1707v2018:paymentBank1': 'Sample Bank',
		'frm1707v2018:paymentNumber1': 'CHK-2018', 'frm1707v2018:paymentDate1': '2020-09-01',
		'frm1707v2018:paymentAmount1': '75000.25'
	});
	const front = print.locator('[data-packaged-code="1707v2018"][data-source-page="1"]');
	const alignment = await front.evaluate(element => {
		const paper = element.querySelector('#formPaper > div > table')!.getBoundingClientRect();
		const header = element.querySelector('table.FormHeader')!;
		const bounds = header.getBoundingClientRect();
		const borders = [...header.querySelectorAll('td:not(:last-child)')].map(cell => getComputedStyle(cell).borderRightColor);
		return { rightGap: bounds.right - paper.right, borders };
	});
	expect(Math.abs(alignment.rightGap)).toBeLessThan(1);
	expect(alignment.borders).toEqual(Array(2).fill('rgb(0, 0, 0)'));
	const controls = await front.evaluate(element => {
		const paper = element.querySelector('#formPaper')!;
		const frameRule = getComputedStyle(paper, '::after');
		const fields = ['txtPg1I1Month', 'txtPg1I1Day', 'txtPg1I1Year', 'txtPg1I3Indiv', 'txtPg1I4NoOfSheets']
			.map(id => element.querySelector(`[id="frm1707:${id}"]`)!);
		return {
			frameBorders: [frameRule.borderTopStyle, frameRule.borderRightStyle, frameRule.borderBottomStyle, frameRule.borderLeftStyle],
			fields: fields.map(field => {
				const { height, width, top } = field.getBoundingClientRect();
				return { height, width, top, border: getComputedStyle(field).borderTopStyle };
			})
		};
	});
	expect(controls.frameBorders).toEqual(Array(4).fill('solid'));
	for (const field of controls.fields) {
		expect(field.border).toBe('inset');
		expect(Math.abs(field.height - controls.fields[0].height)).toBeLessThan(1);
	}
	expect(Math.abs(controls.fields[0].width - controls.fields[1].width)).toBeLessThan(1);
	expect(controls.fields[2].width).toBeGreaterThan(controls.fields[1].width);
	expect(Math.abs(controls.fields[2].top - controls.fields[0].top)).toBeLessThan(1);
	const artwork = front.getByRole('img', { name: 'Part III - Details of Payment, items 19–22' });
	await expect(artwork).toBeVisible();
	const embeddedArtwork = (await artwork.getAttribute('src'))?.split(',')[1];
	const bundledArtwork = await readFile(new URL('../../static/forms/business-tax/2550m/2550M_new.jpg', import.meta.url));
	expect(embeddedArtwork === bundledArtwork.toString('base64')).toBe(true);
	await expect(front.getByText(/Machine Validation\/Revenue Official Receipt/)).toBeVisible();
	const details = artwork.locator('..');
	await expect(details.locator('.packaged-stock-payment-item')).toHaveText([
		'19', '19A', '19B', '19C', '19D', '20', '20A', '20B', '20C', '20D',
		'21', '21A', '21B', '21C', '22', '22A', '22B', '22C', '22D'
	]);
	for (const [field, value] of [['Bank', 'Sample Bank'], ['Number', 'CHK-2018'], ['Amount', '75,000.25']]) {
		await expect(details.locator(`[data-packaged-field="frm1707v2018:payment${field}1"]`)).toHaveText(value);
	}
	await expect(details.locator('[data-packaged-field="frm1707v2018:paymentDate1"]')).toHaveText(['09', '01', '2020']);
	const insets = await print.locator('[data-packaged-code="1707v2018"] #formPaper').evaluateAll(papers =>
		papers.map(paper => {
			const bounds = paper.getBoundingClientRect();
			const frame = paper.closest('.withholding-print-page')!.getBoundingClientRect();
			return { left: bounds.left - frame.left, right: frame.right - bounds.right };
		})
	);
	expect(insets).toHaveLength(2);
	expect(Math.abs(insets[0].left - insets[1].left)).toBeLessThan(1);
	expect(Math.abs(insets[0].right - insets[1].right)).toBeLessThan(1);
});

test('April 2021 Form 1707 fills the front frame and keeps the tax rate together', async ({ page }) => {
	const print = await printDraft(page, '1707v2021', {
		'frm1707v2021:transactionDate': '2024-03-10', 'frm1707v2021:atc': 'IC110',
		'frm1707v2021:corporationType': 'domestic', 'frm1707v2021:signatory': 'Jordan Example',
		'frm1707v2021:designation': 'Authorized Representative',
		'frm1707v2021:transactionKind': 'cash', 'frm1707v2021:stockRows': '1',
		'frm1707v2021:stockValue1': '350000', 'frm1707v2021:costRows': '1',
		'frm1707v2021:costAmount1': '125000'
	});
	const front = print.locator('[data-packaged-code="1707v2021"][data-source-page="1"]');
	await expect(front.locator('[id="frm1707:txtPg1Pt4NonIndiv"]')).toHaveValue('Jordan Example');
	await expect(front.locator('[data-packaged-field="frm1707v2021:designation"]')).toHaveText('Authorized Representative');
	await expect(front.locator('[data-packaged-field="frm1707v2021:corporationType"]')).toHaveText('Domestic');
	await expect(print.getByRole('heading', { name: /Return continuation/ })).toHaveCount(0);
	const rate = front.locator('[id="frm1707:txtPg1P2I13AppTaxRate"]');
	await expect(rate).toHaveValue('15');
	const layout = await front.evaluate(element => {
		const paper = element.querySelector('#formPaper')!.getBoundingClientRect();
		const body = element.querySelector('[data-package-root="Page1Content"] > table')!.getBoundingClientRect();
		const header = element.querySelector('table.FormHeader')!.getBoundingClientRect();
		const rateInput = element.querySelector('[id="frm1707:txtPg1P2I13AppTaxRate"]')!;
		const rate = rateInput.getBoundingClientRect();
		const percent = rateInput.nextElementSibling!.getBoundingClientRect();
		const validation = [...element.querySelectorAll('td')].find(cell =>
			cell.firstChild?.textContent?.trim().startsWith('Machine Validation')
		)!.closest('table')!.getBoundingClientRect();
		return {
			rightInset: paper.right - body.right,
			headerGap: body.right - header.right,
			validationGap: body.right - validation.right,
			rateOffset: Math.abs((rate.top + rate.bottom) / 2 - (percent.top + percent.bottom) / 2)
		};
	});
	expect(layout.rightInset).toBeLessThan(4);
	expect(Math.abs(layout.headerGap)).toBeLessThan(1);
	expect(Math.abs(layout.validationGap)).toBeLessThan(4);
	expect(layout.rateOffset).toBeLessThan(2);

	const schedules = print.locator('[data-packaged-code="1707v2021"][data-source-page="2"]');
	await expect(schedules.locator('[id="frm1707:txtPg2P4Sch2TotAmount"]')).toHaveValue('350,000.00');
	await expect(schedules.locator('[id="frm1707:txtPg2P4Sch3TotAmount"]')).toHaveValue('125,000.00');
	const scheduleLayout = await schedules.evaluate(element => {
		const paper = element.querySelector('#formPaper')!.getBoundingClientRect();
		const header = element.querySelector('.FormHeader')!.getBoundingClientRect();
		const amounts = [...element.querySelectorAll(
			'input[id^="frm1707:txtPg2P4Sch1"], input[id*="Sch2TaxBaseSellPrice"], input[id*="Sch3Amount"], input[id$="TotAmount"]'
		)].map(input => input.getBoundingClientRect().right);
		return { width: paper.width, headerInset: paper.right - header.right, amountSpread: Math.max(...amounts) - Math.min(...amounts) };
	});
	const frontWidth = (await front.locator('#formPaper').boundingBox())!.width;
	expect(Math.abs(scheduleLayout.width - frontWidth)).toBeLessThan(1);
	expect(scheduleLayout.headerInset).toBeLessThan(4);
	expect(scheduleLayout.amountSpread).toBeLessThan(2);
	const [amount, count, installmentRate, collectionDate] = await Promise.all(
		['I1SellPrice', 'I4NumInstallments', 'I6ApplcRate', 'I8DateCollection'].map(id =>
			schedules.locator(`[id="frm1707:txtPg2P4Sch1${id}"]`).boundingBox()
		)
	);
	expect(count!.width).toBeLessThan(amount!.width / 2);
	expect(installmentRate!.width).toBeLessThan(amount!.width / 2);
	expect(collectionDate!.width).toBeLessThan(amount!.width / 2);
	expect(Math.abs(count!.width - installmentRate!.width)).toBeLessThan(1);
	expect(Math.abs(count!.width - collectionDate!.width)).toBeLessThan(1);
	await expect(schedules.locator('[id="frm1707:txtPg2P4Sch1I8DateCollection"]')).toHaveCSS('text-align', 'right');
});

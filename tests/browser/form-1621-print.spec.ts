import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const cases = (['letter', 'legal', 'long', 'a4'] as const).flatMap(paper =>
	[5, 6].map(estateCount => ({ paper, estateCount }))
);

for (const { paper, estateCount } of cases) {
	test(`Form 1621 ${paper} prints ${estateCount} estates without a blank page`, async ({ page, context }, testInfo) => {
		const hasAddressOverflow = paper === 'a4' && estateCount === 6;
		const wrapsAddress = estateCount === 5 || hasAddressOverflow;
		const address = wrapsAddress ? '18 Sample Avenue, Barangay Bel-Air, Makati City,' : '18 Sample Avenue, Barangay Bel-Air';
		const addressLine2 = hasAddressOverflow ? 'Metro Manila, National Capital Region, Philippines'
			: wrapsAddress ? 'Metro Manila' : 'Makati City, Metro Manila';
		await page.route('**/__return-print-test', (route) =>
			route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><body></body></html>' })
		);
		await page.goto('/__return-print-test');
		const html = await page.evaluate(async ({ paperSize, count, address, addressLine2 }) => {
			const base = '/src/lib';
			const { buildReturnReport } = await import(`${base}/printing/return-report.ts`);
			const { getWithholdingDefinition, withholdingRowCountKey } = await import(`${base}/forms/withholding/withholding-definitions.ts`);
			const { getFormDefinition } = await import(`${base}/forms/index.ts`);
			const definition = getFormDefinition('1621');
			const withholding = getWithholdingDefinition('1621');
			if (!definition || !withholding) throw new Error('Form 1621 is missing from the form registry.');
			const { prefix } = withholding;
			const values: Record<string, string> = {
				[withholdingRowCountKey(withholding, 'estate-withdrawals')]: String(count),
				[prefix + 'txtYear']: '2026',
				[prefix + 'optQuarter']: 'Q2',
				[prefix + 'optAmend']: 'N',
				[prefix + 'optWithheld']: 'Y',
				[prefix + 'txtTIN1']: '001',
				[prefix + 'txtTIN2']: '234',
				[prefix + 'txtTIN3']: '563',
				[prefix + 'txtBranchCode']: '00008',
				[prefix + 'txtRDOCode']: '040',
				[prefix + 'txtTaxpayerName']: 'Sample Bank',
				[prefix + 'txtAddress']: address,
				[prefix + 'txtAddress2']: addressLine2,
				[prefix + 'txtZipCode']: '1209',
				[prefix + 'txtTelNum']: '0285550148',
				[prefix + 'optCategory']: 'P',
				[prefix + 'txtEmail']: 'accounts@sample.example',
				[prefix + 'txt14']: '10',
				[prefix + 'txt16']: '999',
				[prefix + 'txtPaymentBank25']: 'Sample Bank',
				[prefix + 'txtPaymentNumber25']: '160006789',
				[prefix + 'datePayment25']: '2026-07-12',
				[prefix + 'txtPaymentAmount24']: '0',
				[prefix + 'txtPaymentAmount25']: '50',
				[prefix + 'txtSignatory']: 'Jane Teller',
				[prefix + 'txtReceiptDetails']: 'OR SAMPLE-123'
			};
			for (let row = 1; row <= count; row++) {
				values[prefix + `txtEstateName${row}`] = row === 6
					? 'Estate of the Sixth Decedent'
					: `Estate of Decedent ${row}`;
				values[prefix + `txtEstateTin${row}`] = '123456789';
				values[prefix + `dateOfDeath${row}`] = '2025-12-01';
				values[prefix + `txtWithdrawn${row}`] = '1000';
				values[prefix + `dateWithheld${row}`] = '2026-05-01';
			}
			return buildReturnReport(definition, values, 'Draft', paperSize);
		}, { paperSize: paper, count: estateCount, address, addressLine2 });

		const print = await context.newPage();
		await print.setContent(html);
		await print.emulateMedia({ media: 'print' });
		await print.evaluate(() => document.fonts.ready);
		const artwork = print.locator('[data-form-code="1621"] img[data-form-1621-artwork]');
		await expect(artwork).toHaveCount(2);
		expect(await artwork.evaluateAll(images => images.every(image => image instanceof HTMLImageElement && image.naturalWidth > 1200))).toBe(true);
		const path = testInfo.outputPath(`1621-${paper}.pdf`);
		await print.pdf({ path, preferCSSPageSize: true, printBackground: true, tagged: true });
		const pages = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' })
			.split('\f').slice(0, -1);
		const expectedPages = estateCount === 6 ? 3 : 2;
		expect(pages).toHaveLength(expectedPages);
		for (const [index, contents] of pages.entries()) expect(contents).toContain(`Page ${index + 1} of ${expectedPages}`);
		const field = (id: string) => print.locator(`[data-form-1621-field="${id}"]`);
		await expect(field('optQuarter')).toHaveText('X');
		await expect(field('tin-4')).toHaveAttribute('aria-label', '00008');
		for (const [id, value] of [
			['txtTaxpayerName', 'Sample Bank'],
			['txtAddress', wrapsAddress ? '18 Sample Avenue, Barangay Bel-Air,' : address],
			['txtAddress2', hasAddressOverflow ? 'Makati City, Metro Manila,' : 'Makati City, Metro Manila'],
			['page2-name', 'Sample Bank']
		]) {
			await expect(field(id)).toHaveAttribute('aria-label', value);
			expect(await field(id).locator(':scope > span').allTextContents()).toEqual([...value]);
		}
		await expect(field('txt23')).toHaveAttribute('aria-label', estateCount === 6 ? '350' : '290');
		await expect(field('txt23-centavos')).toHaveAttribute('aria-label', '00');
		await expect(field('txtPaymentAmount24')).toHaveCount(0);
		await expect(field('txtPaymentAmount24-centavos')).toHaveCount(0);
		await expect(field('txtPaymentAmount25')).toHaveAttribute('aria-label', '50');
		await expect(field('txtPaymentAmount25-centavos')).toHaveAttribute('aria-label', '00');
		await expect(field('txt16')).toHaveCount(0);
		await expect(field('txtScheduleTax')).toHaveText(estateCount === 6 ? '360.00' : '300.00');
		expect(pages[0].replace(/\s+/g, '')).toContain('MakatiCity,MetroManila');
		expect(pages[0]).not.toContain('999.00');
		expect(pages[0]).toContain('160006789');
		expect(pages[0]).toContain('Jane Teller');
		expect(pages[0]).toContain('OR SAMPLE-123');
		expect(pages[1]).toContain('Estate of Decedent 5');
		if (estateCount === 6) {
			const table = print.getByRole('table', { name: 'Schedule 1 — Details of tax withheld' });
			const [body, schedule] = await Promise.all([artwork.nth(1).boundingBox(), table.boundingBox()]);
			expect(body).not.toBeNull();
			expect(schedule).not.toBeNull();
			const left = body!.x + body!.width * 17.6 / 612;
			const width = body!.width * (594.45 - 17.6) / 612;
			expect(Math.abs(schedule!.x - left)).toBeLessThan(1);
			expect(Math.abs(schedule!.width - width)).toBeLessThan(1);
			expect(pages[2]).toContain('Estate of the Sixth Decedent');
			expect(pages[2]).toContain('6,000.00');
			expect(pages[2]).toContain('360.00');
			if (hasAddressOverflow) expect(pages[2]).toContain('National Capital Region, Philippines');
		}
	});
}

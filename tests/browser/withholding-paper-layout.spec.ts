import { expect, test } from '@playwright/test';
import { withholdingDefinitions } from '../../src/lib/forms/withholding/withholding-definitions';
import { seedWorkspace, taxpayerId } from './fixtures';

const codes = withholdingDefinitions.map(({ code }) => code).filter(code => !['0605', '0619E', '0619F'].includes(code));

for (const code of ['0605', '0619E', '0619F']) {
	test(`${code} has one continuous rule above Part I`, async ({ page }) => {
		await seedWorkspace(page);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?new=true`);
		const period = page.getByRole('region', { name: 'Return period', exact: true });
		const heading = page.getByRole('region', { name: 'Taxpayer information', exact: true }).locator('header');
		await expect(period).toBeVisible({ timeout: 20000 });
		for (const width of [1440, 850, 390, 320]) {
			await page.setViewportSize({ width, height: 960 });
			await expect(period).toHaveCSS('border-bottom-width', '1px');
			await expect(period.locator(':scope > :last-child')).toHaveCSS('border-bottom-width', '0px');
			await expect(heading).toHaveCSS('border-top-width', '0px');
			if (code === '0605' && width === 1440) {
				await expect(period.locator('.year-end')).toHaveCSS('border-top-width', '1px');
				await expect(period.locator('.year-end')).toHaveCSS('border-left-width', '0px');
			}
		}
	});
}

for (const code of codes) {
	test(`${code} opens a responsive paper form with the printed section order`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 960 });
		await seedWorkspace(page);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?new=true`);
		const sheet = page.locator('.paper-sheet');
		const header = sheet.locator('header').first();
		const title = header.getByRole('heading', { level: 1 });
		await expect(title).toBeVisible({ timeout: 20_000 });
		const period = sheet.getByRole('region', { name: 'Return period', exact: true });
		const taxpayer = sheet.getByRole('region', { name: 'Taxpayer information', exact: true });
		const partTwo = sheet.getByRole('region', { name: /^Part II ·/ });
		await expect(period).toBeVisible();
		await expect(taxpayer.getByRole('heading', { name: 'Part I · Background Information' })).toBeVisible();
		await expect(partTwo).toBeVisible();
		await expect(sheet.getByRole('heading', { level: 1 })).toHaveCount(1);
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: 960 });
			await page.evaluate(() => document.fonts.ready);
			const [heading, masthead, periodBox, taxpayerBox, secondPart] = await Promise.all(
				[title, header, period, taxpayer, partTwo].map(locator => locator.boundingBox())
			);
			const leftPadding = await header.evaluate(element => parseFloat(getComputedStyle(element).paddingLeft));
			expect(heading!.x - masthead!.x).toBeCloseTo(leftPadding, 0);
			await expect(title).toHaveCSS('text-align', 'start');
			expect(periodBox!.y).toBeLessThan(taxpayerBox!.y);
			expect(taxpayerBox!.y).toBeLessThan(secondPart!.y);
			const overflow = await sheet.evaluate(element => {
				const bounds = element.getBoundingClientRect();
				return [...element.querySelectorAll<HTMLElement>('input:not([type=radio]), [role=combobox], output, summary')]
					.flatMap(control => {
						const box = control.getBoundingClientRect();
						const outside = box.left < bounds.left - 1 || box.right > bounds.right + 1;
						return box.width > 0 && outside ? [control.id || control.textContent?.trim()] : [];
					});
			});
			expect(overflow).toEqual([]);
			const profileGrid = await taxpayer.locator('.profile-grid').evaluate(grid => {
				const { left, right } = grid.getBoundingClientRect();
				const rows = new Map<number, DOMRect[]>();
				for (const child of grid.children) {
					const box = child.getBoundingClientRect();
					const top = Math.round(box.top);
					const row = rows.get(top) ?? [];
					row.push(box);
					rows.set(top, row);
				}
				const cellsByRow = [...rows.values()];
				const incompleteRows = cellsByRow.filter((row, index, all) => {
					if (Math.abs(row[0].left - left) > 1 || Math.abs(row.at(-1)!.right - right) > 1) return true;
					const columnGaps = row.slice(1).map((cell, column) => cell.left - row[column].right);
					const preceding = all[index - 1];
					const rowGap = preceding ? row[0].top - preceding[0].bottom : 1;
					return [...columnGaps, rowGap].some(gap => Math.abs(gap - 1) > 0.25);
				}).length;
				return { incompleteRows, widestRow: Math.max(...cellsByRow.map(row => row.length)) };
			});
			expect(profileGrid.incompleteRows, 'background rows fill the sheet with a single divider between adjacent cells').toBe(0);
			if (width === 1440) {
				expect(profileGrid.widestRow).toBeGreaterThanOrEqual(3);
			} else {
				expect(profileGrid.widestRow).toBe(1);
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		}
	});
}

test('1606 groups property identifiers and uses a segmented seller TIN control', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 960 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1606?new=true`);
	await page.getByRole('button', { name: 'Enter property details', exact: true }).click({ timeout: 5000 });
	const drawer = page.getByRole('dialog', { name: 'Property details', exact: true });
	const identifiers = page.locator('[data-property-item="17"]');
	await expect(identifiers.locator('.paper-item-number')).toHaveCount(1, { timeout: 20000 });
	const fields = identifiers.locator('input');
	await expect(fields).toHaveCount(3);
	await drawer.getByRole('textbox', { name: 'Location of property', exact: true }).fill('42 Narra Street');
	await drawer.getByRole('button', { name: 'Update', exact: true }).click();
	await expect(page.getByRole('button', { name: '42 Narra Street', exact: true })).toBeVisible();
	const sellerTin = page.getByRole('textbox', { name: 'Seller TIN', exact: true });
	await sellerTin.fill('12345678900000');
	await sellerTin.blur();
	await expect(sellerTin).toHaveValue('123-456-789-00000');
	await expect(sellerTin).toHaveAttribute('inputmode', 'numeric');
	await page.setViewportSize({ width: 390, height: 960 });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('1606 shows the transaction description and overremittance choices only when applicable', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1606?new=true`);
	const transaction = page.getByRole('combobox', { name: 'Transaction', exact: true });
	const description = page.getByRole('textbox', { name: 'Exempt / other transaction description', exact: true });
	const selectTransaction = async (label: string) => {
		await transaction.evaluate(element => element.scrollIntoView({ block: 'center' }));
		await transaction.click();
		await page.getByRole('option', { name: label, exact: true }).click();
	};
	await selectTransaction('Cash sale');
	await expect(description).toHaveCount(0);
	const installmentCount = page.getByRole('textbox', { name: 'Number of installments', exact: true });
	await expect(installmentCount).toHaveCount(0);
	await expect(page.getByText('Disposition of overremittance', { exact: true })).toHaveCount(0);
	await selectTransaction('Installment sale');
	await installmentCount.fill('4');
	await selectTransaction('Exempt');
	await description.fill('SAMPLE EXEMPT TRANSACTION');
	await selectTransaction('Cash sale');
	await expect(description).toHaveCount(0);
	await selectTransaction('Others');
	await expect(description).toHaveValue('');
	await selectTransaction('Installment sale');
	await expect(installmentCount).toHaveValue('');

	const amended = page.getByRole('radiogroup', { name: 'Amended return?', exact: true });
	const disposition = page.getByRole('radiogroup', { name: 'Disposition of overremittance', exact: true });
	await amended.getByRole('radio', { name: 'Yes', exact: true }).check();
	const previous = page.getByRole('textbox', { name: 'Previously remitted on amended return', exact: true });
	await previous.fill('6000');
	await disposition.getByRole('radio', { name: 'Refund', exact: true }).check();
	await previous.fill('0');
	await expect(disposition).toHaveCount(0);
	await previous.fill('6000');
	await expect(disposition.getByRole('radio', { name: 'Refund', exact: true })).not.toBeChecked();
});

test('revised 1601C aligns paired and standalone amounts at the shorter width', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 960 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1601Cv2018?new=true`);
	await page.getByRole('radiogroup', { name: 'Any tax withheld?' }).getByRole('radio', { name: 'Yes', exact: true }).check();
	const standardAmount = page.locator('[id="frm1601c:txtTax19"]');
	const standardWidthInRem = await standardAmount.evaluate(input =>
		input.parentElement!.getBoundingClientRect().width /
		Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
	);
	expect(standardWidthInRem).toBeCloseTo(12, 1);
	for (const item of ['20', '29']) {
		const row = page.locator(`[data-computation-item="${item}"]`);
		await expect(row.locator('.paper-item-number')).toHaveCount(1);
		const description = row.getByRole('textbox', { name: 'Description', exact: true });
		const amount = row.getByRole('textbox', { name: 'Amount', exact: true });
		await expect(description).toBeVisible();
		await expect.poll(() => row.locator('input').evaluateAll(inputs => new Set(inputs.map(input => input.getBoundingClientRect().y)).size)).toBe(1);
		const standardBox = (await standardAmount.boundingBox())!;
		const amountBox = (await amount.boundingBox())!;
		expect(amountBox.width, `Item ${item} amount width`).toBeCloseTo(standardBox.width, 1);
		expect(amountBox.x + amountBox.width, `Item ${item} right edge`).toBeCloseTo(standardBox.x + standardBox.width, 1);
	}
	const amended = page.getByRole('radiogroup', { name: 'Amended return?', exact: true });
	const prior = page.locator('[id="frm1601c:txtTax28"]');
	await expect(prior).toHaveCount(0);
	await amended.getByRole('radio', { name: 'Yes', exact: true }).check();
	await prior.fill('100');
	await prior.blur();
	await expect(prior).toHaveValue('100.00');
	await amended.getByRole('radio', { name: 'No', exact: true }).check();
	await expect(prior).toHaveCount(0);
	await amended.getByRole('radio', { name: 'Yes', exact: true }).check();
	await expect(prior).toHaveValue('100.00');
});

test('revised 1601C links a zero-compensation error to the editable amount', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1601Cv2018?new=true`);
	await page.getByRole('radiogroup', { name: 'Any tax withheld?' }).getByRole('radio', { name: 'Yes', exact: true }).check();
	await page.locator('[id="frm1601c:txtTax25"]').fill('100');
	const validate = page.getByRole('button', { name: 'Validate', exact: true });
	await validate.click();
	const issue = page.getByRole('link', { name: 'Total compensation: Enter total compensation greater than zero.', exact: true });
	await expect(issue).toBeVisible();
	await issue.click();
	const compensation = page.locator('[id="frm1601c:txtTax14"]');
	await expect(compensation).toBeFocused();
	await compensation.fill('500');
	await validate.click();
	await expect(issue).toHaveCount(0);
});

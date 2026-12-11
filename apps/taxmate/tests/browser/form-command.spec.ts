import { expect, test } from '@playwright/test';
import { goToReturnPage, returnRowMenuItem, seedWorkspace, taxpayerId } from './fixtures';

const tablePath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

test('form command shows filing restrictions without disabling form selection', async ({ page }, testInfo) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Create a tax return' });
	const search = dialog.getByRole('combobox', { name: 'Search BIR forms' });
	const unavailable = 'BIR submission unavailable';
	const manualFiling = 'Manual filing at 0.1%';

	for (const code of ['1621', '2200Av2020', '2200ANv2018', '2200Mv2018', '2200Pv2020', '2552', '2552v2018']) {
		await search.fill(code);
		const form = dialog.getByRole('option', { name: new RegExp(`^BIR Form ${code}\\b`) });
		await expect(form).toBeEnabled();
		await expect(form.getByText(code.startsWith('2552') ? manualFiling : unavailable, { exact: true })).toBeVisible();
	}

	await search.fill('2200A');
	const olderForm = dialog.getByRole('option', { name: /^BIR Form 2200A\b/ });
	await expect(olderForm).toBeVisible();
	await expect(olderForm.getByText(unavailable, { exact: true })).toHaveCount(0);

	await search.fill('2200');
	const revisedForm = dialog.getByRole('option', { name: /^BIR Form 2200ANv2018\b/ });
	const description = revisedForm.getByText(/Excise Tax Return for Automobiles/);
	const category = revisedForm.getByText('Excise Tax', { exact: true });
	const notice = revisedForm.getByText(unavailable, { exact: true });
	await expect(notice).toBeVisible();
	const [descriptionBox, categoryBox, noticeBox] = await Promise.all([description, category, notice].map(part => part.boundingBox()));
	expect(categoryBox!.y).toBeGreaterThanOrEqual(descriptionBox!.y + descriptionBox!.height);
	expect(Math.abs(categoryBox!.y - noticeBox!.y)).toBeLessThanOrEqual(2);
	expect(noticeBox!.x).toBeGreaterThan(categoryBox!.x);
	await revisedForm.hover();
	await expect(revisedForm).toHaveAttribute('aria-selected', 'true');
	await dialog.screenshot({ path: testInfo.outputPath('form-picker-excise-desktop.png'), animations: 'disabled' });

	await search.fill('1621');
	await dialog.screenshot({ path: testInfo.outputPath('form-filing-badge-desktop.png'), animations: 'disabled' });
	await page.setViewportSize({ width: 390, height: 900 });
	const badge = dialog.getByText(unavailable, { exact: true });
	await expect(badge).toBeInViewport({ ratio: 1 });
	await dialog.screenshot({ path: testInfo.outputPath('form-filing-badge-narrow.png'), animations: 'disabled' });
	await search.press('Enter');
	await expect(page).toHaveURL(`${tablePath}/1621?new=true`);
});

test('Form 1621 keeps the Signatory dates together and aligns the controls', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1080, height: 900 });
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	await page.getByRole('combobox', { name: 'Search BIR forms' }).fill('1621');
	await page.getByRole('option', { name: /^BIR Form 1621\b/ }).click();
	const section = page.locator('section[aria-labelledby="return-signatory"]');
	const name = section.getByRole('textbox', { name: 'Printed name, designation and TIN' });
	const accreditation = section.getByRole('textbox', { name: 'Accreditation or attorney’s roll number' });
	const issue = section.getByRole('group', { name: 'Accreditation issue date' });
	const expiry = section.getByRole('group', { name: 'Accreditation expiry date' });
	await expect(section).toBeVisible({ timeout: 15_000 });
	const [a, b, c, d] = await Promise.all([name, accreditation, issue, expiry].map(field => field.boundingBox()));
	expect(Math.abs(a!.y + a!.height - b!.y - b!.height)).toBeLessThanOrEqual(1);
	expect(c!.y).toBeGreaterThan(b!.y);
	expect(Math.abs(c!.y - d!.y)).toBeLessThanOrEqual(1);
	expect(c!.x).toBeLessThan(d!.x);
	await section.screenshot({ path: testInfo.outputPath('1621-signatory.png'), animations: 'disabled' });
	await page.setViewportSize({ width: 390, height: 900 });
	await expect.poll(() => section.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
	await section.screenshot({ path: testInfo.outputPath('1621-signatory-narrow.png'), animations: 'disabled' });
});

test('Form 1621 opens and saves a draft in the eBIRForms editor', async ({ page }, testInfo) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const search = page.getByRole('combobox', { name: 'Search BIR forms' });
	await search.fill('1621');
	const option = page.getByRole('option', { name: /^BIR Form 1621\b/ });
	await expect(option).toBeVisible();
	await search.press('Enter');
	await expect(page).toHaveURL(`${tablePath}/1621?new=true`);
	await expect(page.getByText('January 2019', { exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Part III · Details of payment', exact: true })).toHaveCount(0);
	await expect(page.getByText('Example Services Corporation', { exact: true }).first()).toBeVisible();
	await page.locator('[id="frm1621:txtYear"]').fill('2025');
	await page.getByRole('combobox', { name: 'Quarter', exact: true }).click();
	await page.getByRole('option', { name: 'First Quarter', exact: true }).click();
	const withheld = page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true });
	await withheld.getByRole('radio', { name: 'Yes', exact: true }).check();
	await goToReturnPage(page, 2);
	await page.locator('summary').filter({ hasText: 'Schedule 1 · Details of tax withheld' }).click();
	await page.getByRole('button', { name: /^Add line item to Schedule 1/ }).click();
	const line = page.getByRole('dialog', { name: 'New line item' });
	await line.getByRole('textbox', { name: 'Name of estate' }).fill('Estate of Sample');
	await line.getByRole('textbox', { name: 'Estate TIN' }).fill('00123456300008');
	for (const [label, month, day, year] of [
		['Date of death', '12', '31', '2024'],
		['Date withheld', '03', '15', '2025']
	]) {
		const date = line.getByRole('group', { name: label, exact: true });
		await date.getByRole('spinbutton', { name: 'Month', exact: true }).fill(month);
		await date.getByRole('spinbutton', { name: 'Day', exact: true }).fill(day);
		await date.getByRole('spinbutton', { name: 'Year', exact: true }).fill(year);
	}
	await line.getByRole('textbox', { name: 'Withdrawn amount' }).fill('1000');
	await line.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(line).toBeHidden();
	await goToReturnPage(page, 1);
	await expect(page.locator('[id="frm1621:txt13Tax"]')).toContainText('60.00');
	await page.getByRole('textbox', { name: 'First-month remittance', exact: true }).fill('15');
	await expect(page.locator('[id="frm1621:txt23"]')).toContainText('45.00');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	const saved = await returnRowMenuItem(page, /^Edit BIR Form 1621, 2025Q/);
	await expect(saved).toBeVisible();
	await expect(page.getByRole('menuitem', { name: 'Print PDF', exact: true })).toBeVisible();
	await expect(page.getByRole('menuitem', { name: /Submit to BIR|Prepare locally/ })).toHaveCount(0);
	await saved.click();
	await expect(page.locator('[id="frm1621:txtYear"]')).toHaveValue('2025');
	await expect(page.locator('[id="frm1621:txt23"]')).toContainText('45.00');
	const paper = page.locator('.paper-sheet');
	await paper.locator('[data-return-page="1"]').screenshot({ path: testInfo.outputPath('1621-summary-desktop.png') });
	await goToReturnPage(page, 2);
	await expect(page.getByRole('list', { name: /Schedule 1.*line items/ })).toContainText('Estate of Sample');
	await paper.locator('[data-return-page="2"]').screenshot({ path: testInfo.outputPath('1621-schedule-desktop.png') });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 390, height: 900 });
	const mobileNavigation = page.getByRole('banner', { name: 'Mobile navigation' });
	await expect(mobileNavigation.getByRole('link', { name: 'Tax Returns' })).toBeVisible();
	for (const number of [2, 1]) {
		await goToReturnPage(page, number);
		const formPage = paper.locator(`[data-return-page="${number}"]`);
		await expect.poll(() => formPage.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
		await formPage.screenshot({ path: testInfo.outputPath(`1621-page-${number}-narrow.png`), animations: 'disabled' });
	}
});

test('form command drawer reaches both edges of a narrow window', async ({ page }) => {
	await page.setViewportSize({ width: 428, height: 900 });
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Create a tax return' });
	await expect(dialog).toBeVisible();
	await expect.poll(async () => {
		const bounds = await dialog.boundingBox();
		return bounds && [bounds.x, bounds.x + bounds.width];
	}).toEqual([0, 428]);
	const form = dialog.getByRole('option', { name: /^BIR Form 0619E\b/ });
	const formType = form.getByText('Withholding Tax', { exact: true });
	await expect(formType).toBeInViewport({ ratio: 1 });
	await expect(formType).toHaveCSS('white-space', 'nowrap');
});

test('form command lists forms in ascending form number order', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const search = page.getByRole('combobox', { name: 'Search BIR forms' });
	const paymentForm = page.getByRole('option', { name: /BIR Form 0605/ });
	const formNumbers = page.getByRole('listbox', { name: 'BIR forms' })
		.getByText(/^BIR Form \w+$/);
	await expect(formNumbers.first()).toHaveText('BIR Form 0605');
	const allForms = await formNumbers.allTextContents();
	expect(allForms).toEqual([...allForms].sort());

	await search.fill('0605');
	const paymentType = paymentForm.getByText('Payment', { exact: true });
	await expect(paymentType).toBeVisible();
	await expect(paymentType).toHaveCSS('white-space', 'nowrap');

	await search.fill('withholding tax');
	await expect(paymentForm).toHaveCount(0);
	await expect(formNumbers.first()).toHaveText('BIR Form 0619E');
	const withholdingForms = await formNumbers.allTextContents();
	expect(withholdingForms).toEqual([...withholdingForms].sort());
});

test('form command highlights fuzzy matches in codes, titles, and categories', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Create a tax return' });
	const search = dialog.getByRole('combobox', { name: 'Search BIR forms' });
	const form = dialog.getByRole('option', { name: /^BIR Form 1601EQ\b/ });
	await expect(form.locator('mark')).toHaveCount(0);

	for (const query of ['1601‑EQ', '16EQ', 'remttnce', 'wthldng', '16EQ wthldng']) {
		await search.fill(query);
		await expect(form).toBeVisible();
		await expect.poll(async () => (await form.locator('mark').allTextContents()).join('').toLowerCase())
			.toBe(query.toLowerCase().replace(/[\s‑]/g, ''));
	}

	await search.clear();
	await expect(form.locator('mark')).toHaveCount(0);
});

test('form command filters, handles no matches, and creates with the keyboard', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const search = page.getByRole('combobox', { name: 'Search BIR forms' });
	await expect(search).toBeFocused();
	for (const query of ['1601eq', 'quarterly remittance', 'withholding tax']) {
		await search.fill(query);
		if (query === '1601eq') await expect(page.getByRole('option')).toHaveCount(1);
		else expect(await page.getByRole('option').count()).toBeGreaterThan(1);
	}
	await search.fill('nonexistent');
	await expect(page.getByText('No matching forms')).toBeVisible();
	await search.press('Enter');
	await expect(page.getByRole('dialog')).toBeVisible();
	await search.fill('withholding tax');
	const selectedForm = page.getByRole('option', { selected: true });
	await expect(selectedForm).toHaveAccessibleName(/^BIR Form 0619E\b/);
	await search.press('ArrowDown');
	await expect(selectedForm).toHaveAccessibleName(/^BIR Form 0619F\b/);
	await search.press('ArrowUp');
	await expect(selectedForm).toHaveAccessibleName(/^BIR Form 0619E\b/);
	await search.fill('16eq');
	await expect(selectedForm).toHaveAccessibleName(/^BIR Form 1601EQ\b/);
	await search.press('Enter');
	await expect(page.getByRole('heading', { name: /^Quarterly Remittance Return/ })).toBeVisible();
	await page.getByRole('link', { name: '← Back to forms', exact: true }).click();
	await expect(page.getByRole('row')).toHaveCount(2);
});

for (const theme of ['light', 'dark']) {
	for (const width of [1440, 390]) {
		test(`form command resets and dismisses at ${width}px in ${theme}`, async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: 900 });
			await seedWorkspace(page, theme);
			await page.goto(tablePath);
			const trigger = page.getByRole('button', { name: 'Create return', exact: true });
			await trigger.click();
			const search = page.getByRole('combobox', { name: 'Search BIR forms' });
			await expect(search).toBeFocused();
			await expect(page.getByRole('option').first()).toBeInViewport();
			const options = page.getByRole('option');
			const typeColors = await Promise.all(['Payment', 'Withholding Tax', 'Individual Income Tax'].map(type =>
				options.getByText(type, { exact: true }).first().evaluate(badge => getComputedStyle(badge).backgroundColor)
			));
			expect(new Set(typeColors).size).toBe(3);
			const dialog = page.getByRole('dialog');
			await dialog.evaluate(async element => {
				await Promise.all(element.getAnimations().map(animation => animation.finished));
			});
			const searchBox = await search.boundingBox();
			const dialogBox = await dialog.boundingBox();
			expect(searchBox!.y - dialogBox!.y).toBeLessThanOrEqual(24);
			if (width === 1440) {
				expect(dialogBox!.width).toBeGreaterThanOrEqual(710);
			}
			expect(dialogBox!.height).toBeGreaterThanOrEqual(580);
			await expect(options.nth(5)).toBeInViewport({ ratio: 1 });
			await expect(dialog.getByRole('button', { name: 'Create return', exact: true })).toBeVisible();
			// The entire 3px soft focus ring must fit every clipping ancestor.
			expect(await search.evaluate(input => {
				const rect = input.getBoundingClientRect();
				for (let parent = input.parentElement; parent; parent = parent.parentElement) {
					const style = getComputedStyle(parent);
					const bounds = parent.getBoundingClientRect();
					if (/(auto|scroll|hidden|clip)/.test(style.overflowY) && (rect.top - 3 < bounds.top || rect.bottom + 3 > bounds.bottom)) return false;
					if (/(auto|scroll|hidden|clip)/.test(style.overflowX) && (rect.left - 3 < bounds.left || rect.right + 3 > bounds.right)) return false;
				}
				return true;
			})).toBe(true);
			await page.screenshot({ path: testInfo.outputPath(`form-command-${theme}-${width}.png`), animations: 'disabled' });
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
			await search.fill('nonexistent');
			await search.press('Escape');
			await expect(page.getByRole('dialog')).toBeHidden();
			await expect(trigger).toBeFocused();
			await trigger.click();
			await expect(search).toHaveValue('');
			await page.getByRole('option', { name: /^BIR Form 1601EQ\b/ }).click();
			await expect(page.getByRole('heading', { name: /^Quarterly Remittance Return/ })).toBeVisible();
		});
	}
}

for (const viewport of [{ width: 800, height: 360 }, { width: 600, height: 320 }]) {
	test(`command footer stays visible in a short ${viewport.width}px window`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await seedWorkspace(page);
		await page.goto(tablePath);
		await page.getByRole('button', { name: 'Create return', exact: true }).click();
		const dialog = page.getByRole('dialog');
		const footer = dialog.getByRole('button', { name: 'Create return', exact: true });
		await expect(footer).toBeInViewport({ ratio: 1 });
		const footerBox = await footer.boundingBox();
		const dialogBox = await dialog.boundingBox();
		expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(dialogBox!.y + dialogBox!.height);
	});
}

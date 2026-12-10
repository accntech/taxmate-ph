import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

test('adds withholding claims inside an income tax return and saves them to its linked SAWT', async ({ page }) => {
	const forms = `/ebirforms/taxpayers/${taxpayerId}/forms`;
	const url = `${forms}/1701A?return=income`;
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'income', taxpayerId, formCode: '1701A', returnPeriod: '2025', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: { 'frm1701A:txtYear': '2025', 'frm1701A:txtMonth': '12', 'frm1701A:txt59A': '50', 'frm1701A:txt60A': '300' }
	}], { persistReturns: true });
	await page.goto(url);
	const section = page.getByRole('region', { name: 'Withholding items', exact: true });
	const add = section.getByRole('button', { name: 'Add withholding item', exact: true });
	await expect(add).toBeVisible({ timeout: 15_000 });
	await goToReturnPage(page, 2);
	const returnCredits = page.locator('[id="frm1701A:txt64A"]');
	const fourthQuarter = page.locator('[id="frm1701A:txt60A"]');
	const earlierQuarters = page.locator('[id="frm1701A:txt59A"]');
	for (const [name, tin, income] of [['First Client', '999002222', '10000'], ['Second Client', '999003333', '5000']]) {
		await add.click();
		const sheet = page.getByRole('dialog', { name: 'Add withholding item', exact: true });
		await sheet.getByLabel('Registered name', { exact: true }).fill(name);
		await sheet.getByLabel('TIN / branch', { exact: true }).fill(tin);
		await sheet.getByRole('combobox', { name: 'ATC', exact: true }).click();
		const search = page.getByPlaceholder('Search code or income');
		await search.fill('WI010');
		await search.press('Enter');
		await sheet.getByLabel('Income payment', { exact: true }).fill(income);
		await sheet.getByLabel('Tax rate (%)', { exact: true }).fill('2');
		if (name === 'Second Client') {
			await sheet.getByRole('combobox', { name: 'Return credit line' }).click();
			await page.getByRole('option', { name: /first three|prior|earlier/i }).click();
		}
		await sheet.getByRole('button', { name: 'Add item', exact: true }).click();
		await expect(section.getByText(name, { exact: true })).toBeVisible();
		await expect(returnCredits).toHaveText(name === 'First Client' ? '₱250' : '₱300');
		await expect(fourthQuarter).toHaveJSProperty('tagName', 'OUTPUT');
		await expect(fourthQuarter).toHaveText('₱200');
		if (name === 'First Client') await expect(earlierQuarters).toHaveValue('50');
		else await expect(earlierQuarters).toHaveText('₱100');
		expect(new URL(page.url()).pathname).toBe(`${forms}/1701A`);
	}
	const storedClaims = () => page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1') || '{"entries":[]}').entries.length);
	expect(await storedClaims()).toBe(0);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(forms);
	expect(await storedClaims()).toBe(2);
	await page.goto(url);
	await goToReturnPage(page, 2);
	await expect(section.getByText('First Client', { exact: true })).toBeVisible();
	await expect(section.getByText('Second Client', { exact: true })).toBeVisible();
	await section.getByRole('button', { name: 'Edit First Client', exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'Edit withholding item', exact: true });
	await editor.getByLabel('Tax rate (%)', { exact: true }).fill('3');
	await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(section.getByLabel('Total withholding', { exact: true })).toContainText('300.00');
	await section.getByRole('button', { name: 'Edit First Client', exact: true }).click();
	await editor.getByLabel('Tax rate (%)', { exact: true }).fill('3');
	await editor.getByRole('button', { name: 'Update', exact: true }).click();
	await expect(section.getByLabel('Total withholding', { exact: true })).toContainText('400.00');
	await expect(returnCredits).toHaveText('₱400');
	await section.getByRole('button', { name: 'Edit Second Client', exact: true }).click();
	await editor.getByRole('button', { name: 'Remove item', exact: true }).click();
	await expect(earlierQuarters).toHaveText('₱0');
	await expect(returnCredits).toHaveText('₱300');
	await section.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(returnCredits).toHaveText('₱400');
	await page.getByRole('button', { name: 'Save draft and open SAWT', exact: true }).click();
	const ledger = page.getByRole('region', { name: 'Recipient records table' });
	await expect(ledger.getByRole('link', { name: 'First Client', exact: true })).toHaveCount(1);
	await expect(ledger.getByRole('link', { name: 'Second Client', exact: true })).toHaveCount(1);
	await expect(ledger.getByRole('row').filter({ hasText: 'First Client' })).toContainText('300.00');
});

test('automatically updates and clears the single withholding credit on Form 2551Q', async ({ page }) => {
	const forms = `/ebirforms/taxpayers/${taxpayerId}/forms`;
	const url = `${forms}/2551Qv2018?return=percentage`;
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'percentage', taxpayerId, formCode: '2551Qv2018', returnPeriod: '2025Q1', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: { 'frm2551Qv2018:forThe': 'Y', 'frm2551Qv2018:txtYear': '2025', 'frm2551Qv2018:qtr': '1' }
	}], { persistReturns: true });
	await page.goto(url);
	const section = page.getByRole('region', { name: 'Withholding items', exact: true });
	await section.getByRole('button', { name: 'Add withholding item', exact: true }).click({ timeout: 15_000 });
	const sheet = page.getByRole('dialog', { name: 'Add withholding item', exact: true });
	await expect(sheet.getByRole('combobox', { name: 'Return credit line' })).toHaveCount(0);
	await sheet.getByLabel('Registered name', { exact: true }).fill('Withholding Client');
	await sheet.getByLabel('TIN / branch', { exact: true }).fill('999002222');
	await sheet.getByRole('combobox', { name: 'ATC', exact: true }).click();
	const search = page.getByPlaceholder('Search code or income');
	await search.fill('WB080');
	await search.press('Enter');
	await sheet.getByLabel('Income payment', { exact: true }).fill('3775');
	await sheet.getByLabel('Tax rate (%)', { exact: true }).fill('2');
	await sheet.getByRole('button', { name: 'Add item', exact: true }).click();
	const credit = page.locator('[id="frm2551Qv2018:txt15"]');
	await expect(credit).toHaveText(/75\.50/);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(forms);
	await page.goto(url);
	await section.getByRole('button', { name: 'Edit Withholding Client', exact: true }).click();
	await page.getByRole('dialog', { name: 'Edit withholding item', exact: true }).getByRole('button', { name: 'Remove item', exact: true }).click();
	await expect(credit).toHaveText(/^\s*(?:₱\s*)?0(?:\.00)?\s*$/);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(forms);
	const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns.find((record: { id: string }) => record.id === 'percentage'));
	expect(Number(saved.values['frm2551Qv2018:txt15'])).toBe(0);
});

test('opens the native VAT withholding schedule from the return’s withholding action', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const url = `/ebirforms/taxpayers/${taxpayerId}/forms/2550Qv2024?return=vat`;
	await seedWorkspace(page, 'dark', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'vat', taxpayerId, formCode: '2550Qv2024', returnPeriod: '2025Q1', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000,
		values: { 'frm2550qv2024:txtYearNo2': '2025', 'frm2550qv2024:optAmend': 'Y', 'frm2550qv2024:OptQuarter': '1' }
	}], { persistReturns: true });
	await page.goto(url);
	const section = page.getByRole('region', { name: 'Withholding items', exact: true });
	await section.getByRole('button', { name: 'Add withholding item', exact: true }).click();
	const schedule = page.getByRole('dialog', { name: 'Schedule 3 — Creditable VAT withheld', exact: true });
	await expect(schedule).toBeVisible();
	await expect(schedule.getByRole('textbox', { name: 'Withholding agent', exact: true })).toBeEditable();
	await expect(page).toHaveURL(/\/forms\/2550Qv2024\?/);
	await schedule.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(schedule).toBeHidden();
});

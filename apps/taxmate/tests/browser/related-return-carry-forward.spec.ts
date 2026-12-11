import { expect, test } from '@playwright/test';
import type { ExternalFilingEvent } from '../../src/lib/ebirforms/created-returns';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const list = `/ebirforms/taxpayers/${taxpayerId}/forms`;
const code = '1701Qv2018';
const outputDirectory = process.env.TAXMATE_CARRY_FORWARD_SCREENSHOTS;

test('pending withholding payments lead recorded payments and apply to the draft after confirmation', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 920 });
	await seedWorkspace(page, 'light', 'loaded', {}, [], { persistReturns: true });
	await page.goto(list);
	const filings: ExternalFilingEvent[] = ['01', '02'].map(month => ({
		id: month, source: 'external', channel: 'efps', workingCopyId: month, previousUpdatedAt: 1,
		formCode: '0619E', returnPeriod: `2026${month}`, tin: '001234563', branch: '00008', amended: false,
		submittedAt: Date.parse(`2026-0${month === '01' ? '2' : '3'}-10T09:15:00+08:00`),
		snapshot: { version: 1, periodStart: `2026-${month}-01`, periodEnd: `2026-${month}-${month === '01' ? '31' : '28'}`,
			identity: {}, fields: { 'frm0619E:txtTax14': month === '01' ? '5000' : '2800' } },
		...(month === '01' && { payment: { taxPaid: '5000', penaltiesPaid: '0', paidOn: '2026-02-09' } })
	}));
	await page.evaluate(externalFilings => {
		const key = 'ebirforms-created-returns-v1';
		const data = JSON.parse(localStorage.getItem(key) ?? '{}');
		localStorage.setItem(key, JSON.stringify({ ...data, externalFilings }));
	}, filings);
	await page.goto(`${list}/1601EQ?new=true`);
	await page.getByRole('combobox', { name: 'Quarter', exact: true }).click();
	await page.getByRole('option', { name: 'First Quarter', exact: true }).dispatchEvent('click');
	const related = page.getByRole('region', { name: 'Related returns' });
	const amounts = related.getByRole('list', { name: 'Amounts from related returns' }).getByRole('listitem');
	const summary = related.locator('summary');
	await expect(summary).toContainText('1 payment to confirm');
	await expect(related.getByRole('button', { name: /Confirm payment for Item 21/ })).toBeHidden();
	await summary.focus();
	await page.keyboard.press('Enter');
	await expect(amounts).toHaveCount(2);
	await expect(amounts.first()).toContainText('Item 21');
	await expect(related.getByRole('heading', { name: '1 payment to confirm' })).toBeVisible();
	await expect(amounts.first()).toContainText('Payment not verified');
	await expect(amounts.last()).toContainText('Applied from recorded payment');
	await amounts.first().getByRole('button', { name: /Confirm payment for Item 21/ }).click();
	const dialog = page.getByRole('dialog', { name: 'Confirm payment amount' });
	await dialog.getByLabel('Tax amount actually paid').fill('2600');
	await dialog.getByRole('button', { name: 'Use confirmed amount' }).click();
	await expect(amounts.last()).toContainText('Payment confirmed in this draft');
	await expect(amounts.last()).toContainText('₱2,600.00');
});

test('record a filing date, start an amendment and carry income into the next quarter', async ({ page }, testInfo) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 1280, height: 960 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerName: 'Carry Forward QA' }, [], { persistReturns: true });
	await page.goto(`${list}/${code}?new=true`);
	await page.getByRole('radio', { name: 'First quarter', exact: true }).check();
	await page.getByRole('radio', { name: 'Professional', exact: true }).check();
	await page.getByLabel('Alphanumeric tax code (ATC)*', { exact: true }).selectOption('II017');
	await goToReturnPage(page, 2);
	const receipts = page.locator('[id="frm1701q:txt47A"]');
	await receipts.fill('80000');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();

	const row = page.getByRole('row').filter({ hasText: code });
	await row.getByRole('button', { name: /^More actions/ }).click();
	await page.getByRole('menuitem', { name: 'Set manual submission date' }).click();
	const dialog = page.getByRole('dialog', { name: 'Set manual submission date' });
	await dialog.getByRole('combobox', { name: 'Filing method' }).click();
	await page.getByRole('option', { name: 'eFPS', exact: true }).dispatchEvent('click');
	await expect(dialog.getByRole('combobox', { name: 'Filing method' })).toHaveText('eFPS');
	const date = dialog.getByRole('group', { name: 'Date submitted', exact: true });
	for (const [label, value] of [['Month', '05'], ['Day', '10'], ['Year', '2026']]) {
		await date.getByRole('spinbutton', { name: label, exact: true }).fill(value);
	}
	const time = dialog.getByRole('group', { name: 'Time submitted', exact: true });
	for (const [label, value] of [['Hour', '09'], ['Minute', '15'], ['Second', '00']]) {
		await time.getByLabel(label, { exact: true }).fill(value);
	}
	await time.getByLabel('AM or PM', { exact: true }).press('a');
	await page.screenshot({ path: outputDirectory ? `${outputDirectory}/taxmate-manual-filing-browser.png` : testInfo.outputPath('manual-filing.png'), animations: 'disabled' });
	await dialog.getByRole('button', { name: 'Save submission' }).click();
	await expect(row).toContainText('Submitted');

	await page.goto(`${list}/${code}?new=true`);
	await page.getByRole('radio', { name: 'First quarter', exact: true }).check();
	const related = page.getByRole('region', { name: 'Related returns' });
	const summary = related.locator('summary');
	await expect(summary).toContainText('Amendment selected');
	await summary.click();
	await expect(related).toContainText('A prior submission matches this filing');
	await expect(page.getByRole('radiogroup', { name: 'Amended return?' }).getByRole('radio', { name: 'Yes' })).toBeChecked();
	await page.screenshot({ path: outputDirectory ? `${outputDirectory}/taxmate-amendment-browser.png` : testInfo.outputPath('amendment.png'), animations: 'disabled' });
	await page.getByRole('radio', { name: 'Second quarter', exact: true }).check();
	await page.getByRole('radio', { name: 'Professional', exact: true }).check();
	await page.getByLabel('Alphanumeric tax code (ATC)*', { exact: true }).selectOption('II017');
	await expect(summary).toContainText('1 amount in this draft');
	await expect(related.getByRole('button', { name: /Go to Item 50/ })).toBeHidden();
	await summary.click();
	await expect(related).toContainText('Brought forward from filed returns');
	await expect(related.getByRole('button', { name: 'Apply suggested amounts' })).toHaveCount(0);
	await related.getByRole('button', { name: /Go to Item 50/ }).click();
	const priorIncome = page.locator('[id="frm1701q:txt50A"]');
	await expect(priorIncome).toBeFocused();
	await expect(priorIncome).toHaveValue(/80,?000/);
	await page.screenshot({ path: outputDirectory ? `${outputDirectory}/taxmate-carry-forward-browser.png` : testInfo.outputPath('carry-forward.png'), animations: 'disabled' });
	await priorIncome.fill('75000');
	await expect(priorIncome).toHaveValue(/75,?000/);
	await expect(related).toContainText('Edited in this draft');
});

test('preparing an open draft rechecks a submission recorded in a second window', async ({ page, context }) => {
	test.setTimeout(60_000);
	const second = await context.newPage();
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, {
		persistReturns: true, defaultReturnValues: { 'frm1601EQ:txtTotalAmountDue': '1234.56' }
	});
	await seedWorkspace(second, 'light', 'loaded', {}, undefined, { persistReturns: true });
	await page.goto(list);
	await expect(page.getByRole('row').filter({ hasText: '1601EQ' })).toHaveCount(1, { timeout: 20_000 });

	await second.goto(`${list}/1601EQ?new=true`);
	await second.getByRole('combobox', { name: 'Quarter', exact: true }).click();
	await second.getByRole('option', { name: 'Second Quarter', exact: true }).dispatchEvent('click');
	await second.getByRole('button', { name: 'Save draft', exact: true }).click();
	const rows = second.getByRole('row').filter({ hasText: '1601EQ' });
	await expect(rows).toHaveCount(2);
	await rows.filter({ hasText: '₱0' }).getByRole('button', { name: /^More actions/ }).click();
	await second.getByRole('menuitem', { name: 'Set manual submission date' }).click();
	const dialog = second.getByRole('dialog', { name: 'Set manual submission date' });
	await dialog.getByRole('combobox', { name: 'Filing method' }).click();
	await second.getByRole('option', { name: 'eFPS', exact: true }).dispatchEvent('click');
	await expect(dialog.getByRole('combobox', { name: 'Filing method' })).toHaveText('eFPS');
	const date = dialog.getByRole('group', { name: 'Date submitted', exact: true });
	for (const [label, value] of [['Month', '08'], ['Day', '10'], ['Year', '2026']]) {
		await date.getByRole('spinbutton', { name: label, exact: true }).fill(value);
	}
	const time = dialog.getByRole('group', { name: 'Time submitted', exact: true });
	for (const [label, value] of [['Hour', '09'], ['Minute', '15'], ['Second', '00']]) {
		await time.getByLabel(label, { exact: true }).fill(value);
	}
	await time.getByLabel('AM or PM', { exact: true }).press('a');
	await dialog.getByRole('button', { name: 'Save submission' }).click();
	await expect(dialog).toBeHidden();

	const stale = page.getByRole('row').filter({ hasText: '1601EQ' });
	await stale.getByRole('button', { name: /^More actions/ }).click();
	await page.getByRole('menuitem', { name: /^(Prepare locally|Submit to BIR)$/ }).click({ timeout: 7000 });
	await expect(page.getByText('A submission already exists for this filing.', { exact: false })).toBeVisible();
});

test('UI bridge commits a fixed-month annual filing year', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [], { persistReturns: true, uiAgent: true });
	await page.goto(`${list}/1701v2018?new=true`);
	await page.waitForFunction(() => Reflect.get(window, 'uiAgentReady'));
	await expect(page.getByRole('group', { name: 'Filing period' }).getByRole('spinbutton', { name: 'Year' })).toBeVisible();
	const year = await page.evaluate(async () => {
		const request = Reflect.get(window, 'sendUiAgentRequest');
		const reply = await request({ method: 'query', text: 'Year' });
		const field = reply.result.controls.find((control: { target: string }) => /^Year(?: \[\d+\])?$/.test(control.target));
		const result = await request({ method: 'act', action: 'set_value', target: field.target, args: { value: '2024' } });
		await request({ method: 'act', action: 'press', target: 'Next page' });
		return result;
	});
	expect(year.ok).toBe(true);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page.getByRole('row').filter({ hasText: '1701v2018' }).getByRole('cell', { name: '2024', exact: true })).toBeVisible();
});

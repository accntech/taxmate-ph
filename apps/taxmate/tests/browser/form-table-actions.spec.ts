import { expect, test, type Page } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId } from './fixtures';
const tablePath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

test('Form type search narrows options without changing the return list until Apply', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await seedWorkspace(page);
	await page.goto(tablePath);
	const trigger = page.getByRole('button', { name: 'Add filter', exact: true });
	const menu = page.getByRole('dialog', { name: 'Add filter' });
	const form = page.getByRole('link', { name: /^Edit BIR Form 1601EQ,/ });
	await trigger.click();
	await menu.getByRole('button', { name: 'Form type' }).click();
	const search = menu.getByRole('searchbox', { name: 'Search Form type' });
	await expect(search).toBeFocused();
	await expect(menu.getByRole('button', { name: 'Apply' })).toBeInViewport({ ratio: 1 });
	await search.fill('0619e');
	await expect(menu.getByRole('checkbox')).toHaveText(['BIR Form 0619E']);
	await menu.getByRole('checkbox').click();
	await expect(form).toBeVisible();
	await menu.getByRole('button', { name: 'Apply' }).click();
	await expect(page.getByText('No matching records')).toBeVisible();
	await trigger.click();
	await menu.getByRole('button', { name: 'Form type' }).click();
	await expect(search).toHaveValue('');
	await expect(menu.getByRole('checkbox', { name: 'BIR Form 0619E' })).toBeChecked();
	await search.fill('1601eq');
	await menu.getByRole('checkbox', { name: 'BIR Form 1601EQ' }).click();
	await menu.getByRole('button', { name: 'Apply' }).click();
	await expect(form).toBeVisible();
});

test('return row actions stay reachable in a split-width desktop window', async ({ page }, info) => {
	await page.setViewportSize({ width: 830, height: 760 });
	await seedWorkspace(page);
	await page.goto(tablePath);

	const table = page.getByRole('region', { name: 'Tax returns table' });
	const trigger = page.getByRole('button', { name: /^More actions for BIR Form 1601EQ,/ });
	await expect(trigger).toBeVisible({ timeout: 15_000 });
	await expect.poll(() => table.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
	await expect(trigger).toBeInViewport({ ratio: 1 });
	await trigger.focus();
	await trigger.press('Enter');
	await expect(page.getByRole('menuitem', { name: 'Print PDF', exact: true })).toBeInViewport({ ratio: 1 });
	expect(await table.evaluate(element => element.scrollLeft)).toBe(0);
	await page.screenshot({ path: info.outputPath('split-window-return-actions.png'), animations: 'disabled' });
	await page.keyboard.press('Escape');
	await table.evaluate(element => { element.scrollLeft = element.scrollWidth; });
	await expect(trigger).toBeInViewport({ ratio: 1 });
});

async function menu(page: Page, formCode = '1601EQ') {
	await page.getByRole('button', { name: new RegExp(`^More actions for BIR Form ${formCode},`) }).click();
}

test('records and corrects a receipt on a TaxMate-filed 1601-C without changing submission history', async ({ page }) => {
	const submittedAt = Date.parse('2026-11-24T09:15:00+08:00');
	await seedWorkspace(page, 'dark', 'loaded', {}, [{
		id: 'uploaded-compensation', taxpayerId, formCode: '1601Cv2018', returnPeriod: '202610',
		status: 'Submitted', updatedAt: submittedAt, submittedAt, submissionHistoryId: 'compensation-filing-1',
		finalFlag: '1', values: {}
	}], { persistReturns: true });
	await page.clock.setFixedTime(new Date('2026-11-28T17:30:42Z'));
	await page.setViewportSize({ width: 390, height: 840 });
	await page.goto(tablePath);
	const dialog = page.getByRole('dialog', { name: 'Payment details', exact: true });
	await menu(page, '1601Cv2018');
	await expect(page.getByRole('menuitem', { name: 'Set manual submission date', exact: true })).toHaveCount(0);
	await page.getByRole('menuitem', { name: 'Record payment details', exact: true }).click();
	const amount = dialog.getByRole('textbox', { name: 'Tax paid', exact: true });
	await expect(amount).toBeFocused();
	await amount.fill('1000.05');
	const payDate = dialog.getByRole('group', { name: 'Date paid', exact: true });
	for (const [label, value] of [['Month', '11'], ['Day', '25'], ['Year', '2026']])
		await payDate.getByLabel(label, { exact: true }).fill(value);
	await dialog.getByRole('textbox', { name: 'Payment reference', exact: true }).fill('PAY-1');
	await dialog.getByRole('button', { name: 'Save payment details', exact: true }).click();
	await expect(dialog).toBeHidden();
	await page.reload();
	await menu(page, '1601Cv2018');
	await page.getByRole('menuitem', { name: 'Edit payment details', exact: true }).click();
	await expect(amount).toHaveValue('1000.05');
	await amount.fill('1005.50');
	await dialog.getByRole('button', { name: 'Save payment details', exact: true }).click();
	await expect(dialog).toBeHidden();

	const data = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!));
	expect(data.returns[0]).toMatchObject({ status: 'Submitted', submittedAt, submissionHistoryId: 'compensation-filing-1' });
	expect(data.returns[0].submissionChannel).toBeUndefined();
	expect(data.externalFilings ?? []).toHaveLength(0);
	expect(data.nativePaymentReceipts).toHaveLength(2);
	expect(data.nativePaymentReceipts[1]).toMatchObject({
		historyId: 'compensation-filing-1', supersedesId: data.nativePaymentReceipts[0].id,
		payment: { taxPaid: '1005.50', penaltiesPaid: '0.00', paidOn: '2026-11-25', reference: 'PAY-1' }
	});
});
async function editReturn(page: Page) {
	await menu(page);
	await page.getByRole('menuitem', { name: /^Edit BIR Form 1601EQ,/ }).click();
}

test('table owns the return actions and editor saves back to the table', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await expect(page.getByRole('columnheader', { name: 'Actions', exact: true })).toHaveText('', { timeout: 15_000 });
	const formLink = page.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2', exact: true });
	await expect(formLink).toHaveText('BIR Form 1601EQ');
	await expect(formLink).toHaveAttribute('href', formPath);
	await menu(page);
	for (const name of ['Archive', 'Delete…', 'Mark as final', 'Submit to BIR', 'Print PDF']) {
		await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
	}
	await page.keyboard.press('Escape');
	await expect(page.locator('.form-actions-panel')).toHaveCount(0);
	await formLink.focus();
	await formLink.press('Enter');
	await expect(page).toHaveURL(formPath);
	for (const name of ['Mark as final', 'Submit to BIR', 'Print to PDF']) {
		await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
	}
	await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(tablePath);
	await expect(page.getByRole('cell', { name: '2025Q2', exact: true })).toBeVisible();
	await editReturn(page);
	await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2024');
	await page.getByRole('button', { name: 'Cancel', exact: true }).click();
	await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
	await expect(page).toHaveURL(tablePath);
	await expect(page.getByRole('cell', { name: '2025Q2', exact: true })).toBeVisible();
	await editReturn(page);
	await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2023');
	await page.getByRole('link', { name: '← Back to forms', exact: true }).click();
	await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
	await editReturn(page);
	await expect(page.getByRole('textbox', { name: 'Year', exact: true })).toHaveValue('2025');
});

test('archive is reversible and delete requires confirmation from the table', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(tablePath);
	await menu(page);
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	await expect(page.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Clear Status filter', exact: true })).toHaveCount(0);
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns[0].archived)).toBe(true);
	await page.getByRole('button', { name: 'Undo archive', exact: true }).click();
	await menu(page);
	await page.getByRole('menuitem', { name: 'Delete…', exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(page.getByRole('button', { name: /^More actions for BIR Form 1601EQ,/ })).toBeVisible();
	await menu(page);
	await page.getByRole('menuitem', { name: 'Delete…', exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete return', exact: true }).click();
	await expect(page.getByRole('button', { name: /^More actions for BIR Form 1601EQ,/ })).toHaveCount(0);
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns)).toEqual([]);
});

test('mark final and submit update the selected table row without entering the editor', async ({ page }, testInfo) => {
	await seedWorkspace(page);
	await page.clock.setFixedTime(new Date('2026-11-28T17:30:42Z'));
	await page.goto(tablePath);
	await expect(page.getByRole('columnheader', { name: /Date submitted/i })).toBeVisible();
	const row = page.getByRole('row', { name: /BIR Form 1601EQ/ });
	const submittedCell = row.getByRole('cell').nth(3);
	await expect(submittedCell).toHaveText('—');
	await page.evaluate(() => {
		const native = (window as any).__TAURI_INTERNALS__;
		const previous = native.invoke;
		native.invoke = async (command: string, args: any) => {
			if (command === 'submit_return') {
				(window as any).submittedRequest = args.request;
				return {
					status: 'submitted', finalFlag: '1', savePath: '', sendPath: '', message: 'Return uploaded.',
					submittedAt: new Date('2026-11-28T17:30:39Z').getTime()
				};
			}
			return previous(command, args);
		};
	});
	await menu(page);
	await page.getByRole('menuitem', { name: 'Mark as final', exact: true }).click();
	await expect(page.getByRole('cell', { name: 'Final', exact: true })).toBeVisible();
	await expect(page).toHaveURL(tablePath);
	await menu(page);
	const view = page.getByRole('menuitem', { name: 'View BIR Form 1601EQ, 2026Q2', exact: true });
	await expect(view).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('form-menu-view.png'), animations: 'disabled' });
	await page.keyboard.press('Escape');
	await page.getByRole('link', { name: 'View BIR Form 1601EQ, 2026Q2', exact: true }).click();
	await expect(page).toHaveURL(formPath);
	await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toHaveCount(0);
	await page.getByRole('link', { name: '← Back to forms', exact: true }).click();
	await menu(page);
	await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
	await expect(page.getByRole('cell', { name: 'Submitted', exact: true })).toBeVisible();
	await expect(submittedCell).toHaveText(/^Nov 29, 2026(?:,| at) 1:30:39 AM$/);
	await expect(row.getByRole('cell').nth(4)).toHaveText(/^Nov 29, 2026(?:,| at) 1:30:42 AM$/);
	await expect(page).toHaveURL(tablePath);
	expect(await page.evaluate(() => (window as any).submittedRequest.mode)).toBe('legacy_sftp');
	await menu(page);
	await expect(page.getByRole('menuitem', { name: 'Set manual submission date', exact: true })).toHaveCount(0);
});

test('invalid finalization stays in table with a link to fix the selected form', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(formPath);
	// Existing/imported working copies can still contain incomplete fields.
	await page.evaluate(() => {
		const key = 'ebirforms-created-returns-v1';
		const stored = JSON.parse(localStorage.getItem(key)!);
		stored.returns[0].values['frm1601EQ:txtYear'] = '';
		localStorage.setItem(key, JSON.stringify(stored));
	});
	await page.getByRole('link', { name: '← Back to forms', exact: true }).click();
	await expect(page).toHaveURL(tablePath);
	await menu(page);
	await page.getByRole('menuitem', { name: 'Mark as final', exact: true }).click();
	await expect(page.getByRole('alert')).toContainText('Year');
	await expect(page.getByRole('link', { name: 'Edit return to fix errors', exact: true })).toBeVisible();
	await expect(page.getByRole('cell', { name: 'Draft', exact: true })).toBeVisible();
});

for (const theme of ['light', 'dark']) {
	for (const width of [1440, 390]) {
		test(`form row menu is usable at ${width}px in ${theme}`, async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: 960 });
			await seedWorkspace(page, theme);
			await page.goto(tablePath);
			await expect(page.getByText('BIR Form 1601EQ', { exact: true })).toHaveCSS('white-space', 'nowrap', { timeout: 15_000 });
			const trigger = page.getByRole('button', { name: /^More actions for BIR Form/ });
			await expect(trigger.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
			if (width < 768) {
				await expect(trigger).toBeInViewport();
			} else {
				await expect(trigger.locator('xpath=ancestor::td')).toHaveCSS('padding-inline-start', '5.625px');
			}
			await trigger.focus();
			await trigger.press('ArrowDown');
			const edit = page.getByRole('menuitem', { name: /^Edit BIR Form 1601EQ,/ });
			await expect(edit).toBeFocused();
			await edit.press('ArrowDown');
			await expect(page.getByRole('menuitem', { name: 'Archive', exact: true })).toBeFocused();
			for (const name of ['Mark as final', 'Submit to BIR', 'Print PDF', 'Delete…']) {
				await expect(page.getByRole('menuitem', { name, exact: true })).toBeInViewport();
			}
			await page.screenshot({ path: testInfo.outputPath(`form-menu-${theme}-${width}.png`), fullPage: true, animations: 'disabled' });
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
			await page.keyboard.press('Escape');
			await expect(trigger).toBeFocused();
		});
	}
}

test('row action targets the selected return rather than the previously edited one', async ({ page }) => {
	await seedWorkspace(page);
	await page.addInitScript(() => {
		const data = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!);
		data.returns.push({ ...data.returns[0], id: 'second-return', returnPeriod: '2026Q3',
			values: { ...data.returns[0].values, 'frm1601EQ:optQuarter': 'Q3' } });
		localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify(data));
	});
	await page.goto(formPath);
	await page.getByRole('link', { name: '← Back to forms', exact: true }).click();
	await page.getByRole('button', { name: 'More actions for BIR Form 1601EQ, 2026Q3', exact: true }).click();
	await page.getByRole('menuitem', { name: 'Mark as final', exact: true }).click();
	await expect(page.getByRole('row').filter({ hasText: '2026Q3' })).toContainText('Final');
	const returns = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
	expect(returns.find((record: any) => record.id === 'second-return').status).toBe('Final');
	expect(returns.find((record: any) => record.id === 'review-return').status).toBe('Draft');
});

test('native submission failure is visible and leaves the return unsubmitted', async ({ page }) => {
 await seedWorkspace(page);
 await page.goto(tablePath);
 await page.evaluate(() => {
  const native = (window as any).__TAURI_INTERNALS__;
  const previous = native.invoke;
  native.invoke = async (command: string, args: any) => {
   if (command === 'submit_return') throw { message: 'Dispatcher connection failed', logPath: '/test/submission.log' };
   return previous(command, args);
  };
 });
 await menu(page);
 await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
 await expect(page.getByRole('alert')).toContainText('Dispatcher connection failed');
 await expect(page.getByRole('alert')).toContainText('/test/submission.log');
 await expect(page.getByRole('cell', { name: 'Draft', exact: true })).toBeVisible();
});

for (const [channel, theme, width] of [['eFPS', 'light', 1440], ['Legacy eBIRForms', 'dark', 390]] as const) {
	test(`records and corrects an external submission from ${channel}`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 900 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { persistReturns: true, uiAgent: channel === 'eFPS' });
		await page.clock.setFixedTime(new Date('2026-11-28T17:30:42Z'));
		await page.goto(tablePath);
		await menu(page);
		await page.getByRole('menuitem', { name: 'Set manual submission date', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: 'Set manual submission date', exact: true });
		const date = dialog.getByRole('group', { name: 'Date submitted', exact: true });
		const month = date.getByRole('spinbutton', { name: 'Month', exact: true });
		const day = date.getByRole('spinbutton', { name: 'Day', exact: true });
		const year = date.getByRole('spinbutton', { name: 'Year', exact: true });
		const time = dialog.getByRole('group', { name: 'Time submitted', exact: true });
		const hour = time.getByLabel('Hour', { exact: true });
		const minute = time.getByLabel('Minute', { exact: true });
		const second = time.getByLabel('Second', { exact: true });
		const period = time.getByLabel('AM or PM', { exact: true });
		await expect(year).toHaveValue('');
		const calendarButton = date.getByRole('button', { name: 'Open calendar' });
		await calendarButton.click();
		const calendar = page.getByRole('dialog', { name: 'Choose date', exact: true });
		await expect(calendar).toBeInViewport();
		await page.screenshot({ path: testInfo.outputPath('submission-calendar.png'), animations: 'disabled' });
		await page.keyboard.press('Escape');
		await expect(calendarButton).toBeFocused();
		await expect(dialog).toBeVisible();
		await dialog.getByRole('combobox', { name: 'Filing method' }).click();
		await page.getByRole('option', { name: channel, exact: true }).click();
		await page.screenshot({ path: testInfo.outputPath('external-submission.png'), animations: 'disabled' });

		await year.fill('2026');
		await month.fill('11');
		await day.fill('30');
		await hour.fill('11');
		await minute.fill('15');
		await second.fill('31');
		await period.press('p');
		await dialog.getByRole('button', { name: 'Save submission' }).click();
		await expect(dialog.getByRole('alert')).toContainText('future');
		await calendarButton.click();
		await calendar.getByRole('gridcell', { name: 'Saturday, November 28, 2026', exact: true }).click();
		await expect(day).toHaveValue('28');
		if (channel === 'eFPS') {
			await page.evaluate(() => {
				const native = (window as any).__TAURI_INTERNALS__;
				const invoke = native.invoke;
				native.invoke = (command: string, args: unknown) => {
					if (command === 'save_working_returns') {
						native.invoke = invoke;
						throw new Error('Disk unavailable for review');
					}
					return invoke(command, args);
				};
			});
			await dialog.getByRole('button', { name: 'Save submission' }).click();
			await expect(dialog.getByRole('alert')).toContainText('Disk unavailable for review');
			await expect(day).toHaveValue('28');
			await expect(second).toHaveValue('31');
			expect(await page.evaluate(() =>
				JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns[0].status
			)).toBe('Draft');
		}
		await dialog.getByRole('button', { name: 'Save submission' }).click();
		await expect(dialog).toBeHidden();

		await page.reload();
		await expect(page.getByText(channel, { exact: true })).toBeVisible();
		if (width < 768) await page.getByRole('button', { name: 'Show table view' }).click();
		await expect(page.getByText(/^Nov 28, 2026(?:,| at) 11:15:31 PM$/)).toBeVisible();
		await menu(page);
		await expect(page.getByRole('menuitem', { name: 'Submit to BIR' })).toHaveCount(0);
		await page.getByRole('menuitem', { name: 'Set manual submission date', exact: true }).click();
		await expect(year).toHaveValue('2026');
		await expect(day).toHaveValue('28');
		await expect(hour).toHaveValue('11');
		await expect(second).toHaveValue('31');
		await expect(period).toHaveValue('PM');
		await page.screenshot({ path: testInfo.outputPath('saved-submission-time.png'), animations: 'disabled' });
		await hour.fill('10');
		await minute.fill('30');
		await second.fill('00');
		await dialog.getByRole('button', { name: 'Save submission' }).click();
		await expect(page.getByText(/^Nov 28, 2026(?:,| at) 10:30:00 PM$/)).toBeVisible();
	});
}

for (const formCode of ['1601EQ', '1601C', '1601Cv2018']) {
test(`records and corrects ${formCode} payment evidence separately from the filing timestamp`, async ({ page }, info) => {
	await seedWorkspace(page, 'light', 'loaded', {}, formCode === '1601EQ' ? undefined : [{
		id: 'compensation-return', taxpayerId, formCode, returnPeriod: '202610',
		status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values: {}
	}], { persistReturns: true });
	await page.clock.setFixedTime(new Date('2026-11-28T17:30:42Z'));
	await page.goto(tablePath);
	await menu(page, formCode);
	await page.getByRole('menuitem', { name: 'Set manual submission date', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Set manual submission date', exact: true });
	const paymentDialog = page.getByRole('dialog', { name: 'Payment details', exact: true });
	const continueToPayment = dialog.getByRole('button', { name: 'Continue to payment', exact: true });
	const paid = dialog.getByRole('checkbox', { name: 'Record payment details' });
	await expect(paid).not.toBeChecked();
	await dialog.getByRole('combobox', { name: 'Filing method' }).click();
	const efps = page.getByRole('option', { name: 'eFPS', exact: true });
	await expect(efps).toBeVisible();
	await efps.dispatchEvent('click');
	for (const [group, fields] of [
		['Date submitted', [['Month', '11'], ['Day', '24'], ['Year', '2026']]],
		['Time submitted', [['Hour', '09'], ['Minute', '15'], ['Second', '00']]],
	] as const) {
		for (const [label, value] of fields) {
			await dialog.getByRole('group', { name: group, exact: true }).getByLabel(label, { exact: true }).fill(value);
		}
	}
	await dialog.getByLabel('AM or PM', { exact: true }).press('a');
	await paid.check();
	await expect(dialog.getByRole('textbox', { name: 'Tax paid', exact: true })).toHaveCount(0);
	await continueToPayment.click();
	await expect(paymentDialog.getByRole('group', { name: 'Date submitted', exact: true })).toHaveCount(0);
	const tax = paymentDialog.getByRole('textbox', { name: 'Tax paid', exact: true });
	await expect(tax).toBeFocused();
	await tax.fill('4000.50');
	await paymentDialog.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(continueToPayment).toBeFocused();
	await expect(dialog.getByRole('group', { name: 'Date submitted', exact: true }).getByLabel('Day', { exact: true })).toHaveValue('24');
	await continueToPayment.click();
	await expect(tax).toHaveValue('4000.50');
	await paymentDialog.getByRole('textbox', { name: 'Penalties paid', exact: true }).fill('25');
	const payDate = paymentDialog.getByRole('group', { name: 'Date paid', exact: true });
	for (const [label, value] of [['Month', '11'], ['Day', '25'], ['Year', '2026']]) {
		await payDate.getByLabel(label, { exact: true }).fill(value);
	}
	await paymentDialog.getByRole('textbox', { name: 'Bank or agency', exact: true }).fill('Example bank');
	await paymentDialog.getByRole('textbox', { name: 'Payment reference', exact: true }).fill('DEBIT-004');
	const amountBounds = await tax.locator('..').boundingBox();
	const penaltiesBounds = await paymentDialog.getByRole('textbox', { name: 'Penalties paid', exact: true }).locator('..').boundingBox();
	const bankBounds = await paymentDialog.getByRole('textbox', { name: 'Bank or agency', exact: true }).locator('..').boundingBox();
	expect(amountBounds!.x + amountBounds!.width).toBeLessThan(penaltiesBounds!.x);
	expect(penaltiesBounds!.x + penaltiesBounds!.width).toBeCloseTo(bankBounds!.x + bankBounds!.width);
	const desktopViewport = page.viewportSize()!;
	await page.setViewportSize({ width: 320, height: 568 });
	const narrowTax = (await tax.locator('..').boundingBox())!;
	const narrowPenalties = (await paymentDialog.getByRole('textbox', { name: 'Penalties paid', exact: true }).locator('..').boundingBox())!;
	const narrowBank = (await paymentDialog.getByRole('textbox', { name: 'Bank or agency', exact: true }).locator('..').boundingBox())!;
	const narrowReference = (await paymentDialog.getByRole('textbox', { name: 'Payment reference', exact: true }).locator('..').boundingBox())!;
	const narrowDate = (await payDate.boundingBox())!;
	const narrowYear = (await payDate.getByLabel('Year', { exact: true }).boundingBox())!;
	const calendarButton = payDate.getByRole('button', { name: 'Open calendar' });
	const narrowCalendar = (await calendarButton.boundingBox())!;
	expect(narrowTax.x + narrowTax.width).toBeLessThan(narrowPenalties.x);
	expect(narrowTax.y).toBeCloseTo(narrowPenalties.y);
	expect(narrowDate.x + narrowDate.width).toBeLessThan(narrowReference.x);
	expect(narrowDate.y).toBeCloseTo(narrowReference.y);
	expect(narrowYear.x + narrowYear.width).toBeLessThan(narrowCalendar.x);
	expect(narrowBank.x).toBeCloseTo(narrowTax.x);
	expect(narrowBank.x + narrowBank.width).toBeCloseTo(narrowPenalties.x + narrowPenalties.width);
	expect(narrowBank.y + narrowBank.height).toBeLessThan(narrowDate.y);
	expect(narrowReference.x + narrowReference.width).toBeCloseTo(narrowPenalties.x + narrowPenalties.width);
	await expect(tax).toBeInViewport({ ratio: 1 });
	await expect(paymentDialog.getByRole('button', { name: 'Save submission' })).toBeInViewport({ ratio: 1 });
	if (formCode === '1601Cv2018')
		await page.screenshot({ path: info.outputPath('1601-c-payment-details-narrow.png'), animations: 'disabled' });
	await page.setViewportSize(desktopViewport);
	if (formCode === '1601Cv2018')
		await page.screenshot({ path: info.outputPath('1601-c-payment-details-desktop.png'), animations: 'disabled' });
	await paymentDialog.getByRole('button', { name: 'Save submission' }).click();
	await expect(paymentDialog).toBeHidden();
	await expect(page.getByText(/^Nov 24, 2026(?:,| at) 9:15:00 AM$/)).toBeVisible();
	await page.reload();
	await menu(page, formCode);
	await page.getByRole('menuitem', { name: 'Set manual submission date', exact: true }).click();
	await expect(paid).toBeChecked();
	await continueToPayment.click();
	await expect(tax).toHaveValue('4000.50');
	await expect(payDate.getByLabel('Day', { exact: true })).toHaveValue('25');
	await expect(paymentDialog.getByRole('textbox', { name: 'Payment reference', exact: true })).toHaveValue('DEBIT-004');
	await tax.fill('4500');
	await paymentDialog.getByRole('button', { name: 'Save submission' }).click();
	await expect(paymentDialog).toBeHidden();
	const events = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).externalFilings);
	expect(events).toHaveLength(2);
	expect(events[1]).toMatchObject({ supersedesId: events[0].id, payment: { taxPaid: '4500.00', penaltiesPaid: '25.00', paidOn: '2026-11-25' } });
});
}

test('Tax Returns offers Create return without a Filing history shortcut in the desktop app', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(tablePath);

	await expect(page.getByRole('heading', { name: 'Tax Returns', exact: true })).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole('button', { name: 'Create return', exact: true })).toBeEnabled();
	await expect(page.getByRole('button', { name: 'Filing history', exact: true })).toHaveCount(0, { timeout: 1_000 });
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Create a tax return', exact: true })).toBeVisible();
});

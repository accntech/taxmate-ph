import { expect, test } from '@playwright/test';
import type { CreatedReturn, CreatedReturnsData, ExternalFilingEvent } from '../../src/lib/ebirforms/created-returns';
import { seedWorkspace, taxpayerId } from './fixtures';

const returnsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;
const annual: CreatedReturn = {
	id: 'annual-submitted', taxpayerId, formCode: '1604Ev2018', returnPeriod: '2025',
	status: 'Submitted', finalFlag: '1', updatedAt: 1772326800000, submittedAt: 1772326800000,
	values: { 'frm1604e:txtYear': '2025', 'frm1604e:optAmend': 'N' }
};

function filing(
	id: string, formCode: string, returnPeriod: string, periodStart: string, periodEnd: string,
	submitted: string, fields: Record<string, string>, payment?: ExternalFilingEvent['payment'], amended = false
): ExternalFilingEvent {
	return {
		id, source: 'external', channel: 'efps', workingCopyId: id, previousUpdatedAt: 1,
		formCode, returnPeriod, tin: '001234563', branch: '00008', amended,
		submittedAt: Date.parse(submitted),
		snapshot: { version: 1, periodStart, periodEnd, identity: {}, fields },
		payment
	};
}

for (const action of ['review', 'save anyway'] as const) {
test(`warns before recording an annual filing with a missing quarter and can ${action}`, async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 950 });
	const draft: CreatedReturn = {
		...annual, id: 'annual-draft', status: 'Draft', finalFlag: '0', submittedAt: undefined,
		values: { ...annual.values, 'frm1604e:txtSched1TaxWithheld2': '8000' }
	};
	await seedWorkspace(page, 'light', 'loaded', {}, [draft], { persistReturns: true });
	await page.goto(returnsPath);
	const events = [
		filing('q1', '1601EQ', '2025Q1', '2025-01-01', '2025-03-31', '2025-04-20T09:15:00+08:00',
			{ 'frm1601EQ:txtTotalTaxesWithheld': '10000' }, { taxPaid: '9950', penaltiesPaid: '0', paidOn: '2025-04-19' }),
		filing('q2', '1601EQ', '2025Q2', '2025-04-01', '2025-06-30', '2025-07-20T09:15:00+08:00',
			{ 'frm1601EQ:txtTotalTaxesWithheld': '8000' }, { taxPaid: '8000', penaltiesPaid: '0', paidOn: '2025-07-19' })
	];
	await page.evaluate(externalFilings => {
		const key = 'ebirforms-created-returns-v1';
		const data: CreatedReturnsData = JSON.parse(localStorage.getItem(key) ?? '{}');
		localStorage.setItem(key, JSON.stringify({ ...data, externalFilings }));
	}, events);
	await page.reload();
	const row = page.getByRole('row').filter({ hasText: '1604Ev2018' });
	await row.getByRole('button', { name: /^More actions/ }).click();
	await page.getByRole('menuitem', { name: 'Set manual submission date' }).click();
	const entry = page.getByRole('dialog', { name: 'Set manual submission date' });
	await entry.getByRole('combobox', { name: 'Filing method' }).click();
	await page.getByRole('option', { name: 'eFPS', exact: true }).dispatchEvent('click');
	const date = entry.getByRole('group', { name: 'Date submitted' });
	for (const [key, value] of [['Month', '02'], ['Day', '15'], ['Year', '2026']]) {
		await date.getByRole('spinbutton', { name: key, exact: true }).fill(value);
	}
	const time = entry.getByRole('group', { name: 'Time submitted' });
	for (const [key, value] of [['Hour', '09'], ['Minute', '30'], ['Second', '00']]) {
		await time.getByLabel(key, { exact: true }).fill(value);
	}
	await time.getByLabel('AM or PM').press('a');
	await entry.getByRole('button', { name: 'Save submission' }).click();
	const warning = page.getByRole('dialog', { name: 'Schedule 1 is missing amounts for Q1' });
	await expect(warning).toContainText('Q1');
	await expect(warning).not.toContainText('Q2');
	await expect(warning.getByRole('link', { name: 'Open return' })).toBeFocused();
	if (action === 'review') {
		await warning.getByRole('link', { name: 'Open return' }).click();
		const editor = page.getByRole('dialog', { name: 'New line item' });
		const quarter = editor.getByRole('group', { name: 'Schedule 1 — Expanded withholding (1601-EQ): Quarter 1' });
		await expect(quarter.getByLabel('Tax withheld')).toBeFocused();
		await editor.getByRole('button', { name: 'Cancel' }).click();
		await expect(editor).toBeHidden();
		await expect(page.getByRole('button', { name: 'Add line item to Schedule 1 — Expanded withholding (1601-EQ)' })).toBeFocused();
		await expect(page.getByText('Unsaved changes', { exact: true })).toHaveCount(0);
		return;
	}
	await page.keyboard.press('Shift+Tab');
	await expect(warning.getByRole('button', { name: 'Save anyway' })).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(warning.getByRole('button', { name: 'Back' })).toBeFocused();
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 680 });
		await expect.poll(() => warning.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
		const open = await warning.getByRole('link', { name: 'Open return' }).boundingBox();
		const bypass = await warning.getByRole('button', { name: 'Save anyway' }).boundingBox();
		expect(open!.y).toBeGreaterThan(bypass!.y);
	}
	await page.setViewportSize({ width: 1440, height: 950 });
	await expect(row).toContainText('Draft');
	await warning.getByRole('button', { name: 'Back' }).click();
	await expect(date.getByRole('spinbutton', { name: 'Year' })).toHaveValue('2026');
	await entry.getByRole('button', { name: 'Save submission' }).click();
	await warning.getByRole('button', { name: 'Save anyway' }).click();
	await expect(row).toContainText('Submitted');
});
}

for (const dismissal of ['Cancel', 'Escape'] as const) {
	test(`${dismissal} keeps empty Schedule 1 expanded and returns focus to Add item`, async ({ page }) => {
		const draft: CreatedReturn = {
			...annual, id: 'annual-draft', status: 'Draft', finalFlag: '0', submittedAt: undefined
		};
		await seedWorkspace(page, 'dark', 'loaded', {}, [draft], { persistReturns: true });
		await page.goto(`${returnsPath}/1604Ev2018?return=${draft.id}`);
		const summary = page.locator('summary').filter({ hasText: 'Schedule 1 — Expanded withholding (1601-EQ)' });
		const add = page.getByRole('button', { name: 'Add line item to Schedule 1 — Expanded withholding (1601-EQ)' });
		await expect(add).toBeHidden();
		await summary.press('Enter');
		await add.press('Enter');

		const drawer = page.getByRole('dialog', { name: 'New line item' });
		await drawer.getByRole('textbox', { name: 'Tax withheld', exact: true }).fill('100');
		if (dismissal === 'Cancel') {
			await drawer.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
		} else {
			await page.keyboard.press('Escape');
		}
		await expect(drawer).toBeHidden();
		await expect(add).toBeVisible();
		await expect(add).toBeFocused();
		await expect(add).not.toHaveCSS('box-shadow', 'none');
		const schedule = page.getByRole('region', { name: 'Schedule 1 — Expanded withholding (1601-EQ)', exact: true });
		await expect(schedule.getByText('No items added', { exact: true })).toBeVisible();
		await summary.press('Enter');
		await expect(add).toBeHidden();
	});
}

test('shows keyboard focus on Close without outlining the draft receipt dialog', async ({ page }) => {
	const draft: CreatedReturn = {
		...annual, id: 'annual-draft', status: 'Draft', finalFlag: '0', submittedAt: undefined
	};
	await seedWorkspace(page, 'dark', 'loaded', {}, [draft], { persistReturns: true });
	await page.goto(`${returnsPath}/1604Ev2018?return=${draft.id}`);
	const schedule = page.locator('summary').filter({ hasText: 'Schedule 1 — Expanded withholding (1601-EQ)' });
	await schedule.click();
	const trigger = page.getByRole('button', { name: 'Review receipts for Q3' });
	await trigger.press('Enter');

	const review = page.getByRole('dialog', { name: 'Review receipts for Q3' });
	await expect(review).toContainText('No receipts recorded for this quarter.');
	await expect(review).toBeFocused();
	await expect(review).toHaveCSS('outline-style', 'none');
	await expect(review).toHaveCSS('box-shadow', 'none');

	await page.keyboard.press('Tab');
	const close = review.getByRole('button', { name: 'Close' });
	await expect(close).toBeFocused();
	await expect(close).not.toHaveCSS('box-shadow', 'none');
	await close.press('Enter');
	await expect(review).toBeHidden();
	await expect(trigger).toBeFocused();
	await expect(trigger).not.toHaveCSS('box-shadow', 'none');
});

test('review Schedule 1 receipts on a submitted annual return', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 920 });
	await seedWorkspace(page, 'dark', 'loaded', {}, [annual], { persistReturns: true });
	await page.goto(returnsPath);
	const events = [
		filing('january', '0619E', '202501', '2025-01-01', '2025-01-31', '2025-02-10T09:15:00+08:00',
			{ 'frm0619E:txtTax14': '3000.00' },
			{ taxPaid: '3000.00', penaltiesPaid: '40.00', paidOn: '2025-02-11', bank: 'Example Bank', reference: 'JAN-ORIGINAL' }),
		filing('january-amended', '0619E', '202501', '2025-01-01', '2025-01-31', '2025-02-12T09:15:00+08:00',
			{ 'frm0619E:txtTax14': '4000.00' },
			{ taxPaid: '1000.00', penaltiesPaid: '10.00', paidOn: '2025-02-13', bank: 'Example Bank', reference: 'JAN-AMENDED' }, true),
		filing('quarter-one', '1601EQ', '2025Q1', '2025-01-01', '2025-03-31', '2025-04-20T09:15:00+08:00',
			{ 'frm1601EQ:txtTotalTaxesWithheld': '5000.00', 'frm1601EQ:txtRemittanceFirstMonth': '4000.00', 'frm1601EQ:txtRemittanceSecondMonth': '0.00' },
			{ taxPaid: '1000.00', penaltiesPaid: '0.00', paidOn: '2025-04-21', reference: 'Q1-RECEIPT' }),
		filing('quarter-three', '1601EQ', '2025Q3', '2025-07-01', '2025-09-30', '2025-10-20T09:15:00+08:00',
			{ 'frm1601EQ:txtTotalTaxesWithheld': '1200.00', 'frm1601EQ:txtRemittanceFirstMonth': '0.00', 'frm1601EQ:txtRemittanceSecondMonth': '0.00' },
			{ taxPaid: '1000.00', penaltiesPaid: '0.00', paidOn: '2025-10-20', reference: 'Q3-RECEIPT' })
	];
	await page.evaluate((externalFilings) => {
		const key = 'ebirforms-created-returns-v1';
		const data: CreatedReturnsData = JSON.parse(localStorage.getItem(key) ?? '{}');
		localStorage.setItem(key, JSON.stringify({ ...data, externalFilings }));
	}, events);
	await page.goto(`${returnsPath}/1604Ev2018?return=${annual.id}`);

	const schedule = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: 'Schedule 1 — Expanded withholding (1601-EQ)' }) });
	await schedule.locator('summary').click();
	await expect(page.getByRole('button', { name: 'Add line item to Schedule 1 — Expanded withholding (1601-EQ)' })).toBeDisabled();
	const receipts = page.getByRole('group', { name: 'Schedule 1 receipts' });
	await expect(receipts.getByRole('button', { name: /^Review receipts for Q/ })).toHaveCount(4);
	const first = receipts.getByRole('button', { name: 'Review receipts for Q1' });
	await first.click();
	const review = page.getByRole('dialog', { name: 'Review receipts for Q1' });
	await expect(review).toContainText('Recorded tax matches 1601-EQ');
	await expect(review).toContainText('₱5,000.00');
	await expect(review).toContainText('₱50.00');
	const ledger = review.getByRole('table', { name: 'Recorded receipts' });
	for (const reference of ['JAN-ORIGINAL', 'JAN-AMENDED', 'Q1-RECEIPT']) {
		await expect(ledger.getByRole('row').filter({ hasText: reference })).toBeVisible();
	}
	const amended = ledger.getByRole('row').filter({ hasText: 'JAN-AMENDED' });
	await expect(amended).toContainText('Amended');
	await expect(amended).toContainText('Feb 13, 2025');
	await expect(amended).toContainText('₱10.00');
	await expect(amended.getByText('Example Bank')).toBeHidden();
	const details = amended.locator('summary');
	await details.focus();
	await page.keyboard.press('Enter');
	await expect(amended.getByText('Example Bank')).toBeVisible();
	await expect(amended.getByText('Feb 12, 2025, 9:15 AM PHT')).toBeVisible();
	await expect(amended.getByText('Date submitted')).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(amended.getByText('Example Bank')).toBeHidden();
	await expect.poll(() => review.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
	await page.keyboard.press('Escape');
	await expect(review).toBeHidden();
	await expect(first).toBeFocused();

	await page.setViewportSize({ width: 1150, height: 850 });
	await first.click();
	await expect(ledger.getByRole('columnheader', { name: 'Tax paid' })).toBeVisible();
	const januaryTax = ledger.getByRole('row').filter({ hasText: 'JAN-ORIGINAL' }).getByRole('cell', { name: '₱3,000.00' });
	const quarterlyTax = ledger.getByRole('row').filter({ hasText: 'Q1-RECEIPT' }).getByRole('cell', { name: '₱1,000.00' });
	expect((await januaryTax.boundingBox())?.x).toBe((await quarterlyTax.boundingBox())?.x);
	const zeroPenalty = ledger.getByRole('row').filter({ hasText: 'Q1-RECEIPT' }).getByRole('cell', { name: '₱0.00' });
	await expect(zeroPenalty.getByText('₱0.00')).toHaveCSS('clip-path', 'inset(50%)');
	await review.getByRole('button', { name: 'Close' }).click();
	await expect(review).toBeHidden();

	await receipts.getByRole('button', { name: 'Review receipts for Q3' }).click();
	const mismatch = page.getByRole('dialog', { name: 'Review receipts for Q3' });
	await expect(mismatch).toContainText('Review needed');
	await expect(mismatch).toContainText('₱200.00');
	await mismatch.getByRole('button', { name: 'Close' }).click();
	await expect(mismatch).toBeHidden();

	for (const quarter of [2, 4]) {
		const button = receipts.getByRole('button', { name: `Review receipts for Q${quarter}` });
		await button.click();
		const empty = page.getByRole('dialog', { name: `Review receipts for Q${quarter}` });
		await expect(empty).toContainText('No receipts recorded for this quarter.');
		await empty.getByRole('button', { name: 'Close' }).click();
		await expect(empty).toBeHidden();
		await expect(button).toBeFocused();
	}
	await page.goto(`${returnsPath}/1604Ev2018?return=${annual.id}&schedule1Quarter=3`);
	await expect(page.getByRole('dialog', { name: 'Review receipts for Q3' })).toContainText('Q3-RECEIPT');
	await expect(page.getByRole('dialog', { name: 'New line item' })).toHaveCount(0);
});

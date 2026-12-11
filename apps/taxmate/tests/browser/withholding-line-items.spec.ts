import { expect, test, type Page } from '@playwright/test';
import { getWithholdingAtcs, getWithholdingDefinition, withholdingDefinitions, type WithholdingSchedule } from '../../src/lib/forms/withholding/withholding-definitions';
import { goToReturnPage, seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

test.beforeEach(async ({ page }) => {
	// Keep each mounted editor stable while other workspace work triggers Vite HMR.
	await page.routeWebSocket('**/*', socket => socket.close());
});

async function openSchedule(page: Page, title: string) {
	const heading = page.locator('summary').filter({ hasText: title }).first();
	const parentPage = heading.locator('xpath=ancestor::*[@data-return-page][1]');
	const number = await parentPage.getAttribute('data-return-page');
	if (number !== '1' && number && !(await heading.isVisible())) {
		await goToReturnPage(page, Number(number));
	}
	if (await heading.locator('..').getAttribute('open') === null) await heading.click();
}

async function returnToSummary(page: Page) {
	await goToReturnPage(page, 1);
}

async function seededSchedule(page: Page, code: string, scheduleId: string, tuples: string[][]) {
	const definition = getWithholdingDefinition(code)!;
	const schedule = definition.schedules.find(schedule => schedule.id === scheduleId)!;
	const values: Record<string, string> = {
		[definition.prefix + 'optCategory']: 'P', [definition.prefix + 'optWithheld']: 'Y',
		[definition.prefix + 'optRelief']: 'Y', [definition.yearField]: '2017',
		...(definition.monthField ? { [definition.monthField]: '06' } : {}),
		...(definition.quarterField ? { [definition.quarterField]: 'Q2' } : {})
	};
	for (const [index, tuple] of tuples.entries()) for (const [part, field] of schedule.rows[index].fields.entries()) values[field.id] = tuple[part];
	await seedWorkspace(page);
	await page.addInitScript(({ code, values }) => {
		const data = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!);
		Object.assign(data.returns[0], { formCode: code, values });
		localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify(data));
	}, { code, values });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=review-return`);
	await openSchedule(page, schedule.title);
	return schedule;
}

function scheduleList(page: Page, schedule: WithholdingSchedule) {
	return page.getByRole('list', { name: `${schedule.title} line items`, exact: true });
}

test('Form 1621 Schedule 1 allows five items and reopens a slot after deletion', async ({ page }) => {
	const schedule = await seededSchedule(page, '1621', 'estate-withdrawals', Array.from({ length: 5 }, (_, index) => [
		`Estate ${index + 1}`, '123456789', '2017-04-01', '1000', '60', '2017-04-02'
	]));
	const panel = page.getByRole('region', { name: schedule.title, exact: true });
	const add = panel.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true });
	await expect(add).toBeDisabled();
	await expect(panel.getByText('5 / 5 items', { exact: true })).toBeVisible();
	await scheduleList(page, schedule).getByRole('button', { name: 'Edit line item 5', exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(add).toBeEnabled();
	await expect(panel.getByText('4 / 5 items', { exact: true })).toBeVisible();
	await panel.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(add).toBeDisabled();
	await expect(scheduleList(page, schedule)).toContainText('Estate 5');
});

test('1601FQ hides withholding schedules on No and restores draft items on Yes', async ({ page }) => {
	const schedule = await seededSchedule(page, '1601FQ', 'treaty', [['TT01', 'WI202', '1000', '5', '50']]);
	const withheld = page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true });
	const atcHeading = page.locator('summary').getByText('Computation by ATC', { exact: true });
	await expect(scheduleList(page, schedule)).toContainText('TT01');
	await returnToSummary(page);
	await withheld.getByRole('radio', { name: 'No', exact: true }).check();
	await expect(page.locator('[data-return-page="1"]').getByText('No taxes withheld this quarter.', { exact: true })).toBeVisible();
	await expect(atcHeading).toHaveCount(0);
	await expect(scheduleList(page, schedule)).toHaveCount(0);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	await openSavedReturn(page);
	await expect(withheld.getByRole('radio', { name: 'No', exact: true })).toBeChecked();
	await withheld.getByRole('radio', { name: 'Yes', exact: true }).check();
	await expect(atcHeading).toBeVisible();
	await openSchedule(page, schedule.title);
	await expect(scheduleList(page, schedule)).toContainText('TT01');
});

test('1600PT hides ATC and payee schedules on No and restores saved details on Yes', async ({ page }) => {
	const schedule = await seededSchedule(page, '1600PTv2018', 'payees', [['001234567', 'Sample Payee', 'WP010', '1000', '3', '30']]);
	const withheld = page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true });
	const atcHeading = page.locator('summary').getByText('Computation by ATC', { exact: true });
	await expect(scheduleList(page, schedule)).toContainText('Sample Payee');
	await expect(page.locator('.wh-schedule:visible').locator('.wh-schedule-totals')).toHaveCSS('border-top-width', '0px');
	await returnToSummary(page);
	await withheld.getByRole('radio', { name: 'No', exact: true }).check();
	await expect(atcHeading).toHaveCount(0);
	await expect(scheduleList(page, schedule)).toHaveCount(0);
	await expect(page.locator('[data-return-page="1"]').getByText('No taxes withheld this month.', { exact: true })).toBeVisible();
	await goToReturnPage(page, 2);
	await expect(page.getByRole('region', { name: 'Monthly alphalist of payees' }).getByText('No taxes withheld this month.', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	await openSavedReturn(page);
	await expect(withheld.getByRole('radio', { name: 'No', exact: true })).toBeChecked();
	await withheld.getByRole('radio', { name: 'Yes', exact: true }).check();
	await expect(atcHeading).toBeVisible();
	await openSchedule(page, schedule.title);
	await expect(scheduleList(page, schedule)).toContainText('Sample Payee');
});

const otherGatedForms = ['1600', '1600WP', '1600VTv2018', '1601E', '1601F', '1602', '1602Qv2018', '1603Qv2018'];
for (const code of otherGatedForms) {
	test(`${code} only offers withholding schedules under Yes`, async ({ page }) => {
		await seedWorkspace(page);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?new=true`);
		const withheld = page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true });
		await withheld.getByRole('radio', { name: 'No', exact: true }).check();
		await expect(page.locator('.wh-schedule')).toHaveCount(0);
		await withheld.getByRole('radio', { name: 'Yes', exact: true }).check();
		await expect(page.locator('.wh-schedule')).toHaveCount(getWithholdingDefinition(code)!.schedules.length);
	});
}

test('1602 validates every selected relief section', async ({ page }) => {
	await seededSchedule(page, '1602', 'interest-treaty', [['Treaty', 'WI161', '1000', '10']]);
	await returnToSummary(page);
	const relief = page.locator('[id="frm1602:reliefDescription"]');
	await relief.fill('Both');
	const validate = page.getByRole('button', { name: 'Validate', exact: true });
	await validate.click();
	const issue = page.getByRole('link', { name: /positive withholding in Section C/ });
	await expect(issue).toBeVisible();
	await issue.click();
	await expect(relief).toBeFocused();
	await relief.fill('International Tax Treaty');
	await validate.click();
	await expect(issue).toHaveCount(0);
});

test('an empty schedule has no extra divider above its totals', async ({ page }) => {
	const schedule = await seededSchedule(page, '1602Qv2018', 'interest', []);
	const panel = page.locator('details').filter({ has: page.getByText(schedule.title, { exact: true }) });
	const emptyState = page.getByRole('region', { name: schedule.title, exact: true }).getByText('No items added', { exact: true });
	const totals = panel.locator('.wh-schedule-totals');
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 960 });
		await expect(emptyState).toBeVisible();
		await expect(emptyState).toHaveCSS('border-bottom-width', '0px');
		await expect(totals).toBeVisible();
		await expect(totals).toHaveCSS('border-top-width', '0px');
	}
});

for (const definition of withholdingDefinitions.filter(definition => definition.schedules.some(schedule => schedule.id === 'atc'))) {
	test(`${definition.code} commits a valid ATC only after Add and discards edited drafts`, async ({ page }) => {
		await seedWorkspace(page);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${definition.code}?new=true`);
		await page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true }).getByRole('radio', { name: 'Yes', exact: true }).check();
		const schedule = definition.schedules.find(schedule => schedule.id === 'atc')!;
		await openSchedule(page, schedule.title);
		await page.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true }).click();
		const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
		await editor.getByRole('button', { name: 'Add', exact: true }).click();
		await expect(editor).toBeVisible();
		const code = getWithholdingAtcs(definition.code, 'P').find(record => record.code !== 'N/A')!.code;
		await editor.getByRole('combobox', { name: 'ATC', exact: true }).click();
		await page.getByPlaceholder('Search code or income', { exact: true }).fill(code);
		await page.getByRole('option', { name: new RegExp(`^${code} `) }).first().click();
		await editor.getByRole('textbox', { name: 'Tax base', exact: true }).fill('1000');
		await expect(scheduleList(page, schedule).getByRole('listitem')).toHaveCount(0);
		await editor.getByRole('button', { name: 'Add', exact: true }).click();
		await expect(editor).toBeHidden();
		await expect(scheduleList(page, schedule).getByRole('listitem')).toHaveCount(1);
		await expect(scheduleList(page, schedule)).toContainText(code);
		await scheduleList(page, schedule).getByRole('button', { name: 'Edit line item 1', exact: true }).click();
		const edit = page.getByRole('dialog', { name: 'Edit line item 1', exact: true });
		await edit.getByRole('textbox', { name: 'Tax base', exact: true }).fill('2000');
		await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect(scheduleList(page, schedule)).toContainText('1,000.00');
		await expect(scheduleList(page, schedule)).not.toContainText('2,000.00');
	});
}

for (const [code, scheduleId, tuples] of [
	['1601E', 'atc', [['WI120', '100000', '2', '2000'], ['WI010', '20000', '10', '2000']]],
	['1600', 'payees', [['001234567', 'First payee', 'WI100', '1000', '5', '50'], ['009876543', 'Second payee', 'WI100', '2000', '5', '100']]],
	['1601FQ', 'treaty', [['TT01', 'WI202', '1000', '5', '50'], ['TT02', 'WI203', '2000', '10', '200']]]
] as const) {
	test(`${code}/${scheduleId} drags whole rows, animates, and persists its order`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 1100 });
		const schedule = await seededSchedule(page, code, scheduleId, tuples.map(tuple => [...tuple]));
		const list = scheduleList(page, schedule);
		if (code === '1601FQ') await returnToSummary(page);
		await expect(page.getByRole('region', { name: 'Return period' }).locator('> div').first()).toHaveCSS('flex-basis', '0px');
		if (code === '1601FQ') await openSchedule(page, schedule.title);
		await page.evaluate(() => document.fonts.ready);
		await list.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await page.evaluate(() => new Promise(requestAnimationFrame));
		const original = await list.getByRole('listitem').first().elementHandle();
		const source = await list.getByRole('button', { name: 'Drag line item 2', exact: true }).boundingBox();
		const target = await list.getByRole('button', { name: 'Drag line item 1', exact: true }).boundingBox();
		await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
		await page.mouse.down();
		await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2 - 2, { steps: 8 });
		await expect(list.getByRole('listitem').first()).toContainText(tuples[1][0]);
		await page.mouse.up();
		expect(await original!.textContent()).toContain(tuples[0][0]);
		await list.getByRole('button', { name: 'Drag line item 1', exact: true }).press('ArrowDown');
		await expect.poll(() => original!.evaluate(element => element.getAnimations().some(animation => animation.playState === 'running' && (animation.effect as KeyframeEffect).getKeyframes().some(frame => frame.transform && frame.transform !== 'none')))).toBe(true);
		await list.getByRole('button', { name: 'Drag line item 2', exact: true }).press('ArrowUp');
		await list.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
		await page.getByRole('dialog', { name: 'Edit line item 1', exact: true }).getByRole('button', { name: 'Delete item', exact: true }).click();
		await expect(page.getByRole('dialog')).toBeHidden();
		await page.getByRole('region', { name: schedule.title, exact: true }).getByRole('button', { name: 'Undo', exact: true }).click();
		await expect(list.getByRole('listitem').first()).toContainText(tuples[1][0]);
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(/\/forms$/);
		const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns[0].values);
		for (const [index, field] of schedule.rows[0].fields.entries()) if (!field.readonly) expect(saved[field.id]).toBe(tuples[1][index]);
		await openSavedReturn(page);
		await openSchedule(page, schedule.title);
		await expect(list.getByRole('listitem').first()).toContainText(tuples[1][0]);
	});
}

test('overflow drafts allocate row 11 only on commit', async ({ page }) => {
	const schedule = await seededSchedule(page, '1601E', 'atc', Array.from({ length: 10 }, () => ['WI120', '1000', '2', '20']));
	const list = scheduleList(page, schedule);
	const add = page.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true });
	await add.click();
	const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
	await expect(editor.locator('[id="frm1601E:txtAtcCode11"]')).toBeVisible();
	await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(editor).toBeHidden();
	await expect(list.getByRole('listitem')).toHaveCount(10);
	await add.click();
	await editor.getByRole('combobox', { name: 'ATC', exact: true }).click();
	await page.getByPlaceholder('Search code or income', { exact: true }).fill('WI120');
	await page.getByRole('option', { name: /^WI120 / }).click();
	await editor.getByRole('textbox', { name: 'Tax base', exact: true }).fill('2000');
	await editor.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(list.getByRole('listitem')).toHaveCount(11);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns[0].values);
	expect(saved['frm1601E:__rows:atc']).toBe('11');
	expect(saved['frm1601E:txtTaxBase11']).toBe('2000');
});

test('annual month rows use draft editing while preserving their assigned month', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1604C?new=true`);
	const schedule = getWithholdingDefinition('1604C')!.schedules[0];
	await openSchedule(page, schedule.title);
	await page.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
	await editor.getByRole('combobox', { name: 'Schedule row', exact: true }).click();
	await page.getByRole('option', { name: 'March', exact: true }).click();
	await expect(editor.locator('[id="frm1604c:txtSched1Date3"]')).toBeVisible();
	await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(scheduleList(page, schedule).getByRole('listitem')).toHaveCount(0);
});

test('fixed fringe-benefit rows keep their prescribed category and tax rate', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1603Qv2018?new=true`);
	await page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true }).getByRole('radio', { name: 'Yes', exact: true }).check();
	const schedule = getWithholdingDefinition('1603Qv2018')!.schedules[0];
	await openSchedule(page, schedule.title);
	await page.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
	await editor.getByRole('textbox', { name: 'Monetary value of benefit', exact: true }).fill('650');
	await editor.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(editor).toBeHidden();
	const list = scheduleList(page, schedule);
	await expect(list).toContainText('Citizens and resident / engaged aliens');
	await expect(list).toContainText('350.00');
	await expect(list.getByRole('button', { name: /^Drag line item/ })).toHaveCount(0);
});

test('1601E reopens a schedule item after closing its drawer', async ({ page }) => {
	const schedule = await seededSchedule(page, '1601E', 'atc', [['WI120', '100000', '2', '2000']]);
	const edit = scheduleList(page, schedule).getByRole('button', { name: 'Edit line item 1', exact: true });
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1', exact: true });

	await edit.click();
	await expect(drawer).toBeVisible();
	await drawer.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(drawer).toBeHidden();

	await edit.click();
	await expect(drawer.getByRole('combobox', { name: 'ATC', exact: true })).toBeFocused();
});

test('1601FQ Schedule 1 validates a retained treaty code before updating the draft', async ({ page }) => {
	const schedule = await seededSchedule(page, '1601FQ', 'treaty', [['TT01', 'WI202', '1000', '5', '50']]);
	const list = scheduleList(page, schedule);
	await list.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1', exact: true });
	const treatyCode = drawer.getByRole('textbox', { name: 'Treaty code', exact: true });
	const update = drawer.getByRole('button', { name: 'Update', exact: true });
	await expect(treatyCode).toHaveValue('TT01');
	await update.click();
	await expect(drawer.getByText('Enter a treaty code available in Schedule 1 of the installed BIR form.')).toBeVisible();
	await expect(treatyCode).toBeFocused();
	await treatyCode.fill('AU');
	await update.click();
	await expect(drawer).toBeHidden();
	await expect(list).toContainText('AU');
	await returnToSummary(page);
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(/\/forms$/);
	await openSavedReturn(page);
	await openSchedule(page, schedule.title);
	await expect(scheduleList(page, schedule)).toContainText('AU');
});

test('validation opens the affected schedule from the return summary page', async ({ page }) => {
	const definition = getWithholdingDefinition('1603Qv2018')!;
	const amount = definition.schedules[0].rows[0].fields.find(field => field.type === 'money' && !field.readonly)!;
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'invalid-schedule', taxpayerId, formCode: definition.code, returnPeriod: '2025Q2',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			[definition.yearField]: '2025', [definition.quarterField!]: 'Q2',
			[definition.prefix + 'optWithheld']: 'Y', [amount.id]: 'invalid'
		}
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${definition.code}?return=invalid-schedule&validate=true`);
	const pager = page.getByRole('navigation', { name: 'Return pages' });
	await expect(pager).toContainText('Page 1 of 2', { timeout: 20_000 });
	await page.locator(`a[href="#${encodeURIComponent(amount.id)}"]`).click();
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1' });
	await expect(drawer.locator(`[id="${amount.id}"]`)).toBeFocused();
	await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(pager).toContainText('Page 2 of 2');
});

test('schedule pointer previews cancel on Escape and reduced motion skips reordering animation', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1100 });
	const schedule = await seededSchedule(page, '1601E', 'atc', [['WI120', '100000', '2', '2000'], ['WI010', '20000', '10', '2000']]);
	const list = scheduleList(page, schedule);
	await expect(page.getByRole('region', { name: 'Return period' }).locator('> div').first()).toHaveCSS('flex-basis', '0px');
	await page.evaluate(() => document.fonts.ready);
	await list.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
	await page.evaluate(() => new Promise(requestAnimationFrame));
	const second = await list.getByRole('button', { name: 'Drag line item 2', exact: true }).boundingBox();
	const first = await list.getByRole('button', { name: 'Drag line item 1', exact: true }).boundingBox();
	await page.mouse.move(second!.x + 10, second!.y + 10);
	await page.mouse.down();
	await page.mouse.move(first!.x + 10, first!.y + 10, { steps: 8 });
	await expect(list.getByRole('listitem').first()).toContainText('WI010');
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await expect(list.getByRole('listitem').first()).toContainText('WI120');
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await list.getByRole('button', { name: 'Drag line item 1', exact: true }).press('ArrowDown');
	await expect(list.getByRole('listitem').first()).toContainText('WI010');
	expect(await list.evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running' && Number(animation.effect?.getTiming().duration) > 1))).toHaveLength(0);
});

test('signed annual adjustments keep the committed summary calculated', async ({ page }) => {
	const definition = getWithholdingDefinition('1604CF')!;
	const schedule = definition.schedules[0];
	const tuple = schedule.rows[0].fields.map(field => field.readonly ? '900' : field.allowNegative ? '-100' : field.type === 'date' ? '2025-01-10' : field.type === 'money' ? /TaxWheld|TaxWithheld/.test(field.id) ? '1000' : '0' : 'REF01');
	await seededSchedule(page, definition.code, schedule.id, [tuple]);
	const summary = page.getByRole('complementary', { name: 'Summary', exact: true });
	await expect(summary).toContainText('900.00');
	await expect(summary.getByText('Correct the amounts to calculate the total.', { exact: true })).toHaveCount(0);
});

test('payee editor fits a narrow dark window and keeps keyboard focus visible', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 960 });
	await seedWorkspace(page, 'dark');
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1600?new=true`);
	await page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true }).getByRole('radio', { name: 'Yes', exact: true }).check();
	const schedule = getWithholdingDefinition('1600')!.schedules.find(schedule => schedule.id === 'payees')!;
	await openSchedule(page, schedule.title);
	await page.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
	const first = editor.getByRole('textbox', { name: 'Payee TIN', exact: true });
	await expect(first).toBeFocused();
	await expect(first).toHaveAttribute('inputmode', 'numeric');
	await first.fill('00123456700008');
	await first.press('Tab');
	await expect(first).toHaveValue('001-234-567-00008');
	await editor.evaluate(async element => { await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await page.screenshot({ path: testInfo.outputPath('schedule-payee-dark-narrow.png') });
	await page.keyboard.press('Escape');
	await expect(editor).toBeHidden();
});

for (const definition of withholdingDefinitions.filter(definition => definition.schedules.length)) {
	test(`${definition.code} schedule adds use an isolated draft editor`, async ({ page }) => {
		await seedWorkspace(page);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${definition.code}?new=true`);
		await expect(page.getByRole('region', { name: `BIR Form ${definition.code} workspace`, exact: true }).getByRole('heading', { level: 1 })).toBeVisible();
		const withheld = page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true });
		if (await withheld.count()) await withheld.getByRole('radio', { name: 'Yes', exact: true }).check();
		for (const schedule of definition.schedules) {
			await openSchedule(page, schedule.title);
			const add = page.getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true });
			await add.click();
			const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
			await expect(editor).toBeVisible();
			const input = schedule.rows[0].fields.find(field => !field.readonly)!;
			await expect(editor.locator(`[id="${input.id}"]`)).toBeVisible();
			await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
			await expect(editor).toBeHidden();
			await expect(page.getByRole('list', { name: `${schedule.title} line items`, exact: true }).getByRole('listitem')).toHaveCount(0);
		}
	});
}

test('withholding schedules keep Add in the header and delete through the item drawer', async ({ page }) => {
	const schedule = await seededSchedule(page, '1601E', 'atc', [['WI120', '100000', '2', '2000']]);
	const panel = page.getByRole('region', { name: schedule.title, exact: true });
	await expect(panel.locator('.schedule-actions').getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true })).toBeVisible();
	await scheduleList(page, schedule).getByRole('button', { name: 'Edit line item 1', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1', exact: true });
	await drawer.getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(drawer).toBeHidden();
	await expect(scheduleList(page, schedule).getByRole('listitem')).toHaveCount(0);
	await expect(panel.locator('.schedule-actions').getByRole('button', { name: `Add line item to ${schedule.title}`, exact: true })).toBeFocused();
	await panel.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(scheduleList(page, schedule)).toContainText('WI120');
});

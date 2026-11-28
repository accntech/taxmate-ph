import { expect, test } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId } from './fixtures';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';
import { printSavedReturn } from './helpers/return-pdf';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

for (const width of [320, 390]) {
	test(`gives Save draft a full row above the other actions at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 844 });
		await seedWorkspace(page, width === 320 ? 'light' : 'dark');
		await page.goto(formPath);
		const buttons = page.getByLabel('Return actions').getByRole('button');
		await expect(buttons).toHaveText(['Save draft', 'Validate', 'Print PDF', 'Cancel']);
		const bounds = await buttons.evaluateAll(elements => elements.map(element => {
			const { top, left, right, height } = element.getBoundingClientRect();
			return { top, left, right, height };
		}));
		const [saveDraft, validate, print, cancel] = bounds;
		expect(saveDraft.left).toBeCloseTo(validate.left);
		expect(saveDraft.right).toBeCloseTo(cancel.right);
		expect(validate.top).toBeGreaterThanOrEqual(saveDraft.top + saveDraft.height);
		expect(print.top).toBe(validate.top);
		expect(cancel.top).toBe(validate.top);
		for (const button of bounds) {
			expect(button.left).toBeGreaterThanOrEqual(0);
			expect(button.right).toBeLessThanOrEqual(width);
			expect(button.height).toBeGreaterThanOrEqual(44);
		}
		await page.screenshot({ path: testInfo.outputPath(`return-actions-${width}px.png`), animations: 'disabled' });
	});
}

test('keeps all return actions together above the status in a mid-width window', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 680, height: 844 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/0605?new=true`);
	const actions = page.getByLabel('Return actions');
	const buttons = actions.getByRole('button');
	const status = actions.getByRole('status');
	await expect(status).toHaveText('Save draft to keep this return on this device.');
	await expect(buttons).toHaveText(['Save draft', 'Validate', 'Print PDF', 'Cancel']);
	const bounds = await buttons.evaluateAll(elements => elements.map(element => {
		const { top, bottom } = element.getBoundingClientRect();
		return { top, bottom };
	}));
	expect(new Set(bounds.map(button => button.top)).size).toBe(1);
	expect((await status.boundingBox())!.y).toBeGreaterThanOrEqual(bounds[0].bottom);
	await page.screenshot({ path: testInfo.outputPath('return-actions-680px.png'), animations: 'disabled' });
});

test('validates current edits without saving and links to the invalid field', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'dark');
	await page.goto(formPath);
	const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
	const year = page.getByRole('textbox', { name: 'Year', exact: true });
	const actions = page.getByLabel('Return actions');
	const validate = actions.getByRole('button', { name: 'Validate', exact: true });

	await year.fill('2000');
	await validate.click();
	await expect(page.getByRole('alert')).toContainText('Enter a year from 2018');
	await page.getByRole('link', { name: /Enter a year from 2018/ }).click();
	await expect(year).toBeFocused();
	await page.screenshot({ path: testInfo.outputPath('validation-mobile-dark.png'), animations: 'disabled' });

	await year.fill('2025');
	await validate.click();
	await expect(actions.getByRole('status')).toHaveText('Return passed validation.');
	await expect(page.getByRole('status').and(page.locator('[data-slot="toast"]'))).toContainText('Return passed validation.');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(page).toHaveURL(formPath);
	expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
});

test('prints current unsaved edits as a draft PDF', async ({ page }, testInfo) => {
	await seedWorkspace(page);
	await seedLegacyPrintArtwork(page);
	await page.goto(formPath);
	const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
	const year = page.getByRole('textbox', { name: 'Year', exact: true });
	await year.fill('2025');
	await page.getByLabel('Return actions').scrollIntoViewIfNeeded();
	await page.screenshot({ path: testInfo.outputPath('editor-desktop-light.png'), animations: 'disabled' });

	const printButton = page.getByLabel('Return actions').getByRole('button', { name: 'Print PDF', exact: true });
	const print = await printSavedReturn(page, '1601EQ', testInfo.outputPath('return-editor-draft.pdf'), () => printButton.click());
	await expect(print.locator('.legacy-year input')).toHaveValue('2025');
	await expect(print.locator('.pdf-draft-watermark, .withholding-print-draft').first()).toHaveText('DRAFT');
	await print.close();

	await page.getByRole('button', { name: 'Not now', exact: true }).click();
	await expect(printButton).toBeFocused();
	await expect(year).toHaveValue('2025');
	await expect(page).toHaveURL(formPath);
	expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
});

test('asks before leaving a changed return and keeps edits when the user stays', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(formPath);
	const year = page.getByRole('textbox', { name: 'Year', exact: true });
	await year.fill('2025');

	await page.getByRole('link', { name: '← Back to forms' }).click();
	const dialog = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
	await expect(dialog).toBeVisible({ timeout: 2_000 });
	await dialog.getByRole('button', { name: 'Keep editing' }).click();
	await expect(year).toHaveValue('2025');

	await page.getByRole('button', { name: 'Cancel', exact: true }).click();
	await dialog.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(formPath.split('/1601EQ')[0]);
	await page.getByRole('link', { name: /^Edit BIR Form/ }).click();
	await expect(year).toHaveValue('2026');
});

test('protects an uploaded return in the list and through its direct link', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'review-return', taxpayerId, formCode: '1601EQ', returnPeriod: '2026Q2',
		status: 'Submitted', finalFlag: '1', submittedAt: 1794441600000, updatedAt: 1794441600000,
		values: { 'frm1601EQ:txtYear': '2026', 'frm1601EQ:optQuarter': 'Q2' }
	}]);
	const formsPath = formPath.split('/1601EQ')[0];
	await page.goto(formsPath);
	await expect(page.getByRole('link', { name: /View BIR Form 1601EQ/ })).toBeVisible({ timeout: 2_000 });
	await page.getByRole('button', { name: /More actions/ }).click();
	for (const name of ['Mark as final', 'Submit to BIR', 'Prepare locally', 'Delete…']) {
		await expect(page.getByRole('menuitem', { name, exact: true })).toHaveCount(0);
	}

	// A previously saved editor URL must use the same access policy as the list.
	await page.goto(formPath);
	await expect(page.getByRole('textbox', { name: 'Year', exact: true })).toBeDisabled();
	const buttons = page.getByLabel('Return actions').getByRole('button');
	await expect(buttons).toHaveText(['Print PDF']);
	await expect(buttons.first()).toBeEnabled();
});

test('announces a successful draft save on the returns list', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(formPath);
	await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: /Draft saved.*1601EQ.*2025Q2/ })).toBeVisible({ timeout: 2_000 });
});

test('announces a failed finalization without changing the saved draft', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(formPath.split('/1601EQ')[0]);
	const actions = page.getByRole('button', { name: /More actions/ });
	await expect(actions).toBeVisible();
	await page.evaluate(() => {
		const internals = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = internals.invoke;
		internals.invoke = (command: string, ...args: unknown[]) => {
			if (command === 'save_working_returns') throw new Error('Fixture storage unavailable');
			return invoke(command, ...args);
		};
	});
	await actions.click();
	await page.getByRole('menuitem', { name: 'Mark as final' }).click();
	await expect(page.getByRole('alert')).toContainText('Fixture storage unavailable', { timeout: 2_000 });
	await expect(page.getByRole('row').filter({ hasText: '1601EQ' })).toContainText('Draft');
});

test('guards a native close request when a return has unsaved edits', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(formPath);
	const year = page.getByRole('textbox', { name: 'Year', exact: true });
	await year.fill('2025');

	await page.evaluate(() => Reflect.get(window, 'requestTestWindowClose')());
	const dialog = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
	await expect(dialog).toBeVisible({ timeout: 2_000 });
	await dialog.getByRole('button', { name: 'Keep editing' }).click();
	await expect(year).toHaveValue('2025');
	expect(await page.evaluate(() => Reflect.get(window, 'testWindowClosed'))).toBeUndefined();

	await page.evaluate(() => Reflect.get(window, 'requestTestWindowClose')());
	await dialog.getByRole('button', { name: 'Discard changes' }).click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testWindowClosed'))).toBe(true);
});

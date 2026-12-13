import { expect, test, type Page } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId, openSavedReturn, returnRowMenuItem } from './fixtures';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';
import { printSavedReturn } from './helpers/return-pdf';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

async function selectMobileAction(page: Page, name: string) {
	const actions = page.getByLabel('Return actions', { exact: true });
	await actions.getByRole('button', { name: 'More return actions', exact: true }).click();
	await page.getByRole('menu', { name: 'More return actions', exact: true })
		.getByRole('menuitem', { name, exact: true }).click();
}

for (const width of [320, 390]) {
	test(`keeps page controls and Save draft visible beside the overflow at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 844 });
		await seedWorkspace(page, width === 320 ? 'light' : 'dark');
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1701?new=true`);
		const actions = page.getByLabel('Return actions', { exact: true });
		const pager = actions.getByRole('navigation', { name: 'Return pages', exact: true });
		const saveDraft = actions.getByRole('button', { name: 'Save draft', exact: true });
		const overflow = actions.getByRole('button', { name: 'More return actions', exact: true });
		await expect(pager).toBeVisible({ timeout: 15_000 });
		await expect(saveDraft).toBeVisible();
		await expect(overflow).toBeVisible();
		for (const name of ['Validate', 'Print PDF', 'Cancel']) {
			await expect(actions.getByRole('button', { name, exact: true })).toHaveCount(0);
		}
		const [pageBounds, saveBounds, menuBounds] = await Promise.all([
			pager.boundingBox(), saveDraft.boundingBox(), overflow.boundingBox()
		]);
		expect(pageBounds!.x).toBeGreaterThanOrEqual(0);
		expect(pageBounds!.x + pageBounds!.width).toBeLessThanOrEqual(saveBounds!.x);
		const nextBounds = (await pager.getByRole('button', { name: 'Next page', exact: true }).boundingBox())!;
		expect(nextBounds.x + nextBounds.width).toBeLessThanOrEqual(pageBounds!.x + pageBounds!.width);
		expect(saveBounds!.x + saveBounds!.width).toBeLessThanOrEqual(menuBounds!.x);
		expect(menuBounds!.x + menuBounds!.width).toBeLessThanOrEqual(width);
		await page.screenshot({ path: testInfo.outputPath(`return-actions-${width}px.png`), animations: 'disabled' });
		await overflow.press('ArrowDown');
		const menu = page.getByRole('menu', { name: 'More return actions', exact: true });
		await expect(menu.getByRole('menuitem')).toHaveText(['Validate', 'Print PDF', 'Cancel']);
		const panelWidth = await menu.evaluate(element => (element as HTMLElement).offsetWidth);
		expect(panelWidth).toBeGreaterThanOrEqual(150);
		expect(panelWidth).toBeLessThanOrEqual(165);
		const rowSizes = await menu.getByRole('menuitem').evaluateAll(items =>
			items.map(item => ({ width: (item as HTMLElement).offsetWidth, height: (item as HTMLElement).offsetHeight }))
		);
		for (const row of rowSizes) {
			expect(row.width).toBeGreaterThanOrEqual(panelWidth - 12);
			expect(row.height).toBeGreaterThanOrEqual(34);
			expect(row.height).toBeLessThanOrEqual(38);
		}
		await expect(menu).toBeInViewport({ ratio: 1 });
		await page.screenshot({ path: testInfo.outputPath(`return-overflow-${width}px.png`), animations: 'disabled' });
		await expect(menu.getByRole('menuitem', { name: 'Validate', exact: true })).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(overflow).toBeFocused();
	});
}

test('keeps all return actions together above the status on desktop', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1024, height: 844 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/0605?new=true`);
	const actions = page.getByLabel('Return actions', { exact: true });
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
	await page.screenshot({ path: testInfo.outputPath('return-actions-1024px.png'), animations: 'disabled' });

	await page.setViewportSize({ width: 390, height: 844 });
	await page.evaluate(() => { document.documentElement.dataset.tauriPlatform = 'macos'; });
	await expect(buttons).toHaveText(['Save draft', 'Validate', 'Print PDF', 'Cancel']);
	await expect(actions.getByRole('button', { name: 'More return actions', exact: true })).toHaveCount(0);
});

test('validates current edits without saving and links to the invalid field', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'dark');
	await page.goto(formPath);
	const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
	const year = page.getByRole('textbox', { name: 'Year', exact: true });
	const actions = page.getByLabel('Return actions', { exact: true });

	await year.fill('2000');
	await selectMobileAction(page, 'Validate');
	await expect(page.getByRole('alert')).toContainText('Enter a year from 2018');
	await page.getByRole('link', { name: /Enter a year from 2018/ }).click();
	await expect(year).toBeFocused();
	await page.screenshot({ path: testInfo.outputPath('validation-mobile-dark.png'), animations: 'disabled' });

	await year.fill('2025');
	await selectMobileAction(page, 'Validate');
	await expect(actions.getByRole('status')).toHaveText('Return passed validation.');
	await expect(page.getByRole('status').filter({ hasText: 'Return passed validation.' })).toHaveCount(1);
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(page).toHaveURL(formPath);
	expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
});

for (const mobile of [false, true]) {
	test(`prints unsaved edits and restores focus on ${mobile ? 'mobile' : 'desktop'}`, async ({ page }, testInfo) => {
		if (mobile) await page.setViewportSize({ width: 390, height: 844 });
		await seedWorkspace(page);
		await seedLegacyPrintArtwork(page);
		await page.goto(formPath);
		const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
		const year = page.getByRole('textbox', { name: 'Year', exact: true });
		const actions = page.getByLabel('Return actions', { exact: true });
		const notice = actions.getByText('Print PDF includes unsaved edits.', { exact: true });
		await expect(year).toHaveValue('2026');
		await expect(notice).toHaveCount(0);
		await year.fill('2025');
		await expect(notice).toBeVisible();
		const printTrigger = actions.getByRole('button', {
			name: mobile ? 'More return actions' : 'Print PDF',
			exact: true
		});
		await actions.scrollIntoViewIfNeeded();
		await actions.screenshot({ path: testInfo.outputPath('print-includes-unsaved-edits.png'), animations: 'disabled' });
		const print = await printSavedReturn(page, '1601EQ', testInfo.outputPath('return-editor-draft.pdf'),
			() => mobile ? selectMobileAction(page, 'Print PDF') : printTrigger.click());
		await expect(print.locator('.legacy-year input')).toHaveValue('2025');
		await expect(print.locator('.pdf-draft-watermark, .withholding-print-draft').first()).toHaveText('DRAFT');
		await print.close();

		await page.getByRole('button', { name: 'Not now', exact: true }).click();
		await expect(printTrigger).toBeFocused();
		await expect(year).toHaveValue('2025');
		await expect(page).toHaveURL(formPath);
		expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
	});
}

test('asks before leaving a changed return and keeps edits when the user stays', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	await page.goto(formPath);
	const year = page.getByRole('textbox', { name: 'Year', exact: true });
	await year.fill('2025');

	await page.getByRole('banner', { name: 'Mobile navigation' }).getByRole('link', { name: 'Tax Returns', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
	await expect(dialog).toBeVisible({ timeout: 2_000 });
	await dialog.getByRole('button', { name: 'Keep editing' }).click();
	await expect(year).toHaveValue('2025');

	await selectMobileAction(page, 'Cancel');
	await dialog.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(formPath.split('/1601EQ')[0]);
	await openSavedReturn(page, /^Edit BIR Form/);
	await expect(year).toHaveValue('2026');
});

test('protects an uploaded return in the list and through its direct link', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'review-return', taxpayerId, formCode: '1601EQ', returnPeriod: '2026Q2',
		submissionHistoryId: 'confirmed-filing', status: 'Submitted', finalFlag: '1', submittedAt: 1794441600000, updatedAt: 1794441600000,
		values: { 'frm1601EQ:txtYear': '2026', 'frm1601EQ:optQuarter': 'Q2' }
	}]);
	const formsPath = formPath.split('/1601EQ')[0];
	await page.goto(formsPath);
	await expect(await returnRowMenuItem(page, /View BIR Form 1601EQ/)).toBeVisible({ timeout: 2_000 });
	await expect(page.getByRole('menuitem', { name: /XML/i })).toHaveCount(0);
	for (const name of ['Mark as final', 'Submit to BIR', 'Prepare locally', 'Delete…']) {
		await expect(page.getByRole('menuitem', { name, exact: true })).toHaveCount(0);
	}

	// A previously saved editor URL must use the same access policy as the list.
	await page.goto(formPath);
	await expect(page.getByRole('textbox', { name: 'Year', exact: true })).toBeDisabled();
	const buttons = page.getByLabel('Return actions', { exact: true }).getByRole('button');
	await expect(buttons).toHaveText(['Print PDF']);
	await expect(buttons.first()).toBeEnabled();

	await page.setViewportSize({ width: 390, height: 844 });
	const overflow = page.getByRole('button', { name: 'More return actions', exact: true });
	await overflow.click();
	const menu = page.getByRole('menu', { name: 'More return actions', exact: true });
	await expect(menu.getByRole('menuitem')).toHaveText(['Print PDF']);
	await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toHaveCount(0);

	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'userAgent', { value: 'Android' });
	});
	await page.reload();
	await expect(page.getByRole('textbox', { name: 'Year', exact: true })).toBeDisabled();
	await expect(overflow).toHaveCount(0);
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
			if (command === 'save_working_return' || command === 'save_working_returns') throw new Error('Fixture storage unavailable');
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

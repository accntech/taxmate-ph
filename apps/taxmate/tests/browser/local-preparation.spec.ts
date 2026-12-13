import { expect, test } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId } from './fixtures';

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

test('preparing a return saves structured inputs without invoking XML submission', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { persistReturns: true });
	await page.addInitScript(() => {
		localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ submissionMode: 'dry_run' }));
	});
	await page.goto(formsPath);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const submissions: unknown[] = [];
		Reflect.set(window, 'testXmlSubmissions', submissions);
		native.invoke = (command: string, args: unknown) => {
			if (command === 'submit_return') submissions.push(args);
			return invoke(command, args);
		};
	});

	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await page.getByRole('menuitem', { name: 'Prepare locally', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Package prepared locally.' })).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'testXmlSubmissions'))).toHaveLength(0);
	const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
	expect(records[0].preparedXml).toMatchObject([{
		id: expect.any(String),
		version: 1,
		values: { 'frm1601EQ:txtYear': '2026', txtFinalFlag: '2' }
	}]);
	expect(records[0].preparedXml[0]).not.toHaveProperty('xml');
});

test('prepared values survive draft edits without exposing XML downloads', async ({ page }, testInfo) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { persistReturns: true });
	await page.addInitScript(() => {
		localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ submissionMode: 'dry_run' }));
	});
	await page.goto(formsPath);
	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await page.getByRole('menuitem', { name: 'Prepare locally', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Package prepared locally.' })).toBeVisible();

	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(formPath);
	const overflow = page.getByRole('button', { name: 'More return actions' });
	await overflow.press('ArrowDown');
	const menu = page.getByRole('menu', { name: 'More return actions' });
	await expect(menu.getByRole('menuitem')).toHaveText(['Validate', 'Print PDF', 'Cancel']);
	await expect(menu.getByRole('menuitem', { name: 'Validate' })).toBeFocused();
	await expect(menu).toBeInViewport({ ratio: 1 });
	await page.screenshot({ path: testInfo.outputPath('prepared-editor-actions.png'), animations: 'disabled' });
	await page.keyboard.press('Escape');
	await expect(overflow).toBeFocused();
	await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.reload();

	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await expect(page.getByRole('menuitem', { name: 'Prepare locally' })).toBeVisible();
	await expect(page.getByRole('menuitem', { name: /XML/i })).toHaveCount(0);
	const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
	expect(records[0]).toMatchObject({
		values: { 'frm1601EQ:txtYear': '2025' },
		preparedXml: [{ values: { 'frm1601EQ:txtYear': '2026', txtFinalFlag: '2' } }]
	});
});

import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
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

test('a prepared XML download uses the frozen revision after an edit and reload', async ({ page }, testInfo) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { persistReturns: true });
	await page.addInitScript(() => {
		localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ submissionMode: 'dry_run' }));
	});
	await page.goto(formsPath);
	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await page.getByRole('menuitem', { name: 'Prepare locally', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Package prepared locally.' })).toBeVisible();

	await page.goto(formPath);
	await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.reload();

	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await expect(page.getByRole('menuitem', { name: 'Download prepared XML', exact: true })).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('prepared-xml-menu.png'), animations: 'disabled' });
	const downloaded = page.waitForEvent('download');
	await page.getByRole('menuitem', { name: 'Download prepared XML', exact: true }).click({ timeout: 3_000 });
	const file = await downloaded;
	expect(file.suggestedFilename()).toContain('2026Q2');
	const xml = await readFile((await file.path())!, 'utf8');
	expect(xml).toContain('frm1601EQ:txtYear=2026frm1601EQ:txtYear=');
	expect(xml).toContain('txtFinalFlag=2txtFinalFlag=');
});

test('a filed download uses the confirmed history ID and original payload', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'filed-working-copy',
		taxpayerId,
		formCode: '1601EQ',
		returnPeriod: '2026Q2',
		status: 'Submitted',
		updatedAt: 1794441600000,
		submittedAt: 1794441600000,
		submissionHistoryId: 'confirmed-filing',
		finalFlag: '1',
		values: { 'frm1601EQ:txtYear': '2025' }
	}]);
	await page.goto(formsPath);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => {
			if (command !== 'read_filed_return_xml') return invoke(command, args);
			Reflect.set(window, 'xmlHistoryArgs', args);
			return Promise.resolve({ filename: 'filed.xml', xml: '<?xml version="1.0"?><filed>2026</filed>' });
		};
	});
	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	const download = page.waitForEvent('download');
	await page.getByRole('menuitem', { name: 'Download filed XML', exact: true }).click({ timeout: 3_000 });
	const file = await download;
	expect(await page.evaluate(() => Reflect.get(window, 'xmlHistoryArgs'))).toEqual({ id: 'confirmed-filing' });
	expect(file.suggestedFilename()).toBe('filed.xml');
	expect(await readFile((await file.path())!, 'utf8')).toBe('<?xml version="1.0"?><filed>2026</filed>');
});

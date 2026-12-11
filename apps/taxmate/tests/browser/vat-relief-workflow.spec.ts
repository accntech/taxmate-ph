import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { readWorkbook, writeWorkbook, type CellValue } from 'minkexcel';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { seedWorkspace } from './fixtures';
import { findPdfText, inspectPdf } from './helpers/pdf-inspection';
import { workbookBuffer } from './helpers/workbook';

const profile = {
	id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'SAMPLE COMPANY', taxpayerClassification: 'N', rdoCode: '040',
	address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000', category: 'P'
} as const;
const listingsPath = `/vat-relief/taxpayers/${profile.id}/listings`;
const salesPath = listingsPath + '/2025-03/sales';
const salesKey = profile.id + ':2025-03:S';

function savedSales(page: Page) {
	return page.evaluate(key => JSON.parse(localStorage.getItem('taxmate.vat-relief.v1') ?? '{}').months?.[key] ?? null, salesKey);
}

async function failNextVatWrite(page: Page) {
	await page.evaluate(() => {
		const setItem = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (key === 'taxmate.vat-relief.v1') {
				Storage.prototype.setItem = setItem;
				throw new Error('Simulated workspace write failure');
			}
			setItem.call(this, key, value);
		};
	});
}

function listingActionMenu(page: Page) {
	return page.getByRole('menu', { name: 'More listing actions', exact: true });
}

function savedListingTrigger(page: Page, listing: string) {
	return page.getByRole('button', { name: `More actions for ${listing}`, exact: true });
}

async function savedListingAction(page: Page, listing: string, action: string) {
	await savedListingTrigger(page, listing).click();
	await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function selectListingAction(page: Page, name: string) {
	await page.getByRole('button', { name: 'More listing actions', exact: true }).click();
	await listingActionMenu(page).getByRole('menuitem', { name, exact: true }).click();
}

function entryMenuTrigger(scope: Page | Locator) {
	return scope.getByRole('button', { name: /^More actions for / });
}

async function selectEntryAction(page: Page, name: 'Edit entry' | 'Remove entry', scope: Page | Locator = page) {
	await entryMenuTrigger(scope).click();
	await page.getByRole('menuitem', { name, exact: true }).click();
}

async function fillEntryDate(date: Locator, iso: string) {
	const [year, month, day] = iso.split('-');
	await date.getByRole('spinbutton', { name: 'Year', exact: true }).fill(year);
	await date.getByRole('spinbutton', { name: 'Month', exact: true }).fill(month);
	const dayField = date.getByRole('spinbutton', { name: 'Day', exact: true });
	await dayField.fill(day);
	await dayField.blur();
}


for (const { width, theme } of [{ width: 1440, theme: 'light' }, { width: 390, theme: 'dark' }]) {
	test(`switching from eBIRForms keeps the table visible until VAT Relief is ready at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 840 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { uiAgent: true });
		await page.goto('/ebirforms/taxpayers');
		const taxpayer = page.getByRole('link', { name: 'Example Services Corporation', exact: true });
		await expect(taxpayer).toBeVisible({ timeout: 15_000 });
		await page.evaluate(() => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			native.invoke = async (command: string, ...args: unknown[]) => {
				if (command !== 'relief_load_workspace') return invoke(command, ...args);
				await new Promise<void>(resolve => Reflect.set(window, 'releaseVatDirectory', resolve));
				return { data: null, revision: 'empty' };
			};
		});

		const vatLink = width === 390
			? page.getByRole('navigation', { name: 'Workspaces', exact: true }).getByRole('link', { name: 'VAT', exact: true })
			: page.getByRole('link', { name: /^VAT Relief/ }).first();
		await vatLink.press('Enter');
		await page.waitForFunction(() => typeof Reflect.get(window, 'releaseVatDirectory') === 'function');
		expect(new URL(page.url()).pathname).toBe('/ebirforms/taxpayers');
		await expect(taxpayer).toBeVisible();
		await page.evaluate(() => Reflect.get(window, 'releaseVatDirectory')());

		await expect(page).toHaveURL('/vat-relief');
		await expect(page.getByRole('heading', { name: 'VAT Relief', exact: true })).toBeVisible();
		await expect(taxpayer).toHaveAttribute('href', /\/vat-relief\/taxpayers\/.*\/listings$/);
	});
}

test('VAT Relief retries a failed directory load', async ({ page }) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.vat-relief.v1', 'invalid JSON');
	}, profile);
	await page.goto('/vat-relief');
	await expect(page.getByRole('heading', { name: 'Could not load taxpayers' })).toBeVisible();
	await page.evaluate(() => localStorage.removeItem('taxmate.vat-relief.v1'));
	await page.getByRole('button', { name: 'Retry', exact: true }).click();
	await expect(page.getByRole('link', { name: profile.taxpayerName, exact: true })).toBeVisible();
});

test('VAT Relief offers taxpayer setup from an empty workspace', async ({ page }) => {
	await page.goto('/vat-relief');
	await expect(page.getByText('No saved taxpayers yet. Choose New taxpayer to begin.', { exact: true })).toBeVisible({ timeout: 15_000 });
	await page.getByRole('link', { name: 'New taxpayer', exact: true }).click({ timeout: 5000 });
	const editor = page.getByRole('form', { name: 'Taxpayer profile' });
	await expect(editor.getByRole('heading', { name: 'New taxpayer', exact: true })).toBeVisible();
	await expect(editor.getByLabel('Fiscal year starts')).toHaveCount(0);
	await editor.getByRole('link', { name: 'Cancel', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'VAT Relief', exact: true })).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'VAT Relief navigation' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'VAT tools', exact: true })).toHaveCount(0);
});

test('VAT taxpayer creation saves shared details and editing saves the fiscal year start', async ({ page }) => {
	await page.goto('/vat-relief');
	await page.getByRole('link', { name: 'New taxpayer', exact: true }).click({ timeout: 15_000 });
	const form = page.getByRole('form', { name: 'Taxpayer profile' });
	await form.getByRole('textbox', { name: 'Taxpayer name', exact: true }).fill('VAT PROFILE');
	await form.getByRole('textbox', { name: 'TIN and branch code' }).fill('00123456300008');
	await form.getByRole('textbox', { name: 'RDO code', exact: true }).fill('040');
	await form.getByRole('textbox', { name: 'Address line 1', exact: true }).fill('123 TEST STREET');
	await form.getByLabel('Email', { exact: true }).fill('vat@example.test');
	await form.getByRole('button', { name: 'Save profile', exact: true }).click();
	await expect(page).toHaveURL('/vat-relief');
	const row = page.getByRole('row').filter({ hasText: 'VAT PROFILE' });
	await expect(row.getByText('vat@example.test')).toBeVisible();
	const actions = row.getByRole('button', { name: 'More actions for VAT PROFILE', exact: true });
	const edit = page.getByRole('menuitem', { name: /^Edit profile for VAT PROFILE/ });
	await actions.click();
	await edit.click();
	await expect(form.getByLabel('Fiscal year starts')).toContainText('January');
	await form.getByLabel('Fiscal year starts').click();
	await page.getByRole('option', { name: 'April', exact: true }).click();
	await form.getByLabel('Email', { exact: true }).fill('updated@example.test');
	await form.getByRole('button', { name: 'Save profile', exact: true }).click();
	await expect(row.getByText('updated@example.test')).toBeVisible();
	await actions.click();
	await edit.click();
	await expect(form.getByLabel('Fiscal year starts')).toContainText('April');
	await form.getByRole('link', { name: 'Cancel', exact: true }).click();
	await row.getByRole('button', { name: 'More actions for VAT PROFILE' }).click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Undo archive', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
});

test('VAT listings autosave and reopen under the correct branch', async ({ page }, info) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([
			profile, { ...profile, id: '00123456300009', branchCode: '00009' }
		]));
	}, profile);
	await page.goto('/vat-relief');
	await expect(page.getByRole('heading', { name: 'VAT Relief', exact: true })).toBeVisible({ timeout: 45_000 });
	await expect(page.getByRole('heading', { name: 'VAT listings', exact: true })).toHaveCount(0);
	await expect(page.getByRole('region', { name: 'Taxpayers table' })).toBeVisible();
	const search = page.getByRole('searchbox', { name: 'Search taxpayers' });
	await search.fill('001-234-563-00008');
	const firstBranch = page.getByRole('row').filter({ hasText: '00008' }).getByText(profile.taxpayerName, { exact: true });
	const secondBranch = page.getByRole('row').filter({ hasText: '00009' }).getByText(profile.taxpayerName, { exact: true });
	await expect(firstBranch).toBeVisible();
	await expect(secondBranch).toHaveCount(0);
	await search.clear();
	await firstBranch.click();
	await expect(page).toHaveURL(listingsPath, { timeout: 5000 });
	await expect(page.getByRole('heading', { name: 'VAT listings', exact: true })).toBeVisible({ timeout: 45_000 });
	const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
	const taxpayerTin = breadcrumb.getByText('001-234-563-00008', { exact: true });
	const taxpayerLink = breadcrumb.getByRole('link', { name: '001-234-563-00008', exact: true });
	const main = page.getByRole('main');
	await expect(taxpayerTin).toBeVisible();
	await taxpayerLink.click();
	await expect(page).toHaveURL(`/vat-relief/taxpayers/${profile.id}`);
	await expect(main.getByRole('heading', { name: profile.taxpayerName, exact: true })).toBeVisible();
	await expect(main.getByRole('definition').filter({ hasText: /^00008$/ })).toBeVisible();
	await expect(main.getByRole('definition').filter({ hasText: /^040$/ })).toBeVisible();
	await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('Taxpayer details');
	await expect(taxpayerLink).toHaveCount(0);
	await expect(main.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', `/vat-relief/taxpayers/${profile.id}/edit`);
	await page.goBack();
	await expect(page).toHaveURL(listingsPath);
	await expect(main.getByText('001-234-563-00008', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Create listing', exact: true }).click({ timeout: 5000 });
	const createDialog = page.getByRole('dialog', { name: 'Create listing' });
	const monthField = createDialog.getByRole('spinbutton', { name: 'Month', exact: true });
	const initialMonth = await monthField.inputValue();
	await monthField.fill('13');
	await createDialog.getByRole('heading', { name: 'Create listing' }).click();
	await expect(monthField).toHaveAttribute('aria-invalid', 'true');
	await createDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(createDialog).not.toBeVisible();
	await page.getByRole('button', { name: 'Create listing', exact: true }).click();
	await expect(monthField).toHaveValue(initialMonth);

	await createDialog.getByRole('button', { name: 'Choose month and year' }).click();
	const period = page.getByRole('dialog', { name: 'Choose month and year' });
	await period.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
	await period.getByRole('button', { name: 'March 2025', exact: true }).click();
	await expect(monthField).toHaveValue('03');
	await expect(createDialog.getByRole('spinbutton', { name: 'Year', exact: true })).toHaveValue('2025');
	await createDialog.getByRole('button', { name: 'Create listing', exact: true }).click();
	await expect(page).toHaveURL(salesPath + '?new=true');
	const dialog = page.getByRole('dialog');
	await expect(page.getByRole('heading', { name: 'Summary List of Sales', exact: true })).toBeVisible();
	await expect(taxpayerTin).toBeVisible();
	await expect(main.getByText('001-234-563-00008', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
	const addForm = page.getByRole('form', { name: 'Add sale', exact: true });
	await expect(taxpayerLink).toHaveAttribute('href', `/vat-relief/taxpayers/${profile.id}`);
	await expect(main.getByText('001-234-563-00008', { exact: true })).toBeVisible();
	const tinInput = addForm.getByLabel('TIN / branch', { exact: true });
	await tinInput.fill('99900222200712');
	await addForm.getByLabel('Registered name', { exact: true }).fill('SAMPLE CUSTOMER');
	await expect(tinInput).toHaveValue('999-002-222-00712');
	await addForm.getByLabel('VATable sales', { exact: true }).fill('1000');
	await expect(addForm.getByLabel('Output VAT', { exact: true })).toHaveValue('120.00');
	await addForm.getByRole('button', { name: 'Add entry', exact: true }).click();
	await expect(page.getByText('SAMPLE CUSTOMER', { exact: true })).toBeVisible();
	const counterpartyTin = page.getByRole('cell', { name: '999-002-222-00712', exact: true });
	const entrySearch = page.getByRole('searchbox', { name: 'Search entries', exact: true });
	for (const query of ['999-002-222', '999002222', '999-002-222-00712', '99900222200712', '00712']) {
		await entrySearch.fill(query);
		await expect(counterpartyTin).toBeVisible();
	}
	await entrySearch.clear();
	expect(await savedSales(page)).toMatchObject({ rows: [{ registered: 'SAMPLE CUSTOMER', tin: '999002222', branch: '00712' }] });
	await expect(page.getByRole('button', { name: 'Save listing', exact: true })).toHaveCount(0);
	await page.getByRole('link', { name: 'Back to VAT listings', exact: true }).click();
	const listingActions = savedListingTrigger(page, 'Sales for March 2025');
	await expect(listingActions).toBeVisible();
	await expect(page.getByRole('columnheader', { name: 'Actions', exact: true })).toHaveText('');
	await listingActions.click();
	await expect(page.getByRole('menuitem', { name: 'Edit Sales for March 2025', exact: true })).toBeVisible();
	await page.screenshot({ path: info.outputPath('vat-listing-actions.png'), animations: 'disabled' });
	await page.reload();
	await expect(listingActions).toBeVisible();
	const backToTaxpayers = page.getByRole('link', { name: 'Back to taxpayers', exact: true });
	await backToTaxpayers.click();
	await expect(taxpayerTin).toHaveCount(0);
	await secondBranch.click();
	await expect(page.getByText('No saved listings', { exact: true })).toBeVisible();
	await expect(breadcrumb.getByText('001-234-563-00009', { exact: true })).toBeVisible();
	await expect(taxpayerTin).toHaveCount(0);
	await page.goto(salesPath.replace('00008/', '00009/'));
	await expect(page.getByRole('heading', { name: 'VAT listing not found', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Back to VAT listings', exact: true }).click();
	await backToTaxpayers.click();
	await firstBranch.click();
	const editListing = page.getByRole('link', { name: 'Edit Sales for March 2025', exact: true });
	await expect(editListing).toBeVisible();
	await expect(editListing).toHaveAttribute('href', salesPath);
	await editListing.press('Enter');
	await expect(page).toHaveURL(salesPath);
	await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Sales · March 2025')).toBeVisible();
	await page.reload();
	await expect(page.getByText('SAMPLE CUSTOMER', { exact: true })).toBeVisible();
	await selectEntryAction(page, 'Edit entry');
	const editForm = page.getByRole('form', { name: 'Edit sale', exact: true });
	await expect(editForm.getByLabel('TIN / branch', { exact: true })).toHaveValue('999-002-222-00712');
	await editForm.getByLabel('Registered name', { exact: true }).fill('UPDATED CUSTOMER');
	await editForm.getByRole('button', { name: 'Update entry', exact: true }).click();
	await expect(page.getByRole('cell', { name: 'UPDATED CUSTOMER', exact: true })).toBeVisible();
	expect(await savedSales(page)).toMatchObject({ rows: [{ registered: 'UPDATED CUSTOMER', tin: '999002222', branch: '00712' }] });
	await page.reload();
	await expect(page.getByRole('cell', { name: 'UPDATED CUSTOMER', exact: true })).toBeVisible();
	await selectListingAction(page, 'Archive listing');
	await dialog.getByRole('button', { name: 'Archive listing', exact: true }).click();
	await expect(listingActions).toBeFocused();
	await page.reload();
	await page.getByRole('link', { name: 'View Sales for March 2025', exact: true }).click();
	await expect(page).toHaveURL(salesPath);
	await expect(page.getByRole('button', { name: 'Add sale', exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'More listing actions', exact: true }).click();
	await expect(listingActionMenu(page).getByRole('menuitem')).toHaveText(['Export DAT', 'Print listing']);
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Restore listing', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Add sale', exact: true })).toBeEnabled();
	expect(await savedSales(page)).toMatchObject({ archived: false, rows: [{ registered: 'UPDATED CUSTOMER' }] });
});

test('VAT listing row menus archive, restore, and delete only the chosen listing', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 800 });
	await page.addInitScript(profile => {
		if (localStorage.getItem('taxmate.vat-relief.v1')) return;
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		const row = { id: crypto.randomUUID(), registered: 'SAMPLE CUSTOMER', taxable: '100.00', vat: '12.00' };
		const owner = { id: profile.id, tin: '001234563', branch: profile.branchCode, registered: profile.taxpayerName,
			rdo: profile.rdoCode, address1: profile.address, start: '1' };
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({ version: 1, owners: [owner], months: {
			[`${profile.id}:2025-03:S`]: { archived: false, noncreditable: '0.00', rows: [row] },
			[`${profile.id}:2025-03:P`]: { archived: false, noncreditable: '0.00', rows: [] }
		} }));
	}, profile);
	await page.goto(listingsPath);
	const sales = 'Sales for March 2025';
	const salesActions = savedListingTrigger(page, sales);
	const purchasesActions = savedListingTrigger(page, 'Purchases for March 2025');
	await expect(page.getByRole('row').filter({ hasText: 'Sales' })).toContainText('March 2025', { timeout: 15_000 });
	await expect(salesActions).toBeVisible({ timeout: 10_000 });
	await expect(salesActions.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
	await salesActions.press('ArrowDown');
	const menu = page.getByRole('menu', { name: `More actions for ${sales}`, exact: true });
	await expect(menu.getByRole('menuitem')).toHaveText(['Edit', 'Archive', 'Delete']);
	await expect(menu.getByRole('menuitem', { name: `Edit ${sales}`, exact: true })).toBeFocused();
	await page.screenshot({ path: testInfo.outputPath('vat-listing-row-menu.png'), animations: 'disabled' });
	await menu.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	const archive = page.getByRole('dialog', { name: 'Archive listing', exact: true });
	await expect(archive).toContainText('Sales · March 2025');
	await archive.getByRole('button', { name: 'Archive listing', exact: true }).click();
	await expect(salesActions).toBeFocused();
	const salesRow = page.getByRole('row').filter({ has: salesActions });
	await expect(salesRow.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await salesActions.click();
	await expect(menu.getByRole('menuitem')).toHaveText(['View', 'Restore', 'Delete']);
	await menu.getByRole('menuitem', { name: 'Restore', exact: true }).click();
	await expect(salesActions).toBeFocused();
	await expect(salesRow.getByRole('cell', { name: 'Saved', exact: true })).toBeVisible();
	await savedListingAction(page, sales, 'Delete');
	const deletion = page.getByRole('dialog', { name: 'Delete listing', exact: true });
	await expect(deletion).toContainText('Sales · March 2025');
	await deletion.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(salesActions).toBeVisible();
	await savedListingAction(page, sales, 'Delete');
	await failNextVatWrite(page);
	const confirm = deletion.getByRole('button', { name: 'Delete listing', exact: true });
	await confirm.click();
	await expect(deletion.getByRole('alert')).toContainText('Simulated workspace write failure');
	expect((await savedSales(page)).rows).toHaveLength(1);
	await confirm.click();
	await expect(salesActions).toHaveCount(0);
	await expect(purchasesActions).toBeVisible();
	await expect(page.getByRole('heading', { name: 'VAT listings', exact: true })).toBeFocused();
	await page.reload();
	await expect(purchasesActions).toBeVisible();
	await expect(salesActions).toHaveCount(0);
});

test('removing the final VAT entry deletes the listing and returns to VAT listings', async ({ page }) => {
	await seedSalesEntries(page, 1);
	await page.goto(salesPath);
	await selectEntryAction(page, 'Remove entry');
	const confirm = page.getByRole('dialog', { name: 'Remove entry', exact: true });
	const remove = confirm.getByRole('button', { name: 'Remove entry', exact: true });
	await expect(confirm).toContainText(/last entry/i);
	await failNextVatWrite(page);
	await remove.click();
	await expect(confirm.getByRole('alert')).toContainText('Simulated workspace write failure');
	await expect(page).toHaveURL(salesPath);
	expect((await savedSales(page)).rows).toHaveLength(1);
	await remove.click();
	await expect(page).toHaveURL(listingsPath);
	await expect(page.getByText('No saved listings', { exact: true })).toBeVisible();
	expect(await savedSales(page)).toBeNull();
	await expect(page.getByRole('button', { name: 'Undo removal', exact: true })).toHaveCount(0);

	const toaster = page.locator('[data-slot="toaster"]');
	const removed = toaster.locator('[data-slot="toast"][data-type="success"]').filter({ hasText: 'Empty listing removed.' });
	await expect(toaster).toHaveCount(1);
	await expect(removed).toBeVisible();
	await page.getByRole('link', { name: 'Back to taxpayers', exact: true }).click();
	await expect(page).toHaveURL('/vat-relief');
	await expect(removed).toHaveCount(0);
	await page.goBack();
	await expect(page.getByText('No saved listings', { exact: true })).toBeVisible();
	await expect(removed).toHaveCount(0);
});

test('VAT routes reject unknown taxpayers and unsaved listing URLs', async ({ page }) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
	}, profile);
	await page.goto('/vat-relief/taxpayers/unknown/listings');
	await expect(page.getByRole('heading', { name: 'Taxpayer not found', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Back to taxpayers', exact: true }).click();
	await expect(page).toHaveURL('/vat-relief');
	for (const path of [salesPath, listingsPath + '/2025-13/sales', listingsPath + '/2025-03/unknown']) {
		await page.goto(path);
		await expect(page.getByRole('heading', { name: 'VAT listing not found', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Save listing' })).toHaveCount(0);
	}
	expect(await page.evaluate(() => localStorage.getItem('taxmate.vat-relief.v1'))).toBeNull();
});

const salesHeaders = ['TIN (9 digits)', 'Branch code', 'Registered name', 'Last name', 'First name',
	'Middle name', 'Address line 1', 'Address line 2', 'VAT exempt', 'Zero rated', 'VATable sales', 'Output VAT'];

function salesWorkbook(rows: CellValue[][]) {
	return workbookBuffer('Sales', [salesHeaders, ...rows]);
}

async function chooseWorkbook(dialog: Locator, buffer: Buffer) {
	await dialog.locator('input[type=file]').setInputFiles({
		name: 'listing.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer
	});
}

test('MCP uploads an Excel workbook into the existing VAT import preview', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', profile, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: { workspace?: unknown }) => {
			if (command === 'relief_save_workspace') {
				localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify(args.workspace));
				return Promise.resolve('saved');
			}
			if (['relief_load_workspace', 'alphalist_load_workspace', 'load_tin_library'].includes(command)) {
				return Promise.resolve({ data: null, revision: 'empty' });
			}
			return invoke(command, args);
		};
	});
	await page.goto(salesPath + '?new=true');
	const trigger = page.getByRole('button', { name: 'Import Excel', exact: true });
	await expect(trigger).toBeVisible();
	await trigger.click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	let session = 'first-session';
	const request = (message: object) => page.evaluate(({ message, session }) =>
		Reflect.get(window, 'sendUiAgentRequest')(message, session), { message, session });
	const target = 'Choose .xlsx or .xls file';
	const queryChooser = () => request({ method: 'query', text: target });
	let chooser = await queryChooser();
	expect(chooser).toMatchObject({
		result: { controls: [{ target, controlId: expect.any(String), actions: expect.arrayContaining(['begin_upload', 'upload_chunk']) }] }
	});
	const workbook = await salesWorkbook([['009002222', '00017', 'EXCEL CUSTOMER', '', '', '', '', '', '', '', 1000, 120]]);
	const begin = () => request({ method: 'act', target, action: 'begin_upload',
		args: { controlId: chooser.result.controls[0].controlId, filename: 'listing.xlsx', size: workbook.length } });
	const old = await begin();
	session = 'new-session';
	await expect(request({ method: 'act', target, action: 'upload_chunk',
		args: { uploadId: old.result.uploadId, offset: 0, base64: 'QQ==' } })).resolves.toMatchObject({ ok: false });
	chooser = await queryChooser();
	const start = await begin();
	expect(start).toMatchObject({ ok: true, result: { uploadId: expect.any(String), nextOffset: 0 } });
	await expect(begin()).resolves.toMatchObject({ ok: false });
	const { uploadId } = start.result;
	const half = Math.ceil(workbook.length / 2);
	const send = (offset: number, bytes: Buffer) => request({ method: 'act', target, action: 'upload_chunk', args: { uploadId, offset, base64: bytes.toString('base64') } });
	await expect(send(1, workbook.subarray(0, half))).resolves.toMatchObject({ ok: false });
	await expect(send(0, workbook.subarray(0, half))).resolves.toMatchObject({ ok: true, result: { nextOffset: half } });
	await expect(send(half, workbook.subarray(half))).resolves.toMatchObject({ ok: true, result: { status: 'previewing' } });
	const dialog = page.getByRole('dialog', { name: 'Import Sales' });
	await expect(dialog.getByRole('button', { name: 'Import 1 entry' })).toBeEnabled();
	await expect(request({ method: 'query', text: 'Spreadsheet import totals', read: true })).resolves.toMatchObject({
		result: { data: [{ label: 'Spreadsheet import totals', text: /^will create 1$/i }] }
	});
	await expect(page.evaluate(() => localStorage.getItem('taxmate.vat-relief.v1'))).resolves.toBeNull();
	await expect(request({ method: 'act', target: 'Import 1 entry', action: 'press' })).resolves.toMatchObject({ ok: true });
	await expect.poll(() => request({ method: 'query', text: 'Spreadsheet import', read: true })).toMatchObject({
		result: { data: [
			{ label: 'Spreadsheet import receipt', text: 'Import complete listing.xlsx' },
			{ label: 'Spreadsheet import result', text: /^created 1$/i }
		] }
	});
	expect(await savedSales(page)).toMatchObject({ rows: [{ registered: 'EXCEL CUSTOMER', tin: '009002222' }] });
});

test('Excel import keeps keyboard focus visible around the entire drop zone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate-ph-theme', 'dark');
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
	}, profile);
	await page.goto(salesPath + '?new=true');
	const trigger = page.getByRole('button', { name: 'Import Excel', exact: true });
	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Import Sales', exact: true });
	await expect(dialog).toBeFocused();
	const dialogShadow = await dialog.evaluate(node => getComputedStyle(node).boxShadow);
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	const dropZone = dialog.getByRole('button', { name: 'Choose .xlsx or .xls file' });
	await expect(dropZone).toBeFocused();
	await expect(dropZone).not.toHaveCSS('box-shadow', 'none');
	const clearance = await dropZone.evaluate(node => {
		const zone = node.getBoundingClientRect();
		const scrollRegion = node.closest('[data-dialog-scroll-region]')!.getBoundingClientRect();
		return Math.min(zone.top - scrollRegion.top, zone.left - scrollRegion.left, scrollRegion.right - zone.right);
	});
	expect(dialogShadow).toBe('none');
	expect(clearance).toBeGreaterThanOrEqual(3);
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
});

test('a failed Excel autosave keeps its preview open for retry', async ({ page }) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
	}, profile);
	await page.goto(salesPath + '?new=true');
	await page.getByRole('button', { name: 'Import Excel', exact: true }).press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Import Sales', exact: true });
	await chooseWorkbook(dialog, await salesWorkbook([['009002222', '00017', 'EXCEL CUSTOMER', '', '', '', '', '', '', '', 1000, 120]]));
	const importEntry = dialog.getByRole('button', { name: 'Import 1 entry', exact: true });
	await expect(importEntry).toBeEnabled();
	expect(await savedSales(page)).toBeNull();
	await failNextVatWrite(page);
	await importEntry.click();
	await expect(dialog.getByRole('alert')).toContainText('Simulated workspace write failure');
	expect(await savedSales(page)).toBeNull();
	await importEntry.click();
	await expect(dialog.getByText('Import complete')).toBeVisible();
	await dialog.getByRole('button', { name: 'Done', exact: true }).click();
	await expect(dialog).toBeHidden();
	expect(await savedSales(page)).toMatchObject({ rows: [{ registered: 'EXCEL CUSTOMER', tin: '009002222', branch: '00017' }] });
	await page.getByRole('link', { name: 'Back to VAT listings', exact: true }).click();
	await savedListingAction(page, 'Sales for March 2025', 'Edit Sales for March 2025');
	await expect(page).toHaveURL(salesPath);
	await expect(page.getByRole('cell', { name: 'EXCEL CUSTOMER', exact: true })).toBeVisible();
});

test('VAT Relief opens taxpayer setup without a tools link', async ({ page }) => {
	await page.goto('/vat-relief');
	await expect(page.getByText('No saved taxpayers yet. Choose New taxpayer to begin.', { exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'New taxpayer', exact: true })).toBeEnabled();
	await expect(page.getByRole('link', { name: 'VAT Relief tools', exact: true })).toHaveCount(0);
});

test('the former VAT Relief tools URL returns 404', async ({ page }) => {
	const response = await page.goto('/vat-relief/tools');
	expect(response?.status()).toBe(404);
});

test('VAT taxpayer editor opens and saves a legacy profile with omitted contact fields', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto('/vat-relief/taxpayers/' + profile.id + '/edit');
	const editor = page.getByRole('form', { name: 'Taxpayer profile' });
	await expect(editor.getByLabel('Contact number', { exact: true })).toHaveValue('', { timeout: 3000 });
	await expect(editor.getByLabel('Email', { exact: true })).toHaveValue('');
	await editor.getByLabel('Email', { exact: true }).fill('legacy@example.test');
	await page.evaluate(() => {
		const getItem = Storage.prototype.getItem;
		Storage.prototype.getItem = function (key) {
			if (key === 'taxmate.vat-relief.v1') Reflect.set(window, 'vatDirectoryPreloaded', true);
			return getItem.call(this, key);
		};
	});
	await page.getByRole('link', { name: 'Back to taxpayers', exact: true }).hover();
	await page.waitForFunction(() => Reflect.get(window, 'vatDirectoryPreloaded') === true);
	await editor.getByRole('button', { name: 'Save profile', exact: true }).click();
	await expect(page.getByRole('row').filter({ hasText: profile.taxpayerName })).toContainText('legacy@example.test');
});

test('restoring a VAT taxpayer replaces the archive notice and clears its undo action', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto('/vat-relief');
	const rowActions = page.getByRole('button', { name: 'More actions for ' + profile.taxpayerName, exact: true });
	await rowActions.click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Undo archive', exact: true })).toBeVisible();
	await expect(page.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Clear Status filter', exact: true })).toHaveCount(0);
	await rowActions.click();
	await page.getByRole('menuitem', { name: 'Restore', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: profile.taxpayerName + ' restored.' })).toBeVisible({ timeout: 3000 });
	await expect(page.getByRole('button', { name: 'Undo archive', exact: true })).toHaveCount(0);
});

test('a narrow VAT entry table can be reached and scrolled with the keyboard', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 840 });
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true');
	const dialog = page.getByRole('form', { name: 'Add sale', exact: true });
	await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
	await dialog.getByLabel('Registered name', { exact: true }).fill('EXAMPLE LONG COUNTERPARTY NAME FOR NARROW LEDGER');
	await dialog.getByLabel('VATable sales', { exact: true }).fill('100000000.00');
	await dialog.getByRole('button', { name: 'Add entry', exact: true }).click();
	const ledger = page.getByRole('region', { name: 'Entries table', exact: true });
	await expect(ledger).toBeVisible({ timeout: 3000 });
	await page.getByRole('button', { name: 'Show table view', exact: true }).click();
	await ledger.focus();
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Tab');
	await expect(ledger).toBeFocused();
	expect(await ledger.evaluate(element => element.matches(':focus-visible'))).toBe(true);
	await expect(ledger).toHaveCSS('outline-style', 'none');
	await expect(ledger).toHaveCSS('box-shadow', 'none');
	await expect(ledger.getByRole('columnheader', { name: 'Customer' })).toHaveCSS('box-shadow', /inset/);
	await page.keyboard.press('ArrowRight');
	await expect.poll(() => ledger.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
	for (const column of ['Customer', 'TIN / branch', 'Net amount', 'VAT']) {
		await page.keyboard.press('Tab');
		await expect(ledger.getByRole('button', { name: column, exact: true })).toBeFocused();
	}
	await page.keyboard.press('Tab');
	const actions = ledger.getByRole('button', { name: /^More actions for EXAMPLE LONG COUNTERPARTY/ });
	await expect(actions).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('menuitem', { name: 'Edit entry', exact: true })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('menuitem', { name: 'Remove entry', exact: true })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(actions).toBeFocused();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

async function seedSalesEntries(page: Page, count: number, alternateVat = false) {
	await page.addInitScript(({ profile, count, alternateVat }) => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1,
			owners: [{ id: profile.id, tin: '001234563', branch: '00008', registered: profile.taxpayerName, rdo: '040', address1: profile.address, start: '1' }],
			months: { [profile.id + ':2025-03:S']: { archived: false, noncreditable: '0.00', rows: Array.from({ length: count }, (_, index) => ({
				id: crypto.randomUUID(), registered: 'LEDGER CUSTOMER ' + (index + 1), taxable: '100.00', vat: alternateVat && index % 2 === 1 ? '0.00' : '12.00'
			})) } }
		}));
	}, { profile, count, alternateVat });
}

test('the VAT listings toolbar downloads a fiscal quarter across years as Libro DAT files', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 840 });
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([{ ...profile, tradeName: profile.taxpayerName }]));
		const sale = { tin: '999002222', registered: 'Café Customer', taxable: '100.00', vat: '12.00' };
		const purchase = { tin: '999002223', registered: 'Sample Supplier', services: '25.50', vat: '3.06' };
		const month = (row: Record<string, string>, noncreditable = '0.00') => ({
			archived: false, noncreditable, rows: [{ ...row, id: crypto.randomUUID() }]
		});
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1,
			owners: [{ id: profile.id, tin: '001234563', branch: profile.branchCode, registered: profile.taxpayerName,
				rdo: '040', address1: profile.address, address2: profile.address2, start: '11' }],
			months: {
				[`${profile.id}:2026-11:S`]: month(sale),
				[`${profile.id}:2025-10:S`]: month(sale),
				[`${profile.id}:2025-11:S`]: month(sale),
				[`${profile.id}:2026-01:P`]: month(purchase, '1.00'),
				[`${profile.id}:2026-02:S`]: month(sale)
			}
		}));
	}, profile);
	await page.goto(listingsPath);
	const table = page.getByRole('region', { name: 'VAT listings', exact: true });
	await expect(table.getByRole('table', { name: 'VAT listings', exact: true })).toBeVisible({ timeout: 15_000 });
	await page.screenshot({ path: testInfo.outputPath('vat-listings.png') });
	await table.getByRole('searchbox').fill('November');
	await expect(savedListingTrigger(page, 'Purchases for January 2026')).toHaveCount(0);
	const trigger = table.getByRole('button', { name: 'Generate', exact: true });
	await expect(trigger).toBeVisible({ timeout: 5_000 });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Generate VAT Relief files' });
	await expect(dialog).toBeFocused();
	await dialog.evaluate(async element => {
		await Promise.allSettled(element.getAnimations().map(animation => animation.finished));
	});
	await expect(dialog.getByLabel('Quarter', { exact: true })).toContainText('First quarter (November–January)');
	await dialog.getByLabel('Fiscal year', { exact: true }).click();
	await page.getByRole('option', { name: '2025–2026', exact: true }).click();
	await dialog.getByLabel('Quarter', { exact: true }).click();
	await expect(page.getByRole('option')).toHaveText([
		'First quarter (November–January)',
		'Second quarter (February–April)',
		'Third quarter (May–July)',
		'Fourth quarter (August–October)'
	]);
	await page.getByRole('option', { name: 'First quarter (November–January)', exact: true }).click();
	await page.screenshot({ path: testInfo.outputPath('vat-generate-dialog.png'), animations: 'disabled' });
	const downloadPromise = page.waitForEvent('download');
	await dialog.getByRole('button', { name: 'Download ZIP' }).click();
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toBe('vat-relief-2025-11-2026-01.zip');
	const zip = unzipSync(await readFile((await download.path())!));
	const decoder = new TextDecoder();
	const actual = Object.fromEntries(Object.entries(zip).flatMap(([path, bytes]) =>
		path.endsWith('.DAT') ? [[path, decoder.decode(bytes)]] : []));
	expect(actual).toEqual({
		'vat-relief-output/DAT Files/001234563S112025.DAT':
			'H,S,"001234563","SAMPLE COMPANY","","","","SAMPLE COMPANY","123 TEST STREET","TEST CITY",0.00,0.00,100.00,12.00,040,11/30/2025,10\n' +
			'D,S,"999002222","CAFE CUSTOMER","","","","","",0,0,100,12,001234563,11/30/2025\n',
		'vat-relief-output/DAT Files/001234563P012026.DAT':
			'H,P,"001234563","SAMPLE COMPANY","","","","SAMPLE COMPANY","123 TEST STREET","TEST CITY",0.00,0.00,25.50,0.00,0.00,3.06,2.06,1.00,040,01/31/2026,10\n' +
			'D,P,"999002223","SAMPLE SUPPLIER","","","","","",0,0,25.5,0,0,3.06,001234563,01/31/2026\n'
	});
	const workbookPath = 'vat-relief-output/11302025-01312026.xlsx';
	const workbookFile = zip[workbookPath];
	expect(workbookFile, `Libro workbook at ${workbookPath}`).toBeTruthy();
	const workbook = await readWorkbook(workbookFile, { preservePresentation: true });
	expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(['SALES', 'PURCHASES']);
	const sales = workbook.getWorksheet('SALES')!;
	const purchases = workbook.getWorksheet('PURCHASES')!;
	expect(sales.getCell('A2').value).toBe('RECONCILIATION OF LISTING FOR ENFORCEMENT');
	expect(sales.getCell('A6').value).toBe('TIN : 001234563');
	expect(sales.getCell('A15').value).toBe('11/30/2025');
	expect(sales.getCell('B15').value).toBe('999002222');
	expect(sales.getCell('C15').value).toBe('CAFE CUSTOMER');
	expect(sales.getCell('K15').value).toBe(112);
	expect(sales.getCell('K15').numFmt).toBe('###,###,###,##0.00');
	expect(sales.getCell('K18').value).toMatchObject({ formula: 'SUM(K15:K15)', result: 112 });
	expect(purchases.getCell('A15').value).toBe('01/31/2026');
	expect(purchases.getCell('J15').value).toBe(25.5);
	expect(purchases.getCell('M15').value).toBe(3.06);
	expect(purchases.getCell('N18').value).toMatchObject({ formula: 'SUM(N15:N15)', result: 28.56 });
	expect(purchases.getCell('A20').value).toBe('END OF REPORT');
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
	await expect(page.getByText('VAT Relief ZIP saved.', { exact: true })).toBeVisible();
});

test('a narrow VAT export dialog handles an empty quarter and restores keyboard focus', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 840 });
	await seedSalesEntries(page, 1);
	await page.addInitScript(() => localStorage.setItem('taxmate-ph-theme', 'dark'));
	await page.goto(listingsPath);
	const trigger = page.getByRole('region', { name: 'VAT listings', exact: true }).getByRole('button', { name: 'Generate', exact: true });
	await expect(trigger).toBeVisible({ timeout: 15_000 });
	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Generate VAT Relief files' });
	await expect(dialog.getByRole('button', { name: 'Download ZIP' })).toBeEnabled();
	await dialog.getByLabel('Quarter', { exact: true }).click();
	await page.getByRole('option', { name: 'Fourth quarter (October–December)', exact: true }).click();
	await expect(dialog.getByRole('status')).toHaveText('No sales or purchases entries for this quarter.');
	await expect(dialog.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
	const bounds = await dialog.boundingBox();
	expect(bounds!.x).toBeGreaterThanOrEqual(0);
	expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
	await page.screenshot({ path: testInfo.outputPath('vat-generate-narrow.png'), animations: 'disabled' });
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
});

for (const width of [390, 1440]) {
	test(`VAT listing paginates and scrolls a 1,000-row ledger at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 700 });
		await seedSalesEntries(page, 1000);
		await page.goto(salesPath);
		const entries = page.getByRole('region', { name: 'Entries', exact: true });
		const more = entries.getByRole('button', { name: 'More listing actions', exact: true });
		const add = page.getByRole('group', { name: 'Listing actions', exact: true }).getByRole('button', { name: 'Add sale', exact: true });
		const rows = page.getByRole('table', { name: 'Entries' }).getByRole('row');
		await expect(rows).toHaveCount(width === 390 ? 12 : 13, { timeout: 15_000 });
		await expect(page.getByRole('button', { name: 'Add sale', exact: true })).toHaveCount(1);
		await expect(add).toHaveAttribute('data-button-size', 'normal');
		const title = await page.getByRole('heading', { name: 'Summary List of Sales', exact: true }).boundingBox();
		const headerAdd = await add.boundingBox();
		if (width === 1440) expect(headerAdd!.x).toBeGreaterThan(title!.x + title!.width);
		else expect(headerAdd!.y).toBeGreaterThan(title!.y + title!.height);
		await expect(more).toBeInViewport({ ratio: 1 });
		await expect(more).toHaveAttribute('aria-haspopup', 'menu');
		await more.press('ArrowDown');
		const menu = listingActionMenu(page);
		await expect(menu.getByRole('menuitem')).toHaveText(['Import Excel', 'Export DAT', 'Print listing', 'Archive listing']);
		await expect(menu.getByRole('separator')).toHaveCount(1);
		await expect(menu.getByRole('menuitem', { name: 'Archive listing', exact: true })).toHaveAttribute('data-button-variant', 'destructive-soft');
		await expect(menu.getByRole('menuitem', { name: 'Import Excel', exact: true })).toBeFocused();
		await page.keyboard.press('End');
		await expect(menu.getByRole('menuitem', { name: 'Archive listing' })).toBeFocused();
		await page.keyboard.press('Enter');
		const confirmation = page.getByRole('dialog', { name: 'Archive listing', exact: true });
		await expect(confirmation).toBeVisible();
		await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect(more).toBeFocused();

		const template = entries.getByRole('button', { name: 'Download blank template', exact: true });
		const search = entries.getByRole('searchbox', { name: 'Search entries', exact: true });
		const pager = entries.getByRole('navigation', { name: 'Entries pagination' });
		const total = page.getByRole('complementary', { name: 'Monthly totals' });
		const laterMatch = entries.getByRole('row', { name: /^LEDGER CUSTOMER 1000 / });
		await expect(entries.getByText('Showing 1–12 of 1,000')).toBeVisible();
		await expect(total).toContainText('₱100,000.00');
		await expect(laterMatch).toHaveCount(0);
		await search.fill('LEDGER CUSTOMER 1000');
		await expect(laterMatch).toBeVisible();
		await expect(entries.getByText('Showing 1–1 of 1')).toBeVisible();
		await expect(total).toContainText('₱100,000.00');
		await search.clear();

		await entries.getByRole('button', { name: 'Rows per page' }).click();
		await page.getByRole('menuitemradio', { name: '24 per page' }).click();
		await expect(entries.getByText('Showing 1–24 of 1,000')).toBeVisible();
		await pager.getByRole('button', { name: 'Next page' }).click();
		await expect(entries.getByText('Showing 25–48 of 1,000')).toBeVisible();
		const lastRow = entries.getByRole('row', { name: /^LEDGER CUSTOMER 48 / });
		await lastRow.scrollIntoViewIfNeeded();
		await expect(lastRow).toBeInViewport();
		await expect(add).not.toBeInViewport();
		await expect(more).not.toBeInViewport();
		await expect(template).toHaveCount(0);
		await expect(search).not.toBeInViewport();
		await page.screenshot({ path: testInfo.outputPath('vat-long-ledger-controls.png') });

		const middleRow = entries.getByRole('row', { name: /^LEDGER CUSTOMER 36 / });
		const actions = entryMenuTrigger(middleRow);
		const rowMenu = page.getByRole('menu', { name: /^More actions for LEDGER CUSTOMER 36/ });
		await actions.scrollIntoViewIfNeeded();
		await actions.press('ArrowDown');
		await expect(page.getByRole('menuitem', { name: 'Edit entry', exact: true })).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(page.getByRole('menuitem', { name: 'Remove entry', exact: true })).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(rowMenu).toBeHidden();
		await expect(actions).toHaveAttribute('aria-expanded', 'false');
		await expect(actions).toBeFocused();

		await add.press('Enter');
		const addForm = page.getByRole('form', { name: 'Add sale', exact: true });
		await expect(addForm).toBeVisible();
		await addForm.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect(add).toBeFocused();
		await expect(entries.getByText('Showing 25–48 of 1,000')).toBeVisible();
	});
}

test('VAT row menus use a compact action column and identify the selected entry', async ({ page }, info) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await seedSalesEntries(page, 13);
	await page.goto(salesPath);
	const entries = page.getByRole('region', { name: 'Entries', exact: true });
	const more = entries.getByRole('button', { name: 'More listing actions', exact: true });
	await expect(more).not.toHaveAttribute('title', 'More listing actions');
	await more.hover();
	await expect(page.getByRole('tooltip', { name: 'More listing actions', exact: true })).toBeVisible();

	const row = entries.getByRole('row', { name: /^LEDGER CUSTOMER 1 / });
	const trigger = entryMenuTrigger(row);
	await expect(entries.getByRole('columnheader', { name: 'Actions', exact: true })).toHaveCount(0);
	await expect(trigger.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
	await trigger.hover();
	await expect(page.getByRole('tooltip', { name: 'More actions', exact: true })).toBeVisible();
	await trigger.press('ArrowDown');
	const edit = page.getByRole('menuitem', { name: 'Edit entry', exact: true });
	await expect(edit).toBeFocused();
	await expect(edit).toBeInViewport();
	await page.keyboard.press('ArrowDown');
	const remove = page.getByRole('menuitem', { name: 'Remove entry', exact: true });
	await expect(remove).toBeFocused();
	await expect(remove).toBeInViewport();
	await expect(remove).toHaveAccessibleDescription(/LEDGER CUSTOMER 1/);
	await page.screenshot({ path: info.outputPath('vat-entry-actions.png'), animations: 'disabled' });
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();

	await trigger.click();
	await expect(trigger).toHaveAttribute('aria-expanded', 'true');
	await trigger.press('Escape');
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	await expect(trigger).toBeFocused();
});

test('VAT entries filter across pages and combine with search', async ({ page }) => {
	await seedSalesEntries(page, 50, true);
	await page.goto(salesPath);
	const entries = page.getByRole('region', { name: 'Entries', exact: true });
	const pager = entries.getByRole('navigation', { name: 'Entries pagination' });
	const search = entries.getByRole('searchbox', { name: 'Search entries', exact: true });
	const monthlyTotals = page.getByRole('complementary', { name: 'Monthly totals' });
	await expect(entries.getByRole('columnheader', { name: 'Customer', exact: true })).toBeVisible();
	await expect(entries.getByRole('button', { name: 'Download blank template', exact: true })).toHaveCount(0);
	await expect(monthlyTotals).toContainText('₱5,000.00');
	const totalsBounds = await monthlyTotals.boundingBox();
	const entriesBounds = await entries.boundingBox();
	expect(totalsBounds!.y + totalsBounds!.height).toBeLessThanOrEqual(entriesBounds!.y);
	await pager.getByRole('button', { name: 'Next page' }).click();
	await expect(entries.getByText('Showing 13–24 of 50')).toBeVisible();

	await entries.getByRole('button', { name: 'Add filter', exact: true }).click();
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('button', { name: 'VAT amount', exact: true }).click();
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('checkbox', { name: 'With VAT', exact: true }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(entries.getByText('Showing 1–12 of 25')).toBeVisible();
	await expect(entries.getByRole('button', { name: 'Clear VAT amount filter', exact: true })).toBeVisible();
	await pager.getByRole('button', { name: 'Next page' }).click();
	await expect(entries.getByText('Showing 13–24 of 25')).toBeVisible();

	await entries.getByRole('button', { name: 'Add filter', exact: true }).click();
	const customerFilter = page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('button', { name: 'Customer', exact: true });
	await expect(customerFilter).toBeVisible();
	await customerFilter.click();
	const customerOptionsSearch = page.getByRole('searchbox', { name: 'Search Customer', exact: true });
	await customerOptionsSearch.fill('49');
	await expect(page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('checkbox')).toHaveCount(1);
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('checkbox', { name: 'LEDGER CUSTOMER 49', exact: true }).click();
	await customerOptionsSearch.fill('50');
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('checkbox', { name: 'LEDGER CUSTOMER 50', exact: true }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(entries.getByRole('button', { name: 'Clear Customer filter', exact: true })).toBeVisible();
	await expect(entries.getByText('Showing 1–1 of 1')).toBeVisible();
	await search.fill('LEDGER CUSTOMER 49');
	await expect(entries.getByText('Showing 1–1 of 1')).toBeVisible();
	await expect(entries.getByRole('cell', { name: 'LEDGER CUSTOMER 49', exact: true })).toBeVisible();
	await expect(monthlyTotals).toContainText('₱5,000.00');
	await search.fill('LEDGER CUSTOMER 50');
	await expect(entries.getByText('No matching records')).toBeVisible();
	await entries.getByRole('button', { name: 'Clear search and filters', exact: true }).click();
	await expect(search).toHaveValue('');
	await expect(entries.getByRole('button', { name: 'Clear VAT amount filter', exact: true })).toHaveCount(0);
	await expect(entries.getByRole('button', { name: 'Clear Customer filter', exact: true })).toHaveCount(0);
	await expect(entries.getByText('Showing 1–12 of 50')).toBeVisible();
});

test('VAT entries reveal added and restored rows, then sort across pages', async ({ page }) => {
	await seedSalesEntries(page, 12);
	await page.goto(salesPath);
	const entries = page.getByRole('region', { name: 'Entries', exact: true });
	const add = page.getByRole('group', { name: 'Listing actions', exact: true }).getByRole('button', { name: 'Add sale', exact: true });
	const form = page.getByRole('form', { name: 'Add sale', exact: true });
	await add.click();
	await form.getByLabel('Registered name', { exact: true }).fill('NEW PAGE CUSTOMER');
	await form.getByLabel('VATable sales', { exact: true }).fill('9999');
	await form.getByRole('button', { name: 'Add entry', exact: true }).click();

	const customer = entries.getByRole('row', { name: /NEW PAGE CUSTOMER/ });
	const actions = entryMenuTrigger(customer);
	await expect(entries.getByText('Showing 13–13 of 13')).toBeVisible();
	await expect(add).toBeFocused();
	await selectEntryAction(page, 'Remove entry', customer);
	await page.getByRole('dialog', { name: 'Remove entry', exact: true }).getByRole('button', { name: 'Remove entry', exact: true }).click();
	await expect(entries.getByText('Showing 1–12 of 12')).toBeVisible();
	await page.getByRole('button', { name: 'Undo removal', exact: true }).click();
	await expect(entries.getByText('Showing 13–13 of 13')).toBeVisible();
	await expect(actions).toBeFocused();

	const sortNet = entries.getByRole('button', { name: 'Net amount', exact: true });
	await sortNet.click();
	await expect(entries.getByText('Showing 1–12 of 13')).toBeVisible();
	await expect(customer).toHaveCount(0);
	await sortNet.click();
	await expect(entries.getByRole('columnheader', { name: 'Net amount' })).toHaveAttribute('aria-sort', 'descending');
	await expect(entries.getByRole('row').nth(1)).toContainText('NEW PAGE CUSTOMER');
});

test('a VAT entry validation message clears when the rejected data changes', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true');
	const dialog = page.getByRole('form', { name: 'Add sale', exact: true });
	await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
	await dialog.getByRole('button', { name: 'Add entry', exact: true }).click();
	await expect(dialog.getByRole('alert')).toContainText('Enter the registered name');
	await dialog.getByLabel('Registered name', { exact: true }).fill('CHANGED CUSTOMER');
	await expect(dialog.getByRole('alert')).toBeHidden({ timeout: 3000 });
});

test('VAT entry removal identifies the row and undo keeps intervening edits', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true');
	const editor = page.getByRole('form', { name: 'Edit sale', exact: true });
	const addForm = page.getByRole('form', { name: 'Add sale', exact: true });
	for (const name of ['FIRST CUSTOMER', 'SECOND CUSTOMER']) {
		await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
		await addForm.getByLabel('Registered name', { exact: true }).fill(name);
		await addForm.getByLabel('VATable sales', { exact: true }).fill('100');
		await addForm.getByRole('button', { name: 'Add entry', exact: true }).click();
	}
	const original = page.getByRole('row').filter({ hasText: 'FIRST CUSTOMER' });
	const other = page.getByRole('row').filter({ hasText: 'SECOND CUSTOMER' });
	const remove = page.getByRole('menuitem', { name: 'Remove entry', exact: true });
	const edit = page.getByRole('menuitem', { name: 'Edit entry', exact: true });
	await entryMenuTrigger(original).click();
	await expect(remove).toHaveAccessibleDescription(/^FIRST CUSTOMER(?: Remove entry)?$/, { timeout: 3000 });
	await remove.click();
	const removal = page.getByRole('dialog', { name: 'Remove entry', exact: true });
	await expect(removal).toContainText('FIRST CUSTOMER', { timeout: 3000 });
	await removal.getByRole('button', { name: 'Remove entry', exact: true }).click();
	await expect(original).toHaveCount(0);
	expect(await savedSales(page)).toMatchObject({ rows: [{ registered: 'SECOND CUSTOMER' }] });
	await entryMenuTrigger(other).click();
	await expect(edit).toHaveAccessibleDescription(/^SECOND CUSTOMER(?: Edit entry)?$/, { timeout: 3000 });
	await edit.click();
	await editor.getByLabel('Registered name', { exact: true }).fill('UPDATED CUSTOMER');
	await editor.getByRole('button', { name: 'Update entry', exact: true }).click();
	await page.getByRole('button', { name: 'Undo removal', exact: true }).click();
	await expect(entryMenuTrigger(original)).toBeFocused();
	await expect(page.getByRole('row').filter({ hasText: 'UPDATED CUSTOMER' })).toBeVisible();
	expect((await savedSales(page)).rows.map((row: { registered: string }) => row.registered).sort()).toEqual(['FIRST CUSTOMER', 'UPDATED CUSTOMER']);
	const restored = page.locator('[data-slot="toast"][data-type="success"]').filter({ hasText: 'FIRST CUSTOMER restored.' });
	await expect(restored).toBeVisible();
	await selectEntryAction(page, 'Remove entry', original);
	await removal.getByRole('button', { name: 'Remove entry', exact: true }).click();
	await expect(original).toHaveCount(0);
	await expect(restored).toHaveCount(0, { timeout: 2000 });
});

test('Excel validation reports worksheet row numbers and blocks partial imports', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true');
	await page.getByRole('button', { name: 'Import Excel', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import Sales', exact: true });
	const valid = ['009002222', '00017', 'VALID CUSTOMER', '', '', '', '', '', '', '', 1000, 120];
	await chooseWorkbook(dialog, await salesWorkbook([valid, [], ['BAD-TIN', '', 'INVALID CUSTOMER']]));
	await expect(dialog.getByText('Row 4', { exact: true })).toBeVisible();
	await expect(dialog.getByText('Enter a 9-digit counterparty TIN.')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Import 0 entries' })).toBeDisabled();
	expect(await savedSales(page)).toBeNull();
	await dialog.getByRole('button', { name: 'Pick another' }).click();
	await chooseWorkbook(dialog, await salesWorkbook([valid, valid]));
	await dialog.getByRole('button', { name: 'Import 2 entries' }).click();
	await expect(dialog.getByText('Import complete')).toBeVisible();
	expect((await savedSales(page)).rows).toHaveLength(2);
});

for (const scenario of [
	{ slug: 'sales', kind: 'S', sheet: 'Sales', data: {
		'TIN (9 digits)': '009001234', 'Branch code': '00017', 'Registered name': 'EXAMPLE PARTY',
		'VATable sales': 100.25, 'Output VAT': 12.03
	}, expected: { tin: '009001234', branch: '00017', taxable: '100.25', vat: '12.03' } },
	{ slug: 'purchases', kind: 'P', sheet: 'Purchases', data: {
		'TIN (9 digits)': '009001234', 'Branch code': '00017', 'Registered name': 'EXAMPLE PARTY',
		'Taxable services': -100.25, 'Input VAT': -12.03
	}, expected: { tin: '009001234', branch: '00017', services: '-100.25', vat: '-12.03' } },
	{ slug: 'importations', kind: 'I', sheet: 'Importations', data: {
		'Import entry number': '00091', 'Assessment / release date': new Date(2025, 2, 2, 10),
		'Foreign seller': 'EXAMPLE PARTY', 'Date of importation': '2025-03-01', 'Country of origin': 'Japan',
		'Taxable importation': 100.25, 'VAT paid': 12.03, 'Official receipt number': '00036', 'VAT payment date': '2025-03-06'
	}, expected: { entry: '00091', assessment: '2025-03-02', taxable: '100.25', vat: '12.03', receipt: '00036' } },
	{ slug: 'nonresident-services', kind: 'V', sheet: 'Nonresident services', data: {
		'Registered name': 'EXAMPLE PARTY', 'Country of residence': 'Japan', 'Period covered from': '2025-03-01',
		'Period covered to': '2025-03-31', 'Nature of service': 'Consulting', 'Tax base': 100.25, 'VAT remitted': 12.03,
		'VAT remittance date': '2025-03-31', 'Official receipt number': '00036'
	}, expected: { from: '2025-03-01', to: '2025-03-31', taxable: '100.25', vat: '12.03', receipt: '00036' } }
]) {
	test(`downloads and imports the ${scenario.sheet} Excel template`, async ({ page }) => {
		if (scenario.kind === 'V') await page.setViewportSize({ width: 390, height: 700 });
		await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
		await page.goto(listingsPath + '/2025-03/' + scenario.slug + '?new=true');
		const trigger = page.getByRole('button', { name: 'Import Excel', exact: true });
		await trigger.click();
		const dialog = page.getByRole('dialog', { name: 'Import ' + scenario.sheet, exact: true });
		const downloadPromise = page.waitForEvent('download');
		await dialog.getByRole('button', { name: 'Download blank template' }).click();
		const download = await downloadPromise;
		expect(download.suggestedFilename()).toBe(scenario.slug + '-template.xlsx');
		const workbook = await readWorkbook(await readFile((await download.path())!));
		expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(['Instructions', scenario.sheet]);
		let instructions = '';
		workbook.getWorksheet('Instructions')!.eachRow(row => {
			instructions += row.values.slice(1).join(' ') + '\n';
		});
		expect(instructions).toContain('row 2');
		const sheet = workbook.getWorksheet(scenario.sheet)!;
		const headers = sheet.getRow(1).values.slice(1).map(String);
		sheet.eachRow((row, rowNumber) => {
			if (rowNumber !== 1) expect(row.values.every(cell => !cell)).toBe(true);
		});
		for (const label of Object.keys(scenario.data)) {
			expect(headers).toContain(label);
			expect(instructions).toContain(label);
		}
		const values: Record<string, CellValue | undefined> = scenario.data;
		sheet.getRow(2).values = headers.map(label => values[label] ?? null);
		await chooseWorkbook(dialog, Buffer.from(await writeWorkbook(workbook)));
		await dialog.getByRole('button', { name: 'Import 1 entry', exact: true }).click();
		await expect(dialog.getByText('Import complete')).toBeVisible();
		await dialog.getByRole('button', { name: 'Done', exact: true }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByRole('cell', { name: /^EXAMPLE PARTY/ })).toBeVisible();
		await expect(page.getByRole('complementary', { name: 'Monthly totals' })).toContainText('₱' + scenario.expected.vat);
		const saved = await page.evaluate(key =>
			JSON.parse(localStorage.getItem('taxmate.vat-relief.v1') ?? '{}').months?.[key], `${profile.id}:2025-03:${scenario.kind}`);
		expect(saved.rows).toMatchObject([{ registered: 'EXAMPLE PARTY', ...scenario.expected }]);
		await selectListingAction(page, 'Import Excel');
		await expect(dialog.getByRole('button', { name: 'Download blank template' })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
	});
}

test('a restored empty listing offers Import Excel and can be archived again', async ({ page }, testInfo) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1,
			owners: [{ id: profile.id, tin: '001234563', branch: '00008', registered: profile.taxpayerName, rdo: '040', address1: profile.address, start: '1' }],
			months: { [profile.id + ':2025-03:S']: { archived: true, noncreditable: '0.00', rows: [] } }
		}));
	}, profile);
	await page.goto(salesPath);
	const entries = page.getByRole('region', { name: 'Entries', exact: true });
	const restore = entries.getByRole('button', { name: 'Restore listing', exact: true });
	await expect(restore).toHaveAttribute('data-button-variant', 'accent', { timeout: 15_000 });
	await expect(entries.getByText('This archived listing is read-only.', { exact: true })).toBeVisible();
	await expect(entries.getByRole('table')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Add sale', exact: true })).toHaveCount(0);
	await expect(entries.getByRole('button', { name: 'Download blank template', exact: true })).toHaveCount(0);
	await expect(entries.getByRole('button', { name: 'Import Excel', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'More listing actions', exact: true })).toHaveCount(0);
	await restore.press('Enter');
	await expect(page.getByRole('heading', { name: 'Summary List of Sales' })).toBeFocused();
	await expect(page.getByRole('group', { name: 'Listing actions', exact: true }).getByRole('button', { name: 'Add sale', exact: true })).toHaveAttribute('data-button-variant', 'accent');
	await expect(page.getByRole('button', { name: 'Save listing', exact: true })).toHaveCount(0);
	await expect(entries.getByRole('button', { name: 'Import Excel', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'More listing actions', exact: true })).toHaveCount(0);
	await entries.getByRole('button', { name: 'Archive listing', exact: true }).press('Enter');
	await page.getByRole('dialog', { name: 'Archive listing', exact: true })
		.getByRole('button', { name: 'Archive listing', exact: true }).click();
	const archived = page.locator('[data-slot="toast"][data-type="success"]').filter({ hasText: 'Listing archived.' });
	await expect(archived).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('shared-vat-archive-toast.png'), animations: 'disabled' });
	await savedListingTrigger(page, 'Sales for March 2025').click();
	await expect(page.getByRole('menuitem', { name: 'View Sales for March 2025', exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await page.setViewportSize({ width: 700, height: 780 });
	const tabs = page.getByRole('navigation', { name: 'Workspaces' });
	await expect(tabs).toBeVisible();
	await expect(archived).toBeVisible();
	const toastBounds = (await archived.boundingBox())!;
	const tabBounds = (await tabs.boundingBox())!;
	expect(toastBounds.y + toastBounds.height).toBeLessThanOrEqual(tabBounds.y);
	await page.screenshot({ path: testInfo.outputPath('shared-vat-archive-toast-split-width.png'), animations: 'disabled' });
});

test('narrow VAT entry validation remains visible above the sticky page footer', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 600 });
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true');
	await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
	const dialog = page.getByRole('form', { name: 'Add sale', exact: true });
	await dialog.getByLabel('VATable sales', { exact: true }).fill('100');
	const actions = page.getByRole('group', { name: 'Entry actions' });
	await expect(actions).toHaveCSS('position', 'sticky');
	await dialog.getByRole('button', { name: 'Add entry', exact: true }).click();
	const error = dialog.getByRole('alert');
	await expect(error).toContainText('Enter the registered name');
	await expect(error).toBeInViewport({ ratio: 0.95, timeout: 3000 });
	const [alert, footer] = await Promise.all([error.boundingBox(), actions.boundingBox()]);
	expect(alert!.y + alert!.height).toBeLessThanOrEqual(footer!.y);
	await expect(dialog.getByLabel('VATable sales', { exact: true })).toHaveValue('100.00');
});

test('a narrow Add sale page computes VAT as taxable sales change', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 600 });
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true&entry=add');
	const form = page.getByRole('form', { name: 'Add sale', exact: true });
	const sales = form.getByLabel('VATable sales', { exact: true });
	const output = form.getByLabel('Output VAT', { exact: true });
	for (const [amount, expected] of [['1000', '120.00'], ['2000', '240.00'], ['-1500', '-180.00']]) {
		await sales.fill(amount);
		await expect(output).toHaveValue(expected, { timeout: 3000 });
	}
	await expect(form.getByRole('button', { name: 'Calculate VAT', exact: true })).toHaveCount(0);
	await expect(form.getByLabel('VAT rate (%)', { exact: true })).toHaveCount(0);
});

test('VATable sales and Output VAT retain the edited amount through Add and Edit', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true&entry=add');
	const add = page.getByRole('form', { name: 'Add sale', exact: true });
	const taxable = add.getByLabel('VATable sales', { exact: true });
	const output = add.getByLabel('Output VAT', { exact: true });
	await output.fill('0.01');
	await expect(taxable).toHaveValue('0.08', { timeout: 2000 });
	await output.blur();
	await expect(output).toHaveValue('0.01');
	await add.getByLabel('Registered name', { exact: true }).fill('ROUNDING SALE');
	await add.getByRole('button', { name: 'Add entry', exact: true }).click();
	const row = page.getByRole('row', { name: /ROUNDING SALE/ });
	await expect(row).toBeVisible();
	expect(await savedSales(page)).toMatchObject({ rows: [{ taxable: '0.08', vat: '0.01' }] });

	await selectEntryAction(page, 'Edit entry', row);
	const edit = page.getByRole('form', { name: 'Edit sale', exact: true });
	const editTaxable = edit.getByLabel('VATable sales', { exact: true });
	const editOutput = edit.getByLabel('Output VAT', { exact: true });
	await editOutput.fill('-0.01');
	await expect(editTaxable).toHaveValue('-0.08');
	await editTaxable.fill('0.04');
	await expect(editOutput).toHaveValue('0.00');
	await editTaxable.blur();
	await expect(editTaxable).toHaveValue('0.04');
	await edit.getByRole('button', { name: 'Update entry', exact: true }).click();
	await expect(edit).toBeHidden();
	expect(await savedSales(page)).toMatchObject({ rows: [{ taxable: '0.04', vat: '0.00' }] });
});

test('a zero VAT rate leaves VATable sales in place when Output VAT is edited', async ({ page }) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ vatReliefRate: '0' }));
	}, profile);
	await page.goto(salesPath + '?new=true&entry=add');
	const add = page.getByRole('form', { name: 'Add sale', exact: true });
	const taxable = add.getByLabel('VATable sales', { exact: true });
	const output = add.getByLabel('Output VAT', { exact: true });
	await taxable.fill('10.05');
	await expect(output).toHaveValue('0.00');
	await output.fill('0.01');
	await output.blur();
	await expect(taxable).toHaveValue('10.05');
	await expect(output).toHaveValue('0.01');
});

for (const [route, singular, vatLabel] of [
	['sales', 'sale', 'Output VAT'], ['purchases', 'purchase', 'Input VAT']
] as const) {
	test(`desktop Add ${singular} places VAT beside Zero rated`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 960 });
		await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
		await page.goto(`${listingsPath}/2025-03/${route}?new=true&entry=add`);
		const form = page.getByRole('form', { name: `Add ${singular}`, exact: true });
		const zero = form.getByLabel('Zero rated', { exact: true });
		const vat = form.getByLabel(vatLabel, { exact: true });
		await expect(zero).toBeVisible();
		await expect(vat).toBeVisible();
		const [zeroBounds, vatBounds] = await Promise.all([zero.boundingBox(), vat.boundingBox()]);
		expect(Math.abs(vatBounds!.y - zeroBounds!.y)).toBeLessThanOrEqual(1);
		expect(vatBounds!.x).toBeGreaterThanOrEqual(zeroBounds!.x + zeroBounds!.width);
	});
}

test('the VAT rate in Settings applies to new calculations without changing saved actual VAT', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto('/settings');
	const rate = page.getByRole('textbox', { name: 'VAT rate (%)', exact: true });
	await expect(rate).toHaveValue('12');
	await rate.fill('7.5');
	await rate.press('Enter');
	await page.reload();
	await expect(rate).toHaveValue('7.5');
	await rate.fill('100.01');
	await rate.blur();
	await expect(rate).toHaveAttribute('aria-invalid', 'true');
	await expect(rate).toHaveAccessibleDescription(/cannot exceed 100%/);
	await page.reload();
	await expect(rate).toHaveValue('7.5');

	await page.goto(salesPath + '?new=true&entry=add');
	const add = page.getByRole('form', { name: 'Add sale', exact: true });
	await add.getByLabel('Registered name', { exact: true }).fill('ACTUAL VAT CUSTOMER');
	await add.getByLabel('VATable sales', { exact: true }).fill('1000');
	const output = add.getByLabel('Output VAT', { exact: true });
	await expect(output).toHaveValue('75.00');
	await output.fill('74.25');
	await expect(add.getByLabel('VATable sales', { exact: true })).toHaveValue('990.00');
	await add.getByLabel('Zero rated', { exact: true }).fill('250');
	await expect(output).toHaveValue('74.25');
	await add.getByLabel('VAT exempt', { exact: true }).fill('200');
	await expect(output).toHaveValue('74.25');
	await add.getByRole('button', { name: 'Add entry', exact: true }).click();
	const customer = page.getByRole('row', { name: /ACTUAL VAT CUSTOMER/ });
	await expect(customer.getByRole('cell', { name: '₱74.25', exact: true })).toBeVisible();
	expect(await savedSales(page)).toMatchObject({ rows: [{ taxable: '990.00', vat: '74.25' }] });

	await page.goto('/settings');
	await rate.fill('10');
	await rate.press('Enter');
	await page.goto(`${listingsPath}/2025-04/sales?new=true&entry=add`);
	const taxable = add.getByLabel('VATable sales', { exact: true });
	await taxable.fill('10.05');
	await taxable.blur();
	await expect(output).toHaveValue('1.01');
	await expect(taxable).toHaveValue('10.05');
	await add.getByRole('button', { name: 'Cancel', exact: true }).click();
	await page.getByRole('dialog', { name: 'Discard unfinished changes?' })
		.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(`${listingsPath}/2025-04/sales?new=true`);
	await page.goBack();
	await expect(page).toHaveURL('/settings');

	await page.goto(salesPath);
	await expect(customer.getByRole('cell', { name: '₱74.25', exact: true })).toBeVisible();
	const editor = page.getByRole('form', { name: 'Edit sale', exact: true });
	const savedVat = editor.getByLabel('Output VAT', { exact: true });
	const update = editor.getByRole('button', { name: 'Update entry', exact: true });
	await selectEntryAction(page, 'Edit entry', customer);
	await expect(savedVat).toHaveValue('74.25');
	await editor.getByLabel('Address line 1', { exact: true }).fill('10 TEST STREET');
	await expect(savedVat).toHaveValue('74.25');
	await expect(editor.getByRole('button', { name: 'Calculate VAT', exact: true })).toHaveCount(0);
	await expect(editor.getByLabel('VAT rate (%)', { exact: true })).toHaveCount(0);
	await update.click();
	await expect(editor).toBeHidden();
	expect(await savedSales(page)).toMatchObject({ rows: [{ taxable: '990.00', vat: '74.25' }] });

	await selectEntryAction(page, 'Edit entry', customer);
	await editor.getByLabel('VATable sales', { exact: true }).fill('1500');
	await expect(savedVat).toHaveValue('150.00');
	await update.click();
	await expect(customer.getByRole('cell', { name: '₱150.00', exact: true })).toBeVisible();
	expect(await savedSales(page)).toMatchObject({ rows: [{ taxable: '1500.00', vat: '150.00' }] });
});

test('VAT purchases identify suppliers and retain saved input VAT amounts in DAT exports', async ({ page }) => {
	await page.addInitScript(profile => {
		window.print = () => {};
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1,
			owners: [{ id: profile.id, tin: '001234563', branch: profile.branchCode, registered: profile.taxpayerName, rdo: '040', address1: profile.address, start: '1' }],
			months: { [profile.id + ':2025-03:P']: { archived: false, noncreditable: '3.00', rows: [
				{ id: crypto.randomUUID(), registered: 'PAPER COMPANY', tin: '444123111', goods: '100.00', vat: '12.00' },
				{ id: crypto.randomUUID(), registered: 'OFFICE COMPANY', tin: '444123222', goods: '200.00', vat: '24.00' }
			] } }
		}));
	}, profile);
	await page.goto(listingsPath + '/2025-03/purchases');
	const entries = page.getByRole('region', { name: 'Entries', exact: true });
	await expect(entries.getByRole('columnheader', { name: 'Supplier', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Input VAT split', exact: true })).toHaveCount(0);
	await entries.getByRole('button', { name: 'Add filter', exact: true }).click();
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('button', { name: 'Supplier', exact: true }).click();
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('checkbox', { name: 'PAPER COMPANY', exact: true }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(entries.getByRole('cell', { name: 'PAPER COMPANY', exact: true })).toBeVisible();
	await expect(entries.getByRole('cell', { name: 'OFFICE COMPANY', exact: true })).toHaveCount(0);
	await entries.getByRole('button', { name: 'Clear Supplier filter', exact: true }).click();

	await selectListingAction(page, 'Print listing');
	await expect(page.locator('#print-report th').filter({ hasText: /^Supplier$/ })).toHaveCount(1);
	const download = page.waitForEvent('download');
	await selectListingAction(page, 'Export DAT');
	const dat = await download;
	const downloadPath = await dat.path();
	const contents = await readFile(downloadPath, 'utf8');
	const header = contents.split('\r\n')[0].split(',');
	expect(header.slice(-6, -3)).toEqual(['36.00', '33.00', '3.00']);
});

for (const rowCount of [2, 72]) {
	test(`VAT Print listing paginates ${rowCount} entries without a blank page`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 800, height: 600 });
		await page.addInitScript(({ profile, rowCount }) => {
			window.print = () => {};
			localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
			localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
				version: 1,
				owners: [{ id: profile.id, tin: '001234563', branch: profile.branchCode, registered: profile.taxpayerName, rdo: '040', address1: profile.address, start: '1' }],
				months: { [profile.id + ':2025-03:S']: { archived: false, noncreditable: '0.00', rows: Array.from({ length: rowCount }, (_, index) => ({
					id: crypto.randomUUID(), registered: 'PRINT CUSTOMER ' + (index + 1), taxable: '100.00', vat: '12.00'
				})) } }
			}));
		}, { profile, rowCount });
		await page.goto(salesPath);
		await selectListingAction(page, 'Print listing');
		await expect(page.locator('#print-report')).toContainText('Monthly total');
		await expect(page.locator('#print-report th').filter({ hasText: /^Customer$/ })).toHaveCount(1);
		const pdf = await page.pdf({ path: testInfo.outputPath('listing.pdf'), format: 'A4', margin: { top: '12mm', bottom: '12mm' } });
		const printed = await inspectPdf(pdf);
		if (rowCount === 2) expect(printed).toHaveLength(1);
		else expect(printed.length).toBeGreaterThan(1);
		for (const sheet of printed) expect(sheet.text.length).toBeGreaterThan(0);
		expect(findPdfText(printed.at(-1)!, 'PRINT CUSTOMER ' + rowCount)).toHaveLength(1);
		expect(findPdfText(printed.at(-1)!, 'Monthly total')).toHaveLength(1);
		expect(findPdfText(printed[0], 'Branch 00008')).toHaveLength(1);
		expect(printed.flatMap(sheet => findPdfText(sheet, 'Save listing'))).toHaveLength(0);
	});
}

test('VAT index and listing controls use the shared returns table and button variants', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(listingsPath);
	await expect(page.getByRole('region', { name: 'VAT listings table' })).toBeVisible({ timeout: 3000 });
	await expect(page.getByRole('button', { name: 'Create listing', exact: true })).toHaveAttribute('data-button-variant', 'accent');
	await page.goto(salesPath + '?new=true');
	const entries = page.getByRole('region', { name: 'Entries', exact: true });
	const add = page.getByRole('group', { name: 'Listing actions', exact: true }).getByRole('button', { name: 'Add sale', exact: true });
	await expect(add).toHaveAttribute('data-button-size', 'normal');
	await expect(add).toHaveAttribute('data-button-variant', 'accent');
	const more = entries.getByRole('button', { name: 'More listing actions', exact: true });
	await expect(entries.getByRole('button', { name: 'Import Excel', exact: true })).toBeVisible();
	await expect(more).toHaveCount(0);
	for (const name of ['Export DAT', 'Print listing', 'Archive listing']) {
		await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
	}
	await expect(entries.getByRole('button', { name: 'Download blank template' })).toHaveCount(0);
	await expect(entries.getByRole('searchbox', { name: 'Search entries' })).toHaveCount(0);
	await expect(entries.getByRole('table')).toHaveCount(0);
	await expect(page.getByText('New listing', { exact: true })).toBeVisible();
	await expect(page.getByText('Unsaved changes', { exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Save listing', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Export DAT', exact: true })).toHaveCount(0);
	await add.press('Enter');
	const form = page.getByRole('form', { name: 'Add sale', exact: true });
	await form.getByLabel('Registered name', { exact: true }).fill('LEDGER CUSTOMER');
	await form.getByLabel('VATable sales', { exact: true }).fill('1000');
	await form.getByLabel('Output VAT', { exact: true }).fill('120');
	await form.getByRole('button', { name: 'Add entry' }).click();
	await expect(add).toBeFocused();
	await expect(add).toHaveAttribute('data-button-variant', 'accent');
	await expect(page.getByText('Unsaved changes', { exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Save listing', exact: true })).toHaveCount(0);
	await expect(entries.getByRole('button', { name: 'Import Excel', exact: true })).toHaveCount(0);
	await more.click();
	await expect(listingActionMenu(page).getByRole('menuitem')).toHaveText(['Import Excel', 'Export DAT', 'Print listing', 'Archive listing']);
	await page.keyboard.press('Escape');
	const ledger = entries.getByRole('table', { name: 'Entries', exact: true });
	const row = ledger.getByRole('row', { name: /LEDGER CUSTOMER/ });
	await expect(row).toContainText('₱1,000.00');
	await expect(row).toContainText('₱120.00');
	const search = entries.getByRole('searchbox', { name: 'Search entries' });
	await search.fill('unmatched');
	await expect(ledger.getByText('No matching records')).toBeVisible();
	await expect(row).toHaveCount(0);
	await entries.getByRole('button', { name: 'Clear search and filters', exact: true }).press('Enter');
	await expect(search).toBeFocused();
	await expect(row).toContainText('₱1,000.00');
	await expect(row).toContainText('₱120.00');
});

test('Add sale discards canceled input and keeps a failed save available for retry', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(salesPath + '?new=true');
	const add = page.getByRole('button', { name: 'Add sale', exact: true });
	await add.click();
	const editor = page.getByRole('form', { name: 'Add sale', exact: true });
	await expect(editor).toBeVisible({ timeout: 3000 });
	await expect(page).toHaveURL(salesPath + '?new=true&entry=add');
	await expect(page.getByRole('heading', { name: 'Summary List of Sales', exact: true })).toHaveCount(0);
	const name = editor.getByLabel('Registered name', { exact: true });
	const amount = editor.getByLabel('VATable sales', { exact: true });
	const submit = editor.getByRole('button', { name: 'Add entry', exact: true });
	const discard = page.getByRole('dialog', { name: 'Discard unfinished changes?' });
	await name.fill('DISCARDED CUSTOMER');
	await page.evaluate(() => history.back());
	await expect(discard).toBeVisible();
	await discard.getByRole('button', { name: 'Keep editing' }).click();
	await expect(name).toHaveValue('DISCARDED CUSTOMER');
	await page.evaluate(() => history.back());
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(add).toBeFocused();
	expect(await savedSales(page)).toBeNull();
	await page.goForward();
	await expect(editor).toBeVisible();
	await expect(name).toHaveValue('');
	await name.fill('CANCELED CUSTOMER');
	await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(salesPath + '?new=true');
	await expect(add).toBeFocused();
	await page.getByRole('link', { name: 'Back to VAT listings', exact: true }).click();
	await expect(page.getByText('No saved listings', { exact: true })).toBeVisible();
	expect(await savedSales(page)).toBeNull();

	await page.goto(salesPath + '?new=true');
	await add.click();
	await name.fill('RETRIED CUSTOMER');
	await amount.fill('1000');
	await failNextVatWrite(page);
	await submit.click();
	await expect(editor.getByRole('alert')).toContainText('Simulated workspace write failure');
	await expect(name).toHaveValue('RETRIED CUSTOMER');
	await expect(amount).toHaveValue('1,000.00');
	expect(await savedSales(page)).toBeNull();
	await submit.click();
	await expect(page).toHaveURL(salesPath + '?new=true');
	await expect(add).toBeFocused();
	await expect(page.getByRole('cell', { name: 'RETRIED CUSTOMER', exact: true })).toBeVisible();
	expect(await savedSales(page)).toMatchObject({ rows: [{ registered: 'RETRIED CUSTOMER' }] });
});

test('Edit sale uses a full page and returns to the edited row', async ({ page }) => {
	await seedSalesEntries(page, 1);
	await page.goto(salesPath);
	const row = page.getByRole('row', { name: /LEDGER CUSTOMER 1/ });
	const actions = entryMenuTrigger(row);
	const editor = page.getByRole('form', { name: 'Edit sale', exact: true });
	const name = editor.getByLabel('Registered name', { exact: true });
	const update = editor.getByRole('button', { name: 'Update entry', exact: true });
	const original = (await savedSales(page)).rows[0];
	const editUrl = `${salesPath}?entry=edit&row=${original.id}`;

	await selectEntryAction(page, 'Edit entry', row);
	await expect(editor).toBeVisible({ timeout: 3000 });
	await expect(page).toHaveURL(editUrl);
	await expect(page.getByRole('dialog', { name: 'Edit sale', exact: true })).toHaveCount(0);
	await expect(editor.getByRole('heading', { name: 'Edit sale', exact: true })).toBeFocused();
	await expect(name).toHaveValue('LEDGER CUSTOMER 1');
	await expect(editor.getByLabel('VATable sales', { exact: true })).toHaveValue('100.00');
	await expect(editor.getByRole('group', { name: 'Customer details', exact: true })).toBeVisible();
	await expect(editor.getByRole('button', { name: 'Search customers', exact: true })).toBeVisible();
	await name.fill('DISCARDED EDIT');
	await page.evaluate(() => history.back());
	const discard = page.getByRole('dialog', { name: 'Discard unfinished changes?' });
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(salesPath);
	await expect(actions).toBeFocused();
	expect((await savedSales(page)).rows).toEqual([original]);

	await page.goForward();
	await expect(name).toHaveValue('LEDGER CUSTOMER 1');
	await name.fill('CANCELED EDIT');
	await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(actions).toBeFocused();
	expect((await savedSales(page)).rows).toEqual([original]);

	await selectEntryAction(page, 'Edit entry', row);
	await name.fill('RETRIED EDIT');
	await failNextVatWrite(page);
	await update.click();
	await expect(editor.getByRole('alert')).toContainText('Simulated workspace write failure');
	await expect(page).toHaveURL(editUrl);
	await expect(name).toHaveValue('RETRIED EDIT');
	expect((await savedSales(page)).rows).toEqual([original]);
	await update.click();
	await expect(page).toHaveURL(salesPath);
	await expect(entryMenuTrigger(page.getByRole('row', { name: /RETRIED EDIT/ }))).toBeFocused();
	expect((await savedSales(page)).rows).toMatchObject([{ ...original, registered: 'RETRIED EDIT' }]);
});

test('an Edit sale link without a valid row returns to the listing', async ({ page }) => {
	await seedSalesEntries(page, 1);
	const table = page.getByRole('table', { name: 'Entries', exact: true });
	for (const query of ['entry=edit', 'entry=edit&row=missing']) {
		await page.goto(`${salesPath}?${query}`);
		await expect(page).toHaveURL(salesPath);
		await expect(table.getByRole('cell', { name: 'LEDGER CUSTOMER 1', exact: true })).toBeVisible();
		await expect(page.getByRole('form', { name: /^(Add|Edit) sale$/ })).toHaveCount(0);
		expect((await savedSales(page)).rows).toHaveLength(1);
	}
});

test('the customer search dialog supports keyboard selection and preserves the entry on cancel', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.tin-library.v1', JSON.stringify([{
			id: '009001234:00000', tin: '009001234', branch: '00000', name: 'Rainbow Retail Customer',
			lastName: '', firstName: '', middleName: '', address: '10 MARKET STREET', address2: 'QUEZON CITY', birthDate: '', sources: []
		}, {
			id: '001234563:00009', tin: '001234563', branch: '00009', name: 'Current taxpayer other branch',
			lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: []
		}, {
			id: '879548126:00000', tin: '879548126', branch: '00000', name: 'Other Customer',
			lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: []
		}]));
	}, profile);
	await page.goto(salesPath + '?new=true&entry=add');
	const editor = page.getByRole('form', { name: 'Add sale', exact: true });
	const name = editor.getByLabel('Registered name', { exact: true });
	const sales = editor.getByLabel('VATable sales', { exact: true });
	await name.fill('MANUAL CUSTOMER');
	await sales.fill('250');
	const trigger = editor.getByRole('button', { name: 'Search customers', exact: true });
	await expect(trigger).toBeVisible({ timeout: 4000 });
	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Search customers', exact: true });
	const search = dialog.getByRole('combobox', { name: 'Search customers', exact: true });
	const candidate = dialog.getByRole('option', { name: /Rainbow Retail Customer/i });
	const otherCustomer = dialog.getByRole('option', { name: /Other Customer/i });
	await expect(search).toBeFocused();
	await expect(candidate).toBeVisible();
	await expect(otherCustomer).toBeVisible();
	await expect(dialog.getByRole('option', { name: /Current taxpayer other branch/i })).toHaveCount(0);
	for (const query of ['Rainbow Retail', '009-001-234', '009001234']) {
		await search.fill(query);
		await expect(candidate).toBeVisible();
		await expect(otherCustomer).toHaveCount(0);
	}
	await search.fill('unmatched customer');
	await expect(dialog.getByText('No matching customers', { exact: true })).toBeVisible();
	await expect(dialog.getByRole('option')).toHaveCount(0);
	await expect(dialog.getByRole('button', { name: 'Select customer', exact: true })).toBeDisabled();
	await search.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
	await expect(name).toHaveValue('MANUAL CUSTOMER');
	await expect(sales).toHaveValue('250.00');

	await trigger.press('Enter');
	await expect(search).toBeFocused();
	await expect(search).toHaveValue('');
	await expect(otherCustomer).toHaveAttribute('aria-selected', 'true');
	await search.press('ArrowDown');
	await expect(candidate).toHaveAttribute('aria-selected', 'true');
	await search.press('Enter');
	await expect(dialog).toBeHidden();
	await expect(name).toHaveValue('Rainbow Retail Customer');
	await expect(editor.getByLabel('TIN / branch', { exact: true })).toHaveValue('009-001-234-00000');
	await expect(editor.getByLabel('Address line 1', { exact: true })).toHaveValue('10 MARKET STREET');
	await expect(editor.getByLabel('Address line 2', { exact: true })).toHaveValue('QUEZON CITY');
	await expect(sales).toHaveValue('250.00');
	await expect(editor.getByLabel('Output VAT', { exact: true })).toHaveValue('30.00');
	expect(await savedSales(page)).toBeNull();
});

test('customer search distinguishes branches of the same TIN', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile, {
			...profile, id: '00900123400017', taxpayerName: 'Northline Retail',
			tin1: '009', tin2: '001', tin3: '234', branchCode: '00017', address: '17 EAST MARKET STREET'
		}]));
		localStorage.setItem('taxmate.tin-library.v1', JSON.stringify([
			{ branch: '00000', address: '10 CENTRAL MARKET STREET', address2: 'MANILA' },
			{ branch: '00017', address: '17 EAST MARKET STREET', address2: 'QUEZON CITY' }
		].map(branch => ({
			...branch, id: `009001234:${branch.branch}`, tin: '009001234', name: 'Northline Retail',
			lastName: '', firstName: '', middleName: '', birthDate: '', sources: []
		}))));
	}, profile);
	await page.goto(salesPath + '?new=true&entry=add');
	const editor = page.getByRole('form', { name: 'Add sale', exact: true });
	const trigger = editor.getByRole('button', { name: 'Search customers', exact: true });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Search customers', exact: true });
	const search = dialog.getByRole('combobox', { name: 'Search customers', exact: true });
	const main = dialog.getByRole('option', { name: /Northline Retail.*009-001-234-00000/i });
	const branch = dialog.getByRole('option', { name: /Northline Retail.*009-001-234-00017/i });
	await expect(dialog.getByRole('option', { name: /Northline Retail/i })).toHaveCount(2);
	await expect(main).toBeVisible();
	await expect(branch).toBeVisible();

	for (const query of ['009-001-234-00017', '00017']) {
		await search.fill(query);
		await expect(branch).toBeVisible();
		await expect(main).toHaveCount(0);
	}
	await branch.click();
	await expect(dialog).toBeHidden();
	await expect(editor.getByLabel('TIN / branch', { exact: true })).toHaveValue('009-001-234-00017');
	await expect(editor.getByLabel('Address line 1', { exact: true })).toHaveValue('17 EAST MARKET STREET');
	await expect(editor.getByLabel('Address line 2', { exact: true })).toHaveValue('QUEZON CITY');

	await trigger.click();
	await search.fill('00900123400000');
	await expect(branch).toHaveCount(0);
	await main.click();
	await expect(dialog).toBeHidden();
	await expect(editor.getByLabel('TIN / branch', { exact: true })).toHaveValue('009-001-234-00000');
	await expect(editor.getByLabel('Address line 1', { exact: true })).toHaveValue('10 CENTRAL MARKET STREET');
	await expect(editor.getByLabel('Address line 2', { exact: true })).toHaveValue('MANILA');
});

test('typing a TIN loads matching library details on blur', async ({ page }) => {
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.tin-library.v1', JSON.stringify([
			{ tin: '009001234', branch: '00000', name: 'Main Office', address: 'MANILA' },
			{ tin: '009001234', branch: '00017', name: 'East Branch', address: '17 EAST MARKET STREET' },
			{ tin: '009004321', branch: '00008', name: 'Single Supplier', address: '8 WEST STREET' }
		].map(party => ({
			...party, id: `${party.tin}:${party.branch}`, lastName: 'Cruz', firstName: 'Alex',
			middleName: 'Reyes', address2: 'TEST CITY', birthDate: '', sources: []
		}))));
	}, profile);
	await page.goto(salesPath + '?new=true&entry=add');
	const editor = page.getByRole('form', { name: 'Add sale', exact: true });
	const tin = editor.getByLabel('TIN / branch', { exact: true });
	const name = editor.getByLabel('Registered name', { exact: true });
	const sales = editor.getByLabel('VATable sales', { exact: true });
	await name.fill('MANUAL CUSTOMER');
	await sales.fill('250');
	for (const number of ['009001234', '00900123499999', '009001']) {
		await tin.focus();
		await tin.fill(number);
		await expect(tin).toHaveValue(number);
		await tin.blur();
		await expect(name).toHaveValue('MANUAL CUSTOMER');
	}

	await tin.focus();
	await tin.fill('00900123400017');
	await expect(tin).toHaveValue('00900123400017');
	await expect(name).toHaveValue('MANUAL CUSTOMER');
	await tin.press('Tab');
	await expect(name).toBeFocused();
	await expect(tin).toHaveValue('009-001-234-00017');
	await expect(name).toHaveValue('East Branch');
	await expect(editor.getByLabel('Last name', { exact: true })).toHaveValue('Cruz');
	await expect(editor.getByLabel('First name', { exact: true })).toHaveValue('Alex');
	await expect(editor.getByLabel('Middle name', { exact: true })).toHaveValue('Reyes');
	await expect(editor.getByLabel('Address line 1', { exact: true })).toHaveValue('17 EAST MARKET STREET');
	await expect(editor.getByLabel('Address line 2', { exact: true })).toHaveValue('TEST CITY');
	await expect(sales).toHaveValue('250.00');
	await name.fill('CORRECTED CUSTOMER');
	await tin.focus();
	await tin.blur();
	await expect(name).toHaveValue('CORRECTED CUSTOMER');
	expect(await savedSales(page)).toBeNull();

	await page.goto(`${listingsPath}/2025-03/purchases?new=true&entry=add`);
	const purchase = page.getByRole('form', { name: 'Add purchase', exact: true });
	const supplierTin = purchase.getByLabel('TIN / branch', { exact: true });
	await supplierTin.fill('009004321');
	await supplierTin.blur();
	await expect(purchase.getByLabel('Registered name', { exact: true })).toHaveValue('Single Supplier');
	await expect(supplierTin).toHaveValue('009-004-321-00008');
});

test('supplier search matches the eBIRForms form chooser width', async ({ page }) => {
	const desktop = { width: 1440, height: 900 };
	const narrow = { width: 390, height: 844 };
	await page.setViewportSize(desktop);
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(`/ebirforms/taxpayers/${profile.id}/forms`);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const chooser = page.getByRole('dialog', { name: 'Create a tax return', exact: true });
	await expect(chooser).toBeVisible();
	const desktopWidth = await chooser.evaluate(dialog => getComputedStyle(dialog).width);
	await page.setViewportSize(narrow);
	await expect(chooser).toHaveCSS('width', `${narrow.width}px`);

	await page.setViewportSize(desktop);
	await page.goto(`${listingsPath}/2025-03/purchases?new=true&entry=add`);
	await page.getByRole('button', { name: 'Search suppliers', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Search suppliers', exact: true });
	await expect(dialog).toHaveCSS('width', desktopWidth);
	await page.setViewportSize(narrow);
	await expect(dialog).toHaveCSS('width', `${narrow.width}px`);
});

test('an empty supplier search leaves manual entry available', async ({ page }) => {
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	await page.goto(`${listingsPath}/2025-03/purchases?new=true&entry=add`);
	const editor = page.getByRole('form', { name: 'Add purchase', exact: true });
	const trigger = editor.getByRole('button', { name: 'Search suppliers', exact: true });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Search suppliers', exact: true });
	await expect(dialog.getByText('No suppliers available', { exact: true })).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Select supplier', exact: true })).toBeDisabled();
	await dialog.getByRole('combobox', { name: 'Search suppliers', exact: true }).press('Enter');
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
	const name = editor.getByLabel('Registered name', { exact: true });
	await name.fill('MANUAL SUPPLIER');
	await expect(name).toHaveValue('MANUAL SUPPLIER');
});

test('VAT purchase groups its fields and saves formatted currency exactly', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 960 });
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.tin-library.v1', JSON.stringify([{
			id: '009001234:00000', tin: '009001234', branch: '00000', name: 'Example Supplier',
			lastName: '', firstName: '', middleName: '', address: '1 TEST STREET', address2: '', birthDate: '', sources: []
		}, {
			id: '879548126:00000', tin: '879548126', branch: '00000', name: 'OTHER VENDOR',
			lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: []
		}]));
	}, profile);
	const listingPath = listingsPath + '/2025-03/purchases?new=true';
	await page.goto(listingPath);
	await page.getByRole('button', { name: 'Add purchase', exact: true }).click();
	const editor = page.getByRole('form', { name: 'Add purchase', exact: true });
	await expect(editor).toBeVisible();
	const supplier = editor.getByRole('group', { name: 'Supplier details', exact: true });
	const address = editor.getByRole('group', { name: 'Address', exact: true });
	const amounts = editor.getByRole('group', { name: 'Purchase amounts', exact: true });
	await expect(supplier).toBeVisible();
	const searchSuppliers = editor.getByRole('button', { name: 'Search suppliers', exact: true });
	const dialog = page.getByRole('dialog', { name: 'Search suppliers', exact: true });
	await searchSuppliers.click();
	const otherVendor = dialog.getByRole('option', { name: /OTHER VENDOR/ });
	await expect(otherVendor).toBeVisible();
	await dialog.getByRole('combobox', { name: 'Search suppliers', exact: true }).fill('009-001-234');
	await expect(otherVendor).toHaveCount(0);
	const savedSupplier = dialog.getByRole('option', { name: /Example Supplier/i });
	await expect(savedSupplier.getByText('EXAMPLE SUPPLIER', { exact: true })).toBeVisible();
	await savedSupplier.click();
	await expect(dialog).toBeHidden();
	await expect(supplier.getByLabel('Registered name', { exact: true })).toHaveValue('Example Supplier');
	const firstAddress = address.getByLabel('Address line 1', { exact: true });
	const secondAddress = address.getByLabel('Address line 2', { exact: true });
	await expect(firstAddress).toHaveValue('1 TEST STREET');
	await expect(secondAddress).toBeVisible();
	const firstBounds = (await firstAddress.boundingBox())!;
	const secondBounds = (await secondAddress.boundingBox())!;
	expect(secondBounds.y).toBeGreaterThan(firstBounds.y + firstBounds.height);
	expect(secondBounds.x).toBeCloseTo(firstBounds.x);
	expect(secondBounds.width).toBeCloseTo(firstBounds.width);
	await expect(supplier.getByLabel('TIN / branch', { exact: true })).toHaveValue('009-001-234-00000');
	const services = amounts.getByLabel('Taxable services', { exact: true });
	await services.fill('-1234.56');
	await expect(amounts.getByLabel('Input VAT', { exact: true })).toHaveValue('-148.15');
	await services.blur();
	await expect(services).toHaveValue('-1,234.56');
	await amounts.getByLabel('Taxable capital goods', { exact: true }).fill('134.56');
	await amounts.getByLabel('Other taxable goods', { exact: true }).fill('100');
	await expect(amounts.getByLabel('Input VAT', { exact: true })).toHaveValue('-120.00');
	await editor.getByRole('button', { name: 'Add entry', exact: true }).click();
	await expect(page).toHaveURL(listingPath);
	const saved = await page.evaluate(key =>
		JSON.parse(localStorage.getItem('taxmate.vat-relief.v1') ?? '{}').months?.[key], profile.id + ':2025-03:P');
	expect(saved).toMatchObject({ rows: [{ registered: 'Example Supplier', tin: '009001234', branch: '00000', address1: '1 TEST STREET', services: '-1234.56', vat: '-120.00' }] });

	await page.goto('/settings');
	await page.getByRole('switch', { name: 'Display saved text in uppercase' }).click();
	await page.goto(listingPath);
	await page.getByRole('button', { name: 'Add purchase', exact: true }).first().click();
	await searchSuppliers.click();
	await expect(savedSupplier.getByText('Example Supplier', { exact: true })).toBeVisible();
});

for (const entry of [
	{ kind: 'purchases', code: 'P', name: 'purchase', required: { 'TIN / branch': '999002222' } },
	{ kind: 'importations', code: 'I', name: 'importation', required: {
		'Import entry number': '001', 'Country of origin': 'Japan'
	}, dates: { 'Assessment / release date': '2025-03-01', 'Date of importation': '2025-03-02' },
	vatBase: 'Taxable importation', vatLabel: 'VAT paid', paymentDate: 'VAT payment date',
	storedDates: { assessment: '2025-03-01', imported: '2025-03-02', paid: '2025-03-20' } },
	{ kind: 'nonresident-services', code: 'V', name: 'service', required: {
		'Country of residence': 'Japan', 'Nature of service': 'Consulting'
	}, dates: { 'Period covered from': '2025-03-01', 'Period covered to': '2025-03-31' },
	vatBase: 'Tax base', vatLabel: 'VAT remitted', paymentDate: 'VAT remittance date',
	storedDates: { from: '2025-03-01', to: '2025-03-31', paid: '2025-03-20' } }
]) {
	test(`VAT ${entry.name} Add and Edit pages validate and return to the listing`, async ({ page }) => {
		await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
		const listingPath = listingsPath + '/2025-03/' + entry.kind;
		const newListingPath = listingPath + '?new=true';
		await page.goto(newListingPath);
		const add = page.getByRole('button', { name: 'Add ' + entry.name, exact: true });
		await add.click();
		const form = page.getByRole('form', { name: 'Add ' + entry.name, exact: true });
		const submit = form.getByRole('button', { name: 'Add entry', exact: true });
		await expect(page).toHaveURL(newListingPath + '&entry=add');
		await submit.click();
		await expect(form.getByRole('alert')).toBeVisible();
		const nameLabel = entry.name === 'importation' ? 'Foreign seller' : 'Registered name';
		await form.getByLabel(nameLabel, { exact: true }).fill('EXAMPLE COUNTERPARTY');
		for (const [label, value] of Object.entries(entry.required)) {
			await form.getByLabel(label, { exact: true }).fill(value);
		}
		for (const [label, value] of Object.entries(entry.dates ?? {})) {
			await fillEntryDate(form.getByRole('group', { name: label, exact: true }), value);
		}
		if (entry.code === 'I') {
			const paymentDate = form.getByRole('group', { name: 'VAT payment date', exact: true });
			const month = paymentDate.getByRole('spinbutton', { name: 'Month', exact: true });
			await month.fill('03');
			await month.blur();
			await submit.click();
			await expect(form.getByRole('alert')).toContainText('VAT payment date must be a valid date.');
			await expect(page).toHaveURL(newListingPath + '&entry=add');
			await month.fill('');
			await month.blur();
		}
		if (entry.vatBase && entry.vatLabel && entry.paymentDate) {
			await form.getByLabel(entry.vatBase, { exact: true }).fill('250.25');
			await expect(form.getByLabel(entry.vatLabel, { exact: true })).toHaveValue('30.03');
			await submit.click();
			await expect(form.getByRole('alert')).toContainText('Enter the receipt number and payment date');
			await form.getByLabel('Official receipt number', { exact: true }).fill('00123');
			await fillEntryDate(form.getByRole('group', { name: entry.paymentDate, exact: true }), '2025-03-20');
		}
		await submit.click();
		await expect(page).toHaveURL(newListingPath);
		await expect(add).toBeFocused();
		await expect(page.getByText('EXAMPLE COUNTERPARTY', { exact: true })).toBeVisible();
		await page.goto(listingPath);
		await expect(page.getByRole('cell', { name: /^EXAMPLE COUNTERPARTY/ })).toBeVisible();
		await selectEntryAction(page, 'Edit entry');
		const editor = page.getByRole('form', { name: 'Edit ' + entry.name, exact: true });
		const name = editor.getByLabel(nameLabel, { exact: true });
		await expect(name).toHaveValue('EXAMPLE COUNTERPARTY');
		if (entry.code === 'P') {
			await expect(editor.getByRole('group', { name: 'Supplier details', exact: true })).toBeVisible();
			const tin = editor.getByLabel('TIN / branch', { exact: true });
			await expect(tin).toHaveAccessibleDescription('Use the 9-digit TIN followed by its 5-digit branch code.');
			await expect(tin).toHaveValue('999-002-222');
			await tin.click();
			await tin.press('End');
			await tin.pressSequentially('00017');
			await tin.blur();
			await expect(tin).toHaveValue('999-002-222-00017');
		}
		for (const [label, iso] of Object.entries(entry.dates ?? {})) {
			const date = editor.getByRole('group', { name: label, exact: true });
			const [year, month, day] = iso.split('-');
			await expect(date.getByRole('spinbutton', { name: 'Year', exact: true })).toHaveValue(year);
			await expect(date.getByRole('spinbutton', { name: 'Month', exact: true })).toHaveValue(month);
			await expect(date.getByRole('spinbutton', { name: 'Day', exact: true })).toHaveValue(day);
		}
		const update = editor.getByRole('button', { name: 'Update entry', exact: true });
		await name.clear();
		await update.click();
		await expect(editor.getByRole('alert')).toContainText(/Enter the registered name/);
		await name.fill('UPDATED COUNTERPARTY');
		await update.click();
		await expect(page).toHaveURL(listingPath);
		await expect(page.getByRole('cell', { name: /^UPDATED COUNTERPARTY/ })).toBeVisible();
		await expect(entryMenuTrigger(page)).toBeFocused();
		if (entry.code === 'P') {
			await expect(page.getByRole('cell', { name: '999-002-222-00017', exact: true })).toBeVisible();
		}
		if (entry.storedDates) {
			const saved = await page.evaluate(key =>
				JSON.parse(localStorage.getItem('taxmate.vat-relief.v1') ?? '{}').months?.[key], `${profile.id}:2025-03:${entry.code}`);
			expect(saved).toMatchObject({ rows: [{ registered: 'UPDATED COUNTERPARTY', ...entry.storedDates, vat: '30.03', receipt: '00123' }] });
		}
	});
}

test('phone VAT listings offer a direct listing link and keep entry actions in view', async ({ page }, info) => {
	const errors: Error[] = [];
	page.on('pageerror', error => errors.push(error));
	await page.setViewportSize({ width: 390, height: 720 });
	await page.addInitScript(({ profile, salesKey }) => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1,
			owners: [{ id: profile.id, tin: '001234563', branch: profile.branchCode, registered: profile.taxpayerName, rdo: '040', address1: profile.address, start: '1' }],
			months: { [salesKey]: { archived: false, rows: [{ id: crypto.randomUUID(), registered: 'MOBILE CUSTOMER', taxable: '100.00', vat: '12.00' }] } }
		}));
	}, { profile, salesKey });
	await page.goto(listingsPath);
	const listings = page.getByRole('region', { name: 'VAT listings table' });
	await expect(listings).toBeVisible({ timeout: 15_000 });
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	await expect(header.getByRole('link', { name: 'VAT Relief', exact: true })).toHaveAttribute('href', '/vat-relief');
	await listings.getByRole('link', { name: /Sales.*March 2025/ }).click({ timeout: 3000 });
	await expect(page).toHaveURL(salesPath);
	const add = page.getByRole('button', { name: 'Add sale', exact: true });
	const listingActions = page.getByRole('group', { name: 'Listing actions' });
	await expect(listingActions.getByRole('button', { name: 'Export DAT', exact: true })).toBeVisible();
	await page.screenshot({ path: info.outputPath('vat-mobile-listing.png'), animations: 'disabled' });
	await add.click();
	const editor = page.getByRole('form', { name: 'Add sale', exact: true });
	const submit = editor.getByRole('button', { name: 'Add entry', exact: true });
	await expect(submit).toBeInViewport();
	const headerBack = header.getByRole('link', { name: 'Sales · March 2025', exact: true });
	const inlineBack = page.getByRole('button', { name: 'Back to listing', exact: true });
	await expect(headerBack).toBeVisible();
	await expect(inlineBack).toBeHidden({ timeout: 3000 });
	await page.setViewportSize({ width: 1280, height: 720 });
	await expect(inlineBack).toBeVisible();
	await page.setViewportSize({ width: 390, height: 720 });
	const name = editor.getByLabel('Registered name', { exact: true });
	const discard = page.getByRole('dialog', { name: 'Discard unfinished changes?' });
	await name.fill('UNSAVED SALE');
	await headerBack.click();
	await discard.getByRole('button', { name: 'Keep editing' }).click();
	await expect(name).toHaveValue('UNSAVED SALE');
	await headerBack.click();
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(salesPath);
	await expect(add).toBeFocused();
	await page.goBack();
	await expect(page).toHaveURL(listingsPath);
	await listings.getByRole('link', { name: /Sales.*March 2025/ }).click();
	await add.click();
	await expect(submit).toBeInViewport();
	await page.screenshot({ path: info.outputPath('vat-mobile-entry.png'), animations: 'disabled' });
	await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(page).toHaveURL(salesPath);
	await expect(add).toBeFocused();

	const row = page.getByRole('row', { name: /MOBILE CUSTOMER/ });
	await selectEntryAction(page, 'Edit entry', row);
	const edit = page.getByRole('form', { name: 'Edit sale', exact: true });
	await edit.getByLabel('Registered name', { exact: true }).fill('UNSAVED CUSTOMER');
	await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(salesPath);
	await expect(entryMenuTrigger(row)).toBeFocused();
	expect((await savedSales(page)).rows[0].registered).toBe('MOBILE CUSTOMER');
	expect(errors).toEqual([]);
});

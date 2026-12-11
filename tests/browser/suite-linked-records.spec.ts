import { expect, test } from '@playwright/test';
import { seedFiledWithholdingReturn, seedWorkspace } from './fixtures';

const profile = {
	id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'SHARED COMPANY', taxpayerClassification: 'N', rdoCode: '040',
	address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000', contactNumber: '', email: 'shared@example.test', category: 'P'
};

for (const { width, theme } of [{ width: 1440, theme: 'light' }, { width: 390, theme: 'dark' }]) {
	test(`keeps taxpayers visible while the TIN Library loads at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { uiAgent: true });
		await page.goto('/ebirforms/taxpayers');
		const taxpayer = page.getByRole('link', { name: 'Example Services Corporation', exact: true });
		await expect(taxpayer).toBeVisible({ timeout: 15_000 });
		await page.evaluate(() => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			native.invoke = async (command: string, ...args: unknown[]) => {
				if (command === 'alphalist_load_workspace' || command === 'relief_load_workspace') return { data: null, revision: 'empty' };
				if (command !== 'load_tin_library') return invoke(command, ...args);
				await new Promise<void>(resolve => Reflect.set(window, 'releaseTinLibraryLoad', resolve));
				return { data: null, revision: 'empty' };
			};
		});

		try {
			if (width === 390) await page.getByRole('button', { name: 'More', exact: true }).click();
			await page.locator('a[href="/tin-library"]:visible').press('Enter');
			await page.waitForFunction(() => typeof Reflect.get(window, 'releaseTinLibraryLoad') === 'function');
			expect(new URL(page.url()).pathname).toBe('/ebirforms/taxpayers');
			await expect(taxpayer).toBeVisible();
		} finally {
			await page.evaluate(() => Reflect.get(window, 'releaseTinLibraryLoad')?.());
		}

		await expect(page).toHaveURL('/tin-library');
		await expect(page.getByRole('heading', { name: 'TIN Library', exact: true })).toBeVisible();
		await expect(page.getByText('Example Services Corporation', { exact: true })).toBeVisible();
	});
}

test('TIN Library uses the shared taxpayer actions and combines TIN with branch', async ({ page }, testInfo) => {
	await page.addInitScript(p => {
		const key = 'taxmate.taxpayer-profiles.v1';
		if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify([p]));
	}, profile);
	await page.goto('/tin-library');
	const add = page.getByRole('link', { name: 'Add Taxpayer', exact: true });
	await expect(add).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole('navigation', { name: 'Related workspaces' })).toHaveCount(0);
	for (const label of ['Add TIN', 'Import DBF', 'Import backup', 'Export backup']) {
		await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
	}
	await add.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'New taxpayer', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Cancel', exact: true }).click();
	await expect(page).toHaveURL('/tin-library');
	await expect(page.getByRole('columnheader', { name: 'TIN / branch', exact: true })).toBeVisible();
	const row = page.getByRole('row').filter({ hasText: profile.taxpayerName });
	await expect(row.getByRole('cell', { name: '001-234-563-00008', exact: true })).toBeVisible();
	const more = row.getByRole('button', { name: `More actions for ${profile.taxpayerName}` });
	await expect(page.getByRole('columnheader', { name: 'Actions', exact: true })).toHaveText('');
	await expect(more.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
	await more.click();
	await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Edit', 'Archive', 'Delete']);
	await page.screenshot({ path: testInfo.outputPath('tin-library-actions.png'), animations: 'disabled' });
	await page.getByRole('menuitem', { name: `Edit profile for ${profile.taxpayerName}` }).click();
	await expect(page.getByRole('textbox', { name: 'Taxpayer name', exact: true })).toHaveValue(profile.taxpayerName);
	await page.getByRole('link', { name: 'Cancel', exact: true }).click();
	await more.click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Clear Status filter', exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo archive', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
	await more.click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Add filter', exact: true }).click();
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('button', { name: 'Status', exact: true }).click();
	await page.getByRole('dialog', { name: 'Add filter', exact: true }).getByRole('checkbox', { name: 'Active', exact: true }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(row).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Clear Status filter', exact: true })).toBeVisible();
	await expect(row).toHaveCount(0);
	await page.getByRole('button', { name: 'Clear Status filter', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
	await more.click();
	await page.getByRole('menuitem', { name: 'Restore', exact: true }).click();
	await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
	await more.click();
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	const confirmation = page.getByRole('dialog', { name: 'Delete taxpayer?' });
	await expect(confirmation).toContainText(profile.taxpayerName);
	await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(row).toBeVisible();
	await more.click();
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	await confirmation.getByRole('button', { name: 'Delete taxpayer', exact: true }).click();
	await expect(row).toHaveCount(0);
	await page.reload();
	await expect(page.getByText(/No TINs yet/)).toBeVisible();
});

test('a library-only TIN can be edited from its row menu', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('taxmate.tin-library.v1', JSON.stringify([{
			id: '999002222:00000', tin: '999002222', branch: '00000', name: 'LIBRARY COMPANY',
			lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: ['TIN Library']
		}]));
	});
	await page.goto('/tin-library');
	await page.getByRole('button', { name: 'More actions for LIBRARY COMPANY', exact: true }).click();
	const menu = page.getByRole('menu');
	await expect(menu.getByRole('menuitem')).toHaveText(['Edit']);
	await menu.getByRole('menuitem', { name: 'Edit LIBRARY COMPANY', exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'Edit TIN Library entry' });
	await editor.getByLabel('Address line 1', { exact: true }).fill('NEW LIBRARY ADDRESS');
	await editor.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('row').filter({ hasText: 'LIBRARY COMPANY' })).toContainText('NEW LIBRARY ADDRESS');
});

test('an older TIN Library editor keeps its draft and cannot replace a newer save', async ({ page, context }) => {
	await page.addInitScript(() => {
		const key = 'taxmate.tin-library.v1';
		if (localStorage.getItem(key) !== null) return;
		localStorage.setItem(key, JSON.stringify([{
			id: '999002222:00000', tin: '999002222', branch: '00000', name: 'LIBRARY COMPANY',
			lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: ['TIN Library']
		}]));
	});
	await page.goto('/tin-library');
	const secondTab = await context.newPage();
	await secondTab.goto('/tin-library');
	for (const tab of [page, secondTab]) {
		await tab.getByRole('button', { name: 'More actions for LIBRARY COMPANY', exact: true }).click();
		await tab.getByRole('menuitem', { name: 'Edit LIBRARY COMPANY', exact: true }).click();
	}
	const firstEditor = page.getByRole('dialog', { name: 'Edit TIN Library entry' });
	const secondEditor = secondTab.getByRole('dialog', { name: 'Edit TIN Library entry' });
	await firstEditor.getByLabel('Address line 1', { exact: true }).fill('FIRST SAVED ADDRESS');
	await secondEditor.getByLabel('Address line 1', { exact: true }).fill('SECOND DRAFT ADDRESS');
	await firstEditor.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('row').filter({ hasText: 'LIBRARY COMPANY' })).toContainText('FIRST SAVED ADDRESS');
	await secondEditor.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(secondEditor.getByText(/This workspace changed elsewhere/)).toBeVisible();
	await expect(secondEditor.getByLabel('Address line 1', { exact: true })).toHaveValue('SECOND DRAFT ADDRESS');
	await secondTab.reload();
	await expect(secondTab.getByRole('row').filter({ hasText: 'LIBRARY COMPANY' })).toContainText('FIRST SAVED ADDRESS');
});

test('TIN Library retries a failed read in place', async ({ page }) => {
	await page.addInitScript(savedProfile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([savedProfile]));
		localStorage.setItem('taxmate.tin-library.v1', 'invalid JSON');
	}, profile);
	await page.goto('/tin-library');
	await expect(page.getByRole('heading', { name: 'Could not load the TIN Library' })).toBeVisible();
	await page.evaluate(() => localStorage.removeItem('taxmate.tin-library.v1'));
	await page.getByRole('button', { name: 'Retry', exact: true }).click();
	await expect(page.getByText(profile.taxpayerName, { exact: true })).toBeVisible();
});

test('TIN Library shows the saved taxpayer after preloading the return link', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1600 });
	await page.addInitScript(savedProfile => {
		if (!localStorage.getItem('taxmate.taxpayer-profiles.v1')) {
			localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([savedProfile]));
		}
	}, profile);
	await page.goto(`/ebirforms/taxpayers/${profile.id}/edit?from=tin-library`);
	const updatedName = 'UPDATED LIBRARY TAXPAYER';
	await page.getByRole('textbox', { name: 'Taxpayer name', exact: true }).fill(updatedName);
	await page.evaluate(() => {
		const getItem = Storage.prototype.getItem;
		Storage.prototype.getItem = function (key) {
			if (key === 'taxmate.tin-library.v1') Reflect.set(window, 'tinLibraryPreloaded', true);
			return getItem.call(this, key);
		};
	});
	await page.getByRole('link', { name: 'Back to TIN Library', exact: true }).hover();
	await page.waitForFunction(() => Reflect.get(window, 'tinLibraryPreloaded') === true);
	await page.getByRole('button', { name: 'Save profile', exact: true }).press('Enter');
	await expect(page).toHaveURL('/tin-library');
	await expect(page.getByText(updatedName, { exact: true })).toBeVisible();
});

for (const width of [390, 1440]) {
	test(`shared taxpayers and TINs work across workspaces at ${width}px`, async ({ page }, info) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width, height: 1000 });
		const errors: string[] = [];
		page.on('pageerror', error => errors.push(error.message));
		await page.addInitScript(p => {
			if (!localStorage.getItem('taxmate.taxpayer-profiles.v1')) localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([p, { ...p, id: 'incomplete', tin1: '555', taxpayerName: 'INCOMPLETE SHARED PROFILE', rdoCode: '', address: '', address2: '' }]));
		}, profile);
		await page.goto('/vat-relief');
		await expect(page.getByRole('heading', { name: 'VAT Relief', exact: true })).toBeVisible({ timeout: 45_000 });
		await expect(page.getByRole('navigation', { name: 'VAT Relief navigation' })).toHaveCount(0);
		const taxpayer = page.getByRole('link', { name: profile.taxpayerName, exact: true });
		await expect(taxpayer).toBeVisible();
		const savedTaxpayers = page.getByRole('region', { name: 'Taxpayers table' });
		const taxpayerRow = savedTaxpayers.getByRole('row').filter({ has: taxpayer });
		if (width === 390) {
			await expect(taxpayerRow.getByRole('cell', { name: '001-234-563-00008' })).toBeVisible();
			await expect(taxpayerRow.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
			await expect(savedTaxpayers.getByRole('columnheader')).toHaveCount(0);
			await page.getByRole('button', { name: 'Show table view', exact: true }).click();
		}
		for (const name of ['Taxpayer', 'TIN / branch', 'RDO', 'Category', 'Email', 'Status']) {
			await expect(savedTaxpayers.getByRole('columnheader', { name: new RegExp(name, 'i') }).first()).toBeVisible();
		}
		await expect(taxpayerRow.getByRole('cell', { name: 'shared@example.test' })).toBeVisible();
		await expect(taxpayerRow.getByRole('cell', { name: 'Private', exact: true })).toBeVisible();
		if (width === 390) await page.getByRole('button', { name: 'Show list view', exact: true }).click();
		await expect(taxpayerRow.getByRole('button', { name: `More actions for ${profile.taxpayerName}` })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await page.screenshot({ path: info.outputPath('vat-taxpayers.png'), fullPage: true });
		await taxpayer.click();
		await page.getByRole('button', { name: 'Create listing', exact: true }).click();
		const listingDialog = page.getByRole('dialog', { name: 'Create listing' });
		await expect(listingDialog).toHaveClass(/taxmate-dialog/);
		await expect(listingDialog.getByRole('group', { name: 'Taxable month' })).toBeVisible();
		await expect(listingDialog.getByRole('combobox', { name: 'Listing type' })).toBeVisible();
		if (width === 1440) await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
		await expect(listingDialog).toHaveCSS('opacity', '1');
		await page.screenshot({ path: info.outputPath('vat-create-listing.png'), fullPage: true });
		if (width === 1440) await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
		await listingDialog.getByRole('button', { name: 'Create listing', exact: true }).click();
		await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
		const entryForm = page.getByRole('form', { name: 'Add sale', exact: true });
		await expect(entryForm).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		if (width === 1440) {
			const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb', exact: true });
			await expect(breadcrumb.getByText('Add sale', { exact: true })).toBeVisible();
			const addSale = page.getByRole('button', { name: 'Add sale', exact: true });
			await page.getByRole('button', { name: 'Go back', exact: true }).click();
			await expect(entryForm).toBeHidden();
			await expect(addSale).toBeFocused();
			await addSale.click();
			await expect(entryForm).toBeVisible();
		}
		await entryForm.getByLabel('TIN / branch', { exact: true }).fill('999002222');
		await entryForm.getByLabel('Registered name', { exact: true }).fill('SHARED COUNTERPARTY');
		await entryForm.getByLabel('VATable sales', { exact: true }).fill('1000');
		await expect(entryForm.getByLabel('Output VAT', { exact: true })).toHaveValue('120.00');
		await entryForm.getByRole('button', { name: 'Add entry' }).click();
		await expect(entryForm).not.toBeVisible();
		const backToListings = width === 390
			? page.getByRole('banner', { name: 'Mobile navigation' }).getByRole('link', { name: 'VAT listings', exact: true })
			: page.getByRole('link', { name: 'Back to VAT listings', exact: true });
		await backToListings.click();
		const salesRowMenu = page.getByRole('button', { name: /^More actions for Sales for / });
		await expect(salesRowMenu).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		const savedListings = page.getByRole('region', { name: 'Saved VAT listings' });
		const listingTable = savedListings.getByRole('region', { name: 'VAT listings table', exact: true });
		await expect(listingTable).toBeVisible();
		await expect(listingTable).toHaveAttribute('tabindex', '0');
		await page.screenshot({ path: info.outputPath('vat-listings.png'), fullPage: true });
		await page.reload();
		await salesRowMenu.click();
		await page.getByRole('menuitem', { name: /^Edit Sales for / }).click();
		await expect(page.getByText('SHARED COUNTERPARTY', { exact: true })).toBeVisible({ timeout: 30_000 });
		const listingActions = page.getByRole('button', { name: 'More listing actions', exact: true });
		if (width === 1440) await listingActions.click();
		const downloadPromise = page.waitForEvent('download');
		const exportDat = width === 390
			? page.getByRole('group', { name: 'Listing actions', exact: true }).getByRole('button', { name: 'Export DAT', exact: true })
			: page.getByRole('menuitem', { name: 'Export DAT', exact: true });
		await exportDat.click();
		await (await downloadPromise).saveAs(info.outputPath('sales.dat'));
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await page.screenshot({ path: info.outputPath('vat-relief-light.png'), fullPage: true });
		await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
		await page.screenshot({ path: info.outputPath('vat-relief-dark.png'), fullPage: true });
		await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
		if (width === 1440) {
			await page.evaluate(() => { window.print = () => {}; });
			await listingActions.click();
			await page.getByRole('menuitem', { name: 'Print listing', exact: true }).click();
			await page.emulateMedia({ media: 'print' });
			await expect(page.locator('#print-report')).toBeVisible();
			await expect(page.locator('#print-report')).toContainText('120.00');
			await expect(page.locator('#print-report')).toContainText('999-002-222');
			await page.screenshot({ path: info.outputPath('vat-relief-print.png'), fullPage: true });
			await page.emulateMedia({ media: 'screen' });
		}
		await page.goto('/tin-library');
		await expect(page.getByRole('heading', { name: 'TIN Library', exact: true })).toBeVisible();
		await expect(page.getByRole('row').filter({ hasText: 'SHARED COUNTERPARTY' })).toBeVisible();
		await expect(page.getByRole('row').filter({ hasText: 'SHARED COUNTERPARTY' })).toContainText('999-002-222');
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await page.screenshot({ path: info.outputPath('tin-library-light.png'), fullPage: true });
		await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
		await page.screenshot({ path: info.outputPath('tin-library-dark.png'), fullPage: true });
		await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
		await page.getByRole('button', { name: 'More actions for SHARED COUNTERPARTY', exact: true }).click();
		await page.getByRole('menuitem', { name: 'Edit SHARED COUNTERPARTY', exact: true }).click();
		await page.getByLabel('Address line 1', { exact: true }).fill('LIBRARY ADDRESS');
		await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('dialog')).not.toBeVisible();
		if (width === 390) await page.getByRole('button', { name: 'Show table view', exact: true }).click();
		await expect(page.getByRole('row').filter({ hasText: 'SHARED COUNTERPARTY' })).toContainText('LIBRARY ADDRESS');
		const alphalist = width < 768
			? page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Alphalist', exact: true })
			: page.getByRole('complementary', { name: 'Primary' }).locator('a[href="/alphalist"]');
		await seedFiledWithholdingReturn(page, profile.tin1 + profile.tin2 + profile.tin3, profile.branchCode);
		await alphalist.click();
		await page.getByRole('link', { name: profile.taxpayerName, exact: true }).click();
		await page.getByRole('link', { name: /^1601EQ.*Mar 2026/ }).click();
		await page.getByRole('link', { name: 'Add record', exact: true }).click();
		const record = page.getByRole('form', { name: 'Add record', exact: true });
		await record.getByRole('button', { name: 'Search payees', exact: true }).click();
		await page.getByRole('dialog', { name: 'Search payees', exact: true }).getByText('SHARED COUNTERPARTY', { exact: true }).click();
		await expect(record.getByRole('textbox', { name: 'TIN / branch' })).toHaveValue('999-002-222-0000');
		await record.getByRole('button', { name: 'Cancel', exact: true }).click();
		await page.getByRole('dialog', { name: 'Discard unsaved changes?' }).getByRole('button', { name: 'Discard changes' }).click();
		await expect(record).toBeHidden();
		await page.screenshot({ path: info.outputPath('alphalist-light.png'), fullPage: true });
		await page.evaluate(() => { localStorage.setItem('taxmate-ph-theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
		await page.screenshot({ path: info.outputPath('alphalist-dark.png'), fullPage: true });
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await alphalist.click();
		await expect(page.getByRole('row').filter({ hasText: 'SHARED COMPANY' })).toBeVisible();
		expect(errors).toEqual([]);
	});
}

test('legacy workspace snapshots retain records while linking to existing shared taxpayers', async ({ page }) => {
	test.setTimeout(90_000);
	const alpha = {
		version: 1, profiles: [{ id: 'source-agent', name: 'OLDER NAME', tin: '001234563', branch: '0008', rdo: '040', address: 'OLD ADDRESS', phone: '', signatory: 'SIGNER', classification: 'N', firstName: '', lastName: '', middleName: '' }],
		filings: [{ id: 'source-filing', profileId: 'source-agent', form: '1601EQ', year: 2026, month: 3, amended: false }],
		entries: [{ id: 'source-entry', filingId: 'source-filing', schedule: 'D1', values: { tin: '999002222', branch_code: '0000', registered_name: 'IMPORTED PAYEE', atc_code: 'WI010', income_payment: '1000', tax_rate: '2', actual_amt_wthld: '20' } }], recipients: []
	};
	const oldId = '12345678-1234-1234-1234-123456789012';
	const relief = { version: 1, owners: [{ id: oldId, tin: '001234563', registered: 'OLDER NAME', last: '', first: '', middle: '', trade: '', address1: 'OLD ADDRESS', address2: '', rdo: '040', start: '4' }], months: {
		[`${oldId}:2026-03:S`]: { archived: false, noncreditable: '0.00', rows: [{ id: '12345678-1234-1234-1234-123456789013', tin: '999003333', registered: 'IMPORTED CUSTOMER', last: '', first: '', middle: '', address1: '', address2: '', taxable: '2000', exempt: '0', zero: '0', vat: '240' }] }
	} };
	await page.addInitScript(snapshots => {
		for (const [key, value] of Object.entries(snapshots)) {
			if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(value));
		}
	}, { 'taxmate.taxpayer-profiles.v1': [profile], 'taxmate.alphalist.v1': alpha, 'taxmate.vat-relief.v1': relief });

	await page.goto('/alphalist');
	await page.getByRole('link', { name: profile.taxpayerName, exact: true }).click();
	await expect(page).toHaveURL(`/alphalist/taxpayers/${profile.id}/filings`);
	const filing = page.getByRole('link', { name: /^1601EQ.*Mar 2026/ });
	await filing.click();
	await page.getByRole('link', { name: 'IMPORTED PAYEE', exact: true }).click();
	const alphaEdit = page.getByRole('form', { name: 'Edit record', exact: true });
	await expect(alphaEdit.getByLabel('Registered name', { exact: true })).toHaveValue('IMPORTED PAYEE');
	await alphaEdit.getByLabel('Registered name', { exact: true }).fill('UPDATED IMPORTED PAYEE');
	await alphaEdit.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('link', { name: 'UPDATED IMPORTED PAYEE', exact: true })).toBeVisible();
	const savedAlpha = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1')!));
	expect(savedAlpha.filings).toEqual([expect.objectContaining({ id: 'source-filing', profileId: profile.id })]);
	expect(savedAlpha.profiles).toEqual([expect.objectContaining({ id: profile.id, name: profile.taxpayerName, signatory: 'SIGNER' })]);
	expect(savedAlpha.entries).toEqual([expect.objectContaining({ id: 'source-entry', filingId: 'source-filing' })]);
	await page.getByRole('complementary', { name: 'Primary' }).getByRole('link', { name: /^TIN Library\b/ }).click();
	await expect(page.getByRole('row').filter({ hasText: 'UPDATED IMPORTED PAYEE' })).toBeVisible();

	await page.getByRole('complementary', { name: 'Primary' }).locator('a[href="/vat-relief"]').click();
	const taxpayer = page.getByRole('link', { name: profile.taxpayerName, exact: true });
	await taxpayer.click();
	const imported = page.getByRole('button', { name: 'More actions for Sales for March 2026', exact: true });
	await imported.click();
	await page.getByRole('menuitem', { name: 'Edit Sales for March 2026', exact: true }).click();
	await expect(page.getByText('IMPORTED CUSTOMER', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: /^More actions for IMPORTED CUSTOMER/ }).click();
	await page.getByRole('menuitem', { name: 'Edit entry', exact: true }).click();
	const edit = page.getByRole('form', { name: 'Edit sale', exact: true });
	await expect(edit.getByLabel('Registered name', { exact: true })).toHaveValue('IMPORTED CUSTOMER');
	await expect(edit.getByLabel('TIN / branch', { exact: true })).toHaveValue('999-003-333');
	await edit.getByLabel('Registered name', { exact: true }).fill('UPDATED IMPORTED CUSTOMER');
	await edit.getByRole('button', { name: 'Update entry', exact: true }).click();
	await expect(edit).toBeHidden();
	await page.getByRole('link', { name: 'Back to VAT listings', exact: true }).click();
	await expect(imported).toBeVisible();
	await page.reload();
	await imported.click();
	await page.getByRole('menuitem', { name: 'Edit Sales for March 2026', exact: true }).click();
	await expect(page.getByText('UPDATED IMPORTED CUSTOMER', { exact: true })).toBeVisible();
	const savedRelief = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.vat-relief.v1')!));
	expect(savedRelief.owners).toEqual([expect.objectContaining({ id: profile.id, registered: profile.taxpayerName, start: '4' })]);
	expect(savedRelief.months[`${profile.id}:2026-03:S`].rows).toEqual([expect.objectContaining({
		id: relief.months[`${oldId}:2026-03:S`].rows[0].id, registered: 'UPDATED IMPORTED CUSTOMER', taxable: '2000.00'
	})]);
});

test('the uppercase preference applies to saved Alphalist taxpayer names', async ({ page }) => {
	await page.addInitScript(p => {
		if (localStorage.getItem('taxmate.taxpayer-profiles.v1') === null) {
			localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([p]));
		}
	}, { ...profile, taxpayerName: 'Peña Trading' });
	await page.goto('/alphalist');
	const agent = page.getByRole('link', { name: /^Peña Trading$/i });
	const filingsPath = `/alphalist/taxpayers/${profile.id}/filings`;
	await expect(agent).toHaveAttribute('href', filingsPath);
	await expect(agent).toHaveCSS('text-transform', 'uppercase');

	await page.goto('/settings');
	const toggle = page.getByRole('switch', { name: 'Display saved text in uppercase' });
	await expect(toggle).toBeChecked();
	await toggle.click();
	await expect(toggle).not.toBeChecked();
	await page.goto('/alphalist');
	await expect(agent).toHaveCSS('text-transform', 'none');
	await agent.click();
	await expect(page).toHaveURL(filingsPath);
	const [stored] = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.taxpayer-profiles.v1')!));
	expect(stored.taxpayerName).toBe('Peña Trading');
});

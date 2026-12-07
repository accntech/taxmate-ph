import { expect, test } from '@playwright/test';

const profile = {
	id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'SHARED COMPANY', taxpayerClassification: 'N', rdoCode: '040',
	address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000', contactNumber: '', email: '', category: 'P'
};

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
		await expect(page.getByRole('heading', { name: 'VAT listings' })).toBeVisible({ timeout: 45_000 });
		const navigation = page.getByRole('navigation', { name: 'VAT Relief navigation' });
		for (const name of ['Workspace', 'DAT validator', 'Reports', 'Data & backups']) {
			const icon = navigation.getByRole('button', { name, exact: true }).locator('svg');
			await expect(icon).toBeVisible();
			expect(await icon.evaluate((svg: SVGSVGElement) => svg.getBBox().width)).toBeGreaterThan(0);
		}
		await expect(page.getByLabel('Active taxpayer')).toHaveValue(profile.id);
		await page.getByRole('button', { name: 'Add sale', exact: true }).first().click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('TIN (9 digits)', { exact: true }).fill('999002222');
		await dialog.getByLabel('Registered name', { exact: true }).fill('SHARED COUNTERPARTY');
		await dialog.getByLabel('VATable sales', { exact: true }).fill('1000');
		await dialog.getByRole('button', { name: 'Calculate VAT' }).click();
		await expect(dialog.getByLabel('Output VAT', { exact: true })).toHaveValue('120.00');
		await dialog.getByRole('button', { name: 'Save entry' }).click();
		await expect(dialog).not.toBeVisible();
		await page.reload();
		await expect(page.getByText('SHARED COUNTERPARTY', { exact: true })).toBeVisible({ timeout: 30_000 });
		const downloadPromise = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Export DAT', exact: true }).click();
		await (await downloadPromise).saveAs(info.outputPath('sales.dat'));
		await page.screenshot({ path: info.outputPath('vat-relief-light.png'), fullPage: true });
		await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
		await page.screenshot({ path: info.outputPath('vat-relief-dark.png'), fullPage: true });
		await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
		if (width === 1440) {
			await page.evaluate(() => { window.print = () => {}; });
			await page.getByRole('navigation', { name: 'VAT Relief navigation' }).getByRole('button', { name: 'Reports', exact: true }).click();
			await page.getByRole('button', { name: 'Print report', exact: true }).click();
			await page.emulateMedia({ media: 'print' });
			await expect(page.locator('#print-report')).toBeVisible();
			await expect(page.locator('#print-report')).toContainText('120.00');
			await page.screenshot({ path: info.outputPath('vat-relief-print.png'), fullPage: true });
			await page.emulateMedia({ media: 'screen' });
		}
		await page.getByRole('navigation', { name: 'VAT Relief navigation' }).getByRole('link', { name: 'TIN Library', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'TIN Library', exact: true })).toBeVisible();
		await expect(page.getByRole('row').filter({ hasText: 'SHARED COUNTERPARTY' })).toBeVisible();
		await page.screenshot({ path: info.outputPath('tin-library-light.png'), fullPage: true });
		await page.getByRole('button', { name: 'Edit SHARED COUNTERPARTY', exact: true }).click();
		await page.getByLabel('Address line 1', { exact: true }).fill('LIBRARY ADDRESS');
		await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('dialog')).not.toBeVisible();
		await page.getByRole('navigation', { name: 'Related workspaces' }).getByRole('link', { name: 'Alphalist', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Your filing workspace' })).toBeVisible();
		await page.getByRole('button', { name: 'New filing', exact: true }).click();
		await expect(page.getByRole('dialog').getByRole('combobox', { name: /^Withholding agent/ })).toHaveValue(profile.id);
		await page.getByRole('button', { name: 'Create filing', exact: true }).click();
		await page.getByRole('button', { name: 'Add record', exact: true }).first().click();
		await page.getByRole('dialog').getByRole('combobox', { name: /^Fill from TIN library/ }).selectOption({ label: 'SHARED COUNTERPARTY · 999002222' });
		await expect(page.getByRole('dialog').getByLabel('TIN', { exact: true })).toHaveValue('999002222');
		await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
		await page.screenshot({ path: info.outputPath('alphalist-light.png'), fullPage: true });
		await page.evaluate(() => { localStorage.setItem('taxmate-ph-theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
		await page.screenshot({ path: info.outputPath('alphalist-dark.png'), fullPage: true });
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await page.getByRole('navigation', { name: 'Alphalist navigation' }).getByRole('link', { name: 'Shared taxpayers' }).click();
		await expect(page.getByRole('row').filter({ hasText: 'SHARED COMPANY' })).toBeVisible();
		expect(errors).toEqual([]);
	});
}

test('source backups retain records while linking to existing shared taxpayers', async ({ page }) => {
	test.setTimeout(90_000);
	await page.addInitScript(p => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([p]));
	}, profile);
	await page.goto('/alphalist');
	await page.getByRole('button', { name: 'Backup & tools', exact: true }).click();
	const alpha = {
		version: 1, profiles: [{ id: 'source-agent', name: 'OLDER NAME', tin: '001234563', branch: '0008', rdo: '040', address: 'OLD ADDRESS', phone: '', signatory: 'SIGNER', classification: 'N', firstName: '', lastName: '', middleName: '' }],
		filings: [{ id: 'source-filing', profileId: 'source-agent', form: '1601EQ', year: 2026, month: 3, amended: false }],
		entries: [{ id: 'source-entry', filingId: 'source-filing', schedule: 'D1', values: { tin: '999002222', branch_code: '0000', registered_name: 'IMPORTED PAYEE', atc_code: 'WI010', income_payment: '1000', tax_rate: '2', actual_amt_wthld: '20' } }], recipients: []
	};
	let chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose backup', exact: true }).click();
	await (await chooser).setFiles({ name: 'alphalist.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(alpha)) });
	await page.getByRole('button', { name: 'Replace workspace', exact: true }).click();
	await page.getByRole('button', { name: /1601EQ QAP/ }).click();
	await expect(page.getByRole('button', { name: 'IMPORTED PAYEE', exact: true })).toBeVisible();
	let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1')!));
	expect(saved.filings[0].profileId).toBe(profile.id);
	expect(saved.profiles[0].name).toBe('SHARED COMPANY');
	await page.getByRole('navigation', { name: 'Alphalist navigation' }).getByRole('link', { name: 'TIN Library' }).click();
	await expect(page.getByRole('row').filter({ hasText: 'IMPORTED PAYEE' })).toBeVisible();
	await page.getByRole('navigation', { name: 'Related workspaces' }).getByRole('link', { name: 'VAT Relief' }).click();
	await page.getByRole('button', { name: 'Data & backups', exact: true }).click();
	const oldId = '12345678-1234-1234-1234-123456789012';
	const relief = { version: 1, owners: [{ id: oldId, tin: '001234563', registered: 'OLDER NAME', last: '', first: '', middle: '', trade: '', address1: 'OLD ADDRESS', address2: '', rdo: '040', start: '4' }], months: {
		[`${oldId}:2026-03:S`]: { archived: false, noncreditable: '0.00', rows: [{ id: '12345678-1234-1234-1234-123456789013', tin: '999003333', registered: 'IMPORTED CUSTOMER', last: '', first: '', middle: '', address1: '', address2: '', taxable: '2000', exempt: '0', zero: '0', vat: '240' }] }
	} };
	chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose backup', exact: true }).click();
	await (await chooser).setFiles({ name: 'relief.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(relief)) });
	await page.getByRole('dialog').getByRole('button', { name: 'Restore backup', exact: true }).click();
	await expect(page.getByRole('dialog')).not.toBeVisible();
	await page.getByRole('button', { name: 'Workspace', exact: true }).click();
	await page.getByLabel('Taxable month').fill('2026-03');
	await expect(page.getByText('IMPORTED CUSTOMER', { exact: true })).toBeVisible();
	await page.reload();
	await page.getByLabel('Taxable month').fill('2026-03');
	await expect(page.getByText('IMPORTED CUSTOMER', { exact: true })).toBeVisible();
	saved = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.vat-relief.v1')!));
	expect(saved.owners).toHaveLength(1);
	expect(saved.owners[0]).toMatchObject({ id: profile.id, registered: profile.taxpayerName, start: '4' });
	expect(saved.months[`${profile.id}:2026-03:S`].rows).toHaveLength(1);
});

test('the uppercase preference applies to native saved taxpayer dropdowns', async ({ page }) => {
	await page.addInitScript(p => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([p]));
	}, { ...profile, taxpayerName: 'Peña Trading' });
	await page.goto('/alphalist');
	const agents = page.getByLabel('Withholding agent', { exact: true });
	const agent = agents.locator('option').filter({ hasText: /Peña Trading/i });
	await expect(agent).toHaveText('PEÑA TRADING', { timeout: 15_000 });
	await expect(agent).toHaveAttribute('value', profile.id);
	await expect(agents.locator('option').first()).toHaveText('All withholding agents');

	await page.goto('/settings');
	await page.getByRole('switch', { name: 'Display saved text in uppercase' }).click();
	await page.goto('/alphalist');
	await expect(agent).toHaveText('Peña Trading');
	await expect(agent).toHaveAttribute('value', profile.id);
});

import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('row menus focus the first action on Enter and restore focus on Escape', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto('/ebirforms/taxpayers');
	const name = 'More actions for Example Services Corporation';
	const trigger = page.getByRole('button', { name, exact: true });
	const menu = page.getByRole('menu', { name, exact: true });
	await trigger.press('Enter');
	const open = menu.getByRole('menuitem', { name: 'Open', exact: true });
	await expect(open).toBeFocused();
	await expect(open).toHaveAttribute('href', `/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(trigger).toBeFocused();

	await trigger.press('Enter');
	await expect(open).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(new RegExp(`/ebirforms/taxpayers/${taxpayerId}/forms$`));
});

test('Tab leaves a row action menu and advances from its trigger', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto('/ebirforms/taxpayers');
	const name = 'More actions for Example Services Corporation';
	const trigger = page.getByRole('button', { name, exact: true });
	const menu = page.getByRole('menu', { name, exact: true });
	await trigger.press('ArrowDown');
	await expect(menu.getByRole('menuitem', { name: 'Open', exact: true })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(menu).toBeHidden();
	await expect(trigger).not.toBeFocused();
	expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).not.toBe('menuitem');
});

test('the VAT customer filter preserves native text navigation', async ({ page, browserName }) => {
	const vatId = '00123456300008';
	await page.addInitScript((id) => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([{
			id, tin1: '001', tin2: '234', tin3: '563', branchCode: '00008', taxpayerName: 'Example Services Corporation',
			taxpayerClassification: 'N', rdoCode: '040', address: '123 Test Street', address2: 'Test City', zipCode: '1000', category: 'P'
		}]));
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1,
			owners: [{ id, tin: '001234563', branch: '00008', registered: 'Example Services Corporation', rdo: '040', address1: '123 Test Street', start: '1' }],
			months: { [id + ':2025-03:S']: {
				archived: false, noncreditable: '0.00',
				rows: [{ id: crypto.randomUUID(), registered: 'Example Buyer', taxable: '100.00', vat: '12.00' }]
			} }
		}));
	}, vatId);
	await page.goto(`/vat-relief/taxpayers/${vatId}/listings/2025-03/sales`);
	await page.getByRole('button', { name: 'Add filter', exact: true }).click();
	const filter = page.getByRole('dialog', { name: 'Add filter', exact: true });
	await filter.getByRole('button', { name: 'Customer', exact: true }).click();
	const search = filter.getByRole('searchbox', { name: 'Search Customer', exact: true });
	await search.fill('Example');
	await page.keyboard.press('Home');
	await expect(search).toBeFocused();
	await page.keyboard.press('End');
	await expect(search).toBeFocused();

	const useMacCaretKeys = browserName === 'webkit' && process.platform === 'darwin';
	await page.keyboard.press(useMacCaretKeys ? 'Meta+ArrowLeft' : 'Home');
	await expect(search).toHaveJSProperty('selectionStart', 0);
	await page.keyboard.press(useMacCaretKeys ? 'Meta+ArrowRight' : 'End');
	await expect(search).toHaveJSProperty('selectionStart', 7);
});

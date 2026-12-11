import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const taxpayerName = 'Example Services Corporation';
const returnName = 'BIR Form 1601EQ';

test('return Undo remains next to its archived return after another return is deleted', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, ['2026Q1', '2026Q2'].map((returnPeriod, index) => ({
		id: `archive-test-${index}`, taxpayerId, formCode: '1601EQ', returnPeriod,
		status: 'Draft', updatedAt: index + 1, finalFlag: '0', values: {}
	})));
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.getByRole('button', { name: `More actions for ${returnName}, 2026Q1`, exact: true }).click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	const undo = page.getByRole('button', { name: 'Undo archive', exact: true });
	await expect(undo.locator('..')).toContainText(`${returnName}, 2026Q1 archived.`);

	await page.getByRole('button', { name: `More actions for ${returnName}, 2026Q2`, exact: true }).click();
	await page.getByRole('menuitem', { name: 'Delete…', exact: true }).click();
	await page.getByRole('dialog', { name: 'Delete return?' }).getByRole('button', { name: 'Delete return', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Saved form deleted.' })).toContainText(`${returnName}, 2026Q2`);
	await expect(undo.locator('..')).toContainText(`${returnName}, 2026Q1 archived.`);
	await expect(undo).toHaveAccessibleDescription(`${returnName}, 2026Q1 archived.`);

	await undo.focus();
	await undo.press('Enter');
	await expect(undo).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: 'restored.' })).toHaveText(`${returnName}, 2026Q1 restored.`);
	await expect(page.getByRole('button', { name: `More actions for ${returnName}, 2026Q2`, exact: true })).toHaveCount(0);
});

test('restoring a taxpayer from the row replaces the matching archive notice', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 840 });
	await seedWorkspace(page, 'dark');
	await page.goto('/ebirforms/taxpayers');
	const menu = page.getByRole('button', { name: `More actions for ${taxpayerName}`, exact: true });
	await menu.click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	const undo = page.getByRole('button', { name: 'Undo archive', exact: true });
	await expect(undo.locator('..')).toContainText(`${taxpayerName} archived.`);
	await expect(undo).toHaveAccessibleDescription(`${taxpayerName} archived. Saved forms retained.`);

	await menu.click();
	await page.getByRole('menuitem', { name: 'Restore', exact: true }).click();
	await expect(undo).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: 'restored.' })).toHaveText(`${taxpayerName} restored.`);
	await expect(page.getByText(`${taxpayerName} archived.`, { exact: false })).toHaveCount(0);
});

test('TIN Library Undo stays paired with the archived taxpayer after an entry save', async ({ page }) => {
	await page.addInitScript(({ taxpayerId, taxpayerName }) => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([{
			id: taxpayerId, tin1: '001', tin2: '234', tin3: '563', branchCode: '0008',
			taxpayerName, taxpayerClassification: 'N', rdoCode: '040', category: 'P'
		}]));
		localStorage.setItem('taxmate.tin-library.v1', JSON.stringify([{
			id: '999002222:00000', tin: '999002222', branch: '00000', name: 'LIBRARY COMPANY',
			lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: ['TIN Library']
		}]));
	}, { taxpayerId, taxpayerName });
	await page.goto('/tin-library');
	await page.getByRole('button', { name: `More actions for ${taxpayerName}`, exact: true }).click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	const undo = page.getByRole('button', { name: 'Undo archive', exact: true });
	await expect(undo.locator('..')).toContainText(`${taxpayerName} archived.`);

	await page.getByRole('button', { name: 'More actions for LIBRARY COMPANY', exact: true }).click();
	await page.getByRole('menuitem', { name: 'Edit LIBRARY COMPANY', exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'Edit TIN Library entry' });
	await editor.getByLabel('Address line 1', { exact: true }).fill('NEW LIBRARY ADDRESS');
	await editor.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'TIN Library entry saved.' })).toBeVisible();
	await expect(undo.locator('..')).toContainText(`${taxpayerName} archived.`);
	await expect(undo).toHaveAccessibleDescription(`${taxpayerName} archived. Saved forms retained.`);

	await undo.click();
	await expect(undo).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: 'restored.' })).toHaveText(`${taxpayerName} restored.`);
});

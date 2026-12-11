import { expect, test } from '@playwright/test';

test('VAT listings keep the selected month after a fiscal year change', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const taxpayer = {
		id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
		taxpayerName: 'FISCAL YEAR EXAMPLE', taxpayerClassification: 'N', rdoCode: '040',
		address: '123 EXAMPLE STREET', address2: '', zipCode: '', category: 'P', email: '', contactNumber: ''
	};
	const listing = '/vat-relief/taxpayers/' + taxpayer.id + '/listings/2026-10/sales';
	await page.addInitScript(({ taxpayer }) => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([taxpayer]));
		if (!localStorage.getItem('taxmate.vat-relief.v1')) {
			localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
				version: 1,
				owners: [{
					id: taxpayer.id, tin: '001234563', branch: '00008', registered: taxpayer.taxpayerName,
					rdo: '040', address1: taxpayer.address, start: '1'
				}],
				months: {
					[taxpayer.id + ':2026-10:S']: { archived: false, noncreditable: '0.00', rows: [] }
				}
			}));
		}
	}, { taxpayer });

	await page.goto(listing);
	await expect(page.getByText('October 2026', { exact: true })).toBeVisible({ timeout: 15_000 });
	await expect(page.getByText('Calendar quarter 4', { exact: true })).toHaveCount(0);
	await expect(page.getByText('October 2026 – December 2026', { exact: true })).toHaveCount(0);

	await page.goto('/vat-relief/taxpayers/' + taxpayer.id + '/edit');
	const profile = page.getByRole('form', { name: 'Taxpayer profile' });
	await profile.getByLabel('Fiscal year starts').click();
	await page.getByRole('option', { name: 'February', exact: true }).click();
	await page.getByRole('banner', { name: 'Mobile navigation' }).getByRole('link', { name: 'VAT Relief', exact: true }).click();
	await page.getByRole('dialog', { name: 'Discard unsaved changes?' }).getByRole('button', { name: 'Keep editing', exact: true }).click();
	await expect(profile.getByLabel('Fiscal year starts')).toContainText('February');
	await profile.getByRole('button', { name: 'Save profile', exact: true }).click();
	await expect(page).toHaveURL('/vat-relief');

	await page.goto(listing);
	await expect(page.getByText('October 2026', { exact: true })).toBeVisible();
	await expect(page.getByText('Fiscal quarter 3', { exact: true })).toHaveCount(0);
	await expect(page.getByText('August 2026 – October 2026', { exact: true })).toHaveCount(0);
	await expect(page.getByText('Fiscal year starts February', { exact: true })).toHaveCount(0);
});

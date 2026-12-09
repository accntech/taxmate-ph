import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('home shows full-row workspace links and a TIN Library shortcut on phones', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const workspaces = page.getByRole('region', { name: 'Available workspaces' });
	const forms = workspaces.getByRole('link', { name: 'Open eBIRForms', exact: true });
	await expect(forms).toBeVisible({ timeout: 15_000 });
	const linkBounds = await forms.boundingBox();
	const sectionBounds = await workspaces.boundingBox();
	expect(linkBounds!.width).toBeGreaterThanOrEqual(sectionBounds!.width - 2);
	await expect(page.getByRole('main').getByRole('link', { name: 'TIN Library', exact: true })).toBeVisible();
	await page.setViewportSize({ width: 1280, height: 844 });
	await expect(page.getByRole('main').getByRole('link', { name: 'TIN Library', exact: true })).toBeHidden();
	await expect(forms).toHaveAccessibleName('Open eBIRForms');
	await expect(forms).toHaveAttribute('href', '/ebirforms/taxpayers');
});

test('mobile taxpayer rows show identity and actions without horizontal scrolling', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	await page.goto('/ebirforms/taxpayers');
	const panel = page.getByRole('region', { name: 'Taxpayers', exact: true });
	const row = panel.getByRole('row').filter({ hasText: 'Example Services Corporation' });
	await expect(row).toBeVisible({ timeout: 15_000 });
	await expect(row.getByText('001-234-563-0008', { exact: true })).toBeInViewport();
	await expect(row.getByRole('button', { name: /More actions/ })).toBeInViewport();
	await expect(row.getByText('example@example.com', { exact: true })).toBeHidden();
	await panel.getByRole('button', { name: 'Show table view' }).click();
	await expect(row.getByText('example@example.com', { exact: true })).toBeVisible();
	await panel.getByRole('button', { name: 'Show list view' }).click();
	await expect(row.getByText('example@example.com', { exact: true })).toBeHidden();
	await page.setViewportSize({ width: 1280, height: 844 });
	await expect(row.getByText('example@example.com', { exact: true })).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Show table view' })).toBeHidden();
});

test('a return opens directly from its mobile record row', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const row = page.getByRole('region', { name: 'Tax returns', exact: true }).getByRole('row').filter({ hasText: 'BIR Form 1601EQ' });
	await expect(row).toBeVisible({ timeout: 15_000 });
	await row.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2' }).click({ timeout: 3000 });
	await expect(page).toHaveURL(/\/forms\/1601EQ\?return=review-return/);
});

test('mobile Tax Returns goes back to the directory when opened from a taxpayer row', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	const directory = '/ebirforms/taxpayers';
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	await page.goto(directory);
	await page.getByRole('link', { name: 'Example Services Corporation', exact: true }).click();
	await expect(page).toHaveURL(`${directory}/${taxpayerId}/forms`);

	const back = header.locator('a.parent');
	await expect(back).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('back-button.png'), animations: 'disabled' });
	const backHref = await back.getAttribute('href');
	await expect(page.getByRole('main').getByRole('link', { name: /Back to taxpayers/ })).toBeHidden();
	await back.click();
	await expect(page).toHaveURL(backHref!);
	await page.screenshot({ path: testInfo.outputPath('back-destination.png'), animations: 'disabled' });
	expect(backHref).toBe(directory);
	await expect(page).toHaveURL(directory);
});

test('mobile Tax Returns can go back to an explicitly opened taxpayer profile', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	const profile = `/ebirforms/taxpayers/${taxpayerId}`;
	await page.goto(profile);
	await page.getByRole('link', { name: 'Create or manage forms', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Tax Returns', exact: true })).toBeVisible();
	const back = page.getByRole('banner', { name: 'Mobile navigation' })
		.getByRole('link', { name: '001-234-563-0008', exact: true });
	await back.click();
	await expect(page).toHaveURL(profile);
});

for (const { path, heading, action } of [
	{ path: `/ebirforms/taxpayers/${taxpayerId}/forms`, heading: 'Tax Returns', action: 'Create return' },
	{ path: '/ebirforms/taxpayers', heading: 'eBIRForms', action: 'New taxpayer' },
	{ path: '/tin-library', heading: 'TIN Library', action: 'Add Taxpayer' },
	{ path: '/vat-relief', heading: 'VAT Relief', action: 'New taxpayer' }
]) {
	test(`${heading} primary action fills its row on phones`, async ({ page }, testInfo) => {
		await seedWorkspace(page, 'dark', 'loaded', {}, []);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(path);
		const header = page.getByRole('heading', { name: heading, exact: true }).locator('xpath=ancestor::header');
		const primary = header.getByRole(heading === 'Tax Returns' ? 'button' : 'link', { name: action, exact: true });
		await expect(primary).toBeVisible();
		const mobileHeader = (await header.boundingBox())!;
		const mobileAction = (await primary.boundingBox())!;
		await page.screenshot({ path: testInfo.outputPath('mobile.png'), animations: 'disabled' });
		expect(mobileAction.x).toBeCloseTo(mobileHeader.x, 0);
		expect(mobileAction.width).toBeCloseTo(mobileHeader.width, 0);

		await page.setViewportSize({ width: 320, height: 800 });
		expect((await primary.boundingBox())!.width).toBeCloseTo((await header.boundingBox())!.width, 0);

		await page.setViewportSize({ width: 1440, height: 960 });
		expect((await primary.boundingBox())!.width).toBeLessThan((await header.boundingBox())!.width / 2);
	});
}

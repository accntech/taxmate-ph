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

test('taxpayer pages use the mobile header to go back without a duplicate page link', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	const taxpayer = `/ebirforms/taxpayers/${taxpayerId}`;
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const pageLink = page.getByRole('main').getByRole('link', { name: /Back to taxpayers/ });

	await page.goto(`${taxpayer}/forms`);
	await expect(header.getByRole('link', { name: '001-234-563-0008', exact: true })).toHaveAttribute('href', taxpayer);
	await expect(pageLink).toBeHidden();
	await header.getByRole('link', { name: '001-234-563-0008', exact: true }).click();
	await expect(page).toHaveURL(taxpayer);
	await expect(header.getByRole('link', { name: 'eBIRForms', exact: true })).toHaveAttribute('href', '/ebirforms/taxpayers');
	await expect(pageLink).toBeHidden();

	await page.setViewportSize({ width: 1280, height: 844 });
	await expect(pageLink).toBeVisible();
});

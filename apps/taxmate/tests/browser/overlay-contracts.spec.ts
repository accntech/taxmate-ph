import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
	await page.evaluate(async () => {
		const fixture = '/src/tests/fixtures/mount-overlay-state.ts';
		(await import(/* @vite-ignore */ fixture)).mountOverlayState();
	});
});

test('deletion attachment prevents interaction and restores detached row attributes', async ({ page }) => {
	const region = page.getByRole('region', { name: 'Deletion attachment fixture' });
	const row = page.locator('#fixture-record');
	await row.click();
	await expect(page.getByLabel('Activations')).toHaveText('1');
	await row.focus();
	await page.evaluate(() => document.querySelector<HTMLButtonElement>('#fixture-begin')!.click());
	await expect(row).toHaveAttribute('inert', '');
	await expect(row).toHaveAttribute('aria-disabled', 'true');
	await expect(row).toHaveAttribute('data-deletion-state', 'deleting');
	await expect(region).toBeFocused();
	await row.dispatchEvent('click', { bubbles: true });
	await expect(page.getByLabel('Activations')).toHaveText('1');
	await page.getByRole('button', { name: 'Unmount fixture record' }).click();
	await expect(row).toHaveCount(0);
	await expect(page.getByLabel('Restored attributes')).toHaveText('false/false/false');
});

test('toast layer enters the active modal and Escape closes only the notice', async ({ page }) => {
	await page.getByRole('button', { name: 'Open fixture dialog' }).click();
	const dialog = page.getByRole('dialog', { name: 'Overlay fixture dialog' });
	await dialog.getByRole('button', { name: 'Show fixture notice' }).click();
	const notice = dialog.getByRole('status').filter({ hasText: 'Fixture success notice' });
	await expect(notice).toBeVisible();
	const controls = notice.getByRole('button');
	await controls.first().focus();
	await dialog.getByRole('button', { name: 'Show fixture notice' }).focus();
	await controls.first().focus();
	await page.keyboard.press('Escape');
	await expect(notice).toHaveCount(0);
	await expect(dialog).toBeVisible();
});

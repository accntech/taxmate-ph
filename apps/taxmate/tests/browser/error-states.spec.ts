import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

test('a missing route offers a way back to the workspace', async ({ page }) => {
	const response = await page.goto('/missing-workspace');
	expect(response?.status()).toBe(404);
	await expect(page.getByRole('heading', { name: 'Page not found', exact: true })).toBeVisible({ timeout: 15_000 });
	await page.getByRole('link', { name: 'Back to workspace', exact: true }).click();
	await expect(page).toHaveURL('/');
});

for (const { theme, width } of [{ theme: 'light', width: 1120 }, { theme: 'dark', width: 390 }]) {
	test(`a failed form editor has a visible recovery link at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await seedWorkspace(page, theme);
		await page.route('**/income-editor.svelte*', route => route.abort());
		await page.goto(`${formsPath}/1701v2018?new=true`);
		await expect(page.getByRole('heading', { name: 'Could not open the form editor' })).toBeVisible();
		const recovery = page.getByRole('region', { name: 'Could not open the form editor' })
			.getByRole('link', { name: 'Back to forms', exact: true });
		await recovery.focus();
		await expect(recovery).toBeFocused();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		await recovery.press('Enter');
		await expect(page).toHaveURL(formsPath);
	});
}

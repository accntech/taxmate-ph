import { expect, test } from '@playwright/test';

for (const width of [320, 768, 1280]) {
	test(`appearance uses preview cards and accessible mode controls at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 1000 });
		await page.goto('/settings');
		const themes = page.getByRole('radiogroup', { name: 'Color theme', exact: true });
		const modes = page.getByRole('radiogroup', { name: 'Color mode', exact: true });
		await expect(modes).toBeVisible();
		await expect(themes.getByRole('radio')).toHaveCount(3);
		await expect(modes.getByRole('radio')).toHaveCount(3);
		await expect(page.getByRole('group', { name: 'Sidebar default', exact: true })).toHaveCount(0);
		await expect(page.getByText('Show the full navigation rail or a compact icon rail.', { exact: true })).toHaveCount(0);
		for (const [group, labels] of [[themes, ['eBIRForms', 'Teal', 'Catppuccin']], [modes, ['Light', 'System', 'Dark']]] as const) {
			for (const label of labels) {
				const radio = group.getByRole('radio', { name: label, exact: true });
				await radio.check();
				await expect(radio).toBeChecked();
			}
			const bounds = (await group.boundingBox())!;
			expect(bounds.x).toBeGreaterThanOrEqual(0);
			expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
			if (width === 1280) expect(bounds.width).toBeGreaterThan(600);
		}
		await modes.getByRole('radio', { name: 'Light', exact: true }).focus();
		await page.keyboard.press('ArrowRight');
		await expect(modes.getByRole('radio', { name: 'System', exact: true })).toBeChecked();
		await page.reload();
		await expect(modes.getByRole('radio', { name: 'System', exact: true })).toBeChecked();
		await expect(themes.getByRole('radio', { name: 'Catppuccin', exact: true })).toBeChecked();
		await page.screenshot({ path: testInfo.outputPath(`appearance-${width}.png`), animations: 'disabled', fullPage: true });
	});
}

test('uppercases saved record text on display and keeps the original casing in storage', async ({ page }) => {
	await page.goto('/tin-library');
	await page.getByRole('link', { name: 'Add Taxpayer', exact: true }).click();
	const editor = page.getByRole('form', { name: 'Taxpayer profile' });
	await editor.getByRole('textbox', { name: 'TIN and branch code' }).fill('00123456300008');
	await editor.getByRole('textbox', { name: 'Taxpayer name' }).fill('Peña Trading');
	await editor.getByRole('textbox', { name: 'RDO code' }).fill('040');
	await editor.getByRole('button', { name: 'Save profile', exact: true }).click();
	await expect(page).toHaveURL('/tin-library');
	const savedName = page.locator('[data-record-text]').filter({ hasText: /^Peña Trading$/ });
	await expect(savedName).toHaveCSS('text-transform', 'uppercase');

	await page.goto('/settings');
	const toggle = page.getByRole('switch', { name: 'Display saved text in uppercase' });
	await expect(toggle).toBeChecked();
	await toggle.click();
	await expect(toggle).not.toBeChecked();

	await page.goto('/tin-library');
	await expect(savedName).toHaveCSS('text-transform', 'none');
	await page.goto('/settings');
	await expect(toggle).not.toBeChecked();
	await toggle.click();
	await page.goto('/tin-library');
	await expect(savedName).toHaveCSS('text-transform', 'uppercase');
	const storedName = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.taxpayer-profiles.v1')!)[0].taxpayerName);
	expect(storedName).toBe('Peña Trading');
});

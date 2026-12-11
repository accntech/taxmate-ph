import { expect, test } from '@playwright/test';
import { openDesignSystemFixture, seedWorkspace, taxpayerId } from './fixtures';

test('toggle group moves focus with arrows and selects only on activation', async ({ page }) => {
	await seedWorkspace(page);
	await openDesignSystemFixture(page);

	const group = page.getByRole('group', { name: 'Row density', exact: true });
	const compact = group.getByRole('button', { name: 'Compact', exact: true });
	const comfortable = group.getByRole('button', { name: 'Comfortable', exact: true });
	await compact.click();
	await expect(compact).toHaveAttribute('aria-pressed', 'true');
	await compact.press('ArrowRight');
	await expect(comfortable).toBeFocused();
	await expect(compact).toHaveAttribute('aria-pressed', 'true');
	await page.keyboard.press('Space');
	await expect(comfortable).toHaveAttribute('aria-pressed', 'true');
	await page.keyboard.press('Tab');
	await expect(compact).not.toBeFocused();
	await expect(comfortable).not.toBeFocused();
});

for (const theme of ['light', 'dark']) {
	test(`UI SDK toggle supports keyboard activation in ${theme} mode`, async ({ page, browserName }) => {
		await seedWorkspace(page, theme);
		await openDesignSystemFixture(page);

		const toggle = page.getByRole('button', { name: 'Pin preview', exact: true });
		await expect(toggle).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

		await toggle.focus();
		// WebKit uses Option+Tab to focus buttons under its default keyboard settings.
		const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
		await page.keyboard.press(`Shift+${tab}`);
		await page.keyboard.press(tab);
		await expect(toggle).toBeFocused();
		await expect(toggle).not.toHaveCSS('box-shadow', 'none');

		const unpressedBackground = await toggle.evaluate((element) => getComputedStyle(element).backgroundColor);
		await page.keyboard.press('Space');
		await expect(toggle).toHaveAttribute('aria-pressed', 'true');
		await expect(toggle).not.toHaveCSS('background-color', unpressedBackground);
		await page.keyboard.press('Enter');
		await expect(toggle).toHaveAttribute('aria-pressed', 'false');
		await expect(toggle).toHaveCSS('background-color', unpressedBackground);
	});
}

test('row-density indicator snaps to the active segment after reduced motion changes', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const group = page.getByRole('group', { name: 'Row density', exact: true });
	const compact = group.getByRole('button', { name: 'Compact rows', exact: true });
	const comfortable = group.getByRole('button', { name: 'Comfortable rows', exact: true });
	const marker = group.locator('div[aria-hidden="true"]');

	await compact.click();
	await comfortable.click();
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect(comfortable).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => marker.evaluate(node => (node as HTMLElement).style.transition)).toBe('none');
	await expect.poll(async () => {
		const [markerBox, buttonBox] = await Promise.all([marker.boundingBox(), comfortable.boundingBox()]);
		return markerBox && buttonBox
			? Math.max(Math.abs(markerBox.x - buttonBox.x), Math.abs(markerBox.width - buttonBox.width))
			: Infinity;
	}).toBeLessThanOrEqual(1);
});

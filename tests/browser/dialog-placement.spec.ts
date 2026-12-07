import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

for (const viewport of [{ width: 1440, height: 960 }, { width: 800, height: 360 }]) {
	test(`desktop form picker stays centered and fits a ${viewport.width} by ${viewport.height} window`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await seedWorkspace(page);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
		await page.getByRole('button', { name: 'Create return', exact: true }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		const bounds = await dialog.boundingBox();
		expect(bounds).not.toBeNull();
		expect(Math.abs(bounds!.y + bounds!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(2);
		expect(Math.abs(bounds!.x + bounds!.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
		expect(bounds!.y).toBeGreaterThanOrEqual(14);
		expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height - 14);
		await expect(dialog.getByRole('button', { name: 'Create return', exact: true })).toBeInViewport({ ratio: 1 });
	});
}

test('mobile form picker remains a bottom sheet', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	const bounds = await dialog.boundingBox();
	expect(bounds).not.toBeNull();
	expect(Math.abs(bounds!.y + bounds!.height - 844)).toBeLessThanOrEqual(2);
	await expect(dialog.getByRole('button', { name: 'Create return', exact: true })).toBeInViewport({ ratio: 1 });
});

for (const [theme, width] of [['dark', 1440], ['light', 390]] as const) {
	test(`delete confirmation has a distinct action footer in ${theme} mode at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 700 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await seedWorkspace(page, theme);
		await page.goto('/ebirforms/taxpayers');
		const actionsHeading = page.getByRole('columnheader', { name: 'Actions', exact: true });
		const actions = page.getByRole('button', { name: 'More actions for Example Services Corporation' });
		await expect(actionsHeading).toHaveText('', { timeout: 15_000 });
		await expect(actions.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
		await expect(actions.locator('xpath=ancestor::td')).toHaveCSS('padding-inline-start', '5.625px');
		const statusGap = await actions.evaluate(button => {
			const status = button.closest('td')!.previousElementSibling!.firstElementChild!;
			return button.getBoundingClientRect().left - status.getBoundingClientRect().right;
		});
		expect(statusGap).toBeLessThan(36);
		const extraActionWidth = await actions.evaluate(button => {
			const cell = button.closest('td')!;
			const { paddingLeft, paddingRight } = getComputedStyle(cell);
			return cell.offsetWidth - (button as HTMLButtonElement).offsetWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
		});
		expect(Math.abs(extraActionWidth)).toBeLessThanOrEqual(1);
		await actions.click();
		const menu = page.getByRole('menu');
		await expect(menu.getByRole('menuitem')).toHaveText(['Open', 'Edit', 'Archive', 'Delete']);
		await expect(menu.getByRole('menuitem', { name: 'Open', exact: true })).toHaveAttribute('href', `/ebirforms/taxpayers/${taxpayerId}/forms`);
		await page.screenshot({ path: testInfo.outputPath(`taxpayer-actions-${theme}-${width}.png`), animations: 'disabled' });
		const panel = (await menu.boundingBox())!;
		let previousBottom = panel.y;
		for (const item of await menu.getByRole('menuitem').all()) {
			const bounds = (await item.boundingBox())!;
			expect(bounds.x).toBeGreaterThanOrEqual(panel.x);
			expect(bounds.x + bounds.width).toBeLessThanOrEqual(panel.x + panel.width);
			expect(bounds.y).toBeGreaterThanOrEqual(previousBottom);
			previousBottom = bounds.y + bounds.height;
		}
		expect(previousBottom).toBeLessThanOrEqual(panel.y + panel.height);
		const menuAction = menu.getByRole('menuitem', { name: 'Delete', exact: true });
		const fill = theme === 'dark' ? 'rgba(245, 95, 121, 0.1)' : 'rgba(255, 60, 53, 0.1)';
		const hover = theme === 'dark' ? 'rgba(245, 95, 121, 0.14)' : 'rgba(255, 60, 53, 0.14)';
		await expect(menuAction).toHaveCSS('background-color', fill);
		await expect(menuAction).toHaveCSS('border-radius', '7.5px');
		await menuAction.hover();
		await expect(menuAction).toHaveCSS('background-color', hover);
		await menuAction.click();

		const dialog = page.getByRole('dialog', { name: 'Delete taxpayer?' });
		const cancel = dialog.getByRole('button', { name: 'Cancel' });
		await expect(cancel).toBeInViewport({ ratio: 1 });
		const destructive = dialog.getByRole('button', { name: 'Delete taxpayer', exact: true });
		const colors = theme === 'dark'
			? { text: 'rgb(255, 103, 100)', fill: 'rgba(245, 95, 121, 0.1)', hover: 'rgba(245, 95, 121, 0.14)' }
			: { text: 'rgb(224, 46, 42)', fill: 'rgba(255, 60, 53, 0.1)', hover: 'rgba(255, 60, 53, 0.14)' };
		await expect(destructive).toHaveCSS('color', colors.text);
		await expect(destructive).toHaveCSS('background-color', colors.fill);
		await destructive.hover();
		await expect(destructive).toHaveCSS('background-color', colors.hover);
		const footer = cancel.locator('..');
		const surfaces = await footer.evaluate(element => ({
			footer: getComputedStyle(element).backgroundColor,
			panel: getComputedStyle(element.parentElement!).backgroundColor,
			divider: getComputedStyle(element).borderTopWidth
		}));
		expect(surfaces.divider).toBe('1px');
		expect(surfaces.footer).not.toBe(surfaces.panel);
		await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
		await cancel.click();
		await expect(dialog).not.toBeVisible();
	});
}

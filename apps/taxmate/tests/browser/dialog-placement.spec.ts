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
		if (width === 390) {
			await expect(page.getByRole('button', { name: 'Show table view', exact: true })).toBeVisible();
			await expect(actionsHeading).toBeHidden();
		} else {
			await expect(actionsHeading).toHaveText('', { timeout: 15_000 });
		}
		await expect(actions.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
		await expect(actions.locator('xpath=ancestor::td')).toHaveCSS('padding-inline-start', width === 390 ? '0px' : '5.625px');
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
		await expect(menu.getByRole('menuitem')).toHaveText(['Open', 'Edit', 'Filing checklist', 'Archive', 'Delete']);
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
		const colors = theme === 'dark'
			? { text: 'rgb(255, 103, 100)', fill: 'rgba(245, 95, 121, 0.1)', hover: 'rgba(245, 95, 121, 0.14)' }
			: { text: 'rgb(224, 46, 42)', fill: 'rgba(255, 60, 53, 0.1)', hover: 'rgba(255, 60, 53, 0.14)' };
		await expect(menuAction).toHaveCSS('color', colors.text);
		await expect(menuAction).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
		const edgeRadius = await menu.evaluate(element => {
			const { borderTopLeftRadius, paddingTop, borderTopWidth } = getComputedStyle(element);
			return Math.max(3.75, parseFloat(borderTopLeftRadius) - parseFloat(paddingTop) - parseFloat(borderTopWidth)) + 'px';
		});
		const firstAction = menu.getByRole('menuitem', { name: 'Open', exact: true });
		await expect(firstAction).toHaveCSS('border-top-left-radius', edgeRadius);
		await expect(firstAction).toHaveCSS('border-bottom-left-radius', '3.75px');
		await expect(menuAction).toHaveCSS('border-top-left-radius', '3.75px');
		await expect(menuAction).toHaveCSS('border-bottom-left-radius', edgeRadius);
		await menuAction.hover();
		await expect(menuAction).toHaveCSS('background-color', colors.hover);
		await page.mouse.move(0, 0);
		await expect(menuAction).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
		await page.keyboard.press('End');
		await expect(menuAction).toBeFocused();
		await expect(menuAction).toHaveCSS('background-color', colors.hover);
		await menuAction.click();

		const dialog = page.getByRole('dialog', { name: 'Delete taxpayer?' });
		const cancel = dialog.getByRole('button', { name: 'Cancel' });
		await expect(cancel).toBeInViewport({ ratio: 1 });
		const destructive = dialog.getByRole('button', { name: 'Delete taxpayer', exact: true });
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

for (const path of ['/vat-relief', '/alphalist']) {
	test(`taxpayer actions fit their column in ${path}`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 800 });
		await page.addInitScript(({ id, path }) => {
			if (sessionStorage.getItem('taxpayer-actions-seeded')) return;
			sessionStorage.setItem('taxpayer-actions-seeded', '1');
			localStorage.setItem('taxmate-ph-theme', 'light');
			localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([{
				id, tin1: '001', tin2: '234', tin3: '563', branchCode: '0008',
				taxpayerName: 'Example Services Corporation', taxpayerClassification: 'N',
				rdoCode: '040', address: '123 Example Street', address2: 'Example City',
				zipCode: '0123', contactNumber: '', email: 'example@example.com', category: 'P'
			}]));
			if (path === '/alphalist') {
				localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
					version: 1,
					profiles: [{ id, name: 'Example Services Corporation', tin: '001234563', branch: '0008',
						rdo: '040', classification: 'N', address: '123 Example Street', signatory: '',
						phone: '', firstName: '', lastName: '', middleName: '' }],
					filings: [{ id: 'retained-filing', profileId: id, form: '1601EQ', year: 2026, month: 3, amended: false }],
					entries: [], recipients: []
				}));
			}
		}, { id: taxpayerId, path });
		await page.goto(path);
		const actions = page.getByRole('button', { name: 'More actions for Example Services Corporation', exact: true });
		await expect(actions).toBeVisible({ timeout: 15_000 });
		await expect(page.getByRole('columnheader', { name: 'Actions', exact: true })).toHaveText('');
		await expect(actions.locator('svg').locator('..')).toHaveCSS('rotate', '90deg');
		await expect(actions.locator('xpath=ancestor::td')).toHaveCSS('padding-inline-start', '5.625px');
		await actions.click();
		const menu = page.getByRole('menu', { name: 'More actions for Example Services Corporation', exact: true });
		await expect(menu.getByRole('menuitem')).toHaveText(['Open', 'Edit', 'Archive', 'Delete']);
		const taxpayerLink = page.getByRole('link', { name: 'Example Services Corporation', exact: true });
		const open = menu.getByRole('menuitem', { name: 'Open', exact: true });
		await expect(open).toHaveAttribute('href', (await taxpayerLink.getAttribute('href'))!);
		await page.screenshot({ path: testInfo.outputPath(`${path.slice(1)}-taxpayer-actions.png`), animations: 'disabled' });
		await menu.getByRole('menuitem', { name: /^Edit profile for Example Services Corporation/ }).click();
		await expect(page).toHaveURL(new RegExp(`${path}/taxpayers/[^/]+/edit$`));
		if (path === '/alphalist') {
			await page.getByRole('link', { name: 'Cancel', exact: true }).click();
			await actions.click();
			await menu.getByRole('menuitem', { name: 'Archive', exact: true }).click();
			await expect(page.getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
			const undo = page.getByRole('button', { name: 'Undo archive', exact: true });
			await undo.click();
			await actions.click();
			await menu.getByRole('menuitem', { name: 'Archive', exact: true }).click();
			await expect(undo).toBeVisible();
			await expect(page.getByRole('button', { name: 'Clear Status filter', exact: true })).toHaveCount(0);
			await actions.click();
			await menu.getByRole('menuitem', { name: 'Restore', exact: true }).click();
			await expect(page.getByRole('status').filter({ hasText: 'Example Services Corporation restored.' })).toBeVisible();
			await actions.click();
			await menu.getByRole('menuitem', { name: 'Delete', exact: true }).click();
			const confirm = page.getByRole('dialog', { name: 'Delete taxpayer?', exact: true });
			await expect(confirm).toContainText('Saved returns and filings will be kept.');
			await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
			await expect(page.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
			await actions.click();
			await menu.getByRole('menuitem', { name: 'Delete', exact: true }).click();
			await confirm.getByRole('button', { name: 'Delete taxpayer', exact: true }).click();
			await expect(page.getByRole('cell', { name: 'Historical', exact: true })).toBeVisible();
			await page.reload();
			await expect(page.getByRole('cell', { name: 'Historical', exact: true })).toBeVisible();
			await actions.click();
			await expect(menu.getByRole('menuitem')).toHaveText(['Open', 'Edit']);
			await open.click();
			await expect(page.getByRole('link', { name: /^1601EQ/ })).toHaveAttribute('href', /retained-filing$/);
		}
	});
}

import { expect, test, type Locator } from '@playwright/test';
import { formPath, openDesignSystemFixture, seedWorkspace, taxpayerId } from './fixtures';

const viewport = { width: 320, height: 640 };
const insets = { top: 36, bottom: 32 };

test.use({ viewport, reducedMotion: 'reduce' });
test.beforeEach(async ({ page, browserName }) => {
	test.skip(browserName !== 'chromium', 'Safe area emulation requires Chromium');
	const session = await page.context().newCDPSession(page);
	await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
});

async function checkOverlay(dialog: Locator, action: Locator) {
	await expect(dialog).toHaveCSS('opacity', '1');
	// Native open makes older WebViews drop the popover backdrop.
	await expect(dialog).not.toHaveAttribute('open');
	await expect(dialog).toHaveCSS('overlay', 'auto');
	// Android WebView can paint the popover in the normal stacking order.
	const aboveNavigation = await dialog.evaluate(element => {
		const layer = Number(getComputedStyle(element).zIndex);
		return [...document.querySelectorAll('.mobile-header, .mobile-tabs')]
			.every(nav => layer > Number(getComputedStyle(nav).zIndex));
	});
	expect(aboveNavigation).toBe(true);
	const close = dialog.getByRole('button', { name: 'Close', exact: true }).first();
	for (const button of [close, action]) {
		await expect(button).toBeInViewport({ ratio: 1 });
		const bounds = (await button.boundingBox())!;
		expect(bounds.y).toBeGreaterThanOrEqual(insets.top);
		expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height - insets.bottom);
		await button.click({ trial: true });
	}
}

for (const kind of ['dialog', 'drawer']) {
	test(`mobile ${kind} keeps controls clear of navigation and system bars`, async ({ page }) => {
		await seedWorkspace(page);
		await openDesignSystemFixture(page);
		const trigger = page.getByRole('button', { name: `Open ${kind}`, exact: true });
		await trigger.press('Enter');
		const dialog = page.getByRole('dialog');
		const dismiss = dialog.getByRole('button', { name: kind === 'drawer' ? 'Close' : 'Cancel', exact: true }).last();
		await checkOverlay(dialog, dismiss);
		await dismiss.click();
		await expect(trigger).toBeFocused();
	});
}

test('mobile record sheet keeps all three edit actions accessible', async ({ page }) => {
	await seedWorkspace(page, 'dark');
	await page.goto(formPath);
	const trigger = page.getByRole('button', { name: 'Edit line item 1', exact: true });
	await trigger.click();
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1' });
	await checkOverlay(drawer, drawer.getByRole('button', { name: 'Update' }));
	await expect(drawer.getByRole('button', { name: 'Delete item' })).toBeInViewport({ ratio: 1 });
	await drawer.getByRole('button', { name: 'Cancel' }).click();
	await expect(trigger).toBeFocused();
});

test('a short keyboard viewport keeps the passphrase and actions reachable', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Restore backup', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Restore TaxMate backup' });
	const password = dialog.getByLabel('Backup passphrase');
	await password.focus();
	await page.setViewportSize({ width: 680, height: 260 });
	await password.scrollIntoViewIfNeeded();
	await expect(password).toBeInViewport({ ratio: 1 });
	await expect(password).toBeFocused();
	const bounds = (await dialog.boundingBox())!;
	expect(bounds.y).toBeGreaterThanOrEqual(insets.top);
	expect(bounds.y + bounds.height).toBeLessThanOrEqual(260 - insets.bottom);
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog).toBeHidden();
});

test('the form picker retains a readable result with a landscape keyboard', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Create a tax return' });
	const search = dialog.getByRole('combobox', { name: 'Search BIR forms' });
	await search.focus();
	await page.setViewportSize({ width: 680, height: 260 });
	await search.fill('0605');
	const result = dialog.getByRole('option', { name: /^BIR Form 0605/ }).first();
	await result.scrollIntoViewIfNeeded();
	await expect(result).toBeInViewport({ ratio: 1 });
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog).toBeHidden();
});

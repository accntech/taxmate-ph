import { expect, test } from '@playwright/test';
import { seedWorkspace } from './fixtures';

test('topbar follows app history and clears forward history after a new visit', async ({ page }, testInfo) => {
	await seedWorkspace(page);
	await page.goto('/');

	const titlebar = page.getByRole('banner', { name: 'Window title bar' });
	const back = titlebar.getByRole('button', { name: 'Go back', exact: true });
	const forward = titlebar.getByRole('button', { name: 'Go forward', exact: true });
	const sidebar = page.getByRole('complementary', { name: 'Primary' });
	await expect(back).toBeDisabled();
	await expect(forward).toBeDisabled();

	await sidebar.getByRole('link', { name: 'Settings', exact: true }).click();
	await expect(page).toHaveURL('/settings');
	await expect(forward).toBeDisabled();
	await page.getByRole('link', { name: 'Skip to content', exact: true }).press('Enter');
	await expect(page.getByRole('main')).toBeFocused();
	await expect(page).toHaveURL('/settings');
	await back.press('Enter');
	await expect(page).toHaveURL('/');
	await expect(back).toBeDisabled();

	await forward.click();
	await expect(page).toHaveURL('/settings');
	await page.goBack();
	await expect(back).toBeDisabled();
	await expect(forward).toBeEnabled();

	await sidebar.locator('a[href="/ebirforms/taxpayers"]').click();
	await expect(page).toHaveURL('/ebirforms/taxpayers');
	await expect(back).toBeEnabled();
	await expect(forward).toBeDisabled();
	await titlebar.screenshot({ path: testInfo.outputPath('desktop-history.png') });

	await page.setViewportSize({ width: 390, height: 700 });
	const tabs = page.getByRole('navigation', { name: 'Workspaces' });
	await expect(tabs.getByRole('link', { name: 'Forms' })).toHaveAttribute('aria-current', 'page');
	await expect(titlebar).toBeHidden();
	await tabs.screenshot({ path: testInfo.outputPath('narrow-history.png') });
	await page.goBack();
	await expect(page).toHaveURL('/');
	await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
	await page.goForward();
	await expect(page).toHaveURL('/ebirforms/taxpayers');
	await expect(tabs.getByRole('link', { name: 'Forms' })).toHaveAttribute('aria-current', 'page');
});

test('sidebar tooltips label collapsed links on hover and keyboard focus', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await seedWorkspace(page);
	await page.goto('/');

	const sidebar = page.getByRole('complementary', { name: 'Primary' });
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	const forms = sidebar.getByRole('link', { name: /^eBIRForms/ });
	const tooltip = page.getByRole('tooltip').and(page.locator('[data-open]'));
	await forms.hover();
	await expect(tooltip).toBeHidden();

	await toggle.click();
	await expect(sidebar).toHaveAttribute('data-state', 'collapsed');
	for (const label of ['TaxMate PH home', 'Suite', 'eBIRForms', 'VAT Relief', 'Alphalist', 'Settings']) {
		await sidebar.getByRole('link', { name: label, exact: true }).hover();
		await expect(tooltip).toHaveText(label);
		await expect(tooltip).toBeInViewport({ ratio: 1 });
	}

	await page.mouse.move(800, 400);
	await sidebar.getByRole('link', { name: 'Suite', exact: true }).focus();
	await page.keyboard.press('Tab');
	await expect(forms).toBeFocused();
	await expect(tooltip).toHaveText('eBIRForms');
	await page.keyboard.press('Escape');
	await expect(tooltip).toBeHidden();

	await page.setViewportSize({ width: 390, height: 800 });
	await expect(sidebar).toBeHidden();
	await expect(page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Forms' })).toBeVisible();
	await expect(tooltip).toBeHidden();
});

test('sidebar icon divider follows collapse, expand, and reduced motion', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.goto('/tin-library');
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	const divider = toggle.locator('svg path').last();
	const position = () => divider.evaluate(path => path.getBoundingClientRect().x);
	const expanded = await position();

	const collapse = await toggle.evaluate(async button => {
		const path = button.querySelector('svg path:last-child')!;
		button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		// Allow Svelte to apply the new sidebar state before sampling the transition.
		await new Promise(requestAnimationFrame);
		const animation = path.getAnimations()[0];
		if (!animation?.effect) return null;
		animation.pause();
		animation.currentTime = Number(animation.effect.getTiming().duration) / 2;
		const middle = path.getBoundingClientRect().x;
		animation.finish();
		return { middle, end: path.getBoundingClientRect().x };
	});
	expect(collapse).not.toBeNull();
	expect(collapse!.middle).toBeLessThan(expanded);
	expect(collapse!.end).toBeLessThan(collapse!.middle);
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await toggle.press('Enter');
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect.poll(position).toBe(expanded);

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await toggle.press('Enter');
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	expect(await position()).toBe(collapse!.end);
	expect(await divider.evaluate(path => path.getAnimations().length)).toBe(0);

	const shell = page.locator('.app-shell');
	await expect(shell).toHaveAttribute('data-collapsed', 'true');
	await page.setViewportSize({ width: 390, height: 700 });
	await expect(shell).not.toHaveAttribute('data-collapsed', 'true');
	await expect(toggle).toBeHidden();
	await expect(page.getByRole('navigation', { name: 'Workspaces' })).toBeVisible();
	await page.setViewportSize({ width: 1100, height: 800 });
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

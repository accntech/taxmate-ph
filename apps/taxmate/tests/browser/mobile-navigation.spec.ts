import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('mobile tabs switch workspaces and More exposes shared destinations', async ({ page }, info) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/settings');
	const tabs = page.getByRole('navigation', { name: 'Workspaces' });
	await expect(tabs).toBeVisible();
	await tabs.getByRole('link', { name: 'Home' }).click();
	await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByRole('banner', { name: 'Window title bar' })).toBeHidden();

	await tabs.getByRole('link', { name: 'VAT' }).click();
	await expect(page).toHaveURL('/vat-relief');
	await expect(tabs.getByRole('link', { name: 'VAT' })).toHaveAttribute('aria-current', 'page');

	const more = tabs.getByRole('button', { name: 'More' });
	await more.click();
	const sheet = page.getByRole('dialog', { name: 'More' });
	await expect(sheet).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(more).toBeFocused();

	await more.click();
	await expect(sheet.getByRole('link', { name: 'Settings' })).toBeVisible();
	// Android WebView can paint the open popover in the normal stacking order.
	const tabLayer = await tabs.evaluate(element => Number(getComputedStyle(element).zIndex));
	expect(await sheet.evaluate(element => Number(getComputedStyle(element).zIndex))).toBeGreaterThan(tabLayer);
	await expect(sheet).toBeInViewport({ ratio: 0.9 });
	await page.screenshot({ path: info.outputPath('mobile-more.png'), animations: 'disabled' });
	await sheet.getByRole('link', { name: 'TIN Library' }).click();
	await expect(page).toHaveURL('/tin-library');
	await expect(sheet).toBeHidden();
	await expect(more).toHaveAttribute('aria-current', 'true');

	await more.click();
	await page.setViewportSize({ width: 1024, height: 768 });
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('complementary', { name: 'Primary' })).toBeInViewport();
	await expect(tabs).toBeHidden();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(more).toHaveAttribute('aria-expanded', 'false');
});

test('a mobile deep link exposes the parent and keeps editor actions clear of tabs', async ({ page }, info) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await seedWorkspace(page);
	const taxpayer = `/ebirforms/taxpayers/${taxpayerId}`;
	await page.goto(taxpayer + '/forms/1701?new=true');

	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const parent = header.getByRole('link', { name: 'Tax Returns' });
	await expect(parent).toBeInViewport();
	expect((await parent.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	await expect(page.getByRole('navigation', { name: 'Workspaces' })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled({ timeout: 20_000 });
	const year = page.locator('[id="frm1701:txtPg1I1Year"]');
	await year.fill('2017');
	await parent.click();
	const discard = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
	await expect(discard).toBeVisible();
	await discard.getByRole('button', { name: 'Keep editing' }).click();
	await expect(year).toHaveValue('2017');
	await parent.click();
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(taxpayer + '/forms');
	const tabs = page.getByRole('navigation', { name: 'Workspaces' });
	await expect(tabs.getByRole('link', { name: 'Returns' })).toHaveAttribute('aria-current', 'page');
	await expect(header.getByRole('link', { name: 'Taxpayers', exact: true })).toHaveAttribute('href', '/ebirforms/taxpayers');
	await expect(page.getByRole('navigation', { name: 'Tax returns pagination' })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Rows per page' })).toBeVisible();
	await page.screenshot({ path: info.outputPath('320px-tax-returns.png'), animations: 'disabled' });
});

test('mobile list pagination keeps the result range and page size beside the arrows', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	const returns = Array.from({ length: 13 }, (_, index) => ({
		id: `draft-${index}`,
		taxpayerId,
		formCode: '1601EQ',
		returnPeriod: `${2025 - Math.floor(index / 4)}Q${index % 4 + 1}`,
		status: 'Draft' as const,
		updatedAt: index,
		finalFlag: '0',
		values: {}
	}));
	await seedWorkspace(page, 'light', 'loaded', {}, returns);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);

	const next = page.getByRole('button', { name: 'Next page', exact: true });
	const size = page.getByRole('button', { name: 'Rows per page' });
	await expect(next).toBeVisible();
	await expect(size).toBeVisible();
	const arrowBounds = (await next.boundingBox())!;
	const sizeBounds = (await size.boundingBox())!;
	expect(Math.abs(arrowBounds.y - sizeBounds.y)).toBeLessThan(8);
	await next.click();
	await expect(page.getByText('13–13 of 13', { exact: false })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Previous page', exact: true })).toBeVisible();
});

test('the bottom tab highlight slides between workspaces and respects reduced motion', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.goto('/');

	const tabs = page.getByRole('navigation', { name: 'Workspaces' });
	const highlight = tabs.locator('[data-tab-highlight]');
	const home = tabs.getByRole('link', { name: 'Home', exact: true });
	const forms = tabs.getByRole('link', { name: 'Returns', exact: true });
	await expect(highlight).toBeVisible({ timeout: 5000 });
	const tabBounds = (await tabs.boundingBox())!;
	const homeBounds = (await home.boundingBox())!;
	const highlightHeight = await highlight.evaluate(element => parseFloat(getComputedStyle(element, '::before').height));
	expect(highlightHeight).toBeCloseTo(homeBounds.height, 0);
	expect(homeBounds.y - tabBounds.y).toBeGreaterThanOrEqual(7);
	expect(tabBounds.y + tabBounds.height - homeBounds.y - homeBounds.height).toBeGreaterThanOrEqual(13);

	await highlight.evaluate(element => element.addEventListener('transitionrun', event => {
		if ((event as TransitionEvent).propertyName === 'translate') element.setAttribute('data-test-slid', 'true');
	}));
	await forms.click();
	await expect(forms).toHaveAttribute('aria-current', 'page');
	await expect(highlight).toHaveAttribute('data-test-slid', 'true');
	await expect.poll(async () => (await highlight.boundingBox())!.x - (await forms.boundingBox())!.x).toBeCloseTo(0, 0);

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect(highlight).toHaveCSS('transition-property', 'none');
	await highlight.evaluate(element => element.removeAttribute('data-test-slid'));
	await home.click();
	await expect(home).toHaveAttribute('aria-current', 'page');
	await expect.poll(async () => (await highlight.boundingBox())!.x - (await home.boundingBox())!.x).toBeCloseTo(0, 0);
	await expect(highlight).not.toHaveAttribute('data-test-slid');
});

test('Android system bars match the mobile header and tabs across theme and layout changes', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(() => {
		Reflect.set(window, 'taxMateSystemBars', {
			postMessage: (message: string) => Reflect.set(window, 'systemBarColors', JSON.parse(message))
		});
		localStorage.setItem('taxmate-ph-theme', 'light');
	});
	await page.goto('/');
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	const tabs = page.getByRole('navigation', { name: 'Workspaces' });
	await expect(tabs).toBeVisible();

	const titlebar = page.getByRole('banner', { name: 'Window title bar' });
	const expectBarColors = async (mobile: boolean, light: boolean) => {
		const bar = mobile ? header : titlebar;
		await expect(bar).toBeVisible();
		await expect(bar).toHaveCSS('background-image', 'none');
		const surface = await bar.evaluate(element => getComputedStyle(element).backgroundColor);
		if (mobile) {
			await expect(tabs).toHaveCSS('background-color', surface);
		} else {
			const sidebar = page.getByRole('complementary', { name: 'Primary' });
			await expect(titlebar).toHaveCSS('border-bottom-width', '0px');
			await expect(sidebar).toHaveCSS('background-color', surface);
			const corners = await page.locator('.app-shell').evaluate(el => getComputedStyle(el, '::after').boxShadow);
			expect(corners).toContain(surface);
		}
		const expected = await page.evaluate(surface => {
			const canvas = document.createElement('canvas').getContext('2d')!;
			canvas.fillStyle = surface;
			canvas.fillRect(0, 0, 1, 1);
			const [red, green, blue] = canvas.getImageData(0, 0, 1, 1).data;
			return (red << 16) | (green << 8) | blue;
		}, surface);
		await expect.poll(() => page.evaluate(() => Reflect.get(window, 'systemBarColors')))
			.toEqual([expected, expected, light]);
		return surface;
	};

	const portrait = await expectBarColors(true, true);
	await page.setViewportSize({ width: 844, height: 390 });
	await expect(tabs).toBeHidden();
	expect(await expectBarColors(false, true)).toBe(portrait);
	await expect(page.locator('html')).toHaveCSS('background-image', /linear-gradient/);
	await titlebar.getByRole('button', { name: 'Toggle sidebar' }).click();
	await expect(page.getByRole('complementary', { name: 'Primary' })).toHaveAttribute('data-state', 'collapsed');
	await titlebar.getByRole('button', { name: 'Light theme', exact: true }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	const landscape = await expectBarColors(false, false);
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(tabs).toBeVisible();
	expect(await expectBarColors(true, false)).toBe(landscape);
});

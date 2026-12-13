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
	await expect(tabs.getByRole('link', { name: 'Returns' })).toHaveAttribute('aria-current', 'page');
	await expect(titlebar).toBeHidden();
	await tabs.screenshot({ path: testInfo.outputPath('narrow-history.png') });
	await page.goBack();
	await expect(page).toHaveURL('/');
	await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
	await page.goForward();
	await expect(page).toHaveURL('/ebirforms/taxpayers');
	await expect(tabs.getByRole('link', { name: 'Returns' })).toHaveAttribute('aria-current', 'page');
});

test('sidebar tooltips label collapsed links on hover and keyboard focus', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await seedWorkspace(page);
	await page.goto('/');

	const sidebar = page.getByRole('complementary', { name: 'Primary' });
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	const forms = sidebar.getByRole('link', { name: /^Tax Returns/ });
	const tooltip = page.getByRole('tooltip').and(page.locator('[data-open]'));
	await forms.hover();
	await expect(tooltip).toBeHidden();

	await toggle.click();
	await expect(sidebar).toHaveAttribute('data-state', 'collapsed');
	for (const label of ['TaxMate PH home', 'Suite', 'Tax Returns', 'VAT Relief', 'Alphalist', 'Settings']) {
		await sidebar.getByRole('link', { name: label, exact: true }).hover();
		await expect(tooltip).toHaveText(label);
		await expect(tooltip).toBeInViewport({ ratio: 1 });
	}

	await page.mouse.move(800, 400);
	await sidebar.getByRole('link', { name: 'Suite', exact: true }).focus();
	await page.keyboard.press('Tab');
	await expect(forms).toBeFocused();
	await expect(tooltip).toHaveText('Tax Returns');
	await page.keyboard.press('Escape');
	await expect(tooltip).toBeHidden();

	await sidebar.getByRole('link', { name: 'Suite', exact: true }).focus();
	await expect(tooltip).toHaveText('Suite');
	await toggle.evaluate(button => (button as HTMLButtonElement).click());
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(tooltip).toBeHidden();
	const suite = sidebar.getByRole('link', { name: /^Suite/ });
	await expect(suite).toBeFocused();
	await expect(suite).not.toHaveAttribute('aria-describedby');

	await page.setViewportSize({ width: 390, height: 800 });
	await expect(sidebar).toBeHidden();
	await expect(page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Returns' })).toBeVisible();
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

test('desktop sidebar keeps its links and icon positions through a toggle', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	const logo = page.getByRole('link', { name: 'TaxMate PH home' }).locator('img');
	const sidebar = page.getByRole('complementary', { name: 'Primary' });
	const links = sidebar.getByRole('link');
	await expect(links.first()).toBeVisible();
	const original = await links.elementHandles();
	expect(original.length).toBeGreaterThan(0);
	const start = (await logo.boundingBox())!.x;

	const positions = await toggle.evaluate(async button => {
		const logo = document.querySelector<HTMLImageElement>('aside.sidebar .brand img')!;
		(button as HTMLButtonElement).click();
		const positions = [];
		for (let frame = 0; frame < 8; frame++) {
			await new Promise(requestAnimationFrame);
			positions.push(logo.isConnected ? logo.getBoundingClientRect().x : null);
		}
		return positions;
	});
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	expect(await Promise.all(original.map(link => link.evaluate(node => node.isConnected))))
		.toEqual(original.map(() => true));
	for (const x of positions) {
		expect(x).not.toBeNull();
		expect(Math.abs(x! - start)).toBeLessThanOrEqual(8);
	}

	await toggle.press('Enter');
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	expect(await Promise.all(original.map(link => link.evaluate(node => node.isConnected))))
		.toEqual(original.map(() => true));
});

test('desktop sidebar centers the brand, icons, and compact selection', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	const sidebar = page.getByRole('complementary', { name: 'Primary' });

	for (const expanded of [true, false]) {
		await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
		await expect.poll(() => sidebar.evaluate((panel, expanded) => {
			const center = (element: Element) => {
				const bounds = element.getBoundingClientRect();
				return bounds.x + bounds.width / 2;
			};
			const logo = panel.querySelector('.brand img')!;
			const icons = Array.from(panel.querySelectorAll('nav a > span:first-child, footer a > span:first-child'));
			const centers = [logo, ...icons].map(center);
			if (!expanded) centers.push(center(panel.querySelector('nav [aria-current="page"]')!));
			return Math.max(...centers) - Math.min(...centers);
		}, expanded)).toBeLessThanOrEqual(0.5);

		if (expanded) await toggle.press('Enter');
	}
});

test('desktop workspace rows move steadily between expanded and compact spacing', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });

	for (const expanded of [false, true]) {
		const reversal = await toggle.evaluate(async (button, expanded) => {
			await document.fonts.ready;
			const icons = Array.from(document.querySelectorAll('aside.sidebar nav a > span:first-child'));
			const positions = () => icons.map(icon => icon.getBoundingClientRect().y);
			let previous = positions();
			let largestReversal = 0;
			const end = performance.now() + 325;
			(button as HTMLButtonElement).click();
			do {
				await new Promise(requestAnimationFrame);
				const next = positions();
				for (const [index, y] of next.entries()) {
					const oppositeStep = expanded ? previous[index] - y : y - previous[index];
					largestReversal = Math.max(largestReversal, oppositeStep);
				}
				previous = next;
			} while (performance.now() < end);
			return largestReversal;
		}, expanded);
		await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
		expect(reversal).toBeLessThanOrEqual(0.5);
	}
});

test('desktop sidebar spreads the slide across frames in both directions', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.addInitScript(() => {
		document.documentElement.dataset.tauriPlatform = 'macos';
	});
	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');

	for (const expanded of [false, true]) {
		const motion = await toggle.evaluate(async button => {
			const shell = document.querySelector('.app-shell')!;
			const sidebar = shell.querySelector('aside.sidebar')!;
			const main = shell.querySelector('main')!;
			let largestGap = 0;
			const width = () => {
				const edge = sidebar.getBoundingClientRect().right;
				const divider = Number.parseFloat(getComputedStyle(shell, '::after').left);
				const content = main.parentElement!.getBoundingClientRect().left;
				largestGap = Math.max(largestGap, Math.abs(edge - divider), Math.abs(edge - content));
				return edge;
			};
			const start = width();
			(button as HTMLButtonElement).click();
			await new Promise(requestAnimationFrame);
			const slide = shell.getAnimations().find(
				animation => animation instanceof CSSTransition && animation.transitionProperty === '--app-frame-left'
			)!;
			const { delay = 0, duration } = slide.effect!.getTiming();
			slide.pause();
			const offsets = [start];
			for (let elapsed = 1000 / 60; elapsed < Number(duration); elapsed += 1000 / 60) {
				slide.currentTime = delay + elapsed;
				offsets.push(width());
			}
			slide.finish();
			offsets.push(width());
			const distance = Math.abs(offsets.at(-1)! - start);
			const largestStep = Math.max(...offsets.slice(1).map((value, i) => Math.abs(value - offsets[i])));
			return {
				delay,
				distance,
				largestGap,
				progressAt100ms: Math.abs(offsets[6] - start) / distance,
				firstStep: Math.abs(offsets[1] - start) / distance,
				lastStep: Math.abs(offsets.at(-1)! - offsets.at(-2)!) / distance,
				stepFraction: largestStep / distance
			};
		});
		await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
		expect(motion.delay).toBe(0);
		expect(motion.distance).toBeGreaterThan(100);
		expect(motion.largestGap).toBeLessThanOrEqual(0.5);
		expect(motion.progressAt100ms).toBeGreaterThan(0.55);
		expect(motion.firstStep).toBeLessThan(0.05);
		expect(motion.lastStep).toBeLessThan(0.05);
		expect(motion.stepFraction).toBeLessThan(0.15);
	}
});

test('collapsed selection stays square and centered when the desktop window resizes', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
	await expect.poll(() => page.locator('aside.sidebar nav a .sidebar-label').evaluateAll(
		labels => labels.length === 5 && labels.every(label => label.scrollHeight <= label.clientHeight + 1)
	)).toBe(true);
	await toggle.press('Enter');
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');

	const selected = page.getByRole('complementary', { name: 'Primary' }).locator('nav [aria-current="page"]');
	for (const viewport of [{ width: 1100, height: 800 }, { width: 810, height: 550 }, { width: 1440, height: 900 }]) {
		await page.setViewportSize(viewport);
		await expect.poll(() => selected.evaluate(link => {
			const tile = getComputedStyle(link, '::before');
			const icon = link.firstElementChild!.getBoundingClientRect();
			const bounds = link.getBoundingClientRect();
			const rows = Array.from(link.closest('nav')!.querySelectorAll('a'));
			const boxes = rows.map(row => row.getBoundingClientRect());
			const gaps = boxes.slice(1).map((box, index) => box.top - boxes[index].bottom);
			const width = Number.parseFloat(tile.width);
			const height = Number.parseFloat(tile.height);
			const center = bounds.left + link.clientLeft + Number.parseFloat(tile.left) + width / 2;
			const logo = document.querySelector('aside.sidebar .brand img')!.getBoundingClientRect();
			const toggleIcon = document.querySelector('button[aria-label="Toggle sidebar"] svg')!.getBoundingClientRect();
			return boxes.every(box => Math.abs(box.width - box.height) < 0.5) &&
				Math.max(...gaps) - Math.min(...gaps) < 0.5 &&
				Math.abs(toggleIcon.width - toggleIcon.height) < 0.5 && tile.opacity === '1' && width >= 40 && Math.abs(width - height) < 0.5 &&
				Math.abs(icon.left + icon.width / 2 - center) < 0.5 && Math.abs(logo.width - logo.height) < 0.5;
		})).toBe(true);
	}
});

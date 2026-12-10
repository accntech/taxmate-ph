import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

async function configure(page: Page, platform: string, extended = true, theme = 'light', deviceTheme: 'light' | 'dark' | null = null) {
	await seedWorkspace(page, theme);
	await page.addInitScript(({ platform, extended, deviceTheme }) => {
		const state = { fullscreen: false, nativeTheme: null as 'light' | 'dark' | null, deviceTheme, calls: [] as { command: string; args: Record<string, unknown> }[] };
		const queries = new Set<MediaQueryList>();
		let maximized = false;
		const matchesDark = () => (state.nativeTheme ?? state.deviceTheme) === 'dark';
		function notify(before: boolean) {
			if (deviceTheme && before !== matchesDark()) {
				for (const query of queries) query.dispatchEvent(new MediaQueryListEvent('change', { matches: matchesDark(), media: query.media }));
			}
		}
		if (deviceTheme) {
			const matchMedia = window.matchMedia.bind(window);
			window.matchMedia = query => {
				const result = matchMedia(query);
				if (query === '(prefers-color-scheme: dark)') {
					Object.defineProperty(result, 'matches', { get: matchesDark });
					queries.add(result);
				}
				return result;
			};
			Object.assign(window, { __setDeviceTheme: (theme: 'light' | 'dark') => {
				const before = matchesDark();
				state.deviceTheme = theme;
				notify(before);
			} });
		}
		const callbacks = new Map<number, (payload: unknown) => void>();
		Object.assign(window, { isTauri: true, __chromeTest: state,
			__TAURI_INTERNALS__: {
				metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
				transformCallback: (callback: (payload: unknown) => void) => {
					const id = callbacks.size + 1;
					callbacks.set(id, callback);
					return id;
				},
				invoke: async (command: string, args: Record<string, unknown> = {}) => {
					state.calls.push({ command, args });
					if (command === 'desktop_platform') return platform;
					if (command === 'window_ready' || (command === 'window_appearance_sync' && args.mode)) {
						const before = matchesDark();
						state.nativeTheme = command === 'window_ready'
							? (args.followSystem ? null : args.dark ? 'dark' : 'light')
							: args.mode === 'system' ? null : args.mode as 'light' | 'dark';
						notify(before);
					}
					if (command === 'plugin:window|is_fullscreen') return state.fullscreen;
					if (command === 'plugin:window|is_maximized') return maximized;
					if (command === 'plugin:window|toggle_maximize') { maximized = !maximized; return; }
					if (command === 'window_chrome_sync') return { extended, height: 35, leftInset: 0, rightInset: 138 };
					if (command === 'list_taxpayer_profiles' || command === 'list_submitted_returns') return [];
					if (command === 'plugin:event|listen') return 1;
					return undefined;
				}
			}
		});
	}, { platform, extended, deviceTheme });
}

for (const platform of ['macos', 'windows', 'linux']) {
	test(`${platform} reveals the window with the saved dark appearance`, async ({ page }) => {
		await configure(page, platform, true, 'dark');
		await page.goto('/');
		await expect.poll(() => page.evaluate(() => {
			const state = (window as unknown as { __chromeTest: { calls: { command: string; args: Record<string, unknown> }[] } }).__chromeTest;
			return state.calls.find(call => call.command === 'window_ready')?.args;
		})).toEqual({ dark: true, color: '#15171b', followSystem: false });
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	});
}

for (const platform of ['macos', 'windows', 'linux']) {
	test(`${platform} uses the expected vertical overscroll behavior`, async ({ page }) => {
		await configure(page, platform);
		await page.goto('/');
		const root = page.locator('html');
		await expect(root).toHaveAttribute('data-tauri-platform', platform);
		await expect(root).toHaveCSS('overscroll-behavior-y', platform === 'macos' ? 'auto' : 'none');
		await expect(root).toHaveCSS('overscroll-behavior-x', 'auto');
	});
}

test('narrow macOS toasts stay below the native title bar', async ({ page }) => {
	await page.setViewportSize({ width: 574, height: 800 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await configure(page, 'macos');
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('data-tauri-platform', 'macos', { timeout: 15_000 });
	const titlebar = page.getByRole('banner', { name: 'Window title bar' });
	await expect(titlebar).toBeVisible();

	await page.evaluate(async () => {
		const toastModule = '/src/lib/components/ui/toaster/toast-api.ts';
		const { toast } = await import(/* @vite-ignore */ toastModule);
		toast.success('Listing archived.');
	});

	const toast = page.getByRole('status').filter({ hasText: 'Listing archived.' });
	await expect(toast).toBeVisible();
	const titlebarBounds = (await titlebar.boundingBox())!;
	const toastBounds = (await toast.boundingBox())!;
	expect(toastBounds.y).toBeGreaterThanOrEqual(titlebarBounds.y + titlebarBounds.height);
});

test('macOS anchors the desktop sidebar outside the elastic scroll area', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, Array.from({ length: 12 }, (_, index) => ({
		id: `sidebar-return-${index}`,
		taxpayerId,
		formCode: '1601EQ',
		returnPeriod: `${2014 + index}Q2`,
		status: 'Draft',
		updatedAt: 1794441600000,
		finalFlag: '0',
		values: {},
	})));
	await page.setViewportSize({ width: 1440, height: 500 });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect(page.getByRole('heading', { name: 'Tax Returns', exact: true })).toBeVisible({ timeout: 15_000 });
	await page.evaluate(() => { document.documentElement.dataset.tauriPlatform = 'macos'; });
	const bar = page.getByRole('banner', { name: 'Window title bar' });
	const sidebar = page.getByRole('complementary', { name: 'Primary' });
	const toggle = bar.getByRole('button', { name: 'Toggle sidebar', exact: true });
	const main = page.getByRole('main');
	await expect(page.locator('body')).toHaveCSS('overscroll-behavior-y', 'auto');
	await expect(sidebar).toHaveCSS('position', 'fixed');

	for (const state of ['expanded', 'collapsed']) {
		await expect(sidebar).toHaveAttribute('data-state', state);
		await expect.poll(async () => {
			const bounds = (await sidebar.boundingBox())!;
			const titlebar = (await bar.boundingBox())!;
			return {
				topGap: bounds.y - (titlebar.y + titlebar.height),
				bottomGap: 500 - (bounds.y + bounds.height),
				columnGap: (await main.boundingBox())!.x - (bounds.x + bounds.width),
			};
		}).toEqual({ topGap: 0, bottomGap: 0, columnGap: 0 });
		await page.evaluate(() => document.body.scrollTo(0, 300));
		await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(300);
		await expect(sidebar.getByRole('link', { name: 'Settings', exact: true })).toBeInViewport({ ratio: 1 });
		await page.evaluate(() => document.body.scrollTo(0, 0));
		if (state === 'expanded') await toggle.click();
	}
});

for (const platform of ['macos', 'windows', 'linux']) {
	test(`${platform} keeps the skip link off the caption until keyboard focus`, async ({ page }) => {
		await configure(page, platform);
		await page.goto('/');
		await expect(page.getByRole('banner', { name: 'Window title bar' })).toBeVisible();
		const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
		await expect.poll(async () => {
			const box = (await skip.boundingBox())!;
			return box.y + box.height;
		}).toBeLessThanOrEqual(0);
		await page.keyboard.press('Tab');
		await expect(skip).toBeFocused();
		await expect.poll(async () => (await skip.boundingBox())!.y).toBeGreaterThanOrEqual(35);
		await page.keyboard.press('Enter');
		await expect(page.locator('main')).toBeFocused();
	});

	test(`${platform} reserves native caption space and keeps the shell accessible`, async ({ page }, testInfo) => {
		await configure(page, platform);
		await page.goto('/');
		const bar = page.getByRole('banner', { name: 'Window title bar' });
		await expect(bar).toBeVisible();
		await expect(bar.getByRole('button', { name: 'Toggle sidebar', exact: true })).toBeVisible();
		await expect(page.locator('[data-app-topbar]')).toHaveCount(1);
		const sidebar = page.getByRole('complementary', { name: 'Primary' });
		await expect(sidebar.getByRole('link', { name: 'TaxMate PH home', exact: true })).toBeVisible();
		await expect(sidebar.getByRole('img', { name: 'TaxMate logo', exact: true })).toHaveAttribute('src', '/brand/taxmate-logo.png');
		await expect(sidebar.getByText('Local compliance workspace', { exact: true })).toHaveCount(0);
		for (const width of [800, 390]) {
			await page.setViewportSize({ width, height: 700 });
			await expect(bar).toHaveCSS('height', platform === 'macos' ? '40px' : '35px');
			if (platform === 'macos') await expect(bar).toHaveCSS('padding-left', '94px');
			const toggle = (await bar.getByRole('button', { name: 'Toggle sidebar', exact: true }).boundingBox())!;
			expect(toggle.x).toBeGreaterThanOrEqual(platform === 'macos' ? 88 : 16);
			expect(toggle.height).toBe(24);
			expect(toggle.width).toBe(24);
			expect(toggle.x + toggle.width).toBeLessThanOrEqual(width - (platform === 'windows' ? 138 : 16));
			const navbar = bar;
			await expect.poll(async () => (await navbar.boundingBox())!.x).toBe(0);
			await expect.poll(async () => (await navbar.boundingBox())!.width).toBe(width);
			await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
			await expect(page.getByRole('complementary', { name: 'Primary' })).toBeVisible();
			const navigationBounds = (await navbar.boundingBox())!;
			expect((await page.locator('.sidebar').boundingBox())!.y).toBeGreaterThanOrEqual(navigationBounds.y + navigationBounds.height);
			if (width < 768) await page.keyboard.press('Escape');
			await page.screenshot({ path: testInfo.outputPath(`${platform}-${width}.png`) });
		}
		await page.evaluate(() => {
			(window as unknown as { __chromeTest: { fullscreen: boolean } }).__chromeTest.fullscreen = true;
			document.dispatchEvent(new Event('fullscreenchange'));
		});
		await expect.poll(async () => (await bar.boundingBox())?.height).toBe(35);
		if (platform === 'macos') await expect(bar).toHaveCSS('padding-left', '16px');
	});
}

test('titlebar theme toggle cycles and saves the appearance', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/tin-library');
	const system = page.getByRole('button', { name: 'System theme', exact: true });
	const light = page.getByRole('button', { name: 'Light theme', exact: true });
	const dark = page.getByRole('button', { name: 'Dark theme', exact: true });
	const root = page.locator('html');
	await expect(system).toBeVisible({ timeout: 15_000 });
	await page.getByRole('button', { name: 'Toggle sidebar' }).focus();
	await page.keyboard.press('Tab');
	await expect(system).toBeFocused();
	await expect(page.getByRole('tooltip')).toHaveText('System theme');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('tooltip')).toBeHidden();
	await system.press('Enter');
	await expect(root).toHaveAttribute('data-theme-mode', 'light');
	await expect(light).toBeFocused();
	await light.press('Space');
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await page.reload();
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await dark.click();
	await expect(root).toHaveAttribute('data-theme-mode', 'system');
	await expect(root).toHaveAttribute('data-theme', 'light');
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
	test(`titlebar theme outline honors ${reducedMotion} motion`, async ({ page }) => {
		await page.clock.install();
		await page.emulateMedia({ reducedMotion });
		await page.goto('/tin-library');
		const toggle = page.getByRole('button', { name: /^(System|Light|Dark) theme$/ });
		await expect(toggle).toHaveAccessibleName('System theme');
		await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));

		const path = toggle.locator('svg path').first();
		const initialPath = await path.getAttribute('d');
		const outline = (await path.elementHandle())!;
		await toggle.dispatchEvent('click');
		await expect(toggle).toHaveAccessibleName('Light theme');
		const firstPath = await path.getAttribute('d');
		await page.clock.runFor(64);
		const midPath = await path.getAttribute('d');
		const midTrace = await path.getAttribute('stroke-dasharray');
		await page.clock.runFor(250);
		const lightPath = await path.getAttribute('d');

		expect(await outline.evaluate(element => element.isConnected)).toBe(true);
		expect(lightPath).not.toBe(initialPath);
		expect(await path.getAttribute('stroke-dasharray')).toBeNull();
		if (reducedMotion === 'reduce') {
			expect(firstPath).toBe(lightPath);
			expect(midPath).toBe(lightPath);
			expect(midTrace).toBeNull();
			return;
		}

		expect(firstPath).toBe(initialPath);
		expect(midPath).not.toBe(initialPath);
		expect(midPath).not.toBe(lightPath);
		expect(midTrace).toMatch(/^[\d.]+ [\d.]+$/);
		await toggle.dispatchEvent('click');
		await expect(toggle).toHaveAccessibleName('Dark theme');
		await page.clock.runFor(64);
		const interruptedPath = await path.getAttribute('d');
		expect(interruptedPath).not.toBe(lightPath);
		await toggle.dispatchEvent('click');
		await expect(toggle).toHaveAccessibleName('System theme');
		expect(await path.getAttribute('d')).toBe(interruptedPath);
		await page.clock.runFor(300);
		expect(await path.getAttribute('d')).toBe(initialPath);
	});
}

for (const platform of ['macos', 'windows', 'linux']) {
	test(`${platform} places the GitHub link before any right-side window controls`, async ({ page }, testInfo) => {
		await configure(page, platform, true, platform === 'windows' ? 'dark' : 'light');
		await page.setViewportSize({ width: 390, height: 700 });
		await page.goto('/tin-library');
		await expect(page.locator('html')).toHaveAttribute('data-tauri-platform', platform);
		const bar = page.getByRole('banner', { name: 'Window title bar' });
		const theme = bar.getByRole('button', { name: platform === 'windows' ? 'Dark theme' : 'Light theme' });
		const github = bar.getByRole('link', { name: 'Star us on GitHub', exact: true });
		const divider = bar.locator('.caption-divider');
		const minimize = bar.getByRole('button', { name: 'Minimize window' });
		await expect(github).toBeVisible({ timeout: 4000 });
		await expect(github).toHaveAttribute('href', 'https://github.com/accntech/taxmate-ph');
		await expect(github).toHaveAttribute('target', '_blank');
		await expect(github.locator('svg')).toHaveAttribute('fill', 'none');
		await github.hover();
		const githubTooltip = page.getByRole('tooltip', { name: 'Star us on GitHub', exact: true });
		await expect(githubTooltip.locator('svg.solar-star-bold[aria-hidden="true"] path[fill="currentColor"]')).toBeVisible();
		await expect(githubTooltip).toBeInViewport({ ratio: 1 });
		expect((await theme.boundingBox())!.x).toBeLessThan((await github.boundingBox())!.x);
		if (platform === 'macos') {
			await expect(divider).toHaveCount(0);
			await expect(minimize).toHaveCount(0);
		} else {
			await expect(divider).toBeVisible();
			const linkBounds = (await github.boundingBox())!;
			const dividerBounds = (await divider.boundingBox())!;
			expect(linkBounds.x + linkBounds.width).toBeLessThan(dividerBounds.x);
			expect(dividerBounds.x + dividerBounds.width).toBeLessThanOrEqual((await minimize.boundingBox())!.x);
		}
		await page.screenshot({ path: testInfo.outputPath(`${platform}-titlebar-tooltip.png`), clip: { x: 0, y: 0, width: 390, height: 90 } });
		if (platform === 'linux') {
			await page.evaluate(() => {
				(window as unknown as { __chromeTest: { fullscreen: boolean } }).__chromeTest.fullscreen = true;
				document.dispatchEvent(new Event('fullscreenchange'));
			});
			await expect(divider).toHaveCount(0);
			await expect(github).toBeVisible();
			await page.evaluate(() => {
				(window as unknown as { __chromeTest: { fullscreen: boolean } }).__chromeTest.fullscreen = false;
				document.dispatchEvent(new Event('fullscreenchange'));
			});
			await expect(divider).toBeVisible();
			await bar.getByRole('button', { name: 'Maximize window' }).click();
			await expect(bar.getByRole('button', { name: 'Restore window' })).toBeVisible();
		}
	});
}

test('Windows SDK failure keeps a usable header with standard frame spacing', async ({ page }) => {
	await configure(page, 'windows', false);
	await page.goto('/');
	await expect(page.getByRole('banner', { name: 'Window title bar' })).toHaveCSS('height', '35px');
	await expect(page.locator('html')).not.toHaveAttribute('data-windows-titlebar');
	await expect(page.getByRole('button', { name: 'Close window', exact: true })).toHaveCount(0);
});

test('Windows caption buttons match the 35px navbar and control the window', async ({ page }, testInfo) => {
	await configure(page, 'windows', true, 'dark');
	await page.goto('/settings');
	const bar = page.getByRole('banner', { name: 'Window title bar' });
	const minimize = page.getByRole('button', { name: 'Minimize window', exact: true });
	const maximize = page.getByRole('button', { name: 'Maximize window', exact: true });
	const close = page.getByRole('button', { name: 'Close window', exact: true });
	await expect(close).toBeVisible();
	await expect(maximize).toHaveAttribute('id', 'window-maximize');
	await maximize.hover();
	const hoverBackground = await maximize.evaluate(button => getComputedStyle(button).backgroundColor);
	await page.mouse.move(100, 100);
	await maximize.evaluate(button => button.classList.add('is-hovered'));
	await expect(maximize).toHaveCSS('background-color', hoverBackground);
	await maximize.evaluate(button => button.classList.remove('is-hovered'));
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 700 });
		for (const button of [minimize, maximize, close]) {
			const bounds = (await button.boundingBox())!;
			expect(bounds.height).toBe(35);
			expect(bounds.width).toBe(46);
			expect(bounds.y).toBe(0);
		}
		expect((await close.boundingBox())!.x + 46).toBe(width);
		await page.screenshot({ path: testInfo.outputPath(`compact-windows-${width}.png`), animations: 'disabled' });
	}
	await minimize.click();
	await maximize.click();
	const restore = page.getByRole('button', { name: 'Restore window', exact: true });
	await expect(restore).toBeVisible();
	await restore.click();
	await expect(maximize).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(close).toBeFocused();
	await expect(close).toHaveCSS('outline-style', 'solid');
	await page.keyboard.press('Enter');
	const commands = await page.evaluate(() => (window as unknown as { __chromeTest: { calls: { command: string }[] } }).__chromeTest.calls.map(call => call.command));
	expect(commands.filter(command => ['plugin:window|minimize', 'plugin:window|toggle_maximize', 'plugin:window|close'].includes(command)))
		.toEqual(['plugin:window|minimize', 'plugin:window|toggle_maximize', 'plugin:window|toggle_maximize', 'plugin:window|close']);
	await expect(bar).toHaveCSS('height', '35px');
});

test('macOS positions traffic lights before reveal and after fullscreen', async ({ page }) => {
	await configure(page, 'macos');
	await page.goto('/');
	const calls = () => page.evaluate(() => (window as unknown as { __chromeTest: { calls: { command: string; args: Record<string, unknown> }[] } }).__chromeTest.calls);
	await expect.poll(async () => (await calls()).some(call => call.command === 'window_ready')).toBe(true);
	const startup = await calls();
	expect(startup.findIndex(call => call.command === 'window_chrome_sync')).toBeLessThan(startup.findIndex(call => call.command === 'window_ready'));
	for (const fullscreen of [true, false]) {
		await page.evaluate(fullscreen => {
			(window as unknown as { __chromeTest: { fullscreen: boolean } }).__chromeTest.fullscreen = fullscreen;
			document.dispatchEvent(new Event('fullscreenchange'));
		}, fullscreen);
		await expect.poll(async () => (await calls()).filter(call => call.command === 'window_chrome_sync').at(-1)?.args.fullscreen).toBe(fullscreen);
	}
});

for (const platform of ['macos', 'windows', 'linux']) {
	test(`${platform} scrolls below the navbar and restores scroll after navigation`, async ({ page }, testInfo) => {
		await configure(page, platform);
		await page.goto('/settings');
		const bar = page.getByRole('banner', { name: 'Window title bar' });
		await expect(bar).toBeVisible({ timeout: 30_000 });
		const root = page.locator('html');
		await expect(root).toHaveAttribute('data-tauri-platform', platform);
		const thumbOpacity = () => page.evaluate(() => {
			const context = document.createElement('canvas').getContext('2d')!;
			context.fillStyle = getComputedStyle(document.body, '::-webkit-scrollbar-thumb').backgroundColor;
			context.fillRect(0, 0, 1, 1);
			return context.getImageData(0, 0, 1, 1).data[3];
		});
		for (const theme of ['light', 'dark']) {
			await page.getByRole('radio', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true }).check();
			await expect(root).toHaveAttribute('data-theme', theme);
			for (const width of [1440, 390]) {
				await page.setViewportSize({ width, height: 700 });
				await page.evaluate(() => {
					(document.activeElement as HTMLElement)?.blur();
					document.body.scrollTo(0, 0);
				});
				await page.mouse.move(width / 2, 10);
				await expect.poll(thumbOpacity).toBe(0);
				expect(await page.evaluate(() => getComputedStyle(document.body, '::-webkit-scrollbar').width)).toBe('8px');
				await page.mouse.move(width - 40, 550);
				expect(await thumbOpacity()).toBe(0);
				const bounds = (await bar.boundingBox())!;
				expect(bounds.width).toBe(width);
				expect((await page.locator('body').boundingBox())!.y).toBe(bounds.y + bounds.height);
				await page.evaluate(() => {
					const { body } = document;
					delete body.dataset.testThumbFaded;
					const sample = () => {
						const opacity = parseFloat(body.style.getPropertyValue('--page-scrollbar-opacity'));
						if (opacity > 0 && opacity < 30) body.dataset.testThumbFaded = 'true';
						else if (opacity >= 30) requestAnimationFrame(sample);
					};
					body.addEventListener('scroll', () => requestAnimationFrame(sample), { once: true });
				});
				await page.mouse.wheel(0, 500);
				await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBeGreaterThan(0);
				await expect.poll(thumbOpacity).toBeGreaterThan(0);
				await page.screenshot({ path: testInfo.outputPath(`${platform}-scroll-${theme}-${width}.png`) });
				await expect(page.locator('body')).toHaveAttribute('data-test-thumb-faded', 'true');
				await expect.poll(thumbOpacity).toBe(0);
				expect(await page.evaluate(() => window.scrollY)).toBe(0);
				expect((await bar.boundingBox())!.y).toBe(0);
				if (width >= 768) expect((await page.locator('.sidebar').boundingBox())!.y).toBe(bounds.height);
				await page.evaluate(() => document.body.scrollTo(0, 0));
			}
		}
		await page.setViewportSize({ width: 1440, height: 700 });
		const home = page.getByRole('link', { name: 'TaxMate PH home', exact: true });
		await expect(home).toBeInViewport();
		await page.evaluate(() => document.body.scrollTo(0, 400));
		await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(400);
		await expect(home).toBeInViewport();
		const homeBounds = (await home.boundingBox())!;
		await page.mouse.click(homeBounds.x + homeBounds.width / 2, homeBounds.y + homeBounds.height / 2);
		await expect(page).toHaveURL('/');
		await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(0);
		await page.goBack();
		await expect(page).toHaveURL('/settings');
		await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(400);
		await page.getByRole('button', { name: 'Reset preferences', exact: true }).click();
		await expect(page.getByRole('dialog', { name: 'Reset preferences?' })).toBeVisible();
		const scrollTop = await page.evaluate(() => document.body.scrollTop);
		await page.mouse.move(1400, 550);
		await page.mouse.wheel(0, 500);
		expect(await page.evaluate(() => document.body.scrollTop)).toBe(scrollTop);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Reset preferences?' })).not.toBeVisible();
		await expect(page.locator('body')).toHaveCSS('overflow-y', 'auto');
		await page.mouse.move(720, 10);
		const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
		await skip.focus();
		await page.keyboard.press('Enter');
		await expect(page.locator('main')).toBeFocused();
		await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(0);
		await expect.poll(thumbOpacity).toBe(0);
		await page.keyboard.press('PageDown');
		await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBeGreaterThan(0);
		await expect.poll(thumbOpacity).toBeGreaterThan(0);
		await expect.poll(thumbOpacity).toBe(0);
	});
}

test('macOS native appearance follows the selected app theme', async ({ page }) => {
	await configure(page, 'macos');
	await page.goto('/');
	await expect(page.getByRole('banner', { name: 'Window title bar' })).toBeVisible();
	await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
	await expect.poll(() => page.evaluate(() => {
		const calls = (window as unknown as { __chromeTest: { calls: { command: string; args: { mode?: string } }[] } }).__chromeTest.calls;
		return calls.filter(call => call.command === 'window_appearance_sync').at(-1)?.args.mode;
	})).toBe('dark');
});

test('macOS applies a theme switch in one native update', async ({ page }) => {
	await configure(page, 'macos');
	await page.goto('/settings');
	const appearanceCalls = () => page.evaluate(() => {
		const calls = (window as unknown as { __chromeTest: { calls: { command: string; args: Record<string, unknown> }[] } }).__chromeTest.calls;
		return calls.filter(({ command }) => [
			'window_appearance_sync', 'window_background_sync', 'plugin:window|set_theme'
		].includes(command));
	});
	await expect.poll(() => page.evaluate(() => {
		const calls = (window as unknown as { __chromeTest: { calls: { command: string }[] } }).__chromeTest.calls;
		return calls.some(({ command }) => command === 'plugin:window|is_fullscreen');
	})).toBe(true);
	const startupCalls = await appearanceCalls();
	await page.getByRole('radio', { name: 'Dark', exact: true }).check();
	await expect.poll(appearanceCalls).toEqual([
		{ command: 'window_appearance_sync', args: { mode: 'dark', color: '#15171b' } }
	]);
	expect(startupCalls).toEqual([]);
});

test('the idle desktop scrollbar blends into the workspace across palettes', async ({ page }) => {
	await configure(page, 'macos');
	await page.setViewportSize({ width: 1200, height: 700 });
	await page.goto('/settings');
	await expect(page.getByRole('banner', { name: 'Window title bar' })).toBeVisible({ timeout: 30_000 });
	const root = page.locator('html');
	await expect(root).toHaveAttribute('data-tauri-platform', 'macos');
	test.skip(await page.evaluate(() => document.body.offsetWidth === document.body.clientWidth),
		'An overlay scrollbar has no gutter to compare');

	for (const mode of ['Light', 'Dark']) {
		await page.getByRole('radio', { name: mode, exact: true }).check();
		for (const palette of ['eBIRForms', 'Teal', 'Catppuccin']) {
			await page.getByRole('radio', { name: palette, exact: true }).check();
			await page.evaluate(() => {
				(document.activeElement as HTMLElement)?.blur();
				document.body.scrollTo(0, 0);
			});
			await expect.poll(() => page.locator('body').evaluate(body => [
				body.scrollTop,
				body.style.getPropertyValue('--page-scrollbar-opacity')
			])).toEqual([0, '']);
			const { edge, top } = await page.locator('main').evaluate(main => {
				const { right, top } = main.getBoundingClientRect();
				return { edge: right, top };
			});
			expect(edge).toBeLessThan(1200);
			const screenshot = await page.screenshot({
				clip: { x: edge - 1, y: top + 12, width: 4, height: 1 },
				scale: 'css'
			});
			const [workspace, gutter] = await page.evaluate(async png => {
				const image = new Image();
				image.src = `data:image/png;base64,${png}`;
				await image.decode();
				const canvas = document.createElement('canvas');
				canvas.width = 4;
				canvas.height = 1;
				const context = canvas.getContext('2d')!;
				context.drawImage(image, 0, 0);
				return [0, 3].map(x => [...context.getImageData(x, 0, 1, 1).data]);
			}, screenshot.toString('base64'));
			const maxChannelDifference = Math.max(...gutter.map((channel, i) => Math.abs(channel - workspace[i])));
			expect.soft(maxChannelDifference, `${palette} ${mode}`).toBeLessThanOrEqual(1);
		}
	}

	await page.goto(`/ebirforms/taxpayers/${taxpayerId}`);
	await expect(root).toHaveAttribute('data-tauri-platform', 'macos');
	const details = page.locator('main.taxpayer-details-surface');
	for (const mode of ['light', 'dark']) {
		await root.evaluate((html, mode) => { html.dataset.theme = mode; }, mode);
		const baseColor = await root.evaluate(html => getComputedStyle(html).backgroundColor);
		await expect(details).toHaveCSS('background-color', baseColor);
		expect(await page.locator('body').evaluate(body =>
			getComputedStyle(body, '::-webkit-scrollbar').backgroundColor
		)).toBe(baseColor);
	}
});

test('macOS scroll backing follows dark and light app backgrounds', async ({ page }) => {
	await configure(page, 'macos');
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('data-tauri-platform', 'macos');
	for (const theme of ['dark', 'light']) {
		await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
		await expect.poll(() => page.evaluate(() => {
			const calls = (window as unknown as { __chromeTest: { calls: { command: string; args: { color?: string } }[] } }).__chromeTest.calls;
			return calls.filter(call => call.command === 'window_appearance_sync').at(-1)?.args.color;
		})).toBe(theme === 'dark' ? '#15171b' : '#f1f8fc');
	}
});

test('browser preview uses the same single navigation row without caption insets', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Toggle sidebar', exact: true })).toBeVisible();
	await expect(page.getByRole('banner', { name: 'Window title bar' })).toBeVisible();
	await expect(page.locator('.sidebar')).toHaveCSS('top', '35px');
});

test('macOS scroll backing follows palette changes within light mode', async ({ page }) => {
	await configure(page, 'macos');
	await page.goto('/settings');
	await expect(page.locator('html')).toHaveAttribute('data-tauri-platform', 'macos');
	await page.getByRole('radio', { name: 'Catppuccin', exact: true }).check();
	await expect.poll(() => page.evaluate(() => {
		const calls = (window as unknown as { __chromeTest: { calls: { command: string; args: { mode?: string; color?: string } }[] } }).__chromeTest.calls;
		return calls.filter(call => call.command === 'window_appearance_sync').at(-1)?.args;
	})).toEqual({ mode: null, color: '#eff1f5' });
});


for (const platform of ['macos', 'windows', 'linux']) {
	for (const device of ['light', 'dark'] as const) {
		test(`${platform} System mode releases an explicit override on a ${device} device`, async ({ page }) => {
			await configure(page, platform, true, 'system', device);
			await page.goto('/settings');
			await expect(page.locator('html')).toHaveAttribute('data-tauri-platform', platform);
			const explicit = device === 'light' ? 'dark' : 'light';
			await page.getByRole('radio', { name: 'Teal', exact: true }).check();
			await page.getByRole('radio', { name: explicit === 'dark' ? 'Dark' : 'Light', exact: true }).check();
			await expect.poll(() => page.evaluate(() =>
				(window as unknown as { __chromeTest: { nativeTheme: string | null } }).__chromeTest.nativeTheme
			)).toBe(explicit);
			await page.getByRole('radio', { name: 'System', exact: true }).check();
			await expect(page.locator('html')).toHaveAttribute('data-theme', device);
			await expect.poll(() => page.evaluate(() =>
				(window as unknown as { __chromeTest: { nativeTheme: string | null } }).__chromeTest.nativeTheme
			)).toBeNull();
			await expect(page.locator('html')).toHaveAttribute('data-palette', 'teal');
			await page.evaluate(mode => {
				(window as unknown as { __setDeviceTheme: (mode: string) => void }).__setDeviceTheme(mode);
			}, explicit);
			await expect(page.locator('html')).toHaveAttribute('data-theme', explicit);
			await page.reload();
			await expect(page.getByRole('radio', { name: 'System', exact: true })).toBeChecked();
			await expect.poll(() => page.evaluate(() => {
				const calls = (window as unknown as { __chromeTest: { calls: { command: string; args: Record<string, unknown> }[] } }).__chromeTest.calls;
				return calls.find(call => call.command === 'window_ready')?.args.followSystem;
			})).toBe(true);
		});
	}
}

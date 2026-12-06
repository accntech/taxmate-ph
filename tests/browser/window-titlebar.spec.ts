import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace } from './fixtures';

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
			await expect.poll(async () => (await bar.boundingBox())?.height).toBe(35);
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

test('Windows scrolls below the navbar and restores scroll after navigation', async ({ page }, testInfo) => {
	await configure(page, 'windows');
	await page.goto('/settings');
	const bar = page.getByRole('banner', { name: 'Window title bar' });
	await expect(page.locator('html')).toHaveAttribute('data-windows-titlebar');
	for (const theme of ['light', 'dark']) {
		await page.getByRole('radio', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true }).check();
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: 700 });
			await page.evaluate(() => document.body.scrollTo(0, 0));
			await page.screenshot({ path: testInfo.outputPath(`windows-scroll-${theme}-${width}.png`), animations: 'disabled' });
			const bounds = (await bar.boundingBox())!;
			expect(bounds.width).toBe(width);
			expect((await page.locator('body').boundingBox())!.y).toBe(bounds.y + bounds.height);
			await page.mouse.move(width - 40, 550);
			await page.mouse.wheel(0, 500);
			await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBeGreaterThan(0);
			expect(await page.evaluate(() => window.scrollY)).toBe(0);
			expect((await bar.boundingBox())!.y).toBe(0);
			if (width >= 768) expect((await page.locator('.sidebar').boundingBox())!.y).toBe(bounds.height);
			await page.evaluate(() => document.body.scrollTo(0, 0));
		}
	}
	await page.setViewportSize({ width: 1440, height: 700 });
	await page.evaluate(() => document.body.scrollTo(0, 400));
	await page.getByRole('link', { name: 'TaxMate PH home', exact: true }).click();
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
	const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
	await skip.focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('main')).toBeFocused();
	await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(0);
	await page.keyboard.press('PageDown');
	await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBeGreaterThan(0);
});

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

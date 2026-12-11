import { expect, test } from '@playwright/test';

const repository = 'https://github.com/accntech/taxmate-ph';
const sponsorUrl = 'https://ko-fi.com/accountech';
const downloadPagePath = '/taxmate-ph/download/';
const stories = [
	{ id: 'ebirforms', label: 'eBIRForms' },
	{ id: 'vat-relief', label: 'VAT RELIEF' },
	{ id: 'alphalist', label: 'Alphalist' },
];

test('fill the opening viewport with the hero artwork on desktop and mobile', async ({ page }) => {
	for (const viewport of [{ width: 1724, height: 943 }, { width: 390, height: 900 }]) {
		await page.setViewportSize(viewport);
		await page.goto('./');
		const hero = page.locator('.hero');
		const artwork = hero.getByRole('img');
		await expect.poll(() => artwork.evaluate(element => getComputedStyle(element, '::before').backgroundImage))
			.toContain('hero-ebirforms-light');
		const heroBounds = await hero.boundingBox();
		const artworkBounds = await artwork.boundingBox();
		expect(heroBounds?.height).toBeGreaterThanOrEqual(viewport.height);
		expect(artworkBounds?.width).toBe(viewport.width);
		expect(artworkBounds!.y + artworkBounds!.height).toBeCloseTo(heroBounds!.y + heroBounds!.height);
	}
});

test('scroll the hero artwork more slowly than its heading', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	for (const viewport of [{ width: 1440, height: 900 }, { width: 320, height: 640 }]) {
		await page.setViewportSize(viewport);
		await page.goto('./');
		await page.evaluate(() => document.fonts.ready);
		const hero = page.getByRole('region', { name: /We want to file/ });
		const artwork = hero.getByRole('img');
		const heading = hero.getByRole('heading');
		const headingTop = (await heading.boundingBox())!.y;
		const artworkOffset = () => artwork.evaluate(element => {
			const [, y = '0'] = getComputedStyle(element, '::before').translate.split(' ');
			return Number.parseFloat(y);
		});

		await page.evaluate(() => window.scrollTo({ top: 240, behavior: 'instant' }));
		await expect.poll(artworkOffset).toBeGreaterThan(4);
		const firstOffset = await artworkOffset();
		expect(firstOffset).toBeLessThan(240);
		expect((await heading.boundingBox())!.y).toBeCloseTo(headingTop - 240);
		await page.evaluate(() => window.scrollTo({ top: 480, behavior: 'instant' }));
		await expect.poll(artworkOffset).toBeGreaterThan(firstOffset);
		await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
		await expect.poll(artworkOffset).toBeCloseTo(0);
	}
});

test('keep the hero artwork still when reduced motion is enabled', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('./');
	const artwork = page.getByRole('img', { name: /Illustration of a filer at a desk/ });
	await page.evaluate(() => window.scrollTo(0, 240));
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);
	await expect(artwork).toBeInViewport();
	await expect.poll(() => artwork.evaluate(element => getComputedStyle(element, '::before').translate))
		.toBe('none');
});

test('jump to every filing story and open its source notes', async ({ page }) => {
	const response = await page.goto('./');
	expect(response?.status()).toBe(200);
	await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Source Serif 4/);

	await page.getByRole('link', { name: 'Read the filing stories' }).click();
	await expect(page).toHaveURL(/#filing-stories$/);
	const directory = page.getByRole('navigation', { name: 'Filing stories by tool' });
	for (const { id, label } of stories) {
		await directory.getByRole('link', { name: label, exact: true }).click();
		await expect(page).toHaveURL(new RegExp(`#${id}$`));
		const story = page.locator(`article#${id}`);
		await expect(story).toBeInViewport();
		await story.getByText('Account and sources', { exact: true }).click();
		await expect(story.getByRole('link', { name: /The filer’s account/ })).toHaveAttribute(
			'href', /^https:\/\/www\.reddit\.com\/r\/taxPH\/comments\//,
		);
		await expect(story.getByRole('link', { name: /BIR/ })).toHaveAttribute(
			'href', /^https:\/\/bir-cdn\.bir\.gov\.ph\//,
		);
	}
	await directory.getByRole('link', { name: /^Device access/ }).click();
	await expect(page).toHaveURL(/#device-access$/);
	const deviceAccess = page.getByRole('article', { name: 'What if I don’t use Windows?' });
	await expect(deviceAccess.getByText(/still include Visual FoxPro/)).toBeVisible();
	await deviceAccess.getByText('Account and sources', { exact: true }).click();
	await expect(deviceAccess.getByRole('link', { name: 'BIR eBIRForms installation guide' })).toHaveAttribute(
		'href', /^https:\/\/bir-cdn\.bir\.gov\.ph\//,
	);
});

test('read the note to the BIR and its suggestions for easier filing', async ({ page }) => {
	await page.goto('./');
	await page.getByRole('link', { name: 'Read our note', exact: true }).click();
	await expect(page).toHaveURL(/#note-to-bir$/);
	const note = page.getByRole('region', { name: 'To the Bureau of Internal Revenue' });
	await expect(note.getByText('Let us use the device we already have.')).toBeVisible();
	await expect(note.getByText('Confirm receipt of our eBIRForms returns.')).toBeVisible();
	await expect(note.getByText('Show receipt and validation for each DAT file.')).toBeVisible();
	await expect(note.getByText('Tell us what to fix when a file fails.')).toBeVisible();
});

test('scrolls smoothly on hash navigation and respects reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.goto('./');
	await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');

	await page.getByRole('link', { name: 'Read our note', exact: true }).click();
	await expect(page).toHaveURL(/#note-to-bir$/);
	const note = page.locator('#note-to-bir');
	await expect.poll(async () => Math.round((await note.boundingBox())!.y)).toBeGreaterThanOrEqual(20);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

	await page.locator('.site-footer .brand').click();
	await expect(page).toHaveURL(/#top$/);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
});

test('use the landing page and the release link at 320 CSS pixels', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await page.goto('./');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/#main$/);

	const index = page.getByRole('navigation', { name: 'Filing stories by tool' });
	await expect.poll(async () => (await index.boundingBox())?.height ?? Infinity).toBeLessThanOrEqual(110);
	await index.getByRole('link', { name: 'Device access', exact: true }).click();
	const deviceAccess = page.getByRole('article', { name: 'What if I don’t use Windows?' });
	await deviceAccess.getByText('Account and sources', { exact: true }).click();
	const source = deviceAccess.getByRole('link', { name: 'BIR eBIRForms installation guide' });
	await expect.poll(async () => (await source.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

	await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'TaxMate' }).click();
	await expect(page).toHaveURL(/#taxmate$/);
	const product = page.getByRole('region', { name: 'TaxMate PH' });
	await expect(product.getByText('Windows, macOS, Linux, and Android')).toHaveCount(0);
	const boundaryNotice = product.getByRole('note', { name: 'Filing boundary' });
	await expect(boundaryNotice).toBeVisible();
	await expect(boundaryNotice.getByText('BIR controls its confirmation emails and eSubmission validation results.')).toBeVisible();
	const download = page.getByRole('main').getByRole('link', { name: 'Download TaxMate' });
	await expect(download).toBeVisible();
	await expect(download).toHaveAttribute('href', downloadPagePath);
	await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('shows the standalone TaxMate screenshot without JavaScript', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('./#taxmate');
	const product = page.getByRole('region', { name: 'TaxMate PH' });
	const screenshot = product.getByRole('img', { name: 'TaxMate workspace in eBIRForms Light' });
	await expect(screenshot).toBeVisible();
	await expect(screenshot).toHaveCSS('border-top-width', '1px');
	await expect(product.getByRole('img')).toHaveCount(1);
	await expect(product.getByRole('link', { name: 'Open full-size screenshot' })).toHaveCount(0);
	await expect(product.getByRole('radio')).toHaveCount(0);
	await expect(product.getByRole('combobox')).toHaveCount(0);
	await expect(page.locator('#ebirforms .story-art img:visible')).toHaveAttribute('src', /story-receipt-ebirforms-light/);
	await expect(page.locator('#vat-relief .story-art img:visible')).toHaveAttribute('src', /story-vat-ebirforms-light/);
	await expect(page.locator('#alphalist .story-art img:visible')).toHaveAttribute('src', /story-alphalist-ebirforms-light/);
	await expect(page.locator('#device-access .story-art > img:visible')).toHaveAttribute('src', /story-devices-ebirforms-light/);
	await expect(page.locator('#device-access .legacy-badge img:visible')).toHaveAttribute('src', /foxpro-badge-ebirforms-light/);
});

test('show icon-only GitHub, bug report, and sponsor links with custom tooltips in the header and none in the footer', async ({ page }) => {
	for (const path of ['./', './download/', './sponsor/']) {
		await page.goto(path);
		const footer = page.locator('.site-footer');
		await expect(footer.getByRole('navigation', { name: 'Project links' })).toHaveCount(0);
		await expect(footer.getByRole('link', { name: /GitHub|Report an issue|Sponsor/ })).toHaveCount(0);

		const header = page.locator('.site-header');
		const projectLinks = header.getByRole('navigation', { name: 'Project links' });
		const actions = [
			{ label: 'GitHub', href: repository },
			{ label: 'Report an issue', href: `${repository}/issues` },
			{ label: 'Sponsor', href: '/taxmate-ph/sponsor/' },
		];

		for (const { label, href } of actions) {
			const link = projectLinks.getByRole('link', { name: label, exact: true });
			const tooltip = header.getByRole('tooltip', { name: label, exact: true });
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute('href', href);
			await expect(link.locator('svg[aria-hidden="true"]')).toBeVisible();
			expect((await link.textContent())?.trim()).toBe('');
			await expect(tooltip).toBeHidden();

			await link.hover();
			await expect(tooltip).toBeVisible();
			await expect(tooltip).toBeInViewport({ ratio: 1 });
		}
	}
});

test('credits accountech with a link in the footer on the landing and download pages', async ({ page }) => {
	for (const path of ['./', './download/']) {
		await page.goto(path);
		const footer = page.locator('.site-footer');
		const credit = footer.locator('.footer-credit');
		await expect(credit).toContainText('Brought to you with');
		await expect(credit.getByRole('img', { name: 'love', exact: true })).toBeVisible();
		const accountechLink = credit.getByRole('link', { name: 'accountech.', exact: true });
		await expect(accountechLink).toBeVisible();
		await expect(accountechLink).toHaveAttribute('href', 'https://accountech.dev/');
		await expect(accountechLink.locator('.footer-accountech-accent')).toHaveText('tech.');
	}
});

test.describe('site appearance', () => {
	test.use({ javaScriptEnabled: true });

	test('keeps the header navigation on one row without overlap across viewports', async ({ page }) => {
		await page.goto('./');
		await page.evaluate(() => document.fonts.ready);
		const nav = page.getByRole('navigation', { name: 'Main navigation' });
		const brand = page.locator('.site-header .brand');
		const actions = page.locator('.site-header .header-actions');

		for (const width of [1280, 1080, 1020, 960, 861, 860, 780, 721, 390, 320]) {
			await page.setViewportSize({ width, height: 800 });
			const navLinks = await nav.getByRole('link').all();
			const linkBoxes = await Promise.all(navLinks.map(async (link) => (await link.boundingBox())!));
			const rows = new Set(linkBoxes.map((box) => Math.round(box.y)));
			expect(rows.size, `nav wrapped at ${width}px`).toBe(1);

			const brandBox = (await brand.boundingBox())!;
			const navBox = (await nav.boundingBox())!;
			const actionsBox = (await actions.boundingBox())!;
			expect(brandBox.x + brandBox.width, `brand overlaps actions at ${width}px`).toBeLessThanOrEqual(actionsBox.x);
			if (width > 860) {
				expect(brandBox.x + brandBox.width, `brand overlaps nav at ${width}px`).toBeLessThanOrEqual(navBox.x);
				expect(navBox.x + navBox.width, `nav overlaps actions at ${width}px`).toBeLessThanOrEqual(actionsBox.x);
			}
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		}
	});

	test('warms one-click appearance options before the picker opens', async ({ page }) => {
		const requests = new Set<string>();
		page.on('request', request => requests.add(decodeURIComponent(request.url())));
		await page.setViewportSize({ width: 390, height: 900 });
		await page.emulateMedia({ colorScheme: 'light' });
		await page.goto('./');

		const requested = (filename: string) => [...requests].some(url => url.includes(filename));
		const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
		const palettes = page.getByRole('group', { name: 'Palette', exact: true });
		await expect(palettes).toBeHidden();

		for (const filename of [
			'hero-teal-light.webp', 'taxmate-teal.webp',
			'hero-catppuccin-light.webp', 'taxmate-catppuccin-light.webp',
			'hero-ebirforms-dark.webp', 'taxmate-ebirforms-dark.webp', 'hero-grain.png',
		]) {
			await expect.poll(() => requested(filename), { timeout: 2000, message: filename }).toBe(true);
		}
		await expect(page.locator('html')).toHaveAttribute('data-site-palette', 'ebirforms');
		await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'light');
		expect(requested('hero-teal-dark.webp')).toBe(false);
		expect(requested('hero-catppuccin-dark.webp')).toBe(false);

		await trigger.focus();
		await page.keyboard.press('Enter');
		await palettes.getByRole('radio', { name: 'Teal', exact: true }).check();
		await expect(page.getByRole('img', { name: 'TaxMate workspace in Teal Light' })).toBeVisible();
	});

	test('keeps the current appearance visible until both replacement images are ready', async ({ page }) => {
		const heroRelease = Promise.withResolvers<void>();
		const previewRelease = Promise.withResolvers<void>();
		const heroRequested = Promise.withResolvers<void>();
		const previewRequested = Promise.withResolvers<void>();
		await page.route(url => url.href.includes('hero-teal-dark.webp'), async route => {
			heroRequested.resolve();
			await heroRelease.promise;
			await route.continue();
		});
		await page.route(url => url.href.includes('taxmate-teal-dark.webp'), async route => {
			previewRequested.resolve();
			await previewRelease.promise;
			await route.continue();
		});

		await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
		await page.goto('./');
		await page.getByRole('button', { name: 'Appearance', exact: true }).click();
		const root = page.locator('html');
		const hero = page.getByRole('img', { name: /Illustration of a filer at a desk/ });
		const currentPreview = page.getByRole('img', { name: 'TaxMate workspace in eBIRForms Dark' });
		const nextPreview = page.getByRole('img', { name: 'TaxMate workspace in Teal Dark' });

		try {
			await page.getByRole('radio', { name: 'Teal', exact: true }).check();
			await heroRequested.promise;
			await expect(root).toHaveAttribute('data-site-palette', 'ebirforms', { timeout: 1000 });
			await expect(currentPreview).toBeVisible();
			const heroResponse = page.waitForResponse(response => response.url().includes('hero-teal-dark.webp'));
			heroRelease.resolve();
			await previewRequested.promise;
			await (await heroResponse).finished();
			await expect(root).toHaveAttribute('data-site-palette', 'ebirforms');
			await expect.poll(() => hero.evaluate(element => getComputedStyle(element, '::before').backgroundImage))
				.toContain('hero-ebirforms-dark');

			previewRelease.resolve();
			await expect(root).toHaveAttribute('data-site-palette', 'teal');
			await expect(nextPreview).toBeVisible();
			expect(await nextPreview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
		} finally {
			heroRelease.resolve();
			previewRelease.resolve();
		}
	});

	test('follows system appearance and remembers a different selected appearance and hero', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.goto('./');
		const root = page.locator('html');
		await expect(root).toHaveAttribute('data-site-theme', 'dark');
		const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
		await trigger.focus();
		await page.keyboard.press('Enter');
		const modes = page.getByRole('group', { name: 'Mode', exact: true });
		const system = modes.getByRole('radio', { name: 'System', exact: true });
		const light = modes.getByRole('radio', { name: 'Light', exact: true });
		await expect(system).toBeChecked();
		const hero = page.getByRole('img', { name: /Illustration of a filer at a desk/ });
		const heroArtwork = () => hero.evaluate(element => getComputedStyle(element, '::before').backgroundImage);
		await expect.poll(heroArtwork).toContain('hero-ebirforms-dark');
		await expect.poll(heroArtwork).toMatch(/hero-grain/);

		await page.keyboard.press('Tab');
		await expect(page.getByRole('radio', { name: 'eBIRForms', exact: true })).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(system).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(light).toBeChecked();
		await expect(root).toHaveAttribute('data-site-theme', 'light');
		await expect.poll(heroArtwork).toContain('hero-ebirforms-light');
		await expect.poll(heroArtwork).not.toMatch(/hero-grain/);
		await page.reload();
		await expect(root).toHaveAttribute('data-site-theme', 'light');
		await trigger.click();
		await expect(light).toBeChecked();
		await system.check();
		await expect(root).toHaveAttribute('data-site-theme', 'dark');
		await expect.poll(heroArtwork).toContain('hero-ebirforms-dark');
		await expect(page.getByRole('img', { name: 'TaxMate workspace in eBIRForms Dark' })).toBeVisible();
		await page.emulateMedia({ colorScheme: 'light' });
		await expect(root).toHaveAttribute('data-site-theme', 'light');
		await expect.poll(heroArtwork).toContain('hero-ebirforms-light');
		await expect(page.getByRole('img', { name: 'TaxMate workspace in eBIRForms Light' })).toBeVisible();
	});

	test('applies and remembers all six site appearances in the page and preview at 320px', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await page.goto('./');
		await page.evaluate(() => document.fonts.ready);
		const root = page.locator('html');
		const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
		const mainNavigation = page.getByRole('navigation', { name: 'Main navigation' });
		const navLinks = await mainNavigation.getByRole('link').all();
		const navRows = await Promise.all(navLinks.map(async (link) => (await link.boundingBox())!.y));
		expect(new Set(navRows).size).toBe(1);
		const brandBounds = (await page.locator('.site-header .brand').boundingBox())!;
		const actionsBounds = (await page.locator('.site-header .header-actions').boundingBox())!;
		expect(brandBounds.x + brandBounds.width).toBeLessThanOrEqual(actionsBounds.x);
		expect(brandBounds.x + brandBounds.width).toBeLessThanOrEqual((await trigger.boundingBox())!.x);
		const hero = page.getByRole('img', { name: /Illustration of a filer at a desk/ });
		const heroArtwork = () => hero.evaluate(element => getComputedStyle(element, '::before').backgroundImage);
		const product = page.getByRole('region', { name: 'TaxMate PH' });
		await trigger.click();
		const palettes = page.getByRole('group', { name: 'Palette', exact: true });
		const modes = page.getByRole('group', { name: 'Mode', exact: true });
		const defaultPalette = palettes.getByRole('radio', { name: 'eBIRForms', exact: true });
		await defaultPalette.focus();
		await page.keyboard.press('ArrowRight');
		await expect(palettes.getByRole('radio', { name: 'Teal', exact: true })).toBeChecked();
		await expect(root).toHaveAttribute('data-site-palette', 'teal');
		for (const choice of await page.getByRole('radio').all()) {
			await expect.poll(() => choice.evaluate(input => input.closest('label')?.getBoundingClientRect().height ?? 0)).toBeGreaterThanOrEqual(44);
		}
		const backgrounds = new Set<string>();
		const noteSurfaces = new Set<string>();
		const heroSurfaces = new Set<string>();
		const screenshots = {
			ebirforms: { light: 'taxmate-ebirforms', dark: 'taxmate-ebirforms-dark' },
			teal: { light: 'taxmate-teal', dark: 'taxmate-teal-dark' },
			catppuccin: { light: 'taxmate-catppuccin-light', dark: 'taxmate-catppuccin' },
		};
		for (const [name, id] of [['eBIRForms', 'ebirforms'], ['Teal', 'teal'], ['Catppuccin', 'catppuccin']] as const) {
			await palettes.getByRole('radio', { name, exact: true }).check();
			await expect(root).toHaveAttribute('data-site-palette', id);
			for (const mode of ['light', 'dark'] as const) {
				const modeLabel = mode === 'light' ? 'Light' : 'Dark';
				await modes.getByRole('radio', { name: modeLabel, exact: true }).check();
				await expect(root).toHaveCSS('color-scheme', mode);
				await expect.poll(heroArtwork).toContain(`hero-${id}-${mode}`);
				for (const [story, asset] of [['ebirforms', 'receipt'], ['vat-relief', 'vat'], ['alphalist', 'alphalist'], ['device-access', 'devices']]) {
					const image = page.locator(`#${story} .story-art > img:visible`);
					await expect(image).toHaveCount(1);
					await expect(image).toHaveAttribute('src', new RegExp(`story-${asset}-${id}-${mode}`));
					expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
				}
				const foxBadge = page.locator('#device-access .legacy-badge img:visible');
				await expect(foxBadge).toHaveCount(1);
				await expect(foxBadge).toHaveAttribute('src', new RegExp(`foxpro-badge-${id}-${mode}`));
				expect(await foxBadge.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
				backgrounds.add(await root.evaluate(element => getComputedStyle(element).backgroundColor));
				noteSurfaces.add(await page.locator('#note-to-bir').evaluate(element => getComputedStyle(element).backgroundColor));
				heroSurfaces.add(await page.locator('.hero').evaluate(element => getComputedStyle(element).backgroundColor));
				const screenshot = product.getByRole('img', { name: 'TaxMate workspace in ' + name + ' ' + modeLabel });
				await expect(screenshot).toBeVisible();
				await expect(screenshot).toHaveAttribute('src', new RegExp(screenshots[id][mode] + '\\.'));
				await expect(product.getByRole('img')).toHaveCount(1);
			}
		}
		expect(backgrounds.size).toBe(6);
		expect(noteSurfaces.size).toBe(6);
		expect(heroSurfaces.size).toBe(6);
		await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#11111b');
		await page.keyboard.press('Escape');
		await expect(palettes).toBeHidden();
		await expect(trigger).toBeFocused();
		await page.reload();
		await expect(root).toHaveAttribute('data-site-palette', 'catppuccin');
		await expect(root).toHaveAttribute('data-site-theme', 'dark');
		await expect.poll(heroArtwork).toContain('hero-catppuccin-dark');
		await expect(page.getByRole('img', { name: 'TaxMate workspace in Catppuccin Dark' })).toBeVisible();
		await expect.poll(() => root.evaluate(element => element.scrollWidth)).toBe(320);
		await trigger.click();
		await expect(palettes.getByRole('radio', { name: 'Catppuccin', exact: true })).toBeChecked();
		await expect(modes.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
	});

	test('slides the appearance popover and active toggle indicator while respecting reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await page.goto('./');

		const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
		const panel = page.locator('#site-appearance');
		const paletteGroup = page.getByRole('group', { name: 'Palette', exact: true });
		const paletteChoices = paletteGroup.locator('.appearance-choices');
		const modeGroup = page.getByRole('group', { name: 'Mode', exact: true });
		const modeChoices = modeGroup.locator('.appearance-choices');

		const readIndicatorX = (choices: typeof paletteChoices) =>
			choices.evaluate((element) => {
				const transform = getComputedStyle(element, '::before').transform;
				return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
			});

		const readOptionOffset = (choices: typeof paletteChoices, index: number) =>
			choices.evaluate((element, idx) => {
				const labels = element.querySelectorAll<HTMLLabelElement>('.appearance-choice');
				return labels[idx].getBoundingClientRect().left - labels[0].getBoundingClientRect().left;
			}, index);

		await trigger.click();
		await expect(panel).toBeVisible();
		const openProps = await panel.evaluate((element) =>
			element
				.getAnimations()
				.filter((animation): animation is CSSTransition => 'transitionProperty' in animation)
				.map((animation) => animation.transitionProperty),
		);
		expect(openProps).toEqual(expect.arrayContaining(['opacity', 'transform']));

		await expect.poll(() => readIndicatorX(paletteChoices)).toBeCloseTo(0, 1);

		await paletteGroup.getByRole('radio', { name: 'Catppuccin', exact: true }).check();
		const paletteSlideProps = await paletteChoices.evaluate((element) =>
			element
				.getAnimations({ subtree: true })
				.filter(
					(animation): animation is CSSTransition =>
						'transitionProperty' in animation &&
						animation.effect instanceof KeyframeEffect &&
						animation.effect.pseudoElement === '::before',
				)
				.map((animation) => animation.transitionProperty),
		);
		expect(paletteSlideProps).toContain('transform');
		const catppuccinOffset = await readOptionOffset(paletteChoices, 2);
		await expect.poll(() => readIndicatorX(paletteChoices)).toBeCloseTo(catppuccinOffset, 0);

		await modeGroup.getByRole('radio', { name: 'Light', exact: true }).check();
		const lightOffset = await readOptionOffset(modeChoices, 1);
		await expect.poll(() => readIndicatorX(modeChoices)).toBeCloseTo(lightOffset, 0);

		await page.keyboard.press('Escape');
		const closeProps = await panel.evaluate((element) =>
			element
				.getAnimations()
				.filter((animation): animation is CSSTransition => 'transitionProperty' in animation)
				.map((animation) => animation.transitionProperty),
		);
		expect(closeProps).toEqual(expect.arrayContaining(['opacity', 'transform']));
		await expect(panel).toBeHidden();

		await page.emulateMedia({ reducedMotion: 'reduce' });
		await trigger.click();
		await expect(panel).toBeVisible();
		expect(await panel.evaluate((element) => element.getAnimations().length)).toBe(0);
		await paletteGroup.getByRole('radio', { name: 'Teal', exact: true }).check();
		const tealOffset = await readOptionOffset(paletteChoices, 1);
		expect(await readIndicatorX(paletteChoices)).toBeCloseTo(tealOffset, 0);
		expect(
			await paletteChoices.evaluate((element) => element.getAnimations({ subtree: true }).length),
		).toBe(0);
	});
});

test.describe('illustration motion', () => {
	test.use({ javaScriptEnabled: true });

	test('plays the receipt illustration in view and respects reduced motion', async ({ page }) => {
		const art = page.locator('#ebirforms .story-art img:visible');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await page.goto('./#ebirforms');
		await art.scrollIntoViewIfNeeded();
		await expect(art).toHaveCSS('animation-name', 'receipt-drift');

		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.reload();
		await expect(art).toBeVisible();
		await expect(art).toHaveCSS('animation-name', 'none');
	});
});

test('keeps the Visual FoxPro badge and header tooltips within their own boxes', async ({ page }) => {
	for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
		await page.setViewportSize(viewport);
		await page.goto('./');
		await page.evaluate(() => document.fonts.ready);

		const badge = page.locator('.legacy-badge');
		await expect(badge).toBeVisible();
		const badgeOverflow = await badge.evaluate((el) => el.scrollWidth - el.clientWidth);
		expect(badgeOverflow).toBeLessThanOrEqual(0);

		const tooltips = page.locator('.header-tooltip');
		const count = await tooltips.count();
		for (let i = 0; i < count; i++) {
			const overflow = await tooltips.nth(i).evaluate((el) => el.scrollWidth - el.clientWidth);
			expect(overflow).toBeLessThanOrEqual(0);
		}
	}
});

import { expect, test, type Locator } from '@playwright/test';

const profile = {
	id: '0012345630008',
	tin1: '001', tin2: '234', tin3: '563', branchCode: '0008', rdoCode: '040',
	taxpayerName: 'Reyes, Alex', taxpayerClassification: 'I', category: 'P',
	address: '123 Example Street', address2: 'Example City', zipCode: '0123',
	email: 'alex.reyes@example.test', civilStatus: 'Married',
	spouse: { taxpayerName: 'Reyes, Jamie', email: 'jamie.reyes@example.test' }
};

const workspaces = [
	{ slug: 'ebirforms', name: 'Tax Returns', directory: '/ebirforms/taxpayers', records: 'forms', action: 'Tax returns' },
	{ slug: 'vat-relief', name: 'VAT Relief', directory: '/vat-relief', records: 'listings', action: 'VAT listings' },
	{ slug: 'alphalist', name: 'Alphalist', directory: '/alphalist', records: 'filings', action: 'Alphalist filings' }
];

async function sampleDisclosureHeight(disclosure: Locator, activate: () => Promise<void>) {
	const sampler = await disclosure.evaluateHandle(element => {
		const heights = [element.getBoundingClientRect().height];
		const observer = new ResizeObserver(() => heights.push(element.getBoundingClientRect().height));
		observer.observe(element);
		return { heights, observer };
	});
	try {
		await activate();
		const finalHeight = await disclosure.evaluate(async element => {
			await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
			await Promise.allSettled(element.getAnimations({ subtree: true }).map(animation => animation.finished));
			return element.getBoundingClientRect().height;
		});
		return [...await sampler.evaluate(({ heights }) => heights), finalHeight];
	} finally {
		await sampler.evaluate(({ observer }) => observer.disconnect());
		await sampler.dispose();
	}
}

function hasIntermediateHeight(heights: number[]) {
	const firstHeight = heights[0];
	const lastHeight = heights[heights.length - 1];
	const lower = Math.min(firstHeight, lastHeight);
	const upper = Math.max(firstHeight, lastHeight);
	return heights.some(height => height > lower + 0.5 && height < upper - 0.5);
}

test('eBIRForms file disclosure animates both directions and respects reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
	}, profile);
	await page.goto(`/ebirforms/taxpayers/${profile.id}`);
	const main = page.getByRole('main');
	const toggle = main.locator('summary').filter({ hasText: 'eBIRForms files' });
	const disclosure = toggle.locator('..');
	const filename = main.getByText('Return filename preview', { exact: true });
	const chevron = toggle.locator('.files-chevron');
	await expect(toggle).toBeVisible({ timeout: 15_000 });
	await expect(chevron.locator('svg[aria-hidden="true"]')).toBeVisible();
	await expect(toggle).toHaveCSS('list-style-type', 'none');
	await expect(filename).toBeHidden();

	await main.getByRole('link', { name: 'Tax returns', exact: true }).focus();
	await page.keyboard.press('Tab');
	await expect(toggle).toBeFocused();
	const focusIndicator = await toggle.evaluate(element => {
		const ring = getComputedStyle(element, '::after');
		return { radius: parseFloat(ring.borderTopLeftRadius), inset: parseFloat(ring.top), width: parseFloat(ring.borderTopWidth) };
	});
	expect(focusIndicator.radius).toBeGreaterThan(0);
	expect(focusIndicator.inset).toBeGreaterThan(0);
	expect(focusIndicator.width).toBeGreaterThan(0);

	const chevronTransform = () => chevron.evaluate(element => getComputedStyle(element).transform);
	const closedTransform = await chevronTransform();
	expect(hasIntermediateHeight(await sampleDisclosureHeight(disclosure, () => toggle.press('Enter')))).toBe(true);
	await expect(filename).toBeVisible();
	expect(await chevronTransform()).not.toBe(closedTransform);
	expect(hasIntermediateHeight(await sampleDisclosureHeight(disclosure, () => toggle.press('Space')))).toBe(true);
	await expect(filename).toBeHidden();
	expect(await chevronTransform()).toBe(closedTransform);

	await page.emulateMedia({ reducedMotion: 'reduce' });
	expect(hasIntermediateHeight(await sampleDisclosureHeight(disclosure, () => toggle.press('Enter')))).toBe(false);
	await expect(filename).toBeVisible();
	expect(hasIntermediateHeight(await sampleDisclosureHeight(disclosure, () => toggle.press('Space')))).toBe(false);
	await expect(filename).toBeHidden();
});

for (const workspace of workspaces) {
	test(`${workspace.name} opens the shared read-only taxpayer details from the TIN breadcrumb`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.emulateMedia({ colorScheme: 'light' });
		await page.addInitScript(profile => {
			localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
		}, profile);

		const details = `/${workspace.slug}/taxpayers/${profile.id}`;
		const records = `${details}/${workspace.records}`;
		await page.goto(records);
		const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
		const taxpayerLink = breadcrumb.getByRole('link', { name: /^001-234-563-0{3,4}8$/ });
		await expect(taxpayerLink).toHaveAttribute('href', details, { timeout: 15_000 });
		await taxpayerLink.press('Enter');
		await expect(page).toHaveURL(details);
		const main = page.getByRole('main');
		await expect(main.getByRole('heading', { name: profile.taxpayerName, exact: true })).toBeVisible();
		await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('Taxpayer details');
		await expect(breadcrumb.getByRole('link', { name: workspace.name, exact: true })).toHaveAttribute('href', workspace.directory);
		for (const [label, value] of [['TIN', '001-234-563'], ['Branch', '00008'], ['RDO', '040']]) {
			const term = main.getByRole('term').filter({ hasText: new RegExp(`^${label}$`) });
			await expect(term).toBeVisible();
			await expect(term.locator('xpath=following-sibling::dd')).toHaveText(value);
		}
		const registration = main.getByRole('region', { name: 'Registration' });
		await expect(registration).toContainText('123 Example Street, Example City 0123');
		await expect(registration).toContainText(profile.email);
		const spouse = main.getByRole('region', { name: 'Spouse details' });
		await expect(spouse).toContainText(profile.spouse.email);
		const addressLabel = await registration.getByText('Registered address', { exact: true }).boundingBox();
		const civilStatusLabel = await main.getByText('Civil status', { exact: true }).boundingBox();
		const registrationHeading = await registration.getByRole('heading').boundingBox();
		expect(addressLabel!.x).toBeCloseTo(civilStatusLabel!.x, 0);
		expect(addressLabel!.x).toBeGreaterThan(registrationHeading!.x);
		await expect(main.getByRole('link', { name: 'Edit profile', exact: true })).toHaveAttribute('href', details + '/edit');
		await expect(main.getByText('Ready for forms', { exact: true })).toHaveCount(0);
		const files = main.getByText('eBIRForms files', { exact: true });
		const returnPreview = main.getByText('Return filename preview', { exact: true });
		if (workspace.slug === 'ebirforms') {
			await expect(files).toBeVisible();
			const spouseBox = await spouse.boundingBox();
			expect((await files.boundingBox())!.y).toBeGreaterThan(spouseBox!.y + spouseBox!.height);
			await expect(returnPreview).toBeHidden();
			await main.locator('summary').filter({ hasText: 'eBIRForms files' }).press('Enter');
			await expect(returnPreview).toBeVisible();
			await main.locator('summary').filter({ hasText: 'eBIRForms files' }).press('Enter');
		} else {
			await expect(files).toHaveCount(0);
		}

		const action = main.getByRole('link', { name: workspace.action, exact: true });
		await expect(action).toHaveAttribute('href', records);
		await page.screenshot({ path: testInfo.outputPath(`${workspace.slug}-details-desktop.png`), animations: 'disabled' });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		await main.getByRole('heading', { name: profile.taxpayerName, exact: true }).scrollIntoViewIfNeeded();
		await expect(action).toBeInViewport();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await page.screenshot({ path: testInfo.outputPath(`${workspace.slug}-details-narrow.png`), animations: 'disabled' });
		await action.press('Enter');
		await expect(page).toHaveURL(records);
	});
}

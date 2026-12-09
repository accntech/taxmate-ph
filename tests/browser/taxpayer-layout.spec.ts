import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test.describe('two-column profile fields on a phone', () => {
	test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 900 } });

	test('Alphalist contact controls leave a gap and fit inside the form', async ({ page }) => {
		await page.goto('/alphalist');
		await page.getByRole('link', { name: 'New taxpayer', exact: true }).click();
		const contact = page.getByRole('group', { name: 'Contact', exact: true });
		const email = contact.getByRole('textbox', { name: 'Email', exact: true });
		const number = contact.getByRole('textbox', { name: 'Contact number', exact: true });
		await expect(email).toBeVisible();
		await expect(number).toBeVisible();
		const emailBox = (await email.locator('..').boundingBox())!;
		const numberBox = (await number.locator('..').boundingBox())!;
		expect.soft(numberBox.x - emailBox.x - emailBox.width, 'gap between contact controls').toBeGreaterThanOrEqual(6);
		const contactBox = (await contact.boundingBox())!;
		expect(numberBox.x + numberBox.width, 'right edge of contact number').toBeLessThan(contactBox.x + contactBox.width);
	});

	test('TIN Library shortens the business label on mobile and leaves a gap before the PSIC picker', async ({ page }, testInfo) => {
		await seedWorkspace(page, 'dark');
		await page.goto('/tin-library');
		await page.getByRole('link', { name: 'Add Taxpayer', exact: true }).click();
		const taxpayer = page.getByRole('group', { name: 'Taxpayer information', exact: true });
		const occupation = taxpayer.getByRole('textbox', { name: /^Line of business/ });
		const industry = taxpayer.getByRole('combobox', { name: 'PSIC code', exact: true });
		await expect(occupation).toBeVisible();
		await expect(industry).toBeVisible();
		const occupationBox = (await occupation.locator('..').boundingBox())!;
		const industryBox = (await industry.boundingBox())!;
		expect(industryBox.x - occupationBox.x - occupationBox.width).toBeGreaterThanOrEqual(6);
		await taxpayer.screenshot({ path: testInfo.outputPath('taxpayer-information.png') });
		await expect(occupation).toHaveAccessibleName('Line of business');

		await page.setViewportSize({ width: 1440, height: 900 });
		await expect(occupation).toHaveAccessibleName('Line of business / occupation');
	});

	test('birth date controls fit the personal and spouse profile grids', async ({ page }) => {
		await seedWorkspace(page, 'light', 'loaded', {
			taxpayerClassification: 'I', civilStatus: 'Married'
		});
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);
		for (const section of ['Personal details', 'Spouse details']) {
			const group = page.getByRole('group', { name: section, exact: true });
			const date = group.locator('[data-slot="date-input"]').getByRole('group');
			await expect(date).toBeVisible();
			const controlOverflow = await date.evaluate(element => {
				const field = element.closest('[data-slot="date-input"]')!;
				return element.getBoundingClientRect().right - field.getBoundingClientRect().right;
			});
			expect.soft(controlOverflow, `${section} date fits its grid cell`).toBeLessThanOrEqual(1);
		}
	});
});

test('taxpayer checkpoint keeps the primary action and long profile values readable in a narrow window', async ({ page }) => {
	const email = 'long.taxpayer.registration.address@example-business-services.test';
	await seedWorkspace(page, 'light', 'loaded', { email, civilStatus: 'Married' });
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}`);
	const emailValue = page.getByText(email, { exact: true });
	const forms = page.getByRole('link', { name: 'Create or manage forms', exact: true });
	await expect(emailValue).toBeVisible({ timeout: 15_000 });
	await expect(page.getByText('No spouse details saved.', { exact: true })).toBeVisible();
	expect(await emailValue.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
		await emailValue.evaluate(element => element.clientWidth)
	);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	await expect(forms).toBeInViewport();
	await forms.focus();
	await expect(forms).toBeFocused();
	await forms.press('Enter');
	await expect(page).toHaveURL(`/ebirforms/taxpayers/${taxpayerId}/forms`);
});

for (const width of [1440, 390]) {
	for (const mode of ['new', 'edit']) {
		test(`${mode} taxpayer at ${width}px uses the compact workspace and accessible actions`, async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: 960 });
			await seedWorkspace(page);
			await page.goto(mode === 'new' ? '/ebirforms/taxpayers/new?from=tin-library' : `/ebirforms/taxpayers/${taxpayerId}/edit`);
			const actions = page.locator('footer[aria-label="Taxpayer actions"]');
			await expect(actions.getByRole('button', { name: 'Save profile', exact: true })).toBeVisible();
			await expect(actions.getByRole('link', { name: 'Cancel', exact: true })).toBeVisible();
			await expect(actions.getByRole('button', { name: /apply to (active|current) return/i })).toHaveCount(0);
			const profile = page.getByRole('form', { name: 'Taxpayer profile', exact: true });
			const back = page.getByRole('link', {
				name: mode === 'new' ? 'Back to TIN Library' : 'Back to taxpayers',
				exact: true
			});
			if (width === 1440) {
				await expect(back).toBeVisible();
				expect((await back.boundingBox())!.x).toBeCloseTo((await profile.boundingBox())!.x, 0);
			} else {
				await expect(back).toBeHidden();
			}
			const surface = await profile.evaluate(element => getComputedStyle(element).backgroundColor);
			await expect(actions).toHaveCSS('background-color', surface);
			await expect(actions).toHaveCSS('backdrop-filter', 'none');
			await expect(page.getByRole('heading', { name: mode === 'new' ? 'New taxpayer' : 'Edit taxpayer', exact: true })).toBeVisible();
			await expect(page.getByText('Required fields', { exact: true })).toHaveCount(0);
			await expect(page.getByText('Review and update the details used on your returns.', { exact: true })).toHaveCount(0);
			await expect(page.getByText('Save edits to keep this profile up to date.', { exact: true })).toHaveCount(0);
			const contact = page.getByRole('textbox', { name: 'Contact number', exact: true });
			await contact.focus();
			const control = await contact.boundingBox();
			const bar = await actions.boundingBox();
			expect(control!.y + control!.height).toBeLessThan(bar!.y - 3);
			expect(bar!.y + bar!.height).toBeLessThanOrEqual(961);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
			await page.screenshot({ path: testInfo.outputPath(`${mode}-taxpayer-libro-${width}.png`), fullPage: true });
		});
	}
}

test('classification pickers fit the profile grid and stay usable after resizing', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {
		taxpayerClassification: 'I', psocCode: '4311', psicCode: '82221'
	});
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);
	const pickers = [
		{ label: 'Occupation code (PSOC)', selected: '4311', search: 'Search code or occupation', next: '2411' },
		{ label: 'PSIC code', selected: '82221', search: 'Search code or industry', next: '47913' }
	];

	for (const width of [640, 390]) {
		await page.setViewportSize({ width, height: 900 });
		for (const { label, selected } of pickers) {
			const trigger = page.getByRole('combobox', { name: label, exact: true });
			await expect(trigger).toContainText(selected);
			await expect.poll(() => trigger.evaluate(button => {
				const field = button.closest('.classification-picker')!.getBoundingClientRect();
				const bounds = button.getBoundingClientRect();
				return Math.abs(bounds.width - field.width);
			}), `${label} fits its grid cell at ${width}px`).toBeLessThan(1);
		}
	}

	for (const { label, search, next } of pickers) {
		const trigger = page.getByRole('combobox', { name: label, exact: true });
		await trigger.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await trigger.click();
		const input = page.getByPlaceholder(search, { exact: true });
		await expect(input).toBeFocused();
		await input.fill(next);
		await expect(page.getByRole('option', { name: new RegExp(`^${next} `) })).toBeInViewport({ ratio: 1 });
		await input.press('Enter');
		await expect(trigger).toContainText(next);
	}
});

test('profile actions use the full footer width on a phone', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);
	const actions = page.getByLabel('Taxpayer actions');
	const save = actions.getByRole('button', { name: 'Save profile' });
	const cancel = actions.getByRole('link', { name: 'Cancel' });
	await expect(save).toBeInViewport({ ratio: 1, timeout: 20_000 });

	const saveBox = (await save.boundingBox())!;
	const cancelBox = (await cancel.boundingBox())!;
	expect(saveBox.width).toBeCloseTo(cancelBox.width, 0);
	expect(saveBox.y).toBeCloseTo(cancelBox.y, 0);
	expect(saveBox.height).toBeCloseTo(cancelBox.height, 0);
	expect(saveBox.height).toBeLessThanOrEqual(40);
	const footerBox = (await actions.boundingBox())!;
	expect(saveBox.x - footerBox.x).toBeLessThanOrEqual(24);
	expect(footerBox.x + footerBox.width - cancelBox.x - cancelBox.width).toBeLessThanOrEqual(24);
	await page.screenshot({ path: testInfo.outputPath('profile-mobile-actions.png'), animations: 'disabled' });
});

test('mobile identity keeps full-width names and pairs RDO with Category', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	await page.goto('/ebirforms/taxpayers/new');
	const identity = page.getByRole('group', { name: 'Identity', exact: true });
	const name = identity.getByRole('textbox', { name: 'Taxpayer name', exact: true });
	const nameLine2 = identity.getByRole('textbox', { name: 'Registered name line 2', exact: true });
	const nameLine3 = identity.getByRole('textbox', { name: 'Registered name line 3', exact: true });
	const rdo = identity.getByRole('textbox', { name: 'RDO code', exact: true });
	const rdoControl = rdo.locator('..');
	const category = identity.getByRole('combobox', { name: 'Category', exact: true });
	await expect(category).toBeVisible({ timeout: 15_000 });

	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await expect.poll(async () => {
			const [rdoBox, categoryBox] = await Promise.all([rdoControl.boundingBox(), category.boundingBox()]);
			return Math.abs(rdoBox!.y - categoryBox!.y);
		}).toBeLessThan(2);
		const nameBox = (await name.boundingBox())!;
		expect((await nameLine2.boundingBox())!.width).toBeCloseTo(nameBox.width, 0);
		expect((await nameLine3.boundingBox())!.width).toBeCloseTo(nameBox.width, 0);
		const rdoBox = (await rdoControl.boundingBox())!;
		const categoryBox = (await category.boundingBox())!;
		expect(rdoBox.x + rdoBox.width).toBeLessThan(categoryBox.x);
		expect(categoryBox.x + categoryBox.width).toBeLessThanOrEqual(width);
	}
	await page.setViewportSize({ width: 390, height: 844 });
	await page.screenshot({ path: testInfo.outputPath('profile-identity-mobile.png'), animations: 'disabled' });

	await nameLine2.fill('Additional registered name');
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(nameLine2).toHaveValue('Additional registered name');
	const line2Box = (await nameLine2.boundingBox())!;
	const line3Box = (await nameLine3.boundingBox())!;
	expect(line2Box.y).toBeCloseTo(line3Box.y, 0);
	expect(line2Box.x).toBeLessThan(line3Box.x);
});

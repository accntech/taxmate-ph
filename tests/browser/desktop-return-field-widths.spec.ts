import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('desktop return fields share a 12rem control width when space allows', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1000 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/0605?new=true`);
	await expect(page.locator('.eq-form-controls h1')).toBeVisible({ timeout: 20_000 });

	const controls = [
		['Basic tax', page.locator('input[data-taxmate-agent="Basic tax"]').locator('..')],
		['Manner of payment', page.getByRole('combobox', { name: 'Manner of payment', exact: true })],
		['Return period', page.getByRole('group', { name: 'Return period', exact: true })],
		['Year ended', page.getByRole('group', { name: 'Year ended', exact: true })],
	] as const;
	const rootSize = await page.locator('html').evaluate((html) => parseFloat(getComputedStyle(html).fontSize));

	for (const [label, control] of controls) {
		await expect(control).toBeVisible();
		expect((await control.boundingBox())!.width, label).toBeCloseTo(12 * rootSize, 0);
	}

	const dueDate = page.getByRole('group', { name: 'Due date', exact: true });
	await expect(dueDate).toBeVisible();
	expect((await dueDate.boundingBox())!.width).toBeLessThanOrEqual(12 * rootSize);
});

test('a desktop combobox keeps its clear action inside the control', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1000 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/0605?new=true`);
	await expect(page.locator('.eq-form-controls h1')).toBeVisible({ timeout: 20_000 });

	const taxType = page.getByRole('combobox', { name: 'Tax type code', exact: true });
	await taxType.click();
	const search = page.getByPlaceholder('Search tax type code or name', { exact: true });
	await search.fill('income tax');
	await page.getByRole('option', { name: /IT.*Income Tax/ }).click();
	const clear = page.getByRole('button', { name: 'Clear selection', exact: true });
	await expect(clear).toBeVisible();

	const triggerBounds = (await taxType.boundingBox())!;
	const clearBounds = (await clear.boundingBox())!;
	expect(clearBounds.x + clearBounds.width).toBeLessThanOrEqual(triggerBounds.x + triggerBounds.width);
	await clear.click();
	await expect(taxType).toHaveText('Choose tax type');
});

for (const code of ['2550Qv2024', '1702EX', '1701', '1601Cv2018', '1601EQ', '0619E', '0619F']) {
	test(`${code} uses bounded desktop form controls`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 1000 });
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: code === '1701' ? 'I' : 'N' });
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?new=true`);
		const form = page.locator('.eq-form-controls');
		await expect(form.locator('h1')).toBeVisible({ timeout: 20_000 });

		// Form 0619-F Item 5 has a dedicated row for its long tax type labels.
		const controls = form.locator(
			'button[role="combobox"]:not([id="frm0619F:txtTaxTypeCode"]), [data-slot="date-input"] [role="group"], [data-slot="month-year-input"] > [role="group"]'
		);
		const widths = await controls.evaluateAll(elements => {
			const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
			return elements.map(element => element.getBoundingClientRect().width / rootSize).filter(Boolean);
		});
		expect(widths.length).toBeGreaterThan(0);
		expect(Math.max(...widths)).toBeLessThanOrEqual(12.01);
	});
}

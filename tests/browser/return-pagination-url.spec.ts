import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

for (const formCode of ['1701A', '1602Qv2018', '1702RTv2018C']) {
	test(`${formCode} restores the URL page on reload and in browser history`, async ({ page }) => {
		const draftId = 'pagination-draft';
		const href = `${formsPath}/${formCode}?return=${draftId}`;
		await seedWorkspace(page, 'light', 'loaded', {}, [{
			id: draftId, taxpayerId, formCode, returnPeriod: '2025-12', status: 'Draft',
			updatedAt: 1794441600000, finalFlag: '0', values: {}
		}]);
		const current = page.getByRole('navigation', { name: 'Return pages' }).locator('[aria-current="page"]');

		await page.goto(href);
		await expect(current).toHaveText('1', { timeout: 15_000 });
		await goToReturnPage(page, 2);
		await expect(page).toHaveURL(`${href}&page=2`);
		await page.reload();
		await expect(current).toHaveText('2', { timeout: 15_000 });
		await page.goBack();
		await expect(page).toHaveURL(href);
		await expect(current).toHaveText('1');
		await page.goForward();
		await expect(current).toHaveText('2');
		await goToReturnPage(page, 1);
		await expect(page).toHaveURL(href);
		await page.goto(`${href}&page=unknown`);
		await expect(current).toHaveText('1', { timeout: 15_000 });
	});
}

test('page changes preserve unsaved return edits', async ({ page }) => {
	await seedWorkspace(page);
	const href = `${formsPath}/1701A?new=true`;
	await page.goto(href);
	const year = page.getByRole('group', { name: 'Filing period', exact: true })
		.getByRole('spinbutton', { name: 'Year', exact: true });
	await year.fill('2025', { timeout: 15_000 });
	await year.blur();
	await goToReturnPage(page, 2);
	await expect(page).toHaveURL(`${href}&page=2`);
	await page.goBack();
	await expect(year).toHaveValue('2025');
	await page.goForward();
	await goToReturnPage(page, 1);
	await expect(year).toHaveValue('2025');
});

test('January 1701 stores the conditional attachment page ID in the URL', async ({ page }) => {
	const href = `${formsPath}/1701v2018?return=attachment-draft`;
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'I', civilStatus: 'Single' }, [{
		id: 'attachment-draft', taxpayerId, formCode: '1701v2018', returnPeriod: '2025', status: 'Draft',
		updatedAt: 1794441600000, finalFlag: '0',
		values: { 'frm1701:rdoPg1I19IncomeExempt': 'Yes', 'frm1701:rdoPg1m': '2' }
	}]);
	await page.goto(`${href}&page=1m`);
	await page.getByRole('button', { name: 'Open activity attachment', exact: true }).click({ timeout: 15_000 });
	await expect(page).toHaveURL(`${href}&page=1mTYPE`);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Activity profile and income', exact: true }))
		.toBeVisible({ timeout: 15_000 });

	await page.goto(`${formsPath}/1701v2018?new=true&page=1mTYPE`);
	await expect(page.getByRole('navigation', { name: 'Return pages' }).locator('[aria-current="page"]'))
		.toHaveText('1', { timeout: 15_000 });
});

test('a protected return can be reviewed across pages', async ({ page }) => {
	const href = `${formsPath}/1701A?return=uploaded-return`;
	await seedWorkspace(page, 'dark', 'loaded', {}, [{
		id: 'uploaded-return', taxpayerId, formCode: '1701A', returnPeriod: '2025',
		status: 'Submitted', finalFlag: '1', updatedAt: 1794441600000,
		values: { 'frm1701A:txtYear': '2025' }
	}]);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(href);
	const pager = page.getByRole('navigation', { name: 'Return pages' });
	await pager.getByRole('link', { name: 'Next page' }).click();
	await expect(page).toHaveURL(`${href}&page=2`);
	await expect(pager).toContainText(/Page 2 of/);
	await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toHaveCount(0);
	await pager.getByRole('link', { name: 'Previous page' }).click();
	await expect(page).toHaveURL(href);
});

for (const width of [320, 390]) {
	test(`keeps the return page picker, navigation, and draft save together at ${width}px`, async ({ page }, testInfo) => {
		await seedWorkspace(page, width === 320 ? 'light' : 'dark');
		await page.setViewportSize({ width, height: 780 });
		const href = `${formsPath}/1701A?new=true`;
		await page.goto(href);
		const footer = page.getByLabel('Return actions', { exact: true });
		const pager = footer.getByRole('navigation', { name: 'Return pages' });
		const picker = pager.getByRole('button', { name: /^Find a page,/ });
		const next = pager.getByRole('button', { name: 'Next page' });
		const save = footer.getByRole('button', { name: 'Save draft' });
		await expect(save).toBeEnabled({ timeout: 20_000 });
		await expect(picker).toBeInViewport({ ratio: 1 });
		const parentLink = page.getByRole('banner', { name: 'Mobile navigation' }).getByRole('link', { name: 'Tax Returns' });
		await expect(parentLink).toHaveAttribute('href', formsPath);
		await expect(page.getByRole('link', { name: '← Back to forms' })).toBeHidden();

		const saveBox = (await save.boundingBox())!;
		for (const button of [picker, next]) {
			const bounds = (await button.boundingBox())!;
			expect(bounds.y).toBeGreaterThanOrEqual(saveBox.y - 1);
			expect(bounds.y + bounds.height).toBeLessThanOrEqual(saveBox.y + saveBox.height + 1);
			expect(bounds.height).toBeLessThanOrEqual(40);
			expect(bounds.x + bounds.width).toBeLessThanOrEqual(saveBox.x);
		}
		const year = page.getByRole('group', { name: 'Filing period', exact: true })
			.getByRole('spinbutton', { name: 'Year', exact: true });
		await year.fill('2025');
		await page.screenshot({ path: testInfo.outputPath(`return-mobile-${width}.png`), animations: 'disabled' });
		await next.click();
		await expect(page).toHaveURL(`${href}&page=2`);
		await picker.click();
		const dialog = page.getByRole('dialog', { name: 'Go to page' });
		await dialog.getByRole('combobox', { name: 'Search pages' }).fill('1');
		await dialog.getByRole('option', { name: /^Page 1 / }).click();
		await expect(year).toHaveValue('2025');

		await page.setViewportSize({ width: 1100, height: 800 });
		await expect(pager).toBeHidden();
		await expect(page.getByRole('navigation', { name: 'Return pages' })).toBeVisible();
	});
}

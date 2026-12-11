import { expect, test, type Locator, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

async function openReturn(page: Page, code: string) {
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?new=true`);
	const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace`, exact: true });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
	return workspace;
}

function frameStyles(locator: Locator) {
	return locator.evaluate(element => {
		const { marginInlineStart, borderBlockEndWidth, borderBlockEndColor, paddingBlockStart,
			paddingInlineStart, backgroundColor } = getComputedStyle(element);
		return { marginInlineStart, borderBlockEndWidth, borderBlockEndColor, paddingBlockStart,
			paddingInlineStart, backgroundColor };
	});
}

for (const width of [1440, 390]) {
	test(`business returns use the June 1701 paper shell at ${width}px`, async ({ page }) => {
		await page.routeWebSocket('**/*', socket => socket.close());
		await page.setViewportSize({ width, height: 960 });
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'I' }, []);

		const reference = (await openReturn(page, '1701')).locator('.paper-sheet');
		const referenceSheet = await frameStyles(reference);
		const referenceContext = await frameStyles(reference.locator(':scope > .page-context'));
		const referenceSection = await frameStyles(reference.getByRole('heading', { name: /background information/i }).locator('..'));
		const referenceFilingY = await reference.locator('.return-filing > :first-child').evaluate(element => getComputedStyle(element).paddingTop);
		const mobileControls = page.getByRole('group', { name: 'Return page controls' });
		const pagination = (paper: Locator) => (width === 390
			? mobileControls : paper.locator(':scope > .return-pagination')).getByRole('navigation', { name: 'Return pages' });
		await expect(pagination(reference)).toBeVisible();

		const vat = (await openReturn(page, '2550Qv2024')).locator('.paper-sheet');
		await expect(vat, 'business editor should use the same inset paper sheet').toBeVisible({ timeout: 1500 });
		expect(await frameStyles(vat)).toEqual(referenceSheet);
		await expect(vat.locator(':scope > .paper-form-header')).toBeVisible();
		expect(await frameStyles(vat.locator(':scope > .page-context'))).toEqual(referenceContext);
		const background = vat.getByRole('region', { name: 'Taxpayer information' });
		await expect(background.getByRole('heading', { name: /background information/i })).toBeVisible();
		const sectionStyles = await frameStyles(background.getByRole('heading').locator('..'));
		expect(sectionStyles.backgroundColor).toBe(referenceSection.backgroundColor);
		expect(sectionStyles.paddingInlineStart).toBe(referenceSection.paddingInlineStart);
		await expect(background.getByRole('radiogroup', { name: /special-law or treaty relief/i })).toBeVisible();
		await expect(vat.locator('.return-filing').locator('[data-paper-item="1"]')).toHaveCount(1);
		expect(await vat.locator('.return-filing > :first-child').evaluate(element => getComputedStyle(element).paddingTop)).toBe(referenceFilingY);
		await goToReturnPage(page, 2);
		await expect(vat.locator(':scope > .page-context h2')).toBeFocused();
		await expect(vat.locator(':scope > .schedule-taxpayer')).toHaveText('Example Services Corporation');
		await expect(pagination(vat)).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	});
}

for (const [code, monthId, dayId, yearId] of [
	['2552', 'frm2552:txtMonth1', 'frm2552:txtDate', 'frm2552:txtForYr'],
	['2552v2018', 'frm2552:txtPg1I1Month', 'frm2552:txtPg1I1Day', 'frm2552:txtPg1I1Year']
] as const) {
	test(`${code} uses one date input and preserves an incomplete transaction date on save`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 960 });
		await page.routeWebSocket('**/*', socket => socket.close());
		await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
			id: 'stock-filing-date', taxpayerId, formCode: code, returnPeriod: '20190701',
			status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
			values: { [monthId]: '07', [dayId]: '01', [yearId]: '2019' }
		}]);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=stock-filing-date`);
		const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace`, exact: true });
		await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
		const filing = workspace.locator('.return-filing');
		const transaction = filing.locator('[data-paper-item="1"]').getByRole('group', { name: 'Transaction date', exact: true });
		const month = transaction.getByRole('spinbutton', { name: 'Month' });
		const day = transaction.getByRole('spinbutton', { name: 'Day' });
		const year = transaction.getByRole('spinbutton', { name: 'Year' });
		await expect(month).toHaveValue('07');
		await expect(day).toHaveValue('01');
		await expect(year).toHaveValue('2019');
		const top = (await filing.locator('[data-paper-item="1"]').boundingBox())!.y;
		expect((await filing.locator('[data-paper-item="3"]').boundingBox())!.y).toBeCloseTo(top, 0);
		await filing.screenshot({ path: testInfo.outputPath(`${code}-transaction-date-desktop.png`) });
		await day.press('Delete');
		await expect(day).toHaveValue('');
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(/\/forms$/);
		await openSavedReturn(page);
		await expect(month).toHaveValue('07');
		await expect(day).toHaveValue('');
		await expect(year).toHaveValue('2019');
		await day.fill('20');
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(/\/forms$/);
		const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns
			.find((record: { id: string }) => record.id === 'stock-filing-date').values);
		expect(saved).toMatchObject({ [monthId]: '07', [dayId]: '20', [yearId]: '2019' });
		await openSavedReturn(page);
		await expect(day).toHaveValue('20');
		await page.setViewportSize({ width: 390, height: 960 });
		const sidebar = page.locator('aside.sidebar');
		if (await sidebar.getAttribute('data-mobile-open') === 'true') {
			await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
		}
		await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await filing.screenshot({ path: testInfo.outputPath(`${code}-transaction-date-narrow.png`) });
	});
}

test('business tax headers use the Form 1701 title, subtitle, and right-hand metadata layout', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await page.setViewportSize({ width: 1440, height: 960 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'I' }, []);

	async function headerMetrics(workspace: Locator) {
		const header = workspace.locator('.paper-form-header');
		await expect(header.locator('h1 > span')).toBeVisible({ timeout: 1500 });
		return header.evaluate(element => {
			const box = element.getBoundingClientRect();
			const title = element.querySelector('h1')!.getBoundingClientRect();
			const subtitle = element.querySelector('h1 > span')!;
			const subtitleBox = subtitle.getBoundingClientRect();
			const number = element.querySelector('.form-reference')!.getBoundingClientRect();
			const revision = element.querySelector('.form-revision')!.getBoundingClientRect();
			return {
				height: box.height,
				titleTop: title.top - box.top,
				subtitleTop: subtitleBox.top - box.top,
				subtitleLeft: subtitleBox.left - box.left,
				subtitleSize: getComputedStyle(subtitle).fontSize,
				numberTop: number.top - box.top,
				numberRight: box.right - number.right,
				revisionRight: box.right - revision.right,
				metadataAfterTitle: number.left >= title.right
			};
		});
	}

	const baseline = await headerMetrics(await openReturn(page, '1701'));
	expect(baseline.metadataAfterTitle).toBe(true);
	const cases = [
		['2550M', '2550M', 'Sales, input tax, credits and payments'],
		['2550Q', '2550Q', 'Sales, input tax, credits and payments'],
		['2550Qv2024', '2550Q', 'Sales, input tax, credits and payments'],
		['2551', '2551Q', 'Taxable transactions, credits and payments'],
		['2551Qv2018', '2551Q', 'Taxable transactions, credits and payments'],
		['2551M', '2551M', 'Taxable transactions, credits and payments'],
		['2552', '2552', 'For transactions involving shares of stock'],
		['2552v2018', '2552', 'For transactions involving shares of stock'],
		['2553', '2553', 'For tax payable under special laws']
	];
	for (const [code, number, subtitle] of cases) {
		const workspace = await openReturn(page, code);
		expect(await headerMetrics(workspace)).toEqual(baseline);
		await expect(workspace.locator('.paper-form-header h1 > span')).toHaveText(subtitle);
		await expect(workspace.locator('.form-reference strong')).toHaveText(number);
		await expect(workspace.locator('.form-revision')).toContainText(/\d{4}/);
	}
});

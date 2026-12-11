import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

const list = `/ebirforms/taxpayers/${taxpayerId}/forms`;
const field = (name: string) => `[id="frm1701:${name}"]`;
const profile = {
	taxpayerName: 'SANTOS, ALEX, REYES',
	taxpayerClassification: 'I',
	taxpayerType: 'single-proprietor',
	civilStatus: 'Single',
	tradeName: 'Example Trading',
	lineOfBusiness: 'Retail',
	psicCode: '4711',
	birthDate: '1985-06-15'
} as const;
const values = {
	'frm1701:txtPg1I1Year': '17',
	'frm1701:rdoPg1Pt1I20Deduction': 'Itemized',
	'frm1701:rdoPg1Pt1I21Accounting': 'Cash',
	'frm1701:rdoPg1Pt1I22IncomeExempt': 'No',
	'frm1701:rdoPg1Pt1I23IncomeSpecial': 'No',
	'frm1701:txtPg5Sc2I1TaxPayerC1': '600001',
	'frm1701:txtPg9Sc10I1TaxPayerC1': '100',
	'frm1701:txtPg9Sc10I8TaxPayerC1': '100'
};

for (const width of [390, 1440]) {
	test(`June 1701 hides saved payment details and presents its once-only CPA notice at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await seedWorkspace(page, 'light', 'loaded', profile, [{
			id: 'june-1701-filing', taxpayerId, formCode: '1701', returnPeriod: '2017',
			status: 'Draft', finalFlag: '0', updatedAt: 1, values: {
				...values, 'frm1701:txtPg1Pt3I38CashAmount': '1',
				'frm1701:txtPg1Pt3I39CheckMonth': '02/29/2017'
			}
		}]);
		await page.goto(`${list}/1701?return=june-1701-filing`);
		const payments = page.locator('input[id^="frm1701:txtPg1Pt3I"]');
		const validate = async () => {
			if (width < 768) {
				await page.getByRole('button', { name: 'More return actions', exact: true }).click();
				await page.getByRole('menuitem', { name: 'Validate', exact: true }).click();
			} else {
				await page.getByRole('button', { name: 'Validate', exact: true }).click();
			}
		};
		const notice = page.getByRole('dialog', { name: 'CPA certificate required' });
		const payable = page.locator(field('txtPg1Pt2I32TotalUponFiling'));
		await expect(payable).toBeVisible({ timeout: 20000 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		await expect(page.getByRole('heading', { name: /details of payment/i })).toHaveCount(0);
		await expect(payments).toHaveCount(0);
		await validate();
		await expect(notice).toContainText(/150,000/);
		await notice.getByRole('button', { name: 'OK', exact: true }).click();
		await expect(page.locator(field('txtPg4Pt7I113ExternalTIN1'))).toBeFocused();
		await expect(page).toHaveURL(/[?&]page=4$/);
		await validate();
		await expect(notice).toHaveCount(0);
		await expect(page.getByRole('status').filter({ hasText: 'Return passed validation.' }).first()).toBeVisible();

		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(list);
		await openSavedReturn(page, /^Edit BIR Form 1701,/);
		await expect(payable).toBeVisible();
		await expect(payments).toHaveCount(0);
		const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns
			.find((record: { id: string }) => record.id === 'june-1701-filing').values);
		expect(saved).toMatchObject({
			'frm1701:txtPg1Pt3I38CashAmount': '1',
			'frm1701:txtPg1Pt3I39CheckMonth': '02/29/2017'
		});
	});
}

test('the CPA notice blocks the first Mark as final action and allows the acknowledged retry', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', profile, [{
		id: 'june-1701-finalize', taxpayerId, formCode: '1701', returnPeriod: '2017',
		status: 'Draft', finalFlag: '0', updatedAt: 1, values
	}]);
	await page.goto(list);
	const actions = page.getByRole('button', { name: 'More actions for BIR Form 1701, 2017', exact: true });
	const markFinal = page.getByRole('menuitem', { name: 'Mark as final', exact: true });
	const notice = page.getByRole('dialog', { name: 'CPA certificate required' });
	const row = page.getByRole('row').filter({ hasText: 'BIR Form 1701' });
	await actions.click();
	await markFinal.click();
	await expect(notice).toBeVisible();
	await expect(row.getByText('Draft', { exact: true })).toBeVisible();
	await notice.getByRole('button', { name: 'OK', exact: true }).click();
	await actions.click();
	await markFinal.click();
	await expect(notice).toHaveCount(0);
	await expect(row.getByText('Final', { exact: true })).toBeVisible();
});

test('a passive validation link leaves the CPA notice available for the first explicit validation', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', profile, [{
		id: 'june-1701-passive', taxpayerId, formCode: '1701', returnPeriod: '2017',
		status: 'Draft', finalFlag: '0', updatedAt: 1, values
	}]);
	await page.goto(`${list}/1701?return=june-1701-passive&validate=true`);
	const validate = page.getByRole('button', { name: 'Validate', exact: true });
	const notice = page.getByRole('dialog', { name: 'CPA certificate required' });
	await expect(validate).toBeVisible();
	await expect(notice).toHaveCount(0);
	await validate.click();
	await expect(notice).toBeVisible();
});

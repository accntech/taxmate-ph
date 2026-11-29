import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const route = `/ebirforms/taxpayers/${taxpayerId}/forms`;
const id = (name: string) => `[id="frm1701:${name}"]`;

test('June 1701 validation opens the offending activity and preserves other activity values', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'june-activities', taxpayerId, formCode: '1701', returnPeriod: '2017',
		status: 'Draft', finalFlag: '0', updatedAt: 1,
		values: {
			'frm1701:txtPg1I1Year': '17',
			'frm1701:rdoPg1Pt1I22IncomeExempt': 'Yes',
			'frm1701:rdoPg1Pt1I23IncomeSpecial': 'Yes',
			'frm1701:txtAttachmentTypes': 'EX2,SP2',
			'frm1701:txtPg1mScAI1InvestmentPromotionC1EX1': 'First Exempt',
			'frm1701:txtPg1mScAI1InvestmentPromotionC1EX2': 'Second Exempt',
			'frm1701:txtPg1mScAI1InvestmentPromotionC1SP1': 'Other agency',
			'frm1701:txtPg1mScAI4ISpecialTaxRateC1SP1': '7',
			'frm1701:txtPg1mScAI1InvestmentPromotionC1SP2': 'PEZA',
			'frm1701:txtPg1mScAI4ISpecialTaxRateC1SP2': '7'
		}
	}]);
	await page.goto(`${route}/1701?return=june-activities`);
	const validate = page.getByRole('button', { name: 'Validate', exact: true });
	await validate.click();
	const error = page.getByRole('button', { name: /Special-rate activity 2, taxpayer.*5%/ });
	await error.click();
	const rate = page.locator(id('txtPg1mScAI4ISpecialTaxRateC1TYPE'));
	await expect(rate).toBeFocused();
	await expect(page.getByRole('combobox', { name: 'Activity', exact: true })).toContainText('Special-rate activity 2');
	await rate.fill('5');
	await validate.click();
	await expect(error).toHaveCount(0);
	await page.getByRole('combobox', { name: 'Activity', exact: true }).click();
	await page.getByRole('option', { name: 'Special-rate activity 1', exact: true }).click();
	await expect(rate).toHaveValue('7');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(route);
	const savedRate = await page.evaluate(() => {
		const draft = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns.find((item: { id: string }) => item.id === 'june-activities');
		return draft.values['frm1701:txtPg1mScAI4ISpecialTaxRateC1SP2'];
	});
	expect(savedRate).toBe('5');
	await page.getByRole('link', { name: /^Edit BIR Form 1701,/ }).click();
	await goToReturnPage(page, 13);
	await page.getByRole('combobox', { name: 'Activity', exact: true }).click();
	await page.getByRole('option', { name: 'Special-rate activity 2', exact: true }).click();
	await expect(page.getByRole('combobox', { name: 'Activity', exact: true })).toContainText('Special-rate activity 2');
	await expect(rate).toHaveValue('5');
});

test('June 1701 adds, removes, and restores an independently validated activity', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'june-single-activity', taxpayerId, formCode: '1701', returnPeriod: '2017',
		status: 'Draft', finalFlag: '0', updatedAt: 1,
		values: {
			'frm1701:txtPg1I1Year': '17',
			'frm1701:rdoPg1Pt1I22IncomeExempt': 'Yes',
			'frm1701:rdoPg1mTaxRegimeTYPE': 'Exempt',
			'frm1701:txtPg1mScAI1InvestmentPromotionC1TYPE': 'First activity'
		}
	}]);
	await page.goto(`${route}/1701?return=june-single-activity`);
	await goToReturnPage(page, 13);
	await page.getByRole('button', { name: 'Add activity', exact: true }).click();
	const picker = page.getByRole('combobox', { name: 'Activity', exact: true });
	await expect(picker).toContainText('Exempt activity 2');
	const validate = page.getByRole('button', { name: 'Validate', exact: true });
	await validate.click();
	const error = page.getByRole('button', { name: /Exempt activity 2: enter the activity attachment/i });
	await expect(error).toBeVisible();
	await page.getByRole('button', { name: 'Remove activity', exact: true }).click();
	await expect(error).toHaveCount(0);
	await expect(picker).toContainText('Exempt activity 1');
	await page.getByRole('button', { name: 'Undo removal', exact: true }).click();
	await expect(error).toBeVisible();
	await error.click();
	const agency = page.locator(id('txtPg1mScAI1InvestmentPromotionC1TYPE'));
	await expect(agency).toBeFocused();
	await agency.fill('Second activity');
	await expect(error).toHaveCount(0);
	await goToReturnPage(page, 16);
	const deductions = page.getByRole('table', { name: /Schedule H .*Ordinary itemized deductions/ });
	await deductions.locator('[data-record-fields~="frm1701:txtPg4mScHI36NatureOfIncomeC1TYPE"]').click();
	const drawer = page.getByRole('dialog', { name: 'Add item', exact: true });
	const description = drawer.locator(id('txtPg4mScHI36NatureOfIncomeC1TYPE'));
	const amount = drawer.locator(id('txtPg4mScHI36C2TYPE'));
	await description.fill('Second activity deduction');
	await drawer.getByRole('button', { name: 'Add item', exact: true }).click();
	await expect(amount).toBeFocused();
	await amount.fill('100');
	await drawer.getByRole('button', { name: 'Add item', exact: true }).click();
	await expect(drawer).toBeHidden();
	const entry = deductions.getByRole('button', { name: 'Second activity deduction', exact: true });
	await expect(entry).toBeVisible();
	await picker.click();
	await page.getByRole('option', { name: 'Exempt activity 1', exact: true }).click();
	await expect(entry).toHaveCount(0);
	await picker.click();
	await page.getByRole('option', { name: 'Exempt activity 2', exact: true }).click();
	await expect(entry).toBeVisible();
});

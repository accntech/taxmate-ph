import { describe, expect, it } from 'vitest';
import { getReturnExportValues, validateReturnValues } from '../../../lib/forms/form-runtime';
import { incomePaymentFieldIds } from '../../../lib/forms/individual-income';

const cash = 'frm1701:txtPg1Pt3I38CashAmount';
const checkDate = 'frm1701:txtPg1Pt3I39CheckMonth';
const payable = 'frm1701:txtPg1Pt2I32TotalUponFiling';
const draft = {
	'frm1701:txtPg3Pt5I81Surcharge': '1000',
	[cash]: '1',
	[checkDate]: '02/29/2017'
};

describe('June 2013 Form 1701 Part III', () => {
	it('excludes all 13 payment detail fields from data entry', () => {
		const excluded = incomePaymentFieldIds('1701');
		expect(excluded.size).toBe(13);
		expect(excluded).toContain(cash);
		expect(excluded).toContain(checkDate);
		expect(excluded).not.toContain(payable);
	});

	it('validates the return without asking users to correct historical payment details', () => {
		const errors = validateReturnValues('1701', draft);
		expect(errors[cash]).toBeUndefined();
		expect(errors[checkDate]).toBeUndefined();
	});

	it('preserves historical payment values in the return output', () => {
		expect(getReturnExportValues('1701', draft)).toMatchObject({
			[cash]: '1',
			[checkDate]: '02/29/2017'
		});
	});
});

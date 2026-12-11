import { describe, expect, it } from 'vitest';
import { calculateReturn, validateReturnValues } from '#lib/forms/form-runtime.ts';

describe('regular corporate payment details', () => {
	it.each([
		['1702RT', 26, 27, 'txtPg1Pt2I20TotalAmount'],
		['1702RTv2018', 23, 24, 'txtPg1Pt2I21TotalAmount'],
		['1702RTv2018C', 23, 24, 'txtPg1Pt2I21TotalAmount']
	] as const)('%s requires the check date and reconciles nonzero payments', (code, debitMemo, check, payable) => {
		const prefix = 'frm1702RT:';
		const amount = prefix + `txtPg1Pt3I${check}CheckC4Amount`;
		const debitAmount = prefix + `txtPg1Pt3I${debitMemo}DebitMemoC4Amount`;
		const date = prefix + `txtPg1Pt3I${check}CheckC3Date`;
		const values = {
			[prefix + 'txtPg1Pt2I17Surcharge']: '500',
			[prefix + 'txtPg2Pt4I47Surcharge']: '500',
			[prefix + `txtPg1Pt3I${check}CheckC1`]: 'Bank',
			[prefix + `txtPg1Pt3I${check}CheckC2`]: '12345',
			[amount]: '500'
		};
		expect(calculateReturn(code, values)[prefix + payable]).toBe('500');
		expect.soft(validateReturnValues(code, values)[date]).toBeTruthy();
		const dated = { ...values, [date]: '02/28/2025' };
		expect.soft(validateReturnValues(code, { ...dated, [amount]: '499.99' })[amount]).toBeTruthy();
		expect.soft(validateReturnValues(code, { ...dated, [amount]: '499.999' })[amount]).toBeTruthy();
		expect.soft(validateReturnValues(code, { ...dated, [amount]: '600', [debitAmount]: '-100' })[debitAmount]).toBeTruthy();
		expect(validateReturnValues(code, { ...dated, [amount]: '200', [debitAmount]: '300' })[amount]).toBeUndefined();
		expect(validateReturnValues(code, dated)).not.toHaveProperty(date);
		expect(validateReturnValues(code, { [prefix + 'txtPg1Pt2I17Surcharge']: '500' })).not.toHaveProperty(amount);
	});
});

describe('relief attachment dates', () => {
	it.each(['1702MXv2018', '1702MXv2018C'])('%s rejects impossible and reversed activity dates', code => {
		const prefix = 'frm1702MX:';
		const from = prefix + 'txtPg1SP1Pt5ScAIt5';
		const to = prefix + 'txtPg1SP1Pt5ScAIt6';
		const values = {
			[prefix + 'rdoPg2I1']: 'F',
			[prefix + 'totalSPAttach']: '1',
			[prefix + 'txtPg1SP1ScBI1']: '1000',
			[from]: '12/31/2025',
			[to]: '01/01/2025'
		};
		expect(validateReturnValues(code, values)[to]).toBeTruthy();
		expect(validateReturnValues(code, { ...values, [from]: '2025-02-29' })[from]).toBeTruthy();
		expect(validateReturnValues(code, { ...values, [to]: '12/31/2025' })[to]).toBeUndefined();
	});

	it('1701v2018 validates impossible dates in each active relief attachment', () => {
		const prefix = 'frm1701:';
		const date = prefix + 'txtPg3mSchedA_5AACT2';
		const values = {
			[prefix + 'rdoPg1m']: '2',
			[prefix + 'rdoPg1I19IncomeExempt']: 'Yes',
			[prefix + 'Pg3mTaxRegimeACT2']: 'Exempt',
			[date]: '02/30/2025'
		};
		expect(validateReturnValues('1701v2018', values)[date]).toBeTruthy();
		expect(validateReturnValues('1701v2018', { ...values, [date]: '12/31/1799' })[date]).toBeTruthy();
		expect(validateReturnValues('1701v2018', { ...values, [date]: '02/29/2024' })[date]).toBeUndefined();
		expect(validateReturnValues('1701v2018', { ...values, [prefix + 'rdoPg1m']: '1' })[date]).toBeUndefined();
	});
});

describe('individual taxable income inputs', () => {
	it.each([
		['1701A', 'frm1701A:txt47A', 'frm1701A:txt53A', { 'frm1701A:optTaxType': 'S', 'frm1701A:optATC': 'II015' }],
		['1701MS', 'frm1701MS:txtSalesRevenuesFeesANo19a', 'frm1701MS:txtSalesRevenuesFeesANo19a', { 'frm1701MS:sourceOfIncomeTaxpayer': '1', 'frm1701MS:txtTaxpayerNo12a': '3' }]
	] as const)('%s checks eligibility before whole-peso rounding', (code, field, errorField, values) => {
		expect(validateReturnValues(code, { ...values, [field]: '3,000,000.01' })[errorField]).toBeTruthy();
		expect(validateReturnValues(code, { ...values, [field]: '3,000,000.00' })[errorField]).toBeUndefined();
	});

	it('1701A includes Schedule 4.B Item 51 detail amounts before rounding', () => {
		const values = {
			'frm1701A:optTaxType': 'S',
			'frm1701A:optATC': 'II015',
			'frm1701A:txt47A': '3000000',
			'frm1701A:txtmodalPartIVBDesc_1C1': 'Other income',
			'frm1701A:txtmodalPartIVB_1C2': '0.01'
		};
		expect(validateReturnValues('1701A', values)['frm1701A:txt53A']).toBeTruthy();
	});

	it('1701A rejects sub-cent entries in Schedule 4.B Item 51 details', () => {
		const field = 'frm1701A:txtmodalPartIVB_1C2';
		const values = {
			'frm1701A:optTaxType': 'S',
			'frm1701A:optATC': 'II015',
			'frm1701A:txtmodalPartIVBDesc_1C1': 'Other income',
			[field]: '1.001'
		};
		expect(validateReturnValues('1701A', values)[field]).toBeTruthy();
	});

	it('1701Qv2018 requires a currency amount in Item 47A', () => {
		const field = 'frm1701q:txt47A';
		const values = { 'frm1701q:optTaxpayerType': 'Single', 'frm1701q:optATC': 'II015' };
		expect(validateReturnValues('1701Qv2018', { ...values, [field]: '500000%' })[field]).toBeTruthy();
		expect(validateReturnValues('1701Qv2018', { ...values, [field]: '500,000.00' })[field]).toBeUndefined();
	});
});

import { describe, expect, it } from 'vitest';
import { validateReturnValues } from '../../../lib/forms/form-runtime';
import { calculateIndividualIncome, getIndividualIncomeForm, incomeAmountDecimals, incomePaymentFieldIds } from '../../../lib/forms/individual-income';
import { incomeEditorFields } from '../../../lib/forms/individual-income/editor/editor-layout';

const form = getIndividualIncomeForm('1701')!;
const prefix = 'frm1701:';
const cash = prefix + 'txtPg1Pt3I38CashAmount';
const check = prefix + 'txtPg1Pt3I39CheckAmount';
const other = prefix + 'txtPg1Pt3I40OtherAmount';
const cashDate = prefix + 'txtPg1Pt3I38CashMonth';
const checkDate = prefix + 'txtPg1Pt3I39CheckMonth';
const otherDate = prefix + 'txtPg1Pt3I40OtherMonth';
const payable = prefix + 'txtPg1Pt2I32TotalUponFiling';
const draft = { [prefix + 'txtPg3Pt5I81Surcharge']: '1000', [payable]: '1.00' };

describe('June 2013 Form 1701 Part III', () => {
	it('checks positive payment entries against the recalculated Item 32', () => {
		expect(calculateIndividualIncome(form, draft)[payable]).toBe('1000.00');
		expect(validateReturnValues('1701', { ...draft, [cash]: '1.00' })[cash]).toMatch(/Item 32/);
		expect(validateReturnValues('1701', { ...draft, [check]: '1,001' })[check]).toMatch(/Item 32/);
		expect(validateReturnValues('1701', { ...draft, [other]: '999' })[other]).toMatch(/Item 32/);
		expect(validateReturnValues('1701', draft)[cash]).toBeUndefined();
		expect(validateReturnValues('1701', { ...draft, [cash]: '0', [check]: '0.00' })[cash]).toBeUndefined();
	});

	it('reconciles payment amounts after rounding to whole pesos', () => {
		const valid = { ...draft, [cash]: '300.30', [check]: '600.24', [other]: '99.50' };
		expect(calculateIndividualIncome(form, valid)[cash]).toBe('300');
		const errors = validateReturnValues('1701', valid);
		for (const amount of [cash, check, other]) expect(errors[amount]).toBeUndefined();
		expect(validateReturnValues('1701', { ...draft, [cash]: '1,00.01' })[cash]).toMatch(/amount/i);
	});

	it('checks optional payment dates against the calendar and permitted years', () => {
		const invalid = validateReturnValues('1701', { [cashDate]: '02/29/2017', [checkDate]: '12/31/1899', [otherDate]: '01/01/9999' });
		for (const date of [cashDate, checkDate, otherDate]) expect(invalid[date]).toMatch(/date/i);
		const valid = validateReturnValues('1701', { [cashDate]: '02/29/2016', [checkDate]: '01/01/1900' });
		for (const date of [cashDate, checkDate, otherDate]) expect(valid[date]).toBeUndefined();
	});

	it('exposes the 13 payable detail fields with distinct row and column labels', () => {
		const fields = incomeEditorFields(form);
		const payments = fields.filter(field => field.section === 'Part III - Details of Payment');
		expect(payments).toHaveLength(13);
		for (const field of payments) expect(incomePaymentFieldIds('1701').has(field.id)).toBe(false);
		expect(payments.find(field => field.id === cashDate)).toMatchObject({ item: '38', label: '38 Cash/Bank Debit Memo date', kind: 'date' });
		expect(payments.find(field => field.id === check)).toMatchObject({ item: '39', label: '39 Check amount', kind: 'money' });
		expect(incomeAmountDecimals(form)).toBe(0);
	});
});

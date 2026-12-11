import { describe, expect, it } from 'vitest';
import { sawtReturnRows } from '#lib/forms/sawt-return-rows.ts';

const legacyCredit = (index: number, name: string, applied: string, suffix = '') => ({
	[`txtPeriodCovered${suffix}${index}`]: '2023-01-20',
	[`txtNameAgent${suffix}${index}`]: name,
	[`txtIncomePayment${suffix}${index}`]: '1,000.00',
	[`txtTotalWithheld${suffix}${index}`]: '100.00',
	[`txtAppliedCurr${suffix}${index}`]: applied,
});

describe('SAWT rows projected from the return', () => {
	it.each(['2550M', '2550Q'])('uses only the amount applied on a %s legacy VAT claim', code => {
		const rows = sawtReturnRows(code, {
			'taxmate:vat:legacy:6:count': '2',
			...legacyCredit(0, 'Cedar Trading', '50'),
			...legacyCredit(1, 'Unused Claim', '0'),
			...legacyCredit(2, 'Stale Deleted Claim', '100'),
		}, 2023);
		expect(rows.map(row => row.values)).toEqual([{
			registered_name: 'Cedar Trading', income_payment: '1000.00', actual_amt_wthld: '50.00',
		}]);
	});

	it('includes government VAT only for withholding from 2021 and excludes advance VAT payments', () => {
		const values = {
			'taxmate:vat:legacy:7:count': '1', 'taxmate:vat:legacy:8:count': '1',
			...legacyCredit(0, 'Advance VAT', '100', 'Sch7'),
			...legacyCredit(0, 'Public Agency', '100', 'Sch8'),
		};
		expect(sawtReturnRows('2550Q', { ...values, txtPeriodCoveredSch80: '2020-12-31' }, 2021)).toEqual([]);
		expect(sawtReturnRows('2550Q', values, 2023).map(row => row.values.registered_name)).toEqual(['Public Agency']);
	});

	it('recovers revised VAT rows from imported values without a TaxMate row count', () => {
		const values = {
			txtNameWithHoldingAgent30: 'Cedar Trading', txtIncomePayment30: '2000', txtTotalTaxWithHeld30: '100',
			txtNameWithHoldingAgent32: 'Pine Trading', txtIncomePayment32: '3500', txtTotalTaxWithHeld32: '175',
		};
		expect(sawtReturnRows('2550Qv2024', values, 2025).map(row => row.values)).toEqual([
			{ registered_name: 'Cedar Trading', income_payment: '2000.00', actual_amt_wthld: '100.00' },
			{ registered_name: 'Pine Trading', income_payment: '3500.00', actual_amt_wthld: '175.00' },
		]);
	});

	it('includes monthly percentage tax rows only before 2018', () => {
		const values = {
			percentageCreditRows: '2',
			'frm2551m:txtNameOfWithAgent1': 'Cedar Trading', 'frm2551m:txtIncomePayments1': '1000',
			'frm2551m:txtTaxWithheld1': '300', 'frm2551m:txtApplied1': '30',
			'frm2551m:txtNameOfWithAgent2': 'Pine Trading', 'frm2551m:txtIncomePayments2': '500',
			'frm2551m:txtTaxWithheld2': '200', 'frm2551m:txtApplied2': '15',
		};
		expect(sawtReturnRows('2551M', values, 2017).map(row => row.values.actual_amt_wthld)).toEqual(['30.00', '15.00']);
		expect(sawtReturnRows('2551M', values, 2018)).toEqual([]);
	});

	it('gives identical claims distinct keys and preserves an agent’s key when preceding rows change', () => {
		const initial = sawtReturnRows('2550Q', {
			'taxmate:vat:legacy:6:count': '3',
			...legacyCredit(0, 'Cedar Trading', '20'),
			...legacyCredit(1, 'Cedar Trading', '20'),
			...legacyCredit(2, 'Pine Trading', '30'),
		}, 2023);
		const updated = sawtReturnRows('2550Q', {
			'taxmate:vat:legacy:6:count': '1',
			...legacyCredit(0, 'Pine Trading', '40'),
			txtIncomePayment0: '2,000.00',
		}, 2023);
		expect(new Set(initial.map(row => row.key)).size).toBe(3);
		expect(updated[0].key).toBe(initial[2].key);
	});

	it('does not invent detail for a return that records only a withholding total', () => {
		expect(sawtReturnRows('1701Qv2018', { 'frm1701q:txt58A': '500.00' }, 2025)).toEqual([]);
	});
});

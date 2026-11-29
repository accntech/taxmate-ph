import { describe, expect, it } from 'vitest';
import { vatForms } from '$lib/forms/business-tax/vat';

function form(code: string) {
	return vatForms.find((item) => item.code === code)!;
}

describe('VAT revision calculations', () => {
	it('computes monthly VAT and counts the prior return payment only on an amendment', () => {
		const monthly = form('2550M');
		const values = {
			'frm2550m:txtTax13A': '10000',
			'frm2550m:txtTax18E': '2000',
			'frm2550m:txtTax23D': '200',
			'frm2550m:txtTax23F': '50',
			'frm2550m:txtTax25A': '10',
		};
		expect(monthly.calculate(values)['frm2550m:txtTax26']).toBe('920.00');
		expect(monthly.calculate({ ...values, 'frm2550m:OptAmendedYN': 'Y' })['frm2550m:txtTax26']).toBe('720.00');
	});

	it('uses the credit applied in this return rather than the full withholding or payment', () => {
		const monthly = form('2550M');
		const values = {
			'frm2550m:txtTax13A': '10000',
			'frm2550m:txtTax17B': '20',
			'taxmate:vat:legacy:6:count': '1',
			txtTotalWithheld0: '50',
			txtAppliedCurr0: '30',
		};
		expect(monthly.calculate(values)).toMatchObject({
			'frm2550m:txtTax17B': '20',
			'frm2550m:txtTax23A': '30.00',
			'frm2550m:txtTax26': '1150.00',
		});
	});

	it('rejects a withholding schedule date outside the selected filing month', () => {
		const monthly = form('2550M');
		const values = {
			'frm2550m:txtYear': '2025',
			'frm2550m:RtnYear': '02',
			'taxmate:vat:legacy:6:count': '1',
			txtPeriodCovered0: '2025-01-31',
			txtNameAgent0: 'Example agent',
			txtIncomePayment0: '1000',
			txtTotalWithheld0: '50',
			txtAppliedCurr0: '30',
		};
		expect(monthly.validate?.(values)).toHaveProperty('txtPeriodCovered0', 'Enter a date within this return period.');
		expect(monthly.validate?.({ ...values, txtPeriodCovered0: '2025-02-01' })).toEqual({});
	});

	it('keeps February 2025 available as an optional monthly declaration and disables the historical government expense allocation', () => {
		const monthly = form('2550M');
		const values = {
			'frm2550m:txtYear': '2025',
			'frm2550m:RtnYear': '02',
			'frm2550m:txtTax13A': '10000',
			txtinputtaxSched4: '850',
		};
		expect(monthly.period(values)).toBe('2025-02');
		expect(monthly.validate?.(values)).toEqual({});
		expect(monthly.calculate(values)['frm2550m:txtTax20B']).toBe('0.00');
		expect(monthly.output?.(monthly.calculate(values)).txtinputtaxSched4).toBe('0.00');
		expect(monthly.calculate({ ...values, 'frm2550m:txtYear': '2020' })['frm2550m:txtTax20B']).toBe('150.00');
	});

	it('derives fiscal quarter boundaries across the calendar-year rollover and respects leap days', () => {
		const quarterly = form('2550Q');
		const values = {
			'frm2550q:optAmend': 'N',
			'frm2550q:RtnMonth': '11',
			'frm2550q:txtYear': '2024',
			'frm2550q:OptQuarter': '1',
		};
		expect(quarterly.calculate(values)).toMatchObject({
			'frm2550q:RtnPeriodFrom': '2023-12-01',
			'frm2550q:RtnPeriodTo': '2024-02-29',
		});
	});

	it('restores a short filing period when switching back from a regular quarter', () => {
		const quarterly = form('2550Q');
		const values = {
			'frm2550q:optAmend': 'Y',
			'frm2550q:txtYear': '2025',
			'frm2550q:OptQuarter': '1',
			'frm2550q:OptShortPrd': 'Y',
			'taxmate:vat:short-period-from': '2025-01-09',
			'taxmate:vat:short-period-to': '2025-02-24',
		};
		expect(quarterly.calculate(values)['frm2550q:RtnPeriodTo']).toBe('2025-02-24');
		const regular = quarterly.calculate({ ...values, 'frm2550q:OptShortPrd': 'N' });
		expect(regular['frm2550q:RtnPeriodTo']).toBe('2025-03-31');
		expect(quarterly.calculate({ ...regular, 'frm2550q:OptShortPrd': 'Y' })['frm2550q:RtnPeriodTo']).toBe('2025-02-24');
	});

	it('reconciles capital goods, exempt sales, and payment schedules in the April 2024 revision', () => {
		const revised = form('2550Qv2024');
		const values = {
			'frm2550qv2024:optAmend': 'Y',
			'frm2550qv2024:txtYearNo2': '2025',
			'frm2550qv2024:OptQuarter': '1',
			'frm2550qv2024:vatableSales': '10000',
			'frm2550qv2024:exemptSales': '10000',
			'frm2550qv2024:sched2InputTaxDirect': '20',
			'frm2550qv2024:sched2AmountInputTax': '80',
			'taxmate:vat:2024:1:count': '1',
			txtDatePurchase10: '2021-12-25',
			txtInputTax10: '600',
			txtRecognizedLife10: '10',
			'taxmate:vat:2024:3:count': '1',
			txtTotalTaxWithHeld30: '50',
			'taxmate:vat:2024:4:count': '1',
			txtAmountPaid40: '10',
			'taxmate:vat:2024:19:count': '1',
			'frm2550qv2024:totalTaxPayableNo19Description0': 'Credit certificate',
			'frm2550qv2024:totalTaxPayableNo19Amount0': '15',
		};
		expect(revised.calculate(values)).toMatchObject({
			sched1TotalBalPrev: '600.00',
			sched1TotalBalNext: '420.00',
			'frm2550qv2024:inputTaxAttr': '60.00',
			'frm2550qv2024:totalAllowInputTax': '120.00',
			'frm2550qv2024:totalTaxCredits': '75.00',
			'frm2550qv2024:totalPayable': '1005.00',
		});
	});

	it('carries EOPT output adjustments and deductible VAT on settled payables through the VAT payable', () => {
		const revised = form('2550Qv2024');
		const values = {
			'frm2550qv2024:vatableSales': '10000',
			'frm2550qv2024:lessOutputVat': '100',
			'frm2550qv2024:addOutputVat': '50',
			'frm2550qv2024:domesticPurchase': '5000',
			'frm2550qv2024:inputVatUnpaid': '60',
			'frm2550qv2024:addInputVat': '24',
		};
		expect(revised.output?.(revised.calculate(values))['frm2550qv2024:addInputVat']).toBe('-24.00');
		expect(revised.calculate(values)).toMatchObject({
			'frm2550qv2024:totalAdjOutput': '1150.00',
			'frm2550qv2024:adjDeductions': '36.00',
			'frm2550qv2024:totalAllowInputTax': '564.00',
			'frm2550qv2024:totalPayable': '586.00',
		});
	});
});

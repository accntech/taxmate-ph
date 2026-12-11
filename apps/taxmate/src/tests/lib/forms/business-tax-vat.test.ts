import { describe, expect, it } from 'vitest';
import { businessTaxSectionRows, getBusinessTaxForm, validateBusinessTax } from '#lib/forms/business-tax/index.ts';
import { vatForms } from '#lib/forms/business-tax/vat/vat.ts';
import { sawtReturnRows } from '#lib/forms/sawt-return-rows.ts';
import { businessTaxSubmissionRows } from '#lib/legacy/business-tax-submission-rows.ts';

function form(code: string) {
	return vatForms.find((item) => item.code === code)!;
}

describe('VAT revision calculations', () => {
	it('carries April 2024 schedule entries beyond 999 into totals, XML rows, and SAWT', () => {
		const revised = form('2550Qv2024');
		const countKey = 'taxmate:vat:2024:3:count';
		const values = {
			[countKey]: '1000',
			txtNameWithHoldingAgent3999: 'Last agent',
			txtIncomePayment3999: '1000',
			txtTotalTaxWithHeld3999: '50'
		};
		const section = revised.sections.find(section => section.repeat?.countKey === countKey)!;
		expect(businessTaxSectionRows(section, values)).toHaveLength(1000);
		expect(revised.calculate(values)['frm2550qv2024:creditableVat']).toBe('50.00');
		expect(businessTaxSubmissionRows(revised.code, values).tblFormSched3Table)
			.toContainEqual(['txtNameWithHoldingAgent3999', 'Last agent']);
		expect(sawtReturnRows(revised.code, values, 2025)[0].values.actual_amt_wthld).toBe('50.00');
	});

	it.each(['19', '42', '47', '56'])('requires a nonzero amount for a specified April 2024 Item %s', (item) => {
		const revised = form('2550Qv2024');
		const amount = `frm2550qv2024:totalTaxPayableNo${item}Amount0`;
		const values = {
			[`taxmate:vat:2024:${item}:count`]: '1',
			[`frm2550qv2024:totalTaxPayableNo${item}Description0`]: 'Other',
			[amount]: '0.00'
		};
		expect(validateBusinessTax(revised, values)[amount]).toBeTruthy();
		expect(validateBusinessTax(revised, { ...values, [amount]: '50' })[amount]).toBeUndefined();
	});

	it.each([
		['1', 'txtDatePurchase10', '2021-02-29', '2020-02-29'],
		['3', 'txtDateCovered30', '2025-02-29', '2025-02-28'],
		['3', 'txtDateCovered3To0', '2025-02-29', '2025-02-28'],
		['4', 'txtDate40', '2025-02-29', '2025-02-28'],
		['4', 'txtDate4To0', '2025-02-29', '2025-02-28'],
	])('checks that dates in April 2024 Schedule %s are real calendar dates', (schedule, key, invalid, valid) => {
		const revised = form('2550Qv2024');
		const values = {
			'frm2550qv2024:txtYearNo2': '2025',
			'frm2550qv2024:optAmend': 'Y',
			'frm2550qv2024:OptQuarter': '1',
			[`taxmate:vat:2024:${schedule}:count`]: '1'
		};
		expect(validateBusinessTax(revised, { ...values, [key]: invalid })[key]).toBeTruthy();
		expect(validateBusinessTax(revised, { ...values, [key]: valid })[key]).toBeUndefined();
	});

	it.each(['txtAmountPurchase10', 'txtInputTax10'])('rejects a zero amount for April 2024 Schedule 1 field %s', (key) => {
		const revised = form('2550Qv2024');
		const values = { 'taxmate:vat:2024:1:count': '1' };
		expect(validateBusinessTax(revised, { ...values, [key]: '0.00' })[key]).toBeTruthy();
		expect(validateBusinessTax(revised, { ...values, [key]: '50.00' })[key]).toBeUndefined();
	});

	it('limits April 2024 Schedule 1 estimated life to 60 months', () => {
		const revised = form('2550Qv2024');
		const values = {
			'taxmate:vat:2024:1:count': '1', txtDatePurchase10: '2021-02-28',
			txtRecognizedLife10: '60', txtEstimatedLife10: '61',
		};
		expect(validateBusinessTax(revised, values).txtEstimatedLife10).toBeTruthy();
		expect(validateBusinessTax(revised, { ...values, txtEstimatedLife10: '60' }).txtEstimatedLife10).toBeUndefined();
	});

	it.each(['2550M', '2550Q'])('validates the historical %s Schedule 3 useful-life limits', (code) => {
		const definition = form(code);
		const values = {
			'taxmate:vat:legacy:3A:count': '1', txtDatePurchased3A0: '2020-02-01',
			txtAmt3A0: '1,000,000.01',
			'taxmate:vat:legacy:3B:count': '1', txtDatePurchased3B0: '2019-02-01',
			txtEstLife3A0: '1000', txtEstLife3B0: '999', txtRecogLife3B0: '61',
		};
		expect(validateBusinessTax(definition, values)).toMatchObject({
			txtEstLife3A0: expect.any(String), txtRecogLife3B0: expect.any(String),
		});
		const valid = validateBusinessTax(definition, { ...values, txtEstLife3A0: '999', txtRecogLife3B0: '60' });
		expect(valid.txtEstLife3A0).toBeUndefined();
		expect(valid.txtRecogLife3B0).toBeUndefined();
	});

	it.each([
		['2550M', { 'frm2550m:txtYear': '2020', 'frm2550m:RtnYear': '02' }],
		['2550Q', { 'frm2550q:txtYear': '2020', 'frm2550q:optAmend': 'Y', 'frm2550q:OptQuarter': '1' }],
	] as const)('requires a historical %s Schedule 3A aggregate at the applicable threshold', (code, period) => {
		const definition = form(code);
		const values = {
			...period,
			'taxmate:vat:legacy:3A:count': '2',
			txtDatePurchased3A0: '2020-02-01', txtDatePurchased3A1: '2020-02-29',
			txtDescription3A0: 'Equipment A', txtDescription3A1: 'Equipment B',
			txtAmt3A0: '500,000.00', txtAmt3A1: '500,000.00',
			txtEstLife3A0: '60', txtEstLife3A1: '60',
		};
		expect(validateBusinessTax(definition, values).txtAmt3A0).toBeTruthy();
		expect(validateBusinessTax(definition, { ...values, txtAmt3A1: '500,000.01' }).txtAmt3A0).toBeUndefined();
	});

	it.each([
		['2550M', 'frm2550m:txtRDOCode'], ['2550Q', 'frm2550q:txtRDOCode'],
		['2550Qv2024', 'frm2550qv2024:txtRDOCode'], ['2552v2018', 'frm2552:txtPg1I5RDO']
	])('checks the RDO selected for %s against the shared registration codes', (code, key) => {
		const definition = getBusinessTaxForm(code)!;
		expect(validateBusinessTax(definition, { [key]: '000' })[key]).toBeTruthy();
		expect(validateBusinessTax(definition, { [key]: '17A' })[key]).toBeUndefined();
	});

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

	it.each([
		['2550M', { 'frm2550m:txtYear': '2020', 'frm2550m:RtnYear': '02' }],
		['2550Q', { 'frm2550q:txtYear': '2020', 'frm2550q:optAmend': 'Y', 'frm2550q:OptQuarter': '1' }],
	] as const)('enforces the historical monthly Schedule 2 capital-goods limit on %s', (code, period) => {
		const definition = form(code);
		const values = {
			...period,
			'taxmate:vat:legacy:2:count': '2',
			txtDatePurchased0: '2020-02-01',
			txtDatePurchased1: '2020-02-29',
			txtDescription0: 'Equipment A',
			txtDescription1: 'Equipment B',
			txtAmt0: '500,000.00',
			txtAmt1: '500,000.00',
		};
		const overLimit = { ...values, txtAmt1: '500,000.01' };
		expect(validateBusinessTax(definition, overLimit)).toMatchObject({
			txtAmt0: expect.stringContaining('₱1 million'),
			txtAmt1: expect.stringContaining('₱1 million'),
		});
		expect(validateBusinessTax(definition, values).txtAmt1).toBeUndefined();
		if (code === '2550Q') {
			expect(validateBusinessTax(definition, { ...overLimit, txtDatePurchased1: '2020-03-01' }).txtAmt1).toBeUndefined();
		}
	});

	it('does not apply the historical deferred VAT threshold to 2022 capital goods', () => {
		const monthly = form('2550M');
		expect(validateBusinessTax(monthly, {
			'frm2550m:txtYear': '2022',
			'frm2550m:RtnYear': '02',
			'taxmate:vat:legacy:2:count': '1',
			txtDatePurchased0: '2022-02-01',
			txtDescription0: 'Equipment',
			txtAmt0: '1,000,000.01',
		}).txtAmt0).toBeUndefined();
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

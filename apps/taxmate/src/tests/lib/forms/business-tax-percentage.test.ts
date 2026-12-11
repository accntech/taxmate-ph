import { describe, expect, it, vi } from 'vitest';
import { validateBusinessTax } from '#lib/forms/business-tax/index.ts';
import { percentageForms } from '#lib/forms/business-tax/percentage/percentage.ts';
import type { Values } from '#lib/forms/business-tax/types.ts';

const form = (code: string) => percentageForms.find((candidate) => candidate.code === code)!;
const quarterly = 'frm2551Qv2018:';
function quarter(year: string, number: string, index: string): Values {
	return {
		[quarterly + 'forThe']: 'Y',
		[quarterly + 'rtnMonth']: '12',
		[quarterly + 'txtYear']: year,
		[quarterly + 'qtr']: number,
		[quarterly + 'taxRate']: '1',
		drpATC1: index,
		txtATCAmt1: '10000'
	};
}

describe('percentage tax form revisions', () => {
	it('does not validate historical payment details as editor inputs', () => {
		const paymentAmount = quarterly + 'txtAmount25';
		const values = { ...quarter('2023', '3', '1'), [paymentAmount]: 'invalid legacy amount' };

		expect(validateBusinessTax(form('2551Qv2018'), values)).not.toHaveProperty(paymentAmount);
		expect(form('2551Qv2018').calculate(values)[paymentAmount]).toBe('invalid legacy amount');
	});

	it('exposes the revisions carried in the 7.9.6.2 picker', () => {
		expect(percentageForms.map((item) => item.code).sort()).toEqual([
			'2551',
			'2551M',
			'2551Qv2018',
			'2552',
			'2552v2018',
			'2553'
		]);
	});
	it.each([
		['2020', '2', '1', '300.00'],
		['2020', '3', '23', '100.00'],
		['2023', '2', '23', '100.00'],
		['2023', '3', '1', '300.00']
	])('computes Section 116 for %s quarter %s', (year, number, index, expected) => {
		const values = quarter(year, number, index);
		expect(form('2551Qv2018').calculate(values)[quarterly + 'txt24']).toBe(expected);
	});
	it('rejects use of the temporary 1% rate after June 2023 and accepts both rates in a fiscal quarter spanning June and July', () => {
		const definition = form('2551Qv2018');
		expect(definition.validate!(quarter('2023', '3', '23')).drpATC1).toBeTruthy();
		const transition = {
			...quarter('2023', '4', '23'),
			[quarterly + 'forThe']: 'N',
			[quarterly + 'rtnMonth']: '07',
			drpATC2: '1',
			txtATCAmt2: '1000'
		};
		expect(definition.validate!(transition).drpATC1).toBeUndefined();
		expect(definition.validate!(transition).drpATC2).toBeUndefined();
		expect(definition.calculate(transition)[quarterly + 'txt14']).toBe('130.00');
	});
	it('excludes inactive amendment credits and zeroes amounts under the 8% election', () => {
		const definition = form('2551Qv2018');
		const values = {
			...quarter('2023', '1', '23'),
			[quarterly + 'txt15']: '10',
			[quarterly + 'txt16']: '25',
			[quarterly + 'txt20']: '1'
		};
		expect(definition.calculate(values)[quarterly + 'txt24']).toBe('91.00');
		expect(definition.calculate({ ...values, [quarterly + 'amendedRtn']: 'Y' })[quarterly + 'txt24']).toBe('66.00');
		expect(definition.calculate({ ...values, [quarterly + 'taxRate']: '2' })[quarterly + 'txt24']).toBe('0.00');
	});
	it('calculates legacy quarterly ATC rows and applies the correct amendment item', () => {
		const definition = form('2551');
		expect(
			definition.calculate({
				'frm2551:txtTax14B': 'PT010',
				'frm2551:txtTax14C': '2000',
				'frm2551:txtTax20A': '20',
				'frm2551:txtTax20B': '50'
			})[definition.amount]
		).toBe('40.00');
	});
	it('sums amount applied on the monthly withholding schedule', () => {
		const definition = form('2551M');
		const values = {
			atcCode1: 'PT010',
			txtTaxableAmount1: '10000',
			'frm2551m:txtTaxWithheld1': '60',
			'frm2551m:txtApplied1': '45'
		};
		expect(definition.calculate(values)['frm2551m:txt20A']).toBe('45.00');
		expect(definition.calculate(values)[definition.amount]).toBe('255.00');
	});
	it('applies prior payments in item 20A of the special laws revision only on amendment', () => {
		const definition = form('2553');
		const values = {
			'frm2553:txt14B': 'OT010',
			'frm2553:txt14C': '1000',
			'frm2553:txt20A': '7',
			'frm2553:txt20B': '10'
		};
		expect(definition.calculate(values)[definition.amount]).toBe('40.00');
		expect(definition.calculate({ ...values, 'frm2553:optAmended': 'Y' })[definition.amount]).toBe('33.00');
	});
	it.each([
		['06', '30', '2025', '600.00'],
		['07', '01', '2025', '100.00']
	])('computes stock tax at the transaction date %s/%s/%s', (month, day, year, expected) => {
		const definition = form('2552v2018');
		const values = {
			'frm2552:rdoPg1I11Transaction': 'LSE',
			'frm2552:txtPg1I1Month': month,
			'frm2552:txtPg1I1Day': day,
			'frm2552:txtPg1I1Year': year,
			'frm2552:txtPg2Pt5Sch1Date1': year + '-' + month + '-' + day,
			'frm2552:txtPg2Pt5Sch1TaxBase1': '100000'
		};
		expect(definition.calculate(values)[definition.amount]).toBe(expected);
	});
	it('calculates the February 2010 primary-offering tier from the share ratio and transaction proceeds', () => {
		const definition = form('2552');
		const values = {
			'frm2552:OptTransaction': 'Y',
			'frm2552:txtMonth1': '02',
			'frm2552:txtDate': '01',
			'frm2552:txtForYr': '2010',
			'frm2552:txt11A': '30',
			'frm2552:txt11B': '100',
			txtTaxableBase1: '100000',
			selTaxRate1: '2'
		};
		expect(definition.calculate(values)[definition.amount]).toBe('2000.00');
	});
});

describe('filing states and transaction validation', () => {
	it.each([
		['2551', 'frm2551:txtYear', '1900'],
		['2551M', 'frm2551m:txtYear', '1900'],
		['2551Qv2018', 'frm2551Qv2018:txtYear', '2018'],
		['2553', 'frm2553:txtYearEnded', '1900'],
	])('validates the year-ended lower bound for %s', (code, year, firstYear) => {
		const definition = form(code);
		expect(validateBusinessTax(definition, { [year]: String(Number(firstYear) - 1) })[year]).toBeTruthy();
		expect(validateBusinessTax(definition, { [year]: firstYear })[year]).toBeUndefined();
	});

	it('allows the monthly return year end up to the following year', () => {
		vi.useFakeTimers().setSystemTime(new Date('2016-10-01T00:00:00Z'));
		try {
			const definition = form('2551M');
			const year = 'frm2551m:txtYear';
			expect(validateBusinessTax(definition, { [year]: '2017' })[year]).toBeUndefined();
			expect(validateBusinessTax(definition, { [year]: '2018' })[year]).toBeTruthy();
		} finally {
			vi.useRealTimers();
		}
	});

	it.each([
		['2551', 'frm2551:txtLineofBus'],
		['2551M', 'frm2551m:txtLineOfBusiness'],
		['2553', 'frm2553:txtDescription'],
	])('requires the line of business when validating %s', (code, field) => {
		const definition = form(code);
		expect(validateBusinessTax(definition, {})[field]).toBeTruthy();
		expect(validateBusinessTax(definition, { [field]: 'Services' })[field]).toBeUndefined();
	});

	it.each([
		['2551', 'frm2551:txtTax14B', 'frm2551:txtTax14C', 'PT010'],
		['2553', 'frm2553:txt14B', 'frm2553:txt14C', 'OT010'],
	])('requires the taxable amount only when an ATC is selected on %s', (code, atc, amount, selected) => {
		const definition = form(code);
		expect(validateBusinessTax(definition, { [atc]: selected, [amount]: '0.00' })[amount]).toBeTruthy();
		expect(validateBusinessTax(definition, { [atc]: selected, [amount]: '50.00' })[amount]).toBeUndefined();
		expect(validateBusinessTax(definition, {})[atc]).toBeUndefined();
	});

	it('rejects pre-1900 transaction dates on the legacy stock form', () => {
		const definition = form('2552');
		const values = { 'frm2552:txtMonth1': '01', 'frm2552:txtDate': '01', 'frm2552:txtForYr': '1899' };
		expect(validateBusinessTax(definition, values)['frm2552:txtForYr']).toBeTruthy();
		expect(validateBusinessTax(definition, { ...values, 'frm2552:txtForYr': '1900' })['frm2552:txtForYr']).toBeUndefined();
	});

	it('permits an individual starting in the third quarter to elect 8% in the initial return', () => {
		const definition = form('2551Qv2018');
		const v = {
			...quarter('2024', '3', '1'),
			[quarterly + 'taxRate']: '2',
			percentageTaxpayerClassification: 'I'
		};
		expect(definition.calculate(v)[definition.amount]).toBe('0.00');
		expect(definition.calculate({ ...v, percentageTaxpayerClassification: 'N' })[definition.amount]).toBe('300.00');
	});
	it('uses actual trade dates on the revised stock schedule', () => {
		const definition = form('2552v2018');
		const v = {
			'frm2552:rdoPg1I11Transaction': 'LSE',
			'frm2552:txtPg1I1Month': '07',
			'frm2552:txtPg1I1Day': '01',
			'frm2552:txtPg1I1Year': '2025',
			'frm2552:txtPg2Pt5Sch1Date1': '2025-06-30',
			'frm2552:txtPg2Pt5Sch1TaxBase1': '100000',
			'frm2552:txtPg2Pt5Sch1Seller1': 'Seller',
			'frm2552:txtPg2Pt5Sch1Buyer1': 'Buyer',
			'frm2552:txtPg2Pt5Sch1Corp1': 'Issuer',
			'frm2552:txtPg2Pt5Sch1NumShares1': '25'
		};
		expect(definition.validate!(v)['frm2552:txtPg2Pt5Sch1Date1']).toBeUndefined();
		expect(definition.calculate(v)[definition.amount]).toBe('600.00');
		expect(
			definition.validate!({ ...v, 'frm2552:txtPg2Pt5Sch1TaxBase1': '0' })['frm2552:txtPg2Pt5Sch1TaxBase1']
		).toBeTruthy();
	});
	it('rejects a future transaction date', () => {
		const definition = form('2552');
		const v = {
			'frm2552:txtMonth1': '01',
			'frm2552:txtDate': '01',
			'frm2552:txtForYr': '2999'
		};
		expect(definition.validate!(v)['frm2552:txtForYr']).toBeTruthy();
	});
	it('computes the bracket on either side of one-third without truncating the ratio', () => {
		const definition = form('2552v2018');
		const v = {
			'frm2552:rdoPg1I11Transaction': 'Primary',
			'frm2552:txtPg1I1Month': '03',
			'frm2552:txtPg1I1Day': '15',
			'frm2552:txtPg1I1Year': '2019',
			'frm2552:txtPg1Pt1I12NumOfShare': '100',
			'frm2552:txtPg1Pt1I12TotShare': '300',
			'frm2552:txtPg2Pt5Sch2TaxBase1': '12345'
		};
		expect(definition.calculate(v)[definition.amount]).toBe('247.00');
		expect(definition.calculate({ ...v, 'frm2552:txtPg1Pt1I12NumOfShare': '101' })[definition.amount]).toBe('123.00');
	});
});

describe('percentage tax revision compatibility', () => {
	it('limits the monthly return to periods before January 2018', () => {
		const definition = form('2551M');
		const check = (year: string) =>
			definition.validate!({
				'frm2551m:txtNo3Year': year,
				'frm2551m:ReturnMonth': '01'
			});
		expect(check('2017')['frm2551m:txtNo3Year']).toBeUndefined();
		expect(check('2018')['frm2551m:txtNo3Year']).toMatch(/quarterly/i);
	});
	it('preserves the selected economic-zone description and custom statutory rate for reporting', () => {
		const definition = form('2553');
		const v = {
			'frm2553:txt14B': 'OT011-zone',
			'frm2553:txt14C': '1000',
			'frm2553:txt15B': 'OT012',
			'frm2553:txt15C': '10000',
			'frm2553:txt15DOverride': '1.25'
		};
		const result = definition.output!(definition.calculate(v));
		expect(result['frm2553:txt14B']).toBe('OT011-zone');
		expect(result[definition.amount]).toBe('175.00');
	});
});

it.each([
	['2009', 'PT120', '5.00'],
	['2017', 'PT120', '2.00'],
	['2009', 'PT130', '10.00'],
	['2017', 'PT130', '4.00']
])('applies insurance tax law to the monthly period %s for %s', (year, atc, rate) => {
	const v = {
		'frm2551m:txtNo3Year': year,
		'frm2551m:ReturnMonth': '03',
		atcCode1: atc,
		txtTaxableAmount1: '1000'
	};
	expect(form('2551M').calculate(v).txtTaxRate1).toBe(rate);
});

describe('January 2018 stock return', () => {
	const definition = form('2552v2018');
	it('requires and retains an overpayment disposition when Item 20 is negative despite a positive Item 25', () => {
		const disposition = 'frm2552:rdoPg1Overpayment';
		const credit = 'frm2552:txtPg1P2I18CredTaxWthhld';
		const values = {
			'frm2552:rdoPg1I11Transaction': 'LSE',
			'frm2552:txtPg1I1Month': '01',
			'frm2552:txtPg1I1Day': '01',
			'frm2552:txtPg1I1Year': '2020',
			[credit]: '50',
			'frm2552:txtPg1P2I21Surcharge': '100'
		};
		expect(definition.calculate(values)[definition.amount]).toBe('50.00');
		expect(validateBusinessTax(definition, values)[disposition]).toBeTruthy();
		const selected = { ...values, [disposition]: 'Y' };
		expect(validateBusinessTax(definition, selected)[disposition]).toBeUndefined();
		expect(definition.output!(definition.calculate(selected))[disposition]).toBe('Y');
		expect(definition.calculate({ ...selected, [credit]: '0' })[disposition]).toBe('');
	});
	it('includes additional-sheet entries for Parts IV and VI in validation and output', () => {
		const values = {
			stockSummaryRows: '6',
			stockExemptRows: '6',
			'frm2552:txtPg2P4I6TransClass': 'Exempt sale',
			'frm2552:txtPg2Pt6Seller6': 'Seller six'
		};
		const errors = definition.validate!(values);
		expect(errors['frm2552:txtPg2P4I6Amount']).toBeTruthy();
		expect(errors['frm2552:txtPg2Pt6Buyer6']).toBeTruthy();
		const output = definition.output!(values);
		expect(output['frm2552:txtPg2P4I6TransClass']).toBe('Exempt sale');
		expect(output['frm2552:txtPg2Pt6Seller6']).toBe('Seller six');
	});
	it('maps each five-line schedule to its printed total and Part II item', () => {
		for (const n of [1, 2, 3]) {
			const schedule = definition.sections.find((s) => s.repeat?.countKey === 'stockTradeRows' + n)!;
			expect(schedule.repeat?.initial).toBe(5);
			expect(schedule.columns).toEqual([
				'Date (MM/DD/YYYY)',
				'Seller',
				'Buyer',
				'Issuing corporation',
				'Number of shares',
				'Tax base',
				'Tax rate',
				'Tax due'
			]);
			expect(schedule.fields[0].label).toBe('6 Total tax due (to Part II, item ' + (12 + n) + ')');
		}
		const v = definition.calculate({
			'frm2552:rdoPg1I11Transaction': 'LSE',
			'frm2552:txtPg2Pt5Sch1Date5': '2018-10-15',
			'frm2552:txtPg2Pt5Sch1TaxBase5': '10000'
		});
		expect(v['frm2552:txtPg2Pt5Sch1TaxDueTot']).toBe('60.00');
		expect(v['frm2552:txtPg1P2I13TaxDue']).toBe('60.00');
	});
});

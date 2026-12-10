import { describe, expect, it } from 'vitest';
import { businessTaxFields, getBusinessTaxForm } from '$lib/forms/business-tax';
import { corporateFields, getCorporateIncomeForm } from '$lib/forms/corporate-income';
import { getIndividualIncomeForm } from '$lib/forms/individual-income';
import { sawtCreditOptions, sawtCreditTarget, sawtCreditTotals } from '$lib/forms/sawt-credit-totals';

const ids = (form: string, values = {}) => sawtCreditOptions(form, values).map(option => option.value);

describe('return withholding total targets', () => {
	it('separates annual taxpayer and joint-filing spouse claims by period', () => {
		expect(ids('1701A', { 'frm1701A:optFilingStatus': 'Joint' })).toEqual([
			'frm1701A:txt60A', 'frm1701A:txt59A', 'frm1701A:txt60B', 'frm1701A:txt59B'
		]);
		expect(ids('1701A')).toEqual(['frm1701A:txt60A', 'frm1701A:txt59A']);
	});

	it('includes June 1701 activity inputs only for active filers and selected regimes', () => {
		const selected = { 'frm1701:rdoPg1Pt1I23IncomeSpecial': 'Yes', 'frm1701:txtAttachmentTypes': 'EX0,SP2' };
		expect(ids('1701', selected)).toEqual([
			'frm1701:txtPg9Sc9I4TaxPayerC1', 'frm1701:txtPg9Sc9I3TaxPayerC1',
			'frm1701:txtPg5mScJI4CreditableTaxFourthQuarterC1SP1', 'frm1701:txtPg5mScJI3CreditableTaxThreeQuartersC1SP1',
			'frm1701:txtPg5mScJI4CreditableTaxFourthQuarterC1SP2', 'frm1701:txtPg5mScJI3CreditableTaxThreeQuartersC1SP2'
		]);
	});

	it('leaves quarterly prior credits and mixed-regime calculated totals to the return', () => {
		expect(ids('1702Qv2018C')).toEqual(['frm1702q:Sched4:txtTax5']);
		expect(ids('1701Qv2018', { 'income:useSavedSpouse': 'Y', 'frm1701q:optSpouseType_3': 'Compensation' }))
			.toEqual(['frm1701q:txt58A']);
		expect(ids('1702MXv2018')).toEqual([
			'frm1702MX:txtPg2Sc3It25C', 'frm1702MX:txtPg2Sc3It24C',
			'frm1702MX:txtPg2Sc3It25B', 'frm1702MX:txtPg2Sc3It24B',
			'frm1702MX:txtPg2Sc3It25A', 'frm1702MX:txtPg2Sc3It24A'
		]);
	});

	it('excludes native detail schedules, salary withholding, and the inapplicable 8% percentage-tax return', () => {
		for (const form of ['2550M', '2550Q', '2550Qv2024', '2551M', '1700', '1700v2018', '1702EX']) expect(ids(form)).toEqual([]);
		expect(ids('2551Qv2018')).toEqual(['frm2551Qv2018:txt15']);
		expect(ids('2551Qv2018', { 'frm2551Qv2018:taxRate': '2' })).toEqual([]);
	});

	it.each([
		'1701', '1701v2018', '1701A', '1701MS', '1701Q', '1701Qv2018',
		'1702EXv2018', '1702EXv2018C', '1702MX', '1702MXv2018', '1702MXv2018C', '1702RT', '1702RTv2018', '1702RTv2018C',
		'1702Q', '1702Qv2008C', '1702Qv2018C', '2551', '2551Qv2018', '2553'
	])('maps %s to fields in its own form definition', formCode => {
		const income = getIndividualIncomeForm(formCode);
		const corporate = getCorporateIncomeForm(formCode);
		const business = getBusinessTaxForm(formCode);
		const fields = income?.fields ?? (corporate && corporateFields(corporate)) ?? (business && businessTaxFields(business));
		const targets = ids(formCode);
		expect(targets.length).toBeGreaterThan(0);
		for (const id of targets) expect(fields?.some(field => field.id === id), id).toBe(true);
	});
});

describe('itemized totals', () => {
	const options = [
		{ value: 'current', label: 'This quarter' },
		{ value: 'prior', label: 'Previous quarter' }
	];
	const entry = (amount: string, returnCreditField?: string) => ({ values: { actual_amt_wthld: amount }, returnCreditField });

	it('sums amounts exactly by assigned line and zeros empty lines', () => {
		expect(sawtCreditTotals(options, [entry('0.10', 'prior'), entry('0.20', 'prior')]))
			.toEqual({ current: '0.00', prior: '0.30' });
		expect(sawtCreditTotals(options, [])).toEqual({ current: '0.00', prior: '0.00' });
	});

	it('accepts an unassigned old record only when exactly one return amount applies', () => {
		expect(sawtCreditTarget(options.slice(0, 1), entry('100'))).toBe('current');
		expect(sawtCreditTarget(options, entry('100'))).toBeUndefined();
		expect(sawtCreditTotals(options, [entry('100', 'other')])).toBeUndefined();
	});
});

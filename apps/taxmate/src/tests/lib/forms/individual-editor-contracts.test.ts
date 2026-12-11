import { expect, test } from 'vitest';

import { calculateIndividualIncome, getIndividualIncomeForm, validateIndividualIncome } from '#lib/forms/individual-income/index.ts';
import { incomeEditorPageTitle, incomeEditorRowGroups, type IncomeEditorField } from '#lib/forms/individual-income/editor/editor-layout.ts';
import { requires1701SpecialDeductionDetails, validate1701ScheduleRow } from '#lib/forms/individual-income/form-1701/annual-1701-schedule-validation.ts';
import { isRevisedActivityRollupField } from '#lib/forms/individual-income/form-1701/annual-activity-calculations.ts';
import { juneActivityCountId, juneActivityElection, juneActivityRegimeId, juneActivitySlots, validateJuneActivities } from '#lib/forms/individual-income/form-1701/annual-june-activities.ts';
import { incomeIncludesSpouse } from '#lib/forms/individual-income/profile-fields.ts';
import { quarterlyTaxReliefPatch } from '#lib/forms/individual-income/quarterly.ts';
import { msSpecialDeductionFields, msSpecialDeductionIndices } from '#lib/forms/individual-income/short-returns/annual-1701ms-special-deductions.ts';
import { isShortAnnualEligibilityInput } from '#lib/forms/individual-income/short-returns/annual-short.ts';
import { clear1701MSOverpayment, is1701MSOverpaymentField, overpaymentOptions1701MS } from '#lib/forms/individual-income/short-returns/form-1701ms-overpayment.ts';

function field(id: string, column: string, rowKey: string, kind = 'text'): IncomeEditorField {
	return { id, label: column, column, rowKey, kind, section: 'Sample', page: '1', options: [], maxLength: null, choiceLabels: {} };
}

test('keeps compatible schedule columns together and retains page titles', () => {
	const groups = incomeEditorRowGroups([
		field('a', 'Amount', 'first'),
		field('b', 'Description', 'second'), field('c', 'Amount', 'second'),
		field('d', 'Description', 'third'),
		field('e', 'Other', 'fourth')
	]);
	expect(groups.map(({ columns }) => columns)).toEqual([['Description', 'Amount'], ['Other']]);
	expect(groups[0].rows.map(row => row.key)).toEqual(['first', 'second', 'third']);
	expect(incomeEditorPageTitle(getIndividualIncomeForm('1701')!, '8')).toBe('Special deductions and loss carryover');
	expect(incomeEditorPageTitle(getIndividualIncomeForm('1701v2018')!, '1mTYPE')).toBe('Activity profile and income');
});

test('preserves the short annual eligibility fields and 1701-MS split clear patch', () => {
	expect(isShortAnnualEligibilityInput('1701A', 'frm1701A:txt47A')).toBe(true);
	expect(isShortAnnualEligibilityInput('1701MS', 'frm1701MS:txtSalesRevenuesFeesANo19a')).toBe(true);
	expect(isShortAnnualEligibilityInput('1701', 'frm1701:txt47A')).toBe(false);
	const fields = clear1701MSOverpayment();
	expect(Object.keys(fields)).toHaveLength(6);
	for (const option of overpaymentOptions1701MS) {
		expect(is1701MSOverpaymentField(option.choice)).toBe(true);
		expect(is1701MSOverpaymentField(option.amount)).toBe(true);
		expect(fields[option.choice]).toBe('');
		expect(fields[option.amount]).toBe('');
	}
	expect(is1701MSOverpaymentField('frm1701MS:txtYearNo1')).toBe(false);
});

test('orders stored special deductions and uses the filer-specific field namespace', () => {
	const values = {
		'frm1701MS:sched410A2:Amount2': '10',
		'frm1701MS:sched410A2:Description1': 'Example',
		'frm1701MS:sched410A2:LegalBasis2': 'Basis'
	};
	expect(msSpecialDeductionIndices(values, true)).toEqual([1, 2]);
	expect(msSpecialDeductionFields({ ...field('total', 'Amount', '1'), person: 'spouse' }, 'Deductions', 2)
		.map(item => item.id)).toEqual([
		'frm1701MS:sched410A2:Description2', 'frm1701MS:sched410A2:LegalBasis2', 'frm1701MS:sched410A2:Amount2'
	]);
});

test('preserves the quarterly tax relief patch for toggles and inactive amount choices', () => {
	const toggle = 'frm1701q:j_id217';
	const relief = 'frm1701q:txtTaxRelief25';
	expect(quarterlyTaxReliefPatch({}, toggle, 'Y')).toEqual({ [toggle]: 'Y', [relief]: '1' });
	expect(quarterlyTaxReliefPatch({ [toggle]: 'Y' }, relief, '2')).toEqual({ [relief]: '2' });
	expect(quarterlyTaxReliefPatch({}, relief, '2')).toEqual({ [relief]: '0' });
	expect(quarterlyTaxReliefPatch({}, 'outside', '2')).toBeUndefined();
});

test('validates the elected revised activity and preserves its rollup recognition', () => {
	const p = 'frm1701:';
	const form = getIndividualIncomeForm('1701v2018')!;
	const values = { [p + 'rdoPg1m']: '2', [p + 'rdoPg1I19IncomeExempt']: 'Yes' };
	const validation = validateIndividualIncome(form, values);
	expect(Object.keys(validation).length).toBeGreaterThan(0);
	expect(isRevisedActivityRollupField(p + 'txtPg1mI1CSchdB')).toBe(false);
	expect(isRevisedActivityRollupField('outside')).toBe(false);
});

test('keeps numbered June activities ordered and requires an amount when a description was entered', () => {
	const prefix = 'frm1701:';
	const values = {
		[juneActivityElection.Exempt.C1]: 'Yes',
		[juneActivityCountId]: 'EX0,SP0',
		[juneActivityRegimeId.replace(/TYPE$/, 'EX10')]: 'Exempt',
		[juneActivityRegimeId.replace(/TYPE$/, 'EX2')]: 'Exempt',
		[prefix + 'txtPg2mScEI1DescriptionC1EX2']: 'Other income'
	};
	expect(juneActivitySlots(values, false).map(slot => slot.slot)).toEqual(['EX2', 'EX10']);
	expect(validateJuneActivities(values, false)[prefix + 'txtPg2mScEI1C2EX2']).toMatch(/greater than zero/);
	const removed = { ...values };
	delete removed[prefix + 'txtPg2mScEI1DescriptionC1EX2'];
	removed[juneActivityRegimeId.replace(/TYPE$/, 'EX10')] = 'Removed';
	removed[juneActivityRegimeId.replace(/TYPE$/, 'EX2')] = 'Removed';
	expect(juneActivitySlots(removed, false).map(slot => slot.slot)).toEqual(['EX11']);
});

test('preserves 1701 drawer errors for described deductions and duplicate carryover years', () => {
	const fields = [
		field('description', 'Description', 'deduction'),
		field('basis', 'Legal basis', 'deduction'),
		field('amount', 'Amount', 'deduction', 'money')
	];
	expect(requires1701SpecialDeductionDetails('1701v2018')).toBe(true);
	expect(validate1701ScheduleRow({
		code: '1701v2018', fields, scheduleFields: fields,
		values: { description: 'Special deduction' }, calculated: {}, adding: false
	})).toMatchObject({ basis: 'Enter the legal basis for the special deduction.', amount: 'Enter a deduction amount greater than zero.' });
	expect(validate1701ScheduleRow({
		code: '1701v2018', fields, scheduleFields: fields,
		values: { amount: '10' }, calculated: {}, adding: false
	})).toEqual({ description: 'Enter the special deduction description.', basis: 'Enter the legal basis for the special deduction.' });
	const year = field('year', 'Year incurred', 'loss');
	const loss = field('loss', 'Net operating loss', 'loss', 'money');
	const applied = field('applied', 'Applied this year', 'loss', 'money');
	const other = field('otherYear', 'Year incurred', 'other');
	expect(validate1701ScheduleRow({
		code: '1701', fields: [year, loss, applied], scheduleFields: [year, loss, applied, other],
		values: { year: '2016', otherYear: '2016', loss: '1000', applied: '100', 'frm1701:txtPg1I1Year': '2017' },
		calculated: {}, adding: false
	}).year).toBe('This year already has a loss carryover entry.');
	expect(validate1701ScheduleRow({
		code: '1701', fields: [year, loss, applied], scheduleFields: [year, loss, applied, other],
		values: { applied: '100' }, calculated: {}, adding: false
	}).year).toBe('Enter a four-digit year.');
});

test('keeps June dependent counting and explicit spouse filing elections', () => {
	const p = 'frm1701:';
	const form = getIndividualIncomeForm('1701')!;
	const values = {
		[p + 'txtPg1I1Year']: '2017',
		[p + 'txtPg1Pt1I11Month']: '1980-01-01',
		[p + 'rdoPg1Pt1I24Claiming']: 'Yes',
		[p + 'txtPg4Pt7ALastName1']: 'Example',
		[p + 'txtPg4Pt7AFirstMiddleName1']: 'Child',
		[p + 'txtPg4Pt7AMonth1']: '2002-02-01'
	};
	expect(calculateIndividualIncome(form, values)[p + 'txtPg1Pt1I24Dependent']).toBe('1');
	expect(incomeIncludesSpouse('1701', { 'income:useSavedSpouse': 'Y', [p + 'txtPg4Pt7I97SpouseName']: 'Spouse' })).toBe(false);
	expect(incomeIncludesSpouse('1701', { [p + 'rdoPg1Pt1I16FilingStatus']: 'Joint' })).toBe(true);
	expect(validateIndividualIncome(getIndividualIncomeForm('1701v2018')!, {
		[p + 'rdoPg1I18FilingStatus']: 'Joint', [p + 'rdoPg2I3SpouseTypeC']: 'Y'
	})[p + 'rdoPg2I12TaxRate']).toBeUndefined();
});

import { describe, expect, it } from 'vitest';
import { calculateReturn, getReturnExportValues, validateReturnValues } from '#lib/forms/form-runtime.ts';
import { serializeIndividualSubmission } from '#lib/legacy/individual-submission.ts';

const field = (name: string) => 'frm1701:' + name;
const agency = (column: string, slot: string) => field('txtPg1mScAI1InvestmentPromotion' + column + slot);
const rate = (column: string, slot: string) => field('txtPg1mScAI4ISpecialTaxRate' + column + slot);
const sales = (column: string, slot: string) => field('txtPg2mScDI1TotalSales' + column + slot);
const joint = {
	[field('rdoPg1Pt1I16FilingStatus')]: 'Joint',
	[field('rdoPg1Pt1I22IncomeExempt')]: 'Yes',
	[field('rdoPg1Pt1I23IncomeSpecial')]: 'Yes',
	[field('rdoPg4Pt7I107YesNo')]: 'Yes',
	[field('rdoPg4Pt7I108YesNo')]: 'Yes',
	[field('txtAttachmentTypes')]: 'EX2,SP2'
};

describe('June 2013 Form 1701 activities', () => {
	it('validates every elected filer in every individual activity', () => {
		const draft = { ...joint };
		for (const slot of ['EX1', 'EX2', 'SP1', 'SP2']) {
			for (const column of ['C1', 'C2']) draft[agency(column, slot)] = 'Agency';
		}
		for (const slot of ['EX1', 'EX2', 'SP1', 'SP2']) {
			for (const column of ['C1', 'C2']) {
				const target = agency(column, slot);
				const errors = validateReturnValues('1701', { ...draft, [target]: '' });
				expect(errors[target], target).toEqual(expect.stringMatching(/activity attachment/));
				expect(Object.keys(errors).filter(key => /InvestmentPromotion/.test(key))).toEqual([target]);
			}
		}
		expect(Object.keys(validateReturnValues('1701', draft)).filter(key => /InvestmentPromotion/.test(key))).toEqual([]);
	});

	it('checks each special rate against only its own filer and activity', () => {
		const errors = validateReturnValues('1701', {
			...joint, [agency('C1', 'SP1')]: 'PEZA', [agency('C2', 'SP1')]: 'Other agency',
			[agency('C1', 'SP2')]: 'Other agency', [agency('C2', 'SP2')]: 'PEZA',
			[rate('C1', 'SP1')]: '7', [rate('C2', 'SP1')]: '7',
			[rate('C1', 'SP2')]: '33', [rate('C2', 'SP2')]: '5'
		});
		expect(errors[rate('C1', 'SP1')]).toMatch(/5%/);
		expect(errors[rate('C2', 'SP1')]).toBeUndefined();
		expect(errors[rate('C1', 'SP2')]).toMatch(/32%/);
		expect(errors[rate('C2', 'SP2')]).toBeUndefined();
	});

	it('rolls up two activities of one regime and preserves the output separately', () => {
		const draft = {
			...joint, [sales('C1', 'EX1')]: '100', [sales('C1', 'EX2')]: '250',
			[sales('C1', 'SP1')]: '300', [sales('C1', 'SP2')]: '800'
		};
		const output = getReturnExportValues('1701', draft);
		expect(output[field('txtPg12Pt9I1SalesC3')]).toBe('350.00');
		expect(output[field('txtPg12Pt9I1SalesC2')]).toBe('1100.00');
		expect(output[sales('C1', 'EX2')]).toBe('250');
	});

	it('checks dates and shared schedule rows by activity', () => {
		const from = (slot: string) => field('txtPg1mScAI5EffectivityDateMonthC1' + slot);
		const to = (slot: string) => field('txtPg1mScAI6EffectivityDateMonthC1' + slot);
		const errors = validateReturnValues('1701', {
			...joint, [field('txtPg1I1Year')]: '2017',
			[from('EX1')]: '02/29/2016', [to('EX1')]: '12/31/2017',
			[from('EX2')]: '02/30/2016', [to('EX2')]: '12/31/2016',
			[field('txtPg2mScEI1DescriptionC1EX1')]: 'Other income',
			[field('txtPg2mScEI1C2EX2')]: '100',
			[field('txtPg4mScII1DescriptionC1SP1')]: 'Deduction',
			[field('txtPg4mScII1C4SP1')]: '100',
			[field('txtPg4mScII1DescriptionC1SP2')]: 'Deduction',
			[field('txtPg4mScII1LegalBasisC2SP2')]: 'Basis',
			[field('txtPg4mScII1C4SP2')]: '100'
		});
		expect(errors[from('EX1')]).toBeUndefined();
		expect(errors[to('EX1')]).toBeUndefined();
		expect(errors[from('EX2')]).toMatch(/date/);
		expect(errors[to('EX2')]).toMatch(/filing year/);
		expect(errors[field('txtPg2mScEI1C2EX1')]).toMatch(/greater than zero/);
		expect(errors[field('txtPg2mScEI1DescriptionC1EX2')]).toMatch(/description/);
		expect(errors[field('txtPg4mScII1LegalBasisC2SP1')]).toMatch(/legal basis/);
		expect(errors[field('txtPg4mScII1LegalBasisC2SP2')]).toBeUndefined();
	});

	it('compacts surviving slots for export and drops the inactive filer and removed activities', () => {
		const draft = {
			...joint, [field('rdoPg4Pt7I107YesNo')]: 'No',
			[field('rdoPg1mTaxRegimeEX1')]: 'Removed',
			[agency('C1', 'EX1')]: 'Removed agency', [agency('C1', 'EX2')]: 'Kept agency',
			[agency('C2', 'EX2')]: 'Inactive spouse'
		};
		const output = getReturnExportValues('1701', draft);
		expect(output[field('txtAttachmentTypes')]).toBe('EX1,SP2');
		expect(output[agency('C1', 'EX1')]).toBe('Kept agency');
		expect(output[agency('C1', 'EX2')]).toBeUndefined();
		expect(output[agency('C2', 'EX1')]).toBeUndefined();
		expect(validateReturnValues('1701', draft)[agency('C1', 'EX1')]).toBeUndefined();
		const xml = serializeIndividualSubmission('1701', { ...output, [field('txtPg1I1Year')]: '17' })!.xml;
		expect(xml).toContain(`${agency('C1', 'EX1')}=Kept agency`);
		expect(xml).toContain(`${field('txtAttachmentTypes')}=EX1,SP2`);
		expect(xml).not.toContain('Removed agency');
		expect(xml).not.toContain('Inactive spouse');
	});

	it('validates taxpayer and spouse independently when they elect different relief types', () => {
		const draft = {
			...joint, [field('rdoPg1Pt1I23IncomeSpecial')]: 'No',
			[field('rdoPg4Pt7I107YesNo')]: 'No',
			[agency('C1', 'EX1')]: 'First agency', [agency('C1', 'EX2')]: 'Second agency',
			[agency('C2', 'SP1')]: 'PEZA', [rate('C2', 'SP1')]: '5',
			[agency('C2', 'SP2')]: 'Other agency', [rate('C2', 'SP2')]: '7',
			[agency('C1', 'SP2')]: 'PEZA', [rate('C1', 'SP2')]: '99'
		};
		const errors = validateReturnValues('1701', draft);
		expect(Object.keys(errors).filter(key => /ScAI/.test(key))).toEqual([]);
		const output = getReturnExportValues('1701', draft);
		expect(output[rate('C2', 'SP2')]).toBe('7');
		expect(output[rate('C1', 'SP2')]).toBeUndefined();
	});

	it('clears a previously saved Part IX amount when its only populated activity is removed', () => {
		const total = field('txtPg12Pt9I1SalesC3');
		const saved = calculateReturn('1701', { ...joint, [sales('C1', 'EX2')]: '250' });
		expect(saved[total]).toBe('250.00');
		const removed = { ...saved, [field('rdoPg1mTaxRegimeEX2')]: 'Removed' };
		expect(calculateReturn('1701', removed)[total]).toBe('0.00');
	});
});

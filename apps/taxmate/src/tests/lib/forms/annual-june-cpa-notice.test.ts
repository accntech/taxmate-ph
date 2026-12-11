import { describe, expect, it } from 'vitest';
import { shouldShowJune1701CpaNotice } from '#lib/forms/individual-income/form-1701/annual-june-auditor.ts';
import { calculateReturn } from '#lib/forms/form-runtime.ts';

describe('June 1701 CPA certificate notice', () => {
	it.each([
		['rdoPg1Pt1I20Deduction', 'txtPg5Sc2I1TaxPayerC1'],
		['rdoPg4Pt7I105Itemized', 'txtPg5Sc2I1SpouseC2']
	])('uses the separate itemized filer threshold for %s', (deduction, input) => {
		const notice = (method: string, sales: string) => shouldShowJune1701CpaNotice(calculateReturn('1701', {
			'frm1701:rdoPg1Pt1I16FilingStatus': 'Joint',
			[`frm1701:${deduction}`]: method,
			[`frm1701:${input}`]: sales
		}), {});
		expect(notice('Itemized', '599999')).toBe(false);
		expect(notice('Itemized', '600000')).toBe(false);
		expect(notice('Itemized', '600001')).toBe(true);
		expect(notice('OSD', '600001')).toBe(false);
	});

	it('defers to earlier cover, payment, and auditor errors but precedes later schedules', () => {
		const values = {
			'frm1701:rdoPg1Pt1I20Deduction': 'Itemized',
			'frm1701:txtPg5Sc2I3TaxPayerC1': '600,001'
		};
		for (const field of [
			'txtPg1Pt1I8TaxFiler', 'txtPg1Pt3I38CashAmount', 'txtPg3Pt5I79LessPortion',
			'txtPg4Pt7I113ExternalTIN1', 'txtPg4Pt8I116BIRAccreditation'
		]) {
			expect(shouldShowJune1701CpaNotice(values, { [`frm1701:${field}`]: 'Correct this field.' })).toBe(false);
		}
		const schedule = { 'frm1701:txtPg9Sc10I7TaxPayerC1': 'Balance the statement of financial position.' };
		expect(shouldShowJune1701CpaNotice(values, schedule)).toBe(true);
	});
});

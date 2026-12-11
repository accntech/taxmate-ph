import { describe, expect, it } from 'vitest';
import { validateReturnValues } from '#lib/forms/form-runtime.ts';

const tinParts = (base: string, tin: string): Record<string, string> => ({
	[base + '1']: tin.slice(0, 3),
	[base + '2']: tin.slice(3, 6),
	[base + '3']: tin.slice(6, 9),
});

const legacyJoint = { 'frm1700:rdoPg1Pt1I3JointFiling': 'frm1700:rdoPg1Pt1I3JointFilingYes' };
const revisedJoint = {
	'frm1700:rdoPg1I15CivilStatus': 'Married',
	'frm1700:rdoPg1I16SpouseHasIncome': 'Yes',
	'frm1700:rdoPg1I17FilingStatus': 'Joint',
};
const quarterlySpouse = { 'income:useSavedSpouse': 'Y' };

describe('TIN checks from the packaged Validate handlers', () => {
	it.each([
		['1700', 'frm1700:txtPg1Pt1I17SpouseTIN', legacyJoint],
		['1700v2018', 'frm1700:txtPg1I18STIN', revisedJoint],
		['1701Q', 'frm1701q:txt7TIN', quarterlySpouse],
		['1701Qv2018', 'frm1701q:txtSpouseTIN', quarterlySpouse],
	] as const)('checks the active spouse TIN on %s', (code, base, draft) => {
		const validate = (tin: string) => validateReturnValues(code, { ...draft, ...tinParts(base, tin) });
		expect(validate('001234564')).toMatchObject({ [base + '1']: expect.stringMatching(/check digit/) });
		expect(validate('001234563')).not.toHaveProperty(base + '1');
	});

	it('checks the TIN of a populated employer on the revised 1700', () => {
		const base = 'frm1700:txtPg2I1PartVIEmployerTIN';
		const validate = (tin: string) => validateReturnValues('1700v2018', {
			'frm1700:txtPg2I1PartVIEmployerName1': 'Sample Employer',
			...tinParts(base, tin),
		});
		expect(validate('321654987')).toMatchObject({ [base + '1']: expect.stringMatching(/check digit/) });
		expect(validate('321654981')).not.toHaveProperty(base + '1');
	});

	it('applies the legacy compatibility case only within the packaged bounds', () => {
		const base = 'frm1701q:txtSpouseTIN';
		const validate = (tin: string) => validateReturnValues('1701Qv2018', { ...quarterlySpouse, ...tinParts(base, tin) });
		expect(validate('899999991')).toHaveProperty(base + '1', expect.stringMatching(/check digit/));
		expect(validate('900000005')).not.toHaveProperty(base + '1');
		expect(validate('905180000')).not.toHaveProperty(base + '1');
		expect(validate('905180018')).toHaveProperty(base + '1', expect.stringMatching(/check digit/));
	});

	it('rejects a placeholder even when it matches the native checksum', () => {
		const base = 'frm1701q:txtSpouseTIN';
		const errors = validateReturnValues('1701Qv2018', { ...quarterlySpouse, ...tinParts(base, '222222222') });
		expect(errors).toHaveProperty(base + '1', expect.stringMatching(/check digit/));
	});

	it('checks the main taxpayer without checking the inactive spouse', () => {
		const base = 'frm1701q:txtSpouseTIN';
		const errors = validateReturnValues('1701Qv2018', {
			'income:useSavedSpouse': 'N',
			...tinParts(base, '001234564'),
			...tinParts('frm1701q:txtTIN', '001234564'),
		});
		expect(errors).not.toHaveProperty(base + '1');
		expect(errors).toHaveProperty('frm1701q:txtTIN1', expect.stringMatching(/check digit/));
	});
});

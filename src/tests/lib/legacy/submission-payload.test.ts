import { describe, expect, it } from 'vitest';
import { listForms } from '$lib/forms';
import { createInitialFormValues, initialProfile } from '$lib/ebirforms/ebirforms-workspace.svelte';
import { getCorporateIncomeForm } from '$lib/forms/corporate-income';
import { getIndividualIncomeForm } from '$lib/forms/individual-income';
import { getReturnExportValues, withSubmissionBranchCodes } from '$lib/forms/form-runtime';
import { getWithholdingDefinition } from '$lib/forms/withholding-definitions';
import { serializeLegacySubmission, supportsLegacySubmission } from '$lib/legacy/submission-payload';

const availableForms = listForms().filter(form => form.status === 'ready');

describe('direct eBIRForms submission coverage', () => {
	it('has an installer payload encoder for every available TaxMate revision', () => {
		const missing = availableForms.filter(form => !supportsLegacySubmission(form.code));
		expect(missing.map(form => form.code)).toEqual([]);
	});

	it.each(availableForms.map(form => form.code))('builds a package from the editor value model for %s', code => {
		const profile = { ...initialProfile, tin1: '382', taxpayerName: 'EXAMPLE FILING', lineOfBusiness: 'Services' };
		const values = createInitialFormValues(profile, code);
		const corporate = getCorporateIncomeForm(code);
		const income = getIndividualIncomeForm(code);
		const withholding = getWithholdingDefinition(code);
		const quarter = corporate?.quarter ?? income?.quarter ?? withholding?.quarterField ?? 'frm1601EQ:optQuarter';
		const month = corporate?.month ?? withholding?.monthField;
		values[quarter] = corporate || income ? '1' : 'Q1';
		if (month) values[month] = '01';
		if (income) values[income.year] ||= code === '1700' ? '2017' : '2025';
		if (withholding?.dateField) values[withholding.dateField] = '2026-01-25';
		if (code === '1606') values['frm1606:txtTCT'] = 'T-123456';
		const prepared = getReturnExportValues(code, withSubmissionBranchCodes(code, values));
		const payload = serializeLegacySubmission(code, { ...prepared, txtEmail: profile.email });
		expect(payload?.formCode).toBe(code);
		expect(payload?.returnPeriod).toMatch(code === '1606' ? /^01252026_T123456$/ : /^[A-Z\d]+$/i);
		expect(payload?.xml).toMatch(/<div>[^=]+=382[^=]+=<\/div>/);
	});

	it('keeps forms outside the TaxMate catalog out of the legacy sender', () => {
		expect(supportsLegacySubmission('2550Qv2024')).toBe(false);
	});
});

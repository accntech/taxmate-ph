import { describe, expect, it } from 'vitest';
import { listForms } from '$lib/forms';
import { createInitialFormValues, initialProfile } from '$lib/ebirforms/ebirforms-workspace.svelte';
import { getCorporateIncomeForm } from '$lib/forms/corporate-income';
import { getIndividualIncomeForm } from '$lib/forms/individual-income';
import { getReturnExportValues, withSubmissionBranchCodes } from '$lib/forms/form-runtime';
import { getWithholdingDefinition } from '$lib/forms/withholding/withholding-definitions';
import { serializeLegacySubmission, supportsLegacySubmission } from '$lib/legacy/submission-payload';

const availableForms = listForms().filter(form => form.status === 'ready');

const businessTaxPeriods: Record<string, Record<string, string>> = {
	'2550M': { 'frm2550m:RtnYear': '01', 'frm2550m:txtYear': '2022' },
	'2550Q': { 'frm2550q:txtYear': '2023', 'frm2550q:OptQuarter': '1' },
	'2550Qv2024': { 'frm2550qv2024:txtYearNo2': '2025', 'frm2550qv2024:OptQuarter': '1' },
	'2551': { 'frm2551:txtYear': '2017', 'frm2551:qtr': '1' },
	'2551Qv2018': { 'frm2551Qv2018:txtYear': '2025', 'frm2551Qv2018:qtr': '1' },
	'2551M': { 'frm2551m:txtYear': '2017', 'frm2551m:ReturnMonth': '01', 'frm2551m:txtNo3Year': '2017' },
	'2552': { 'frm2552:txtMonth1': '06', 'frm2552:txtDate': '30', 'frm2552:txtForYr': '2025', 'frm2552:PayPenalties': 'Y' },
	'2552v2018': { 'frm2552:txtPg1I1Month': '06', 'frm2552:txtPg1I1Day': '30', 'frm2552:txtPg1I1Year': '2025', 'frm2552:rdoPg1I11Transaction': 'LSE' },
	'2553': { 'frm2553:txtYearEnded': '2025', 'frm2553:optQtr': '1' }
};

describe('direct eBIRForms submission coverage', () => {
	it('has an installer payload encoder for all catalog revisions that support electronic filing', () => {
		const missing = availableForms.filter(form => form.submission !== 'local-only' && !supportsLegacySubmission(form.code));
		expect(missing.map(form => form.code)).toEqual([]);
	});

	it('keeps preparation-only revisions out of the live sender', () => {
		const local = availableForms.filter(form => form.submission === 'local-only');
		expect(local).toHaveLength(27);
		expect(local.some(form => supportsLegacySubmission(form.code))).toBe(false);
	});

	it.each(availableForms.map(form => form.code).filter(supportsLegacySubmission))('builds a package from the editor value model for %s', code => {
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
		Object.assign(values, businessTaxPeriods[code]);
		const prepared = getReturnExportValues(code, withSubmissionBranchCodes(code, values));
		const payload = serializeLegacySubmission(code, { ...prepared, txtEmail: profile.email });
		expect(payload?.formCode).toBe(code);
		const period = code === '1606' ? /^01252026_T123456$/ : code === '2552' ? /^06302025_LSE$/ : /^[A-Z\d]+$/i;
		expect(payload?.returnPeriod).toMatch(period);
		expect(payload?.xml).toMatch(/<div>[^=]+=382[^=]+=<\/div>/);
	});

	it('keeps forms outside the TaxMate catalog out of the legacy sender', () => {
		expect(supportsLegacySubmission('2550DS')).toBe(false);
	});
});

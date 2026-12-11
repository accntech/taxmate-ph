import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
	calculateIndividualIncome, createIndividualIncomeValues, getIndividualIncomeForm, hasActivityAttachment,
	incomeCalculatedFields, incomeFilingYearBounds, incomeOutputValues, incomePageApplies, incomeProfileValues,
	individualIncomeForms, individualIncomePeriod, validateIndividualIncome, type IncomeForm
} from '#lib/forms/individual-income/index.ts';
import { incomeEditorFields } from '#lib/forms/individual-income/editor/editor-layout.ts';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import baseline from './fixtures/individual-income-catalog-sha256.json';

const profile: TaxpayerProfile = {
	id: 'synthetic-individual', tin1: '123', tin2: '456', tin3: '789', branchCode: '00123',
	rdoCode: '043', taxpayerName: 'Synthetic Taxpayer', taxpayerName2: 'Registered Line',
	address: '1 Sample Road', address2: 'Sample district', address3: 'Sample city',
	zipCode: '1200', contactNumber: '09123456789', category: 'I', email: '  example@example.test  ',
	taxpayerClassification: 'I', taxpayerType: 'mixed-income', civilStatus: 'Married',
	birthDate: '1980-02-29', spouse: {
		tin1: '987', tin2: '654', tin3: '321', branchCode: '00001', rdoCode: '043',
		taxpayerName: 'Synthetic Spouse', email: 'spouse@example.test'
	}
};

function inspectIncome(form: IncomeForm, values: Record<string, string>) {
	return {
		amount: form.amount,
		calculation: calculateIndividualIncome(form, values),
		calculatedFields: [...incomeCalculatedFields(form, values)],
		errors: validateIndividualIncome(form, values),
		output: incomeOutputValues(form, values),
		period: individualIncomePeriod(form, values),
		attachment: hasActivityAttachment(form, values),
		pages: [...new Set(incomeEditorFields(form).map(field => field.page))].map(page => [page, incomePageApplies(form, page, values)])
	};
}

beforeEach(() => vi.useFakeTimers({ now: new Date(baseline.clock), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

test.each(individualIncomeForms.map(({ code }) => code))('preserves individual income output and validation for %s', code => {
	const form = getIndividualIncomeForm(code)!;
	const initial = createIndividualIncomeValues(form, profile);
	const sample: Record<string, string> = { ...initial };
	const rejected: Record<string, string> = { ...initial };
	for (const field of form.fields) {
		if (field.profileKey) continue;
		if (field.options?.length) sample[field.id] = field.options[0];
		else if (field.type === 'number') sample[field.id] = ' 1,234.56 ';
		rejected[field.id] = field.type === 'number' ? '1,23.124' : field.options?.length ? 'unavailable choice' : '';
	}
	sample[form.year] = String(incomeFilingYearBounds(form).minYear);
	rejected[form.year] = '2099';
	const states = {
		profile: incomeProfileValues(form, profile),
		empty: inspectIncome(form, {}),
		initial: inspectIncome(form, initial),
		sample: inspectIncome(form, sample),
		rejected: inspectIncome(form, rejected)
	};
	const digest = createHash('sha256').update(JSON.stringify(states)).digest('hex');
	expect(digest).toBe((baseline.states as Record<string, string>)[code]);
});

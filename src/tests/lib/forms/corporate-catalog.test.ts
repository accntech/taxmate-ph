import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
	calculateCorporateIncome, corporateAttachmentInstances, corporateEditorPages, corporateFieldLabel,
	corporateFieldRequired, corporateFields, corporateIncomeForms, corporateProfileValues,
	corporateReturnPeriod, createCorporateIncomeValues, getCorporateIncomeForm, validateCorporateIncome
} from '#lib/forms/corporate-income/index.ts';
import { corporateBackgroundCell } from '#lib/forms/corporate-income/editor/background-layout.ts';
import { corporateLists } from '#lib/forms/corporate-income/editor/editor-lists.ts';
import { validateMixedDetails } from '#lib/forms/corporate-income/mixed/repeatables.ts';
import type { CorporateField, CorporateForm, CorporateRow, CorporateValues } from '#lib/forms/corporate-income/types.ts';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import baseline from './fixtures/corporate-catalog-sha256.json';

const profile: TaxpayerProfile = {
	id: 'synthetic-corporate', tin1: '123', tin2: '456', tin3: '789', branchCode: '00123',
	rdoCode: '043', taxpayerName: 'Synthetic Corporation', taxpayerName2: 'Registered Line',
	address: '1 Sample Road', address2: 'Sample district', address3: 'Sample city',
	zipCode: '1200', contactNumber: '09123456789', category: 'N', email: '  example@example.test  ',
	lineOfBusiness: 'Example services', birthDate: '2001-01-01'
};

function formState(form: CorporateForm, values: CorporateValues) {
	const entries = corporateEditorPages(form, values).flatMap(page => page.sections.flatMap(section =>
		section.rows.flatMap(row => row.fields.map(field => [
			field.id, corporateFieldRequired(form, field, values, row), form.fieldReadonly?.(field.id, values)
		]))
	));
	return {
		period: corporateReturnPeriod(form, values),
		calculated: calculateCorporateIncome(form, values),
		errors: validateCorporateIncome(form, values),
		entries,
		attachments: corporateAttachmentInstances(form, values).map(({ id, title }) => [id, title]),
		continuations: form.continuations?.(values),
		pages: corporateEditorPages(form, values),
		label: corporateFieldLabel(form, values, form.year)
	};
}

beforeEach(() => vi.useFakeTimers({ now: new Date(baseline.clock), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

test.each(corporateIncomeForms.map(({ code }) => code))('preserves the corporate form calculations, validations, and editor data for %s', code => {
	const form = getCorporateIncomeForm(code)!;
	const initial = createCorporateIncomeValues(form, profile);
	const valid: CorporateValues = { ...initial };
	const invalid: CorporateValues = { ...initial };
	for (const field of corporateFields(form)) {
		if (field.readonly || field.profileKey) continue;
		if (field.options?.length) {
			valid[field.id] = field.options[0].value;
			invalid[field.id] = 'saved historical choice';
		} else if (field.kind === 'money' || field.kind === 'integer' || field.kind === 'percent' || field.kind === 'date') {
			valid[field.id] = field.kind === 'date' ? '2024-02-29' : field.kind === 'integer' ? '2' : '12.50';
			invalid[field.id] = 'invalid';
		}
	}
	for (const group of form.attachmentGroups ?? []) valid[group.countField] = '2';
	valid[form.year] = '2024';
	invalid[form.year] = '2099';
	const tax = {
		profile: corporateProfileValues(form, profile),
		empty: formState(form, {}),
		initial: formState(form, initial),
		valid: formState(form, valid),
		invalid: formState(form, invalid)
	};
	const digest = createHash('sha256').update(JSON.stringify(tax)).digest('hex');
	expect(digest).toBe((baseline.states as Record<string, string>)[code]);
});

test('respects the supported years of an existing corporate field', () => {
	const form = getCorporateIncomeForm('1702RTv2018')!;
	const year = corporateFields(form).find(field => field.id === form.year)!;
	const original = year.options;
	try {
		year.options = [{ value: '2022', label: '2022' }, { value: '2025', label: '2025' }, { value: '2030', label: '2030' }];
		expect(createCorporateIncomeValues(form, profile)[form.year]).toBe('2025');
		year.options = [{ value: '2021', label: '2021' }, { value: '2022', label: '2022' }, { value: 'Custom', label: 'Custom' }];
		expect(createCorporateIncomeValues(form, profile)[form.year]).toBe('2022');
	} finally {
		year.options = original;
	}
});

test('gives the original background widths to identity, contact, address and other rows', () => {
	const row = (profileKey?: CorporateField['profileKey']): CorporateRow => ({
		label: 'Sample', fields: [{ id: 'field', label: 'Sample', kind: 'text', profileKey }]
	});
	expect(corporateBackgroundCell(row('tin1'))).toBe('identity-cell');
	expect(corporateBackgroundCell(row('contactNumber'))).toBe('short-cell');
	expect(corporateBackgroundCell(row('address'))).toBe('wide-cell');
	expect(corporateBackgroundCell(row())).toBe('');
});

test('groups source rows and dynamically expanded detail rows under the existing counter', () => {
	const counter: CorporateField = {
		id: 'count', kind: 'integer', repeatable: { label: 'Amounts', limit: 99 }
	};
	const detail: CorporateField = { id: 'note', kind: 'text' };
	const anchor: CorporateRow = { label: 'Anchor', item: '1', fields: [counter, detail] };
	const source: CorporateRow = { label: 'Same item', item: '1', list: 'Amounts', fields: [detail] };
	const expanded: CorporateRow = { label: 'Extra', item: '2', entry: { group: 'count', index: 0 }, fields: [detail] };
	const lists = corporateLists({ title: 'Section', rows: [anchor, source, expanded] });
	expect(lists.get(anchor)).toEqual({
		label: 'Amounts', counter, entries: [{ item: '1', rows: [anchor, source] }, { item: '2', rows: [expanded] }]
	});
});

test('requires a nonzero amount on a populated mixed income detail row', () => {
	const p = 'frm1702MX:';
	const draft = { [p + 'txtCtrmodalPg5Sc4I3']: '1', [p + 'txtPg5Sc4I3_1Col1']: 'Rental' };
	expect(validateMixedDetails('1702MX', draft)[p + 'txtPg5Sc4I3_1Col2']).toBe('Enter a nonzero amount for this detailed entry.');
	expect(validateMixedDetails('1702MX', { ...draft, [p + 'txtPg5Sc4I3_1Col4']: '100' })[p + 'txtPg5Sc4I3_1Col2']).toBeUndefined();
});

import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
	businessTaxDisplayValue, businessTaxFields, businessTaxForms, businessTaxFormNumber, businessTaxProfileValues, businessTaxSectionRows,
	createBusinessTaxValues, getBusinessTaxForm, getWorkpaperDraftDefaults, validateBusinessTax,
	visibleBusinessTaxEditorSections
} from '#lib/forms/business-tax/index.ts';
import { validIsoDate } from '#lib/forms/business-tax/capital/capital-fields.ts';
import { documentaryStamp } from '#lib/forms/business-tax/documentary-stamp/documentary-stamp-rates.ts';
import { calendarDate } from '#lib/forms/business-tax/percentage/percentage-fields.ts';
import type { BusinessTaxDefinition, BusinessTaxField, Values } from '#lib/forms/business-tax/types.ts';
import { validDate, vatPeriod } from '#lib/forms/business-tax/vat/vat-fields.ts';
import { legacyVatAtcs } from '#lib/forms/business-tax/vat/vat-legacy.ts';
import { withRevisedVatPeriod } from '#lib/forms/business-tax/vat/vat-revised.ts';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import baseline from './fixtures/business-tax-catalog-sha256.json';

const profile: TaxpayerProfile = {
	id: 'synthetic-business-tax', tin1: '123', tin2: '456', tin3: '789', branchCode: '00123',
	rdoCode: '043', taxpayerName: 'Synthetic & Partner', taxpayerName2: 'Registered Line',
	address: '1 Sample Road', address2: 'Sample district', address3: 'Sample city',
	zipCode: '1200', contactNumber: '09123456789', category: 'P', email: '  example@example.test  '
};

function inspectDraft(form: BusinessTaxDefinition, values: Values) {
	const calculated = form.calculate(values);
	return {
		calculated,
		validation: validateBusinessTax(form, values),
		output: form.output?.(calculated),
		period: form.period(calculated),
		amended: form.amended?.(calculated),
		fields: businessTaxFields(form, values),
		visible: visibleBusinessTaxEditorSections(form, values).map(section => section.title),
		defaults: getWorkpaperDraftDefaults(form.code, values)
	};
}

function inspectEditorField(field: BusinessTaxField, values: Values) {
	const value = values[field.id] ?? '';
	return {
		id: field.id,
		display: businessTaxDisplayValue(field, value),
		visible: field.visible?.(values),
		disabled: field.editorDisabled?.(values),
		pending: field.editorPending?.(values),
		help: typeof field.editorHelp === 'function' ? field.editorHelp(values) : field.editorHelp,
		value: field.editorValue?.(values),
		summary: field.editorSummaryValue?.(values),
		choices: field.editorOptions?.(value, values),
		savedChoice: field.editorOptions?.('saved historical choice', values),
		patch: field.editorPatch?.(field.options?.at(-1)?.value ?? value, values),
		calendar: field.editorCalendarYear?.(values)
	};
}

function inspectEditorSections(form: BusinessTaxDefinition, values: Values) {
	return form.sections.map(section => {
		const rows = businessTaxSectionRows(section, values);
		return {
			title: section.title,
			description: typeof section.editorDescription === 'function' ? section.editorDescription(values) : section.editorDescription,
			contents: section.editorContentsVisible?.(values),
			inactive: section.editorInactiveMessage?.(values),
			fields: section.fields.map(field => inspectEditorField(field, values)),
			totals: section.editorTotals?.map(field => inspectEditorField(field, values)),
			rows: rows.map(row => (section.editorTable?.row(row, values) ?? row).map(field => inspectEditorField(field, values)))
		};
	});
}

beforeEach(() => vi.useFakeTimers({ now: new Date(baseline.clock), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

test.each(businessTaxForms)('preserves the calculated and printed field data for $code', form => {
	const initial = createBusinessTaxValues(form, profile);
	const populated = { ...initial };
	for (const field of businessTaxFields(form, initial)) {
		if (field.computed || field.profileKey) continue;
		if (field.type === 'money') populated[field.id] = ' 1,234.56 ';
		else if (field.type === 'number') populated[field.id] = '2';
		else if (field.type === 'decimal') populated[field.id] = '12.5';
		else if (field.type === 'date') populated[field.id] = '2024-02-29';
		else if (field.options?.length) populated[field.id] = field.options[0].value;
	}
	const invalid: Values = { ...populated, txtEmail: 'invalid-email' };
	for (const field of businessTaxFields(form, populated)) {
		if (field.computed || field.profileKey) continue;
		if (field.type === 'money' || field.type === 'number' || field.type === 'decimal') invalid[field.id] = 'not-an-amount';
	}
	const state = {
		number: businessTaxFormNumber(form.code),
		profile: businessTaxProfileValues(form, profile),
		empty: inspectDraft(form, {}),
		initial: inspectDraft(form, initial),
		populated: inspectDraft(form, populated),
		invalid: inspectDraft(form, invalid)
	};
	const digest = createHash('sha256').update(JSON.stringify(state)).digest('hex');
	expect(digest).toBe((baseline.states as Record<string, string>)[form.code]);
});

test('formats paper field labels across choices, amounts and affirmative values', () => {
	const option = { id: 'choice', label: 'Choice', type: 'select' as const, options: [{ value: 'Q', label: 'Quarterly' }] };
	expect(businessTaxDisplayValue(option, 'Q')).toBe('Quarterly');
	expect(businessTaxDisplayValue(option, 'saved')).toBe('saved');
	expect(businessTaxDisplayValue({ id: 'amount', label: 'Amount', type: 'money' }, '1234.5')).toBe('1,234.50');
	expect(businessTaxDisplayValue({ id: 'mark', label: 'Mark', type: 'checkbox' }, 'true')).toBe('Yes');
});

test.each([
	['2024-02-29', '2024', '2', '29', true],
	['2023-02-29', '2023', '2', '29', false],
	['2024-04-31', '2024', '4', '31', false],
	['2024-13-01', '2024', '13', '1', false]
] as const)('checks exact Gregorian dates across the callable form APIs for %s', (date, year, month, day, valid) => {
	expect(validIsoDate(date)).toBe(valid);
	expect(validDate(date)).toBe(valid);
	expect(calendarDate(year, month, day)).toBe(valid ? date : '');
});

test('shows a formatted ordinary VAT period and hides it for a short period', () => {
	const period = vatPeriod({ year: 'year', month: 'month', quarter: 'quarter', short: 'short', from: 'from', to: 'to' },
		{ year: 'Year', month: 'Month', quarter: 'Quarter', short: 'Short period', from: 'From', to: 'To' });
	const start = period.fields.find(field => field.id === 'from')!;
	expect(start.visible?.({ short: 'N' })).toBe(true);
	expect(start.visible?.({ short: 'Y' })).toBe(false);
	expect(start.editorValue?.({ from: '2024-02-29' })).toBe('02 / 29 / 2024');
});

test('marks excise duty pending only before the applicable removal is known', () => {
	const form = getBusinessTaxForm('2200A')!;
	const due = businessTaxFields(form).find(field => field.editorPending)!;
	expect(due.editorPending?.({})).toBe(true);
	expect(due.editorPending?.({ 'frm2200A:paymentManner': 'actual' })).toBe(true);
	expect(due.editorPending?.({ 'frm2200A:paymentManner': 'deposit' })).toBe(false);
});

test('keeps life insurance stamp duty at the original adjoining thresholds', () => {
	expect(documentaryStamp('DS109', 100_000, true, '2024-01', 0, '')).toEqual({ rate: 'Life insurance table', due: 0 });
	expect(documentaryStamp('DS109', 100_001, true, '2024-01', 0, '')).toEqual({ rate: 'Life insurance table', due: 20 });
});

test.each(businessTaxForms)('preserves editor callbacks and repeated row labels for $code', form => {
	const initial = createBusinessTaxValues(form, profile);
	const expanded = { ...initial };
	for (const section of form.sections) {
		if (section.repeat) expanded[section.repeat.countKey] = '2';
	}
	const populated = { ...expanded };
	const alternative = { ...expanded };
	for (const field of businessTaxFields(form, expanded)) {
		if (field.computed || field.profileKey) continue;
		if (field.options?.length) {
			populated[field.id] = field.options[0].value;
			alternative[field.id] = field.options.at(-1)!.value;
		} else {
			const value = field.type === 'date' ? '2024-02-29' : field.type === 'text' ? 'Synthetic sample' : '12';
			populated[field.id] = value;
			alternative[field.id] = value;
		}
	}
	const editor = [
		inspectEditorSections(form, initial),
		inspectEditorSections(form, expanded),
		inspectEditorSections(form, populated),
		inspectEditorSections(form, alternative)
	];
	const digest = createHash('sha256').update(JSON.stringify(editor)).digest('hex');
	expect(digest).toBe((baseline.editorStates as Record<string, string>)[form.code]);
});

test('preserves a fiscal year already saved by an individual stock filer', () => {
	const form = getBusinessTaxForm('1707Av2021')!;
	const p = 'frm1707Av2021:';
	const period = businessTaxFields(form).find(field => field.id === p + 'periodKind')!;
	expect(period.editorOptions?.('F', { [p + 'atc']: 'II030' })).toContainEqual({ value: 'F', label: 'Fiscal (saved choice)' });
});

test.each([
	['capital', 'DO122', 'dstOnceRealRows', 'sched1A:txtFMVCol10'],
	['shares', 'DO125', 'dstOnceSharesRows', 'sched1B:txtDSTPaid0']
])('settles documentary tax from saved %s schedule values', (nature, atc, count, id) => {
	const form = getBusinessTaxForm('2000OTv2018')!;
	const p = 'frm2000OT:';
	const values = { [p + 'rbTransNature']: nature, [p + 'ATC']: atc, [count]: '1' };
	const due = businessTaxFields(form, values).find(field => field.id === form.amount)!;
	expect(due.editorPending?.(values)).toBe(true);
	expect(due.editorPending?.({ ...values, [p + id]: '100' })).toBe(false);
});

test('validates populated beverage, mineral and cosmetic remittance schedules', () => {
	const beverages = getBusinessTaxForm('2200S')!;
	const minerals = getBusinessTaxForm('2200M')!;
	const cosmetic = getBusinessTaxForm('2200Cv2018')!;
	const bev = 'frm2200S:schedule1:1:';
	const min = 'frm2200M:schedule1:1:';
	const cos = 'frm2200Cv2018:schedule1:1:';
	const beverageErrors = validateBusinessTax(beverages, {
		'frm2200S:paymentManner': 'actual', 'frm2200S:schedule1:count': '1',
		[bev + 'atc']: 'other', [bev + 'volume']: '10'
	});
	expect(beverageErrors[bev + 'rateOverride']).toBe('Enter the rate applicable on the return date.');
	const mineralErrors = validateBusinessTax(minerals, {
		'frm2200M:paymentManner': 'actual', 'frm2200M:schedule1:count': '1',
		[min + 'atc']: 'XM030', [min + 'importedTaxableValue']: '100'
	});
	expect(mineralErrors[min + 'importedRate']).toBe('Enter the applicable rate on the BOC or final value.');
	const cosmeticErrors = validateBusinessTax(cosmetic, {
		'frm2200Cv2018:paymentManner': 'actual', 'frm2200Cv2018:schedule1:count': '1',
		[cos + 'nonInvasiveCount']: '1', [cos + 'excisableReceipts']: '10'
	});
	expect(cosmeticErrors[cos + 'excisableReceipts']).toBeUndefined();
});

test.each(['2551Qv2018', '2552v2018'])('exposes the source editor back reference for %s', code => {
	const form = getBusinessTaxForm(code)!;
	const reference = Object.values(form.editorBackReferences!).flat().find(item => item.visible)!;
	expect(reference.label).toMatch(/^To Item/);
	expect(typeof reference.visible?.({})).toBe('boolean');
	expect('fieldId' in reference).toBe(true);
});

test('checks that a donated real property has a saved valuation', () => {
	const form = getBusinessTaxForm('1800v2018')!;
	const p = 'frm1800v2018:scheduleB:1:';
	const values = { [p + 'location']: 'Sample City' };
	expect(validateBusinessTax(form, values)[p + 'declaredValue']).toBe('Enter a property valuation.');
	expect(validateBusinessTax(form, { ...values, [p + 'zonalValue']: '1000' })[p + 'declaredValue']).toBeUndefined();
});

test('calculates legacy VAT private sales and normalizes the revised quarter period independently', () => {
	const form = getBusinessTaxForm('2550M')!;
	const p = 'frm2550m:';
	const atc = legacyVatAtcs(false)[0].value;
	const values = { 'taxmate:vat:legacy:1:count': '1', [p + 'txtAtcCde1']: atc, [p + 'txtAmountSales1']: '100.00' };
	expect(form.calculate(values)[p + 'txtOutputTax1']).toBe('12.00');
	expect(validateBusinessTax(form, values)[p + 'txtAtcCde1']).toBeUndefined();
	const revised = withRevisedVatPeriod({
		'frm2550qv2024:optAmend': 'Y', 'frm2550qv2024:txtYearNo2': '2024', 'frm2550qv2024:OptQuarter': '1'
	});
	expect(revised['frm2550qv2024:RtnPeriodFromNo4']).toBe('2024-01-01');
});

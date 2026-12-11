import * as Result from 'effect/Result';

import { formatCurrencyInput, normalizeCurrencyInput } from '#lib/components/ui/currency-input/currency.ts';
import { isPackagedRdoCode } from '#lib/profiles/rdo-codes.ts';
import {
	formatFiveDigitBranchCode, joinRegisteredLines, mapRegisteredLines, registeredAddressLines,
	registeredNameLines, taxpayerEmailError, type TaxpayerProfile
} from '#lib/profiles/profile.ts';
import { capitalTaxForms } from './capital/capital-forms';
import { legacyDocumentaryMonthly, revisedDocumentaryMonthly } from './documentary-stamp/documentary-stamp-monthly';
import { legacyDocumentaryOnce, revisedDocumentaryOnce } from './documentary-stamp/documentary-stamp-once';
import { exciseTaxForms } from './excise/excise-forms';
import { percentageForms } from './percentage/percentage';
import { transferTaxForms } from './transfer/transfer-forms';
import { businessTaxRowCount, type BusinessTaxDefinition, type BusinessTaxField, type BusinessTaxSection, type Values } from './types';
import { vatForms } from './vat/vat';

export const businessTaxForms: BusinessTaxDefinition[] = [
	...vatForms, ...percentageForms,
	...[...capitalTaxForms, ...transferTaxForms, legacyDocumentaryMonthly, revisedDocumentaryMonthly,
		legacyDocumentaryOnce, revisedDocumentaryOnce, ...exciseTaxForms]
		.map(form => ({ ...form, printLayout: 'workpaper' as const }))
];

export function getBusinessTaxForm(code: string): BusinessTaxDefinition | undefined {
	return businessTaxForms.find(form => form.code === code);
}

export function businessTaxFormNumber(code: string): string {
	return getBusinessTaxForm(code)?.formNumber ?? (code === '2551' ? '2551Q' : code.replace(/v\d{4}$/, ''));
}

export function businessTaxSectionRows(section: BusinessTaxSection, values: Values = {}): BusinessTaxField[][] {
	const repeat = section.repeat;
	if (!repeat) return section.rows ?? [];
	const count = businessTaxRowCount(values, repeat.countKey, repeat.initial, repeat.max);
	return Array.from({ length: count }, (_, index) => repeat.row(index + 1));
}

export function businessTaxSectionFields(section: BusinessTaxSection, values?: Values): BusinessTaxField[] {
	return [...section.fields, ...businessTaxSectionRows(section, values).flat()];
}

export function visibleBusinessTaxEditorSections(form: BusinessTaxDefinition, values: Values): BusinessTaxSection[] {
	return form.sections.filter(section => !section.editorHidden && section.visible?.(values) !== false &&
		(section.repeat || section.rows?.length || section.fields.some(field => field.visible?.(values) !== false)));
}

export function businessTaxFields(form: BusinessTaxDefinition, values?: Values): BusinessTaxField[] {
	return form.sections.flatMap(section => businessTaxSectionFields(section, values));
}

export function businessTaxProfileField(form: BusinessTaxDefinition, key: keyof TaxpayerProfile): string | undefined {
	return businessTaxFields(form).find(field => field.profileKey === key)?.id;
}

export function businessTaxProfileValues(form: BusinessTaxDefinition, profile: TaxpayerProfile): Values {
	const values: Values = { txtEmail: profile.email.trim() };
	for (const field of businessTaxFields(form)) {
		const key = field.profileKey;
		if (!key) continue;
		const value = profile[key];
		if (key === 'taxpayerName') values[field.id] = joinRegisteredLines(registeredNameLines(profile));
		else if (key === 'email') values[field.id] = profile.email.trim();
		else if (key === 'branchCode') values[field.id] = formatFiveDigitBranchCode(profile.branchCode);
		else values[field.id] = typeof value === 'string' ? value : '';
	}
	const addressFields = (['address', 'address2', 'address3'] as const).flatMap(key => {
		const field = businessTaxProfileField(form, key);
		return field ? [field] : [];
	});
	return { ...values, ...mapRegisteredLines(addressFields, registeredAddressLines(profile)) };
}

export function createBusinessTaxValues(form: BusinessTaxDefinition, profile: TaxpayerProfile): Values {
	const defaults = Object.fromEntries(businessTaxFields(form).map(field => [field.id, field.defaultValue ?? '']));
	return form.calculate({ ...defaults, ...businessTaxProfileValues(form, profile) });
}

export function getWorkpaperDraftDefaults(code: string, values: Values): Values {
	const form = getBusinessTaxForm(code);
	if (form?.printLayout !== 'workpaper') return {};
	return Object.fromEntries(businessTaxFields(form, values).flatMap(field => field.defaultValue !== undefined && !Object.hasOwn(values, field.id)
		? [[field.id, field.defaultValue]] : []));
}

type BusinessTaxFieldError =
	| 'Enter a value.'
	| 'Enter a valid amount.'
	| 'Enter a valid number.'
	| 'Enter a whole number.'
	| 'Enter a valid TIN.'
	| 'Enter a valid branch code.'
	| 'Enter a supported RDO code.'
	| 'Choose an available option.'
	| `Use at most ${number} characters.`;

function validateBusinessTaxField(
	field: BusinessTaxField,
	values: Values
): Result.Result<void, BusinessTaxFieldError> {
	const value = values[field.id]?.trim() ?? '';
	if (!value) {
		return field.required && !field.editorDisabled?.(values)
			? Result.fail('Enter a value.')
			: Result.succeed(undefined);
	}
	if (field.type === 'money' && normalizeCurrencyInput(value, !!field.allowNegative) === null)
		return Result.fail('Enter a valid amount.');
	if (field.type === 'decimal' && !/^\d+(?:\.\d+)?$/.test(value))
		return Result.fail('Enter a valid number.');
	if (field.type === 'number' && !/^\d+$/.test(value))
		return Result.fail('Enter a whole number.');
	if (field.profileKey && ['tin1', 'tin2', 'tin3'].includes(field.profileKey) && !/^\d{3}$/.test(value))
		return Result.fail('Enter a valid TIN.');
	if (field.profileKey === 'branchCode' && !/^\d{3,5}$/.test(value))
		return Result.fail('Enter a valid branch code.');
	if (field.profileKey === 'rdoCode' && !isPackagedRdoCode(value))
		return Result.fail('Enter a supported RDO code.');
	if (field.options && !field.options.some(option => option.value === value))
		return Result.fail('Choose an available option.');
	if (field.maxLength && value.length > field.maxLength)
		return Result.fail<BusinessTaxFieldError>(`Use at most ${field.maxLength} characters.`);
	return Result.succeed(undefined);
}

export function validateBusinessTax(form: BusinessTaxDefinition, values: Values): Values {
	const calculated = form.calculate(values);
	const errors: Values = {};
	for (const field of visibleBusinessTaxEditorSections(form, calculated).flatMap(section => businessTaxSectionFields(section, calculated))) {
		if (field.computed || field.visible?.(calculated) === false) continue;
		const validation = validateBusinessTaxField(field, calculated);
		if (Result.isFailure(validation)) errors[field.id] = validation.failure;
	}
	const emailId = businessTaxProfileField(form, 'email') ?? 'txtEmail';
	const emailError = taxpayerEmailError(calculated[emailId] ?? '', true);
	if (emailError) errors[emailId] = emailError;
	return { ...errors, ...form.validate?.(calculated) };
}

export function businessTaxDisplayValue(field: BusinessTaxField, value = ''): string {
	if (field.type === 'money') return formatCurrencyInput(value, 2, true);
	if (field.type === 'checkbox') return !value ? '' : value === 'Y' || value === 'true' ? 'Yes' : 'No';
	return field.options?.find(option => option.value === value)?.label ?? value;
}

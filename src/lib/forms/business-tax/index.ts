import { formatCurrencyInput, normalizeCurrencyInput } from '$lib/components/ui/currency-input/currency';
import { isPackagedRdoCode } from '$lib/profiles/rdo-codes';
import {
	formatFiveDigitBranchCode, joinRegisteredLines, mapRegisteredLines, registeredAddressLines,
	registeredNameLines, taxpayerEmailError, type TaxpayerProfile
} from '$lib/profiles/profile';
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
	const values: Values = { txtEmail: profile.email.trim().toLowerCase() };
	for (const field of businessTaxFields(form)) {
		const key = field.profileKey;
		if (!key) continue;
		const value = profile[key];
		if (key === 'taxpayerName') values[field.id] = joinRegisteredLines(registeredNameLines(profile));
		else if (key === 'email') values[field.id] = profile.email.trim().toLowerCase();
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

export function validateBusinessTax(form: BusinessTaxDefinition, values: Values): Values {
	const calculated = form.calculate(values);
	const errors: Values = {};
	for (const field of visibleBusinessTaxEditorSections(form, calculated).flatMap(section => businessTaxSectionFields(section, calculated))) {
		if (field.computed || field.visible?.(calculated) === false) continue;
		const value = calculated[field.id]?.trim() ?? '';
		if (!value && field.required && !field.editorDisabled?.(calculated)) errors[field.id] = 'Enter a value.';
		else if (value && field.type === 'money' && normalizeCurrencyInput(value, !!field.allowNegative) === null) errors[field.id] = 'Enter a valid amount.';
		else if (value && field.type === 'decimal' && !/^\d+(?:\.\d+)?$/.test(value)) errors[field.id] = 'Enter a valid number.';
		else if (value && field.type === 'number' && !/^\d+$/.test(value)) errors[field.id] = 'Enter a whole number.';
		else if (value && field.profileKey && ['tin1', 'tin2', 'tin3'].includes(field.profileKey) && !/^\d{3}$/.test(value)) errors[field.id] = 'Enter a valid TIN.';
		else if (value && field.profileKey === 'branchCode' && !/^\d{3,5}$/.test(value)) errors[field.id] = 'Enter a valid branch code.';
		else if (value && field.profileKey === 'rdoCode' && !isPackagedRdoCode(value)) errors[field.id] = 'Enter a supported RDO code.';
		else if (value && field.options && !field.options.some(option => option.value === value)) errors[field.id] = 'Choose an available option.';
		else if (value && field.maxLength && value.length > field.maxLength) errors[field.id] = `Use at most ${field.maxLength} characters.`;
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

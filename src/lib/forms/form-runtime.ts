import { businessTaxProfileField, businessTaxProfileValues, createBusinessTaxValues, getBusinessTaxForm, validateBusinessTax } from './business-tax';
import { calculateCorporateIncome, createCorporateIncomeValues, corporateFields, corporateProfileField, corporateProfileValues, corporateReturnPeriod, getCorporateIncomeForm, validateCorporateIncome } from './corporate-income';
import { calculateIndividualIncome, createIndividualIncomeValues, exportJuneActivityFields, getIndividualIncomeForm, incomeOutputValues, incomeProfileValues, individualIncomePeriod, validateIndividualIncome, type IncomeProfileOptions } from './individual-income';
import { exportRevisedActivityFields } from './individual-income/form-1701/annual-2018-activities';
import { incomeIncludesSpouse } from './individual-income/profile-fields';
import { formatFiveDigitBranchCode, taxpayerEmailError, type TaxpayerProfile } from '$lib/profiles/profile';
import type { CreatedReturnStatus } from '$lib/ebirforms/created-returns';
import { calculate1601EQ, validate1601EQ } from './withholding/form-1601-eq/form-1601-eq-rules';
import { create1601EQValues, form1601EQProfileValues } from './withholding/form-1601-eq/form-1601-eq-values';
import { getWithholdingDefinition, is1602QDecedentWithdrawalInactive, withholdingPriorRemittanceFields, withoutInactiveWithholdingScheduleValues } from './withholding/withholding-definitions';
import { calculateWithholding, createWithholdingValues, validateWithholding, withholdingProfileValues, withholdingReturnPeriod } from './withholding/withholding-rules';
import { getFormDefinition } from './index';
import { hasValidLegacyTinChecksum } from '$lib/profiles/legacy-tin-check';
import { isFourCharacterRdoCode } from '$lib/profiles/rdo-codes';

export function createInitialFormValues(profile: TaxpayerProfile, code = '1601EQ'): Record<string, string> {
	const income = getIndividualIncomeForm(code);
	if (income) return createIndividualIncomeValues(income, profile);
	const corporate = getCorporateIncomeForm(code);
	if (corporate) return createCorporateIncomeValues(corporate, profile);
	const businessTax = getBusinessTaxForm(code);
	if (businessTax) return createBusinessTaxValues(businessTax, profile);
	return code === '1601EQ' ? create1601EQValues(profile) : createWithholdingValues(code, profile);
}

export function calculateReturn(code: string, values: Record<string, string>): Record<string, string> {
 const income = getIndividualIncomeForm(code);
 if (income) return calculateIndividualIncome(income, values);
 const corporate = getCorporateIncomeForm(code);
 if (corporate) return calculateCorporateIncome(corporate, values);
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return businessTax.calculate(values);
 return code === '1601EQ' ? calculate1601EQ(values) : calculateWithholding(code, values);
}
export function getReturnExportValues(code: string, values: Record<string, string>): Record<string, string> {
 const normalized = Object.fromEntries(Object.entries(values).map(([id, value]) => [id, /email/i.test(id) ? value.toLowerCase() : value]));
 const calculated = calculateReturn(code, normalized);
 const income = getIndividualIncomeForm(code);
 if (income) {
  const output = incomeOutputValues(income, calculated);
  if (code === '1701') return exportJuneActivityFields(income, calculated, output);
  return code === '1701v2018' ? exportRevisedActivityFields(output, incomeIncludesSpouse(code, calculated)) : output;
 }
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return businessTax.output?.(calculated) ?? calculated;
 const priorCredit = withholdingPriorRemittanceFields[code];
 const withholding = getWithholdingDefinition(code);
 if (priorCredit && withholding && calculated[withholding.prefix + 'optAmend'] !== 'Y') {
  const id = withholding.prefix + priorCredit;
  if (id in calculated) calculated[id] = '0.00';
 }
 if (code === '1602Qv2018' && is1602QDecedentWithdrawalInactive(calculated)) {
  const id = 'frm1602Q:txtSched1Amount15';
  if (id in calculated) calculated[id] = '';
 }
 if (code === '1621' && withholding) return withoutInactiveWithholdingScheduleValues(withholding, calculated);
 return calculated;
}

export function validateReturnValues(code: string, values: Record<string, string>): Record<string, string> {
 const errors = validateFormValues(code, values);
 const fields = getFormDefinition(code)?.fields;
 let output: Record<string, string> | undefined;
 for (const [id, value] of Object.entries(values)) {
  if (!/rdo/i.test(id)) continue;
  const district = value.trim().toUpperCase();
  if (!isFourCharacterRdoCode(district)) continue;
  if (errors[id] || (output ??= getReturnExportValues(code, values))[id]?.trim().toUpperCase() === district) {
   errors[id] = `RDO ${district} cannot fit the three-character RDO field for this form revision.`;
  }
 }
 const tinFields = ['tin1', 'tin2', 'tin3'].map(key => fields?.find(field => field.profileKey === key)?.id);
 const tin = tinFields.map(id => id ? values[id]?.trim() ?? '' : '');
 if (tinFields[0] && tin.every(part => /^\d{3}$/.test(part)) && !hasValidLegacyTinChecksum(tin.join(''))) {
  errors[tinFields[0]] ??= 'Check the nine-digit TIN. Its check digit is invalid.';
 }
 return errors;
}

function validateFormValues(code: string, values: Record<string, string>): Record<string, string> {
 if (code === '1601EQ') return validate1601EQ(values);
 const income = getIndividualIncomeForm(code);
 if (income) return validateIndividualIncome(income, values);
 const corporate = getCorporateIncomeForm(code);
 if (corporate) return validateCorporateIncome(corporate, calculateCorporateIncome(corporate, values));
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return validateBusinessTax(businessTax, values);
 const errors = validateWithholding(code, values);
 const emailId = getReturnEmailFieldId(code);
 if (!values[emailId]?.trim()) errors[emailId] = taxpayerEmailError('', true);
 return errors;
}

export function withSubmissionBranchCodes(code: string, values: Record<string, string>): Record<string, string> {
 const income = getIndividualIncomeForm(code);
 const corporate = getCorporateIncomeForm(code);
 const withholding = getWithholdingDefinition(code);
 const businessTax = getBusinessTaxForm(code);
 const businessTaxBranch = businessTax && businessTaxProfileField(businessTax, 'branchCode');
 const ids = businessTaxBranch ? [businessTaxBranch] : code === '1601EQ' ? ['frm1601EQ:txtBranchCode']
  : income ? income.fields.filter(field => /(?:BranchCode(?:Spouse|TYPE)?|TIN4(?:TYPE)?)$/i.test(field.id)).map(field => field.id)
  : corporate ? corporateFields(corporate).filter(field => field.profileKey === 'branchCode').map(field => field.id)
  : withholding?.sections.flatMap(section => section.fields).filter(field => field.profileKey === 'branchCode').map(field => field.id) ?? [];
 const submission = { ...values };
 for (const id of ids) {
  if (id in submission) submission[id] = formatFiveDigitBranchCode(submission[id]);
 }
 return submission;
}
export function getReturnPeriod(code: string, values: Record<string, string>): string {
 const income = getIndividualIncomeForm(code);
 if (income) return individualIncomePeriod(income, values);
 const corporate = getCorporateIncomeForm(code);
 if (corporate) return corporateReturnPeriod(corporate, values);
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return businessTax.period(values);
 return code === '1601EQ' ? `${values['frm1601EQ:txtYear'] || 'YYYY'}${values['frm1601EQ:optQuarter'] || 'Q'}` : withholdingReturnPeriod(code, values);
}
export function getReturnAmount(code: string, values: Record<string, string>): string | undefined {
 const income = getIndividualIncomeForm(code);
 if (income) return values[income.amount] || '0.00';
 const corporate = getCorporateIncomeForm(code);
 if (corporate) return corporate.amount ? values[corporate.amount] || '0.00' : undefined;
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return values[businessTax.amount] || '0.00';
 if (getWithholdingDefinition(code)?.period === 'year') return undefined;
 const field = code === '1601EQ' ? 'frm1601EQ:txtTotalAmountDue' : getWithholdingDefinition(code)?.totalField;
 return field ? values[field] || '0.00' : '0.00';
}
export function getReturnTin(code: string, values: Record<string, string>, profile: TaxpayerProfile): Pick<TaxpayerProfile, 'tin1'|'tin2'|'tin3'|'branchCode'> {
 const income = getIndividualIncomeForm(code);
 if (income) return {
  tin1: values[income.identity.tin1!] || profile.tin1, tin2: values[income.identity.tin2!] || profile.tin2,
  tin3: values[income.identity.tin3!] || profile.tin3, branchCode: values[income.identity.branchCode!] || profile.branchCode
 };
 const corporate = getCorporateIncomeForm(code);
 if (corporate) {
  const part = (key: 'tin1' | 'tin2' | 'tin3' | 'branchCode') => values[corporateProfileField(corporate, key) ?? ''] || profile[key];
  return { tin1: part('tin1'), tin2: part('tin2'), tin3: part('tin3'), branchCode: part('branchCode') };
 }
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) {
  const part = (key: 'tin1' | 'tin2' | 'tin3' | 'branchCode') => values[businessTaxProfileField(businessTax, key) ?? ''] || profile[key];
  return { tin1: part('tin1'), tin2: part('tin2'), tin3: part('tin3'), branchCode: part('branchCode') };
 }
 const prefix = code === '1601EQ' ? 'frm1601EQ:' : getWithholdingDefinition(code)?.prefix || '';
 return { tin1: values[`${prefix}txtTIN1`] || profile.tin1, tin2: values[`${prefix}txtTIN2`] || profile.tin2,
  tin3: values[`${prefix}txtTIN3`] || profile.tin3, branchCode: values[`${prefix}txtBranchCode`] || profile.branchCode };
}
export function getReturnAmended(code: string, values: Record<string, string>): boolean {
 const businessTax = getBusinessTaxForm(code);
 if (businessTax?.amended) return businessTax.amended(values);
 return Object.entries(values).some(([id, choice]) =>
  /^(Y|Yes)$/i.test(choice) && /:(optAmend(?:edReturn)?|AmendedRtn|rdoPg1I[23](Ammend|Amended)|txtAmended|rbAmendedRtn|optRemenderRtn)$/i.test(id));
}

export function getReturnEmailFieldId(code: string): string {
 const corporate = getCorporateIncomeForm(code);
 if (corporate) return corporateProfileField(corporate, 'email') ?? 'txtEmail';
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return businessTaxProfileField(businessTax, 'email') ?? 'txtEmail';
 return getIndividualIncomeForm(code)?.identity.email ?? getWithholdingDefinition(code)?.sections.flatMap(section => section.fields)
  .find(field => field.profileKey === 'email')?.id ?? 'txtEmail';
}
export function getReturnEmail(code: string, values: Record<string, string>, profile: TaxpayerProfile): string {
 const id = getReturnEmailFieldId(code);
 return (values[id] ?? (id === 'txtEmail' ? profile.email : '')).trim().toLowerCase();
}

/** Editable drafts follow profile corrections; finalized copies retain their saved identity. */
export function getManagedTaxpayerValues(
 code: string,
 profile: TaxpayerProfile,
 status: CreatedReturnStatus = 'Draft',
 values: Record<string, string> = {},
 options?: IncomeProfileOptions
): Record<string, string> {
 if (status !== 'Draft') return {};
 const income = getIndividualIncomeForm(code);
 if (income) return incomeProfileValues(income, profile, values, options);
 const corporate = getCorporateIncomeForm(code);
 if (corporate) return corporateProfileValues(corporate, profile, values);
 const businessTax = getBusinessTaxForm(code);
 if (businessTax) return businessTaxProfileValues(businessTax, profile);
 if (code === '1601EQ') return form1601EQProfileValues(profile);
 const definition = getWithholdingDefinition(code);
 if (!definition) return {};
 const managed = withholdingProfileValues(definition, profile);
 if (code === '0605' && profile.taxpayerClassification === 'I') {
  managed[definition.prefix + 'itemYearEndMonth'] = '12';
  managed[definition.prefix + 'itemFiscalStartMonth'] = 'Calendar';
 }
 return managed;
}

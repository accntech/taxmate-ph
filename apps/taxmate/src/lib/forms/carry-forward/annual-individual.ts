import { annualFilingFields, getIndividualIncomeForm, isShortFilingPeriod } from '../individual-income';
import { filedAmount, type AmountRule, type ReturnValues } from './rule-types';

const quarterlyCode = '1701Qv2018';
const quarterlyYear = 'frm1701q:txtYear';
const quarterlyNumber = 'frm1701q:DateQuarter';
const priorWithholding = 'frm1701q:txt57A';
const currentWithholding = 'frm1701q:txt58A';

const targets = {
 '1701v2018': 'frm1701:txtPg4IPart7_3A',
 '1701A': 'frm1701A:txt59A',
 '1701MS': 'frm1701MS:txtCreditableTaxNo3a'
} as const;

// Q3 combines its current Form 2307 credit with the filed prior-quarter withholding total.
// Annual forms report that first-three-quarters amount separately from tax payments and Q4 withholding.
export function annualIndividualWithholding(code: keyof typeof targets): AmountRule {
 const form = getIndividualIncomeForm(code)!;
 const filing = annualFilingFields[code]!;
 const taxYear = (values: ReturnValues) => /^\d{4}$/.test(values[form.year] ?? '') &&
  values[filing.shortPeriod] && !isShortFilingPeriod(filing, values) ? values[form.year] : undefined;
 return {
  sourceCodes: [quarterlyCode],
  projectionFields: [],
  contextFields: [form.year, filing.shortPeriod],
  getAmountSources(target) {
   const year = taxYear(target);
   return year ? [{
    formCode: quarterlyCode, returnPeriod: `${year}Q3`,
    predecessorPeriods: [`${year}Q1`, `${year}Q2`]
   }] : [];
  },
  getAmounts(target, source) {
   const year = taxYear(target);
   if (!year || year !== source[quarterlyYear] || source[quarterlyNumber] !== '3') return [];
   const prior = filedAmount(source[priorWithholding]);
   const current = filedAmount(source[currentWithholding]);
   if (prior === undefined || current === undefined || Number(prior) < 0 || Number(current) < 0) return [];
   const cents = Math.round(Number(prior) * 100) + Math.round(Number(current) * 100);
   return Number.isSafeInteger(cents) ? [{ field: targets[code], sourceField: priorWithholding, amount: (cents / 100).toFixed(2) }] : [];
  }
 };
}

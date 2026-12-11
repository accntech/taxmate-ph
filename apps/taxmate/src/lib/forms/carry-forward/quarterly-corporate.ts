import { quarterlyRegime } from '../corporate-income/quarterly/calculations';
import { filedAmount, precedingIncomeQuarter, type AmountRule, type ReturnValues } from './rule-types';

const code = '1702Qv2018C';
const id = (name: string) => 'frm1702q:' + name;
const year = id('txtYrEndYear');
const quarter = id('rbQuarter');
const periodType = id('rbForClndrFscl');
const periodMonth = id('rbYrEndMonth');
const atc = id('cbATC_2');
const deduction = id('rbMthdOfDdctns');
const contextFields = [year, quarter, periodType, periodMonth, atc, deduction];

function yearEndMonth(values: ReturnValues): number | undefined {
 const type = values[periodType];
 const month = type === 'C' ? 12 : Number(values[periodMonth]);
 return (type === 'C' || type === 'F') && Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined;
}

const schedules = {
 regular: ['Sched2:txtTax9', 'Sched2:txtTax8'],
 special: ['Sched1:txtTax9B', 'Sched1:txtTax8B'],
 exempt: ['Sched1:txtTax9A', 'Sched1:txtTax8A']
} as const;

// BIR Form 1702Q January 2018, Schedules 1 and 2, Item 9 (to date) → Item 8.
export const revisedQuarterlyCorporateCarryForward: AmountRule = {
 sourceCodes: [code],
 contextFields,
 projectionFields: [...contextFields, ...Object.values(schedules).map(([source]) => id(source))],
 getAmountSources(values) {
  if (!yearEndMonth(values)) return [];
  return precedingIncomeQuarter(code, values[year], Number(values[quarter]));
 },
 getAmounts(target, source) {
  const targetMonth = yearEndMonth(target);
  if (!targetMonth || targetMonth !== yearEndMonth(source) || target[periodType] !== source[periodType] ||
   target[year] !== source[year] || Number(target[quarter]) - Number(source[quarter]) !== 1 ||
   !target[atc] || target[atc] !== source[atc] ||
   !['Creditor', 'Debtor'].includes(target[deduction]) || target[deduction] !== source[deduction]) return [];
  const [sourceField, field] = schedules[quarterlyRegime(target[atc])].map(id);
  const amount = filedAmount(source[sourceField]);
  return amount === undefined ? [] : [{ field, sourceField, amount }];
 }
};

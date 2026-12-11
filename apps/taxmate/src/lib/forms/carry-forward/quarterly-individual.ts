import { quarterlyFilerReady, quarterlyIncludesSpouse, quarterlySelectedRate } from '../individual-income/quarterly';
import { filedAmount, precedingIncomeQuarter, type AmountRule, type CarryForwardAmount, type ReturnValues } from './rule-types';

const code = '1701Qv2018';
const id = (name: string) => 'frm1701q:' + name;
const year = id('txtYear');
const quarter = id('DateQuarter');
const spouseTinFields = ['txtSpouseTIN1', 'txtSpouseTIN2', 'txtSpouseTIN3'].map(id);

function spouseTin(values: ReturnValues, fields = spouseTinFields): string | undefined {
 const parts = fields.map(field => values[field]?.trim());
 return parts.every(part => part && /^\d{3}$/.test(part)) && parts.join('') !== '000000000'
  ? parts.join('') : undefined;
}

function compatibleIncome(source: ReturnValues, target: ReturnValues, spouse: boolean): CarryForwardAmount[] {
 if (!quarterlyFilerReady(source, spouse) || !quarterlyFilerReady(target, spouse)) return [];
 if (spouse) {
  const targetTin = spouseTin(target);
  if (!targetTin || targetTin !== spouseTin(source)) return [];
 } else if (target[id('optTaxpayerType')] !== source[id('optTaxpayerType')]) {
  return [];
 }
 const rate = quarterlySelectedRate(target, spouse);
 if (rate !== quarterlySelectedRate(source, spouse)) return [];
 if (rate === 'Graduated') {
  const method = id(spouse ? 'optSpouseMethod' : 'optMethodOfDeduction');
  if (source[method] !== target[method]) return [];
 }
 const column = spouse ? 'B' : 'A';
 const items = rate === 'Graduated' ? ['45', '42'] : rate === 'Percentage' ? ['51', '50'] : undefined;
 if (!items) return [];
 const [sourceField, field] = items.map(item => id('txt' + item + column));
 const amount = filedAmount(source[sourceField]);
 return amount === undefined ? [] : [{ field, sourceField, amount }];
}

const contextFields = [
 year, quarter, 'income:useSavedSpouse', ...spouseTinFields,
 ...['optTaxpayerType', 'optATC', 'optSpouseATC', 'optMethodOfDeduction', 'optSpouseMethod',
  'optSpouseType_1', 'optSpouseType_2', 'optSpouseType_3'].map(id)
];

// BIR Form 1701Q January 2018, Schedule I Items 42/45 and Schedule II Items 50/51.
export const quarterlyIndividualCarryForward: AmountRule = {
 sourceCodes: [code],
 contextFields,
 projectionFields: [...contextFields, ...['txt45A', 'txt45B', 'txt51A', 'txt51B', 'txt57A', 'txt58A'].map(id)],
 getAmountSources(values) {
  return precedingIncomeQuarter(code, values[year], Number(values[quarter]));
 },
 getAmounts(target, source) {
  if (target[year] !== source[year] || Number(target[quarter]) - Number(source[quarter]) !== 1) return [];
  return [
   ...compatibleIncome(source, target, false),
   ...(quarterlyIncludesSpouse(code, target) ? compatibleIncome(source, target, true) : [])
  ];
 }
};

const legacy = '1701Q';
const legacySpouse = ['txt7TIN1', 'txt7TIN2', 'txt7TIN3'].map(id);
const legacyFields = [year, quarter, 'income:useSavedSpouse', ...legacySpouse,
 id('optATC20'), id('optATC22'), 'frm1701:optMethodOfDeduction23', 'frm1701:optMethodOfDeduction24'];

// BIR Form 1701Q July 2008, Item 36 taxable income to date → Item 35.
export const legacyQuarterlyIndividualCarryForward: AmountRule = {
 sourceCodes: [legacy],
 contextFields: legacyFields,
 projectionFields: [...legacyFields, id('txt36A'), id('txt36B')],
 getAmountSources(values) {
  return precedingIncomeQuarter(legacy, values[year], Number(values[quarter]));
 },
 getAmounts(target, source) {
  if (target[year] !== source[year] || Number(target[quarter]) - Number(source[quarter]) !== 1) return [];
  return (['A', 'B'] as const).flatMap(column => {
   const spouse = column === 'B';
   const atc = id(spouse ? 'optATC22' : 'optATC20');
   const method = spouse ? 'frm1701:optMethodOfDeduction24' : 'frm1701:optMethodOfDeduction23';
   if (!target[atc] || target[atc] !== source[atc] || !['I', 'O'].includes(target[method]) ||
    target[method] !== source[method]) return [];
   if (spouse) {
    const targetTin = spouseTin(target, legacySpouse);
    if (!quarterlyIncludesSpouse(legacy, target) || !quarterlyIncludesSpouse(legacy, source) ||
     !targetTin || targetTin !== spouseTin(source, legacySpouse)) return [];
   }
   const sourceField = id('txt36' + column);
   const amount = filedAmount(source[sourceField]);
   return amount === undefined ? [] : [{ field: id('txt35' + column), sourceField, amount }];
  });
 }
};

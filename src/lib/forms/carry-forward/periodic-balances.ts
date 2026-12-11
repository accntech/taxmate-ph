import { monthlyRemittances, monthsOfQuarter, quarterlyFiledFields } from './expanded-withholding';
import { daysInMonth, parseIso } from '#lib/components/ui/date-input/date-arithmetic.ts';
import { filedAmount, type AmountRule, type ReturnValues } from './rule-types';

const eq = (name: string) => 'frm1601EQ:' + name;
const eqYear = eq('txtYear');
const eqQuarter = eq('optQuarter');
const eqAmount = eq('txtTotalAmountDue');
const eqElection = eq('overpaymentOption');

function credit(value: string | undefined): string | undefined {
 const amount = filedAmount(value);
 return amount && amount.startsWith('-') && Number(amount) < 0 ? amount.slice(1) : undefined;
}

// 1601-EQ January 2018, prior quarter Item 30 and its carry-over election → Item 23.
export const expandedWithholdingCarryForward: AmountRule = {
 sourceCodes: ['1601EQ', '0619E'],
 getRemittances: monthlyRemittances,
 contextFields: [eqYear, eqQuarter],
 projectionFields: [eqYear, eqQuarter, eqAmount, eqElection, ...quarterlyFiledFields],
 getAmountSources(values) {
  const year = values[eqYear];
  const quarter = values[eqQuarter];
  if (!/^\d{4}$/.test(year ?? '') || !/^Q[1-4]$/.test(quarter ?? '')) return [];
  const monthly = monthsOfQuarter(year, Number(quarter[1])).map(returnPeriod => ({ formCode: '0619E', returnPeriod }));
  if (quarter === 'Q1') return monthly;
  const previous = Number(quarter[1]) - 1;
  return [{
   formCode: '1601EQ',
   returnPeriod: `${year}Q${previous}`,
   predecessorPeriods: Array.from({ length: previous - 1 }, (_, i) => `${year}Q${i + 1}`)
  }, ...monthly];
 },
 getAmounts(target, source) {
  if (target[eqYear] !== source[eqYear] || source[eqElection] !== 'carry' ||
   Number(target[eqQuarter]?.[1]) - Number(source[eqQuarter]?.[1]) !== 1) return [];
  const amount = credit(source[eqAmount]);
  return amount === undefined ? [] : [{ field: eq('txtOverremittancePreviousQuarter'), sourceField: eqAmount, amount }];
 }
};

const vat = (name: string) => 'frm2550qv2024:' + name;
const vatCalendar = vat('optAmend');
const vatQuarter = vat('OptQuarter');
const vatShort = vat('OptShortPrd');
const vatFrom = vat('RtnPeriodFromNo4');
const vatTo = vat('RtnPeriodToNo4');
const vatAmount = vat('netVatPayable');

function vatPeriod(values: ReturnValues, preceding = false): string | undefined {
 const start = parseIso(values[vatFrom] ?? '');
 const quarter = Number(values[vatQuarter]);
 const calendar = values[vatCalendar];
 if (values[vatShort] !== 'N' || !start || start.d !== 1 || ![1, 2, 3, 4].includes(quarter)) return;
 if (calendar === 'Y') {
  if (start.m !== (quarter - 1) * 3 + 1) return;
  if (!preceding) return `${start.y}-Q${quarter}`;
  return quarter === 1 ? `${start.y - 1}-Q4` : `${start.y}-Q${quarter - 1}`;
 }
 if (calendar !== 'N') return;
 const lastMonth = new Date(Date.UTC(start.y, start.m + 1, 1));
 const lastYear = lastMonth.getUTCFullYear();
 const month = lastMonth.getUTCMonth() + 1;
 const actualEnd = new Date(Date.UTC(lastYear, month - 1, daysInMonth(lastYear, month))).toISOString().slice(0, 10);
 if (values[vatTo] !== actualEnd) return;
 if (!preceding) return `${values[vatFrom]} to ${actualEnd}`;
 const from = new Date(Date.UTC(start.y, start.m - 4, 1)).toISOString().slice(0, 10);
 const to = new Date(Date.UTC(start.y, start.m - 1, 0)).toISOString().slice(0, 10);
 return `${from} to ${to}`;
}

// 2550Q April 2024 Item 61B excess input tax → Item 38B, separate from Item 26 excess credits.
export const revisedVatCarryForward: AmountRule = {
 sourceCodes: ['2550Qv2024'],
 contextFields: [vatCalendar, vatQuarter, vatShort, vatFrom, vatTo],
 projectionFields: [vatCalendar, vatQuarter, vatShort, vatFrom, vatTo, vatAmount],
 getAmountSources(values) {
  const period = vatPeriod(values, true);
  return period ? [{ formCode: '2550Qv2024', returnPeriod: period }] : [];
 },
 getAmounts(target, source) {
  const period = vatPeriod(target, true);
  if (!period || vatPeriod(source) !== period) return [];
  const amount = credit(source[vatAmount]);
  return amount === undefined ? [] : [{ field: vat('inputTaxCarried'), sourceField: vatAmount, amount }];
 }
};

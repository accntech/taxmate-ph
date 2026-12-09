import { describe, expect, it } from 'vitest';
import { getFormDefinition, listForms } from '$lib/forms';
import { getReturnAmended } from '$lib/forms/form-runtime';

const coverageModules = import.meta.glob('$lib/forms/carry-forward/coverage.ts');

async function loadCoverage() {
 const load = Object.values(coverageModules)[0];
 expect(load, 'a carry-forward coverage manifest exists').toBeDefined();
 return await load!() as typeof import('$lib/forms/carry-forward/coverage');
}

describe('carry-forward coverage', () => {
 it('gives every selectable revision an explicit coverage decision', async () => {
  const { carryForwardCoverage } = await loadCoverage();
  expect(Object.keys(carryForwardCoverage).sort()).toEqual(listForms().map(form => form.code).sort());
  for (const [code, rule] of Object.entries(carryForwardCoverage)) {
   const form = getFormDefinition(code)!;
   if (!rule.amendment) {
    expect(rule.manualReason).toBeTruthy();
    continue;
   }
   const { field, yes, no } = rule.amendment;
   const control = form.fields.find(candidate => candidate.id === field);
   expect(control?.options, code).toContain(yes);
   expect(control?.options, code).toContain(no);
   expect(getReturnAmended(code, { [field]: yes }), code).toBe(true);
   expect(getReturnAmended(code, { [field]: no }), code).toBe(false);
  }
 });

 it('captures the 0619F tax type separately from the filing month', async () => {
  const { projectFilingIdentity } = await loadCoverage();
  const field = 'frm0619F:txtTaxTypeCode';
  expect(projectFilingIdentity('0619F', { [field]: 'WB' })).toEqual({ [field]: 'WB' });
  expect(projectFilingIdentity('0619F', { [field]: 'WF' })).toEqual({ [field]: 'WF' });
 });

 it('uses the immediately preceding cumulative income at the same 1701Q regime', async () => {
  const { getCarryForwardRule, projectCarryForwardValues } = await loadCoverage();
  const rule = getCarryForwardRule('1701Qv2018')!;
  const target = {
   'frm1701q:txtYear': '2025', 'frm1701q:DateQuarter': '3',
   'frm1701q:optATC': 'II015'
  };
  const source = projectCarryForwardValues('1701Qv2018', {
   ...target, 'frm1701q:DateQuarter': '2', 'frm1701q:txt51A': '140000.00',
   'frm1701q:txt45A': '90000.00', 'frm1701q:txtTaxpayerName': 'private'
  });
  expect(source).not.toHaveProperty('frm1701q:txtTaxpayerName');
  expect(rule.getAmountSources?.(target)).toEqual([
   { formCode: '1701Qv2018', returnPeriod: '2025Q2', predecessorPeriods: ['2025Q1'] }
  ]);
  expect(rule.getAmounts?.(target, source)).toEqual([
   { field: 'frm1701q:txt50A', sourceField: 'frm1701q:txt51A', amount: '140000.00' }
  ]);
  expect(rule.getAmounts?.({ ...target, 'frm1701q:optATC': 'II012' }, source)).toEqual([]);
 });

 it('retains a graduated loss and keeps spouse amounts separate', async () => {
  const { getCarryForwardRule } = await loadCoverage();
  const rule = getCarryForwardRule('1701Qv2018')!;
  const target = {
   'frm1701q:txtYear': '2025', 'frm1701q:DateQuarter': '2',
   'frm1701q:optATC': 'II012', 'frm1701q:optMethodOfDeduction': 'I',
   'frm1701q:optSpouseATC': 'II015', 'income:useSavedSpouse': 'Y',
   'frm1701q:txtSpouseTIN1': '123', 'frm1701q:txtSpouseTIN2': '456', 'frm1701q:txtSpouseTIN3': '789'
  };
  const source = {
   ...target, 'frm1701q:DateQuarter': '1', 'frm1701q:txt45A': '-3500.00',
   'frm1701q:txt51B': '76000.00'
  };
  expect(rule.getAmounts?.(target, source)).toEqual([
   { field: 'frm1701q:txt42A', sourceField: 'frm1701q:txt45A', amount: '-3500.00' },
   { field: 'frm1701q:txt50B', sourceField: 'frm1701q:txt51B', amount: '76000.00' }
  ]);
  expect(rule.getAmounts?.({ ...target, 'frm1701q:txtSpouseTIN3': '111' }, source)).toHaveLength(1);
 });
});

describe('verified filing amount mappings', () => {
 it('carries an elected expanded withholding over-remittance within one calendar year', async () => {
  const { getCarryForwardRule } = await loadCoverage();
  const rule = getCarryForwardRule('1601EQ')!;
  const original = {
   'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q2',
   'frm1601EQ:txtTotalAmountDue': '-1500.00', 'frm1601EQ:overpaymentOption': 'carry'
  };
  const next = { 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q3' };
  expect(rule.getAmounts?.(next, original)).toEqual([
   { field: 'frm1601EQ:txtOverremittancePreviousQuarter', sourceField: 'frm1601EQ:txtTotalAmountDue', amount: '1500.00' }
  ]);
  expect(rule.getAmounts?.(next, { ...original, 'frm1601EQ:overpaymentOption': 'refund' })).toEqual([]);
  expect(rule.getAmountSources?.({ 'frm1601EQ:txtYear': '2026', 'frm1601EQ:optQuarter': 'Q1' })).toEqual([
   { formCode: '0619E', returnPeriod: '202601' }, { formCode: '0619E', returnPeriod: '202602' }
  ]);
 });

 it('uses excess input VAT instead of total credits when 2550Q rolls into the next year', async () => {
  const { getCarryForwardRule } = await loadCoverage();
  const rule = getCarryForwardRule('2550Qv2024')!;
  const mode = { 'frm2550qv2024:optAmend': 'Y', 'frm2550qv2024:OptShortPrd': 'N' };
  const next = { ...mode, 'frm2550qv2024:OptQuarter': '1', 'frm2550qv2024:RtnPeriodFromNo4': '2026-01-01' };
  const source = {
   ...mode, 'frm2550qv2024:OptQuarter': '4', 'frm2550qv2024:RtnPeriodFromNo4': '2025-10-01',
   'frm2550qv2024:netVatPayable': '-12000.00', 'frm2550qv2024:excessCredits': '-13500.00'
  };
  expect(rule.getAmountSources?.(next)).toEqual([{ formCode: '2550Qv2024', returnPeriod: '2025-Q4' }]);
  expect(rule.getAmounts?.(next, source)).toEqual([
   { field: 'frm2550qv2024:inputTaxCarried', sourceField: 'frm2550qv2024:netVatPayable', amount: '12000.00' }
  ]);
  expect(rule.getAmounts?.({ ...next, 'frm2550qv2024:OptShortPrd': 'Y' }, source)).toEqual([]);
 });

 it('matches VAT fiscal quarters by exact adjacent dates', async () => {
  const { getCarryForwardRule } = await loadCoverage();
  const rule = getCarryForwardRule('2550Qv2024')!;
  const mode = { 'frm2550qv2024:optAmend': 'N', 'frm2550qv2024:OptShortPrd': 'N' };
  const next = {
   ...mode, 'frm2550qv2024:OptQuarter': '2',
   'frm2550qv2024:RtnPeriodFromNo4': '2025-02-01', 'frm2550qv2024:RtnPeriodToNo4': '2025-04-30'
  };
  const source = {
   ...mode, 'frm2550qv2024:OptQuarter': '1',
   'frm2550qv2024:RtnPeriodFromNo4': '2024-11-01', 'frm2550qv2024:RtnPeriodToNo4': '2025-01-31',
   'frm2550qv2024:netVatPayable': '-1350.00'
  };
  expect(rule.getAmountSources?.(next)).toEqual([{ formCode: '2550Qv2024', returnPeriod: '2024-11-01 to 2025-01-31' }]);
  expect(rule.getAmounts?.(next, source)).toEqual([
   { field: 'frm2550qv2024:inputTaxCarried', sourceField: 'frm2550qv2024:netVatPayable', amount: '1350.00' }
  ]);
  expect(rule.getAmounts?.(next, { ...source, 'frm2550qv2024:RtnPeriodToNo4': '2025-01-30' })).toEqual([]);
 });

 it('carries cumulative legacy 1701Q taxable income rather than current-quarter receipts', async () => {
  const { getCarryForwardRule } = await loadCoverage();
  const rule = getCarryForwardRule('1701Q')!;
  const target = {
   'frm1701q:txtYear': '2017', 'frm1701q:DateQuarter': '2', 'frm1701q:optATC20': 'II012',
   'frm1701:optMethodOfDeduction23': 'I'
  };
  expect(rule.getAmounts?.(target, { ...target, 'frm1701q:DateQuarter': '1', 'frm1701q:txt36A': '1942.00' })).toEqual([
   { field: 'frm1701q:txt35A', sourceField: 'frm1701q:txt36A', amount: '1942.00' }
  ]);
 });

 it('carries the applicable prior corporate income where the fiscal year end and regime match', async () => {
  const { getCarryForwardRule, projectFilingIdentity } = await loadCoverage();
  const rule = getCarryForwardRule('1702Qv2018C')!;
  const target = {
   'frm1702q:txtYrEndYear': '2026', 'frm1702q:rbYrEndMonth': '11', 'frm1702q:rbQuarter': '2',
   'frm1702q:rbForClndrFscl': 'F', 'frm1702q:cbATC_2': 'IC010', 'frm1702q:rbMthdOfDdctns': 'Creditor'
  };
  const source = { ...target, 'frm1702q:rbQuarter': '1', 'frm1702q:Sched2:txtTax9': '3000.00' };
  expect(projectFilingIdentity('1702Qv2018C', source)).toMatchObject({ 'filing:yearEndMonth': '11' });
  expect(rule.getAmounts?.(target, source)).toEqual([
   { field: 'frm1702q:Sched2:txtTax8', sourceField: 'frm1702q:Sched2:txtTax9', amount: '3000.00' }
  ]);
  expect(rule.getAmounts?.(target, { ...source, 'frm1702q:rbYrEndMonth': '12' })).toEqual([]);
 });
});

describe('annual individual withholding carry-forward', () => {
 it.each([
  ['1701v2018', 'frm1701:txtPg1I1Year', 'frm1701:rdoPg1I3ShortPeriod', 'No', 'frm1701:txtPg4IPart7_3A'],
  ['1701A', 'frm1701A:txtYear', 'frm1701A:optShortPeriod', 'N', 'frm1701A:txt59A'],
  ['1701MS', 'frm1701MS:txtYearNo1', 'frm1701MS:txtReturnPeriod', 'N', 'frm1701MS:txtCreditableTaxNo3a']
 ])('%s uses Q3 cumulative creditable withholding and excludes quarterly payments', async (code, year, shortField, no, targetField) => {
  const { getCarryForwardRule, projectCarryForwardValues } = await loadCoverage();
  const rule = getCarryForwardRule(code)!;
  const target = { [year]: '2025', [shortField]: no };
  const source = projectCarryForwardValues('1701Qv2018', {
   'frm1701q:txtYear': '2025', 'frm1701q:DateQuarter': '3', 'frm1701q:optATC': 'II015',
   'frm1701q:txt56A': '100000.00', 'frm1701q:txt57A': '600.25', 'frm1701q:txt58A': '399.75'
  });
  expect(rule.getAmountSources?.(target)).toEqual([
   { formCode: '1701Qv2018', returnPeriod: '2025Q3', predecessorPeriods: ['2025Q1', '2025Q2'] }
  ]);
  expect(rule.getAmounts?.(target, source)).toEqual([
   { field: targetField, sourceField: 'frm1701q:txt57A', amount: '1000.00' }
  ]);
  expect(rule.getAmounts?.({ ...target, [shortField]: 'Y' }, source)).toEqual([]);
 });
});

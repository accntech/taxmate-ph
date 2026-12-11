import { expect, it } from 'vitest';
import { getCarryForwardRule, projectCarryForwardValues } from '#lib/forms/carry-forward/coverage.ts';
import { resolveRelatedReturns } from '#lib/forms/carry-forward/resolve.ts';
import type { FilingContext, FilingEvent } from '#lib/forms/carry-forward/types.ts';

const tin = '123456789';
const branch = '00001';
const principal = 'frm0619E:txtTax14';
const first = 'frm1601EQ:txtRemittanceFirstMonth';
const second = 'frm1601EQ:txtRemittanceSecondMonth';
const total = 'frm1601EQ:txtTotalTaxesWithheld';
const quarter = { formCode: '1601EQ', returnPeriod: '2025Q2', tin, branch,
 values: { 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q2' } };
const annual = { formCode: '1604Ev2018', returnPeriod: '2025', tin, branch, values: { 'frm1604e:txtYear': '2025' } };
const paid = (taxPaid: string, reference: string, penaltiesPaid = '0') =>
 ({ taxPaid, reference, penaltiesPaid, paidOn: '2025-06-10' });
function filed(id: string, formCode: string, returnPeriod: string, fields: Record<string,string>, extras: Partial<FilingEvent> = {}): FilingEvent {
 return { id, formCode, returnPeriod, tin, branch, submittedAt: 100, amended: false, source: 'external',
  snapshot: { version: 1, fields: projectCarryForwardValues(formCode, fields), identity: {} }, ...extras };
}
function amounts(ctx: FilingContext, events: FilingEvent[]) {
 return resolveRelatedReturns(ctx, events, getCarryForwardRule(ctx.formCode)).proposals;
}
const apr = filed('apr', '0619E', '202504', { [principal]: '100', 'frm0619E:txtTax18': '102' }, { payment: paid('80', 'A', '2') });
const may = filed('may', '0619E', '202505', { [principal]: '50' });
const q2 = filed('q2', '1601EQ', '2025Q2', { [total]: '230', [first]: '80', [second]: '50' }, { payment: paid('100', 'Q', '5') });
it('uses recorded principal and separately flags an unrecorded monthly remittance, excluding month three', () => {
 const jun = filed('jun', '0619E', '202506', { [principal]: '40' });
 expect(amounts(quarter, [apr, may, jun])).toMatchObject([
  { field: first, amount: 80, sourceIds: ['apr'] }, { field: second, amount: 50, requiresPaymentConfirmation: true }
 ]);
 expect(amounts(quarter, [apr])[0]?.requiresPaymentConfirmation).toBeFalsy();
});
it('adds distinct payments on original and amended returns and drops superseded evidence corrections', () => {
 const amendment = filed('amend', '0619E', '202504', { [principal]: '110' }, { amended: true, submittedAt: 200, payment: paid('30', 'B') });
 const corrected = { ...apr, id: 'corrected', supersedesId: 'apr', payment: paid('75', 'A') };
 expect(amounts(quarter, [apr, corrected, amendment])).toMatchObject([{ field: first, amount: 105 }]);
 for (const items of [[amendment], [apr, { ...amendment, payment: paid('30', 'A') }], [apr, { ...amendment, payment: undefined }]]) {
  expect(amounts(quarter, items)).toMatchObject([{ amount: 110, requiresPaymentConfirmation: true }]);
 }
});
it('reconciles the annual quarter against monthly and quarterly actual payments and preserves real penalties', () => {
 const recordedMay = { ...may, payment: paid('50', 'M', '1') };
 const prefix = 'frm1604e:txtSched1';
 const result = amounts(annual, [apr, recordedMay, q2]);
 expect(result).toMatchObject([{ field: prefix+'TaxWithheld2', amount: 230 }, { field: prefix+'Penalties2', amount: 8 }]);
 expect(result.some(value => value.requiresPaymentConfirmation)).toBe(false);
 for (const events of [[apr, may, q2], [apr, recordedMay, { ...q2, payment: paid('90','Q') }],
  [apr, { ...recordedMay, payment: paid('50', 'A') }, q2]]) {
  expect(amounts(annual, events)).toMatchObject([{ field: prefix+'TaxWithheld2', amount: 230, requiresPaymentConfirmation: true }]);
 }
 expect(amounts({ ...annual, formCode: '1604E' }, [q2])).toEqual([]);
});

it.each([1, 2, 3, 4])('maps Q%i to the correct months and annual row', quarterNumber => {
 const month = (quarterNumber - 1) * 3 + 1;
 const monthly = [0, 1, 2].map(offset => filed(String(offset), '0619E', '2025' + String(month + offset).padStart(2, '0'), { [principal]: String(5 + offset) }));
 const quarterPeriod = '2025Q' + quarterNumber;
 const quarterTarget = { ...quarter, returnPeriod: quarterPeriod, values: { ...quarter.values, 'frm1601EQ:optQuarter': 'Q' + quarterNumber } };
 expect(amounts(quarterTarget, monthly)).toMatchObject([{ field: first, amount: 5 }, { field: second, amount: 6 }]);
 const original = filed('original', '1601EQ', quarterPeriod, { [total]: '15', [first]: '0', [second]: '0' });
 const amendment = filed('amended', '1601EQ', quarterPeriod, { [total]: '20', [first]: '0', [second]: '0' }, { amended: true, submittedAt: 200 });
 expect(amounts(annual, [amendment, original])).toMatchObject([{ field: 'frm1604e:txtSched1TaxWithheld' + quarterNumber, amount: 20, sourceIds: ['amended'], requiresPaymentConfirmation: true }]);
});

it('copies receipt details only for one positive payment after reconciliation', () => {
 const source = filed('q3', '1601EQ', '2025Q3', { [total]: '100', [first]: '0', [second]: '0' }, { payment: { ...paid('100', 'Receipt-12'), bank: '123' } });
 const result = amounts(annual, [source]);
 expect(result[0].paymentDetails).toEqual({ 'frm1604e:txtSched1RemDate3': '2025-06-10', 'frm1604e:txtSched1BankCode3': '123', 'frm1604e:txtSched1TRANo3': 'Receipt-12' });
 expect(result[1].paymentDetails).toBeUndefined();
 expect(amounts(annual, [apr, { ...may, payment: paid('50','M') }, q2])[0].paymentDetails).toBeUndefined();
});

it('requires confirmation for potentially duplicated payments when one matching receipt lacks a reference', () => {
 const amendment = filed('amend', '0619E', '202504', { [principal]: '160' }, { amended: true, submittedAt: 200, payment: paid('80', '', '2') });
 for (const rows of [[apr, amendment], [{ ...apr, payment: paid('80', '', '2') }, { ...amendment, payment: paid('80', 'B', '2') }]]) {
  expect(amounts(quarter, rows)).toMatchObject([{ amount: 160, requiresPaymentConfirmation: true }]);
 }
});

it('requires review if both monthly filings claim the same payment reference', () => {
 const duplicate = { ...may, payment: paid('50', 'A') };
 expect(amounts(quarter, [apr, duplicate])).toMatchObject([
  { field: first, amount: 100, requiresPaymentConfirmation: true },
  { field: second, amount: 50, requiresPaymentConfirmation: true }
 ]);
});

it('leaves nil filings out of the payment confirmation queue', () => {
 const nilMonth = filed('nil-month', '0619E', '202504', { [principal]: '0.00' });
 const nilQuarter = filed('nil-quarter', '1601EQ', '2025Q2', { [total]: '0.00', [first]: '0.00', [second]: '0.00' });
 expect(amounts(quarter, [nilMonth])).toEqual([]);
 expect(amounts(annual, [nilMonth, nilQuarter])).toEqual([]);
});

it('reconciles an annual quarter with a filed nil month and a single actual quarterly payment', () => {
 const nil = filed('nil-month', '0619E', '202504', { [principal]: '0.00' });
 const paidQuarter = { ...q2, snapshot: { ...q2.snapshot!, fields: { [total]: '100.00', [first]: '0.00', [second]: '0.00' } } };
 expect(amounts(annual, [nil, paidQuarter])).toMatchObject([
  { amount: 100, amountBasis: 'recorded-payment' },
  { amount: 5, amountBasis: 'recorded-payment' }
 ]);
});

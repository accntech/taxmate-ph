import { expect, it } from 'vitest';
import { reviewAnnualWithholdingReceipts as review } from '#lib/forms/carry-forward/annual-withholding-receipts.ts';
import type { FilingContext, FilingEvent } from '#lib/forms/carry-forward/types.ts';

const context: FilingContext = { formCode: '1604Ev2018', returnPeriod: '2025', tin: '123456789', branch: '00001', values: { 'frm1604e:txtYear': '2025' } };
function filing(id: string, formCode: string, returnPeriod: string, fields: Record<string,string>, overrides: Partial<FilingEvent> = {}): FilingEvent {
 return { id, formCode, returnPeriod, tin: context.tin, branch: context.branch, amended: false, source: 'external', submittedAt: 100,
  snapshot: { version: 1, fields, identity: {} }, ...overrides };
}
const payment = (taxPaid: string, reference: string, penaltiesPaid = '0') => ({ taxPaid, reference, penaltiesPaid, paidOn: '2025-05-15', bank: 'ABC' });
const apr = filing('apr-original', '0619E', '202504', { 'frm0619E:txtTax14': '100' }, { payment: payment('80', 'A', '3') });
const may = filing('may-original', '0619E', '202505', { 'frm0619E:txtTax14': '50' }, { payment: payment('50', 'M') });
const quarterlyFields = { 'frm1601EQ:txtRemittanceFirstMonth': '80', 'frm1601EQ:txtRemittanceSecondMonth': '50', 'frm1601EQ:txtTotalTaxesWithheld': '180' };
const q2 = filing('q-original', '1601EQ', '2025Q2', quarterlyFields, { payment: payment('50', 'Q') });
const amended = filing('q-amended', '1601EQ', '2025Q2', { ...quarterlyFields, 'frm1601EQ:txtTotalTaxesWithheld': '200' },
 { submittedAt: 200, amended: true, payment: payment('20', 'R', '1') });

it('shows the original and additional amended payments and the latest quarter declaration, scoped to the filing identity', () => {
 const correction = { ...apr, id: 'corrected', supersedesId: apr.id };
 const other = [ { ...may, tin: '100000000' }, { ...may, branch: '00002' }, { ...may, returnPeriod: '202405' }, { ...may, returnPeriod: '202506' }, { ...may, source: 'draft' as FilingEvent['source'] }];
 const rows = review(context, [apr, correction, may, q2, amended, ...other]);
 expect(rows.map(r => r.quarter)).toEqual([1,2,3,4]);
 expect(rows[1]).toMatchObject({ status: 'reconciled', declaredWithholding: 200, declarationSourceId: amended.id, recordedPrincipal: 200, recordedPenalties: 4, difference: 0, issues: [] });
 expect(rows[1].receipts.map(r => r.sourceId).sort()).toEqual(['corrected','may-original','q-amended','q-original']);
 expect(rows[1].receipts.find(r => r.sourceId === amended.id)).toMatchObject({ formCode: '1601EQ', returnPeriod: '2025Q2', amended: true, submittedAt: 200, paidOn: '2025-05-15', bank: 'ABC', reference: 'R', principal: 20, penalties: 1 });
});
it('shows the known receipts and principal difference while identifying missing and mismatched months', () => {
 const row = review(context, [apr, { ...may, payment: undefined }, q2])[1];
 expect(row).toMatchObject({ status: 'review', recordedPrincipal: 130, recordedPenalties: 3, difference: 50 });
 expect(row.issues.join(' ')).toMatch(/0619E.*202505/);
 expect(review(context, [apr, q2])[1].issues.join(' ')).toMatch(/0619E.*202505/);
});
it('shows both possibly duplicated receipts and withholds ambiguous totals', () => {
 const row = review(context, [apr, { ...may, payment: payment('50','A') }, q2])[1];
 expect(row.receipts).toHaveLength(3);
 expect(row.issues.join(' ')).toMatch(/duplicate/i);
 expect(row.status).toBe('review');
 expect(row.recordedPrincipal).toBeUndefined();
 expect(row.difference).toBeUndefined();
});
it('keeps a monthly receipt visible without a quarterly filing and distinguishes unavailable history', () => {
 expect(review(context, [apr])[1]).toMatchObject({ status: 'review', recordedPrincipal: 80, receipts: [{ sourceId: apr.id }] });
 expect(review(context, [apr])[1].declaredWithholding).toBeUndefined();
 expect(review(context, null).every(row => row.status === 'unavailable')).toBe(true);
 expect(review({ ...context, formCode: '1604E' }, [q2])).toEqual([]);
});

it('directs excess payments to the supporting evidence and the submitted quarter declaration', () => {
 const excess = { ...q2, payment: payment('60', 'Q') };
 const row = review(context, [apr, may, excess])[1];
 expect(row).toMatchObject({ status: 'review', recordedPrincipal: 190, difference: -10 });
 expect(row.issues.join(' ')).toMatch(/exceed.*Item 19/i);
});

it('preserves a known working-copy ID for provenance without inventing a draft link for older history', () => {
 const linked = { ...q2, workingCopyId: 'quarter-copy' };
 const row = review(context, [apr, may, linked])[1];
 expect(row.declarationWorkingCopyId).toBe('quarter-copy');
 expect(row.receipts.find(receipt => receipt.sourceId === q2.id)?.workingCopyId).toBe('quarter-copy');
 expect(row.receipts.find(receipt => receipt.sourceId === apr.id)?.workingCopyId).toBeUndefined();
});

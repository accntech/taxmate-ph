import { expect, it } from 'vitest';
import { reviewAnnualCompensationRemittances as review, withSubmittedCompensationDeclaration } from '#lib/forms/carry-forward/annual-compensation-remittances.ts';
import { projectCarryForwardValues } from '#lib/forms/carry-forward/coverage.ts';
import type { FilingContext, FilingEvent } from '#lib/forms/carry-forward/types.ts';
import type { CreatedReturn, ExternalFilingEvent } from '#lib/ebirforms/created-returns.ts';

it.each([
 ['1601C', ['txtTax18', 'txtTax19', 'txtTax21A', 'txtTax21B', 'txtTax24D', 'txtTax20', 'txtTax22', 'txtTax23', 'txtTax25']],
 ['1601Cv2018', ['txtTax25', 'txtTax26', 'txtTax28', 'txtTax29', 'txtTax35', 'txtTax27', 'txtTax30', 'txtTax31', 'txtTax36']],
] as const)('captures the filed compensation withholding, adjustment, credits, and penalties for %s', (formCode, fields) => {
 const values = Object.fromEntries(fields.map((field, i) => ['frm1601c:' + field, i === 1 ? '-50.00' : '0.00']));
 expect(projectCarryForwardValues(formCode, { ...values, 'frm1601c:txtTIN1': '123' })).toEqual(values);
});

const context: FilingContext = {
 formCode: '1604C', returnPeriod: '2025', tin: '123456789', branch: '00001', values: { 'frm1604c:txtYear': '2025' }
};

function declaration(withheld: string, adjustment: string, prior: string, other: string, penalties: string) {
 return { version: 1 as const, identity: {}, fields: {
  'frm1601c:txtTax25': withheld, 'frm1601c:txtTax26': adjustment, 'frm1601c:txtTax28': prior,
  'frm1601c:txtTax29': other, 'frm1601c:txtTax35': penalties
 } };
}

function filing(overrides: Partial<FilingEvent> = {}): FilingEvent {
 return {
  id: 'january', formCode: '1601Cv2018', returnPeriod: '202501', source: 'external',
  tin: context.tin, branch: context.branch,
  amended: false, submittedAt: 100, snapshot: declaration('1000.05', '-50.00', '0', '', '5.10'),
  payment: { taxPaid: '950.05', penaltiesPaid: '5.10', paidOn: '2025-02-07', bank: 'ABC', reference: 'RCPT-1' },
  ...overrides
 };
}

it('supplements a sparse filing snapshot without replacing captured amounts or borrowing from a different submitted copy', () => {
 const event: ExternalFilingEvent = {
  ...filing(), source: 'external', workingCopyId: 'monthly', previousUpdatedAt: 10, channel: 'efps',
  snapshot: { version: 1, identity: {}, fields: { 'frm1601c:txtTax25': '1000.50' } }
 };
 const values = {
  ...declaration('1000.5', '-50.00', '', '', '5.10').fields,
  'frm1601c:txtYear': '2025', 'frm1601c:txtMonth': '01', 'frm1601c:optAmend': 'N',
  'frm1601c:txtTIN1': '123', 'frm1601c:txtTIN2': '456', 'frm1601c:txtTIN3': '789', 'frm1601c:txtBranchCode': '0001'
 };
 const record: CreatedReturn = {
  id: 'monthly', taxpayerId: 'owner', formCode: event.formCode, returnPeriod: '01/2025',
  status: 'Submitted', finalFlag: '1', updatedAt: 200, submittedAt: event.submittedAt, submissionChannel: 'efps',
  archived: true, values
 };
 expect(withSubmittedCompensationDeclaration(event, record).snapshot?.fields).toMatchObject({
  'frm1601c:txtTax25': '1000.50', 'frm1601c:txtTax26': '-50.00'
 });
 const mismatches: Partial<CreatedReturn>[] = [
  { status: 'Draft' }, { submittedAt: 99 }, { formCode: '1601C' }, { returnPeriod: '202502' },
  { values: { ...values, 'frm1601c:txtBranchCode': '0002' } },
  { values: { ...values, 'frm1601c:optAmend': 'Y' } },
  { values: { ...values, 'frm1601c:txtTax25': '1000.51' } }
 ];
 for (const mismatch of mismatches) {
  expect(withSubmittedCompensationDeclaration(event, { ...record, ...mismatch })).toBe(event);
 }
});

it('reconciles a native upload with independently recorded cash and a signed adjustment', () => {
 const rows = review(context, [
  filing({ source: 'upload' }),
  filing({ id: 'other-tin', tin: '111111111' }),
  filing({ id: 'other-branch', branch: '00002' }),
  filing({ id: 'other-year', returnPeriod: '202401' })
 ]);
 expect(rows.map(r => r.month)).toEqual([1,2,3,4,5,6,7,8,9,10,11,12]);
 expect(rows[0]).toMatchObject({ status: 'reconciled', declaredWithholding: 1000.05, adjustment: -50,
  recordedPrincipal: 950.05, recordedPenalties: 5.10, sourceIds: ['january'],
  receipts: [{ sourceId: 'january', reference: 'RCPT-1', bank: 'ABC' }], issues: [] });
 expect(rows[1]).toMatchObject({ status: 'unavailable', receipts: [] });
});

it('uses the latest declaration and sums the distinct original and incremental amended receipts', () => {
 const original = filing();
 const correctedOriginal = filing({ id: 'january-corrected', supersedesId: original.id });
 const amended = filing({
  id: 'amended', amended: true, submittedAt: 200,
  snapshot: declaration('1120.10', '-50.00', '950.05', '0.00', '1.25'),
  payment: { taxPaid: '120.05', penaltiesPaid: '1.25', paidOn: '2025-02-09', reference: 'RCPT-2' }
 });
 const row = review(context, [original, amended, correctedOriginal])[0];
 expect(row).toMatchObject({ status: 'reconciled', declaredWithholding: 1120.10, adjustment: -50,
  recordedPrincipal: 1070.10, recordedPenalties: 6.35, sourceIds: ['january-corrected', 'amended'] });
 expect(row.receipts.map(r => r.sourceId)).toEqual(['january-corrected', 'amended']);
});

it('rejects offsets without receipt evidence, incomplete amendments, and other remittances', () => {
 const original = filing({ payment: undefined });
 expect(review(context, [original])[0].issues.join(' ')).toMatch(/receipt/i);
 const amended = filing({ amended: true, snapshot: declaration('1000', '0', '200', '0', '0') });
 expect(review(context, [amended])[0].issues.join(' ')).toMatch(/sequence/i);
 const credits = filing({ snapshot: declaration('1000.05', '-50.00', '0', '10', '5.10') });
 expect(review(context, [credits])[0].issues.join(' ')).toMatch(/other remittances/i);
 expect(review(context, [credits])[0].status).toBe('review');
});

it('does not assign one receipt to two months or accept mismatched receipt amounts', () => {
 const original = filing();
 const duplicate = filing({ id: 'february', returnPeriod: '202502' });
 const rows = review(context, [original, duplicate]);
 for (const row of rows.slice(0,2)) {
  expect(row.status).toBe('review');
  expect(row.issues.join(' ')).toMatch(/duplicate/i);
  expect(row.recordedPrincipal).toBeUndefined();
 }
 const mismatch = filing({ payment: { ...original.payment!, taxPaid: '940.05', penaltiesPaid: '6.10' } });
 expect(review(context, [mismatch])[0].issues.join(' ')).toMatch(/principal.*penalties/i);
});

it('distinguishes an explicit nil month from missing amounts or history', () => {
 const nil = filing({ payment: undefined, snapshot: declaration('0', '0', '0', '', '0') });
 expect(review(context, [nil])[0]).toMatchObject({ status: 'reconciled', recordedPrincipal: 0, recordedPenalties: 0 });
 const unknown = filing({ payment: undefined, snapshot: declaration('', '0', '0', '', '0') });
 expect(review(context, [unknown])[0].status).toBe('review');
 expect(review(context, null).every(r => r.status === 'unavailable')).toBe(true);
});

it('derives omitted amounts only when the exact filed totals corroborate them', () => {
 const sparse = {
  'frm1601c:txtTax25': '1000.05',
  'frm1601c:txtTax27': '950.05',
  'frm1601c:txtTax30': '0',
  'frm1601c:txtTax31': '950.05',
  'frm1601c:txtTax36': '955.15',
 };
 const snapshot = { version: 1 as const, identity: {}, fields: sparse };
 expect(review(context, [filing({ snapshot })])[0]).toMatchObject({
  status: 'reconciled', declaredWithholding: 1000.05, adjustment: -50, recordedPenalties: 5.10
 });
 expect(review(context, [filing({ snapshot: { ...snapshot, fields: { ...sparse, 'frm1601c:txtTax31': '0' } } })])[0])
  .toMatchObject({ status: 'review' });
 expect(review(context, [filing({ snapshot: { ...snapshot, fields: { 'frm1601c:txtTax25': '1000.05' } } })])[0])
  .toMatchObject({ status: 'review' });
});

it('uses the July 2008 line numbers for a month-first filing label', () => {
 const legacy = filing({
  formCode: '1601C', returnPeriod: '01/2025',
  snapshot: { version: 1, identity: {}, fields: {
   'frm1601c:txtTax18': '1000.05', 'frm1601c:txtTax19': '-50.00', 'frm1601c:txtTax21A': '0.00',
   'frm1601c:txtTax21B': '0.00', 'frm1601c:txtTax24D': '5.10'
  } }
 });
 expect(review(context, [legacy])[0]).toMatchObject({
  status: 'reconciled', declaredWithholding: 1000.05, adjustment: -50, recordedPrincipal: 950.05
 });
});

import type { AnnualWithholdingReceipt } from './annual-withholding-receipts';
import type { CreatedReturn, ExternalFilingEvent } from '$lib/ebirforms/created-returns';
import { filingPeriodBounds, filingsForPeriod, taxpayerFilings } from './resolve';
import { filedAmount } from './rule-types';
import type { FilingContext, FilingEvent } from './types';
import { receiptKeys, recordedPayment, reliableFilingOrder } from './withholding-payments';

export const compensationRemittanceSources = ['1601C', '1601Cv2018'] as const;
type CompensationSource = typeof compensationRemittanceSources[number];

// 1601-C July 2008 and January 2018 ENCS. Include the filed totals to corroborate
// omitted optional amounts against the exact declaration.
const compensationFields = {
 '1601C': ['18', '19', '21A', '21B', '24D', '20', '22', '23', '25'],
 '1601Cv2018': ['25', '26', '28', '29', '35', '27', '30', '31', '36']
} as const;

export function compensationProjectionFields(formCode: string): readonly string[] {
 if (!Object.hasOwn(compensationFields, formCode)) return [];
 return compensationFields[formCode as CompensationSource].map(item => 'frm1601c:txtTax' + item);
}

export type CompensationRemittanceMonthReview = {
 month: number;
 status: 'reconciled' | 'review' | 'unavailable';
 issues: string[];
 receipts: AnnualWithholdingReceipt[];
 declaredWithholding?: number;
 adjustment?: number;
 recordedPrincipal?: number;
 recordedPenalties?: number;
 sourceIds: string[];
};

function declaredCents(value: string | undefined): number | undefined {
 if (value === undefined || value.trim() === '') return;
 const parsed = filedAmount(value);
 const amount = parsed === undefined ? NaN : Math.round(Number(parsed) * 100);
 return Number.isSafeInteger(amount) ? amount : NaN;
}

function difference(total: number | undefined, part: number | undefined): number | undefined {
 return total === undefined || part === undefined ? undefined : total - part;
}

function compensationDeclaration(event: FilingEvent) {
 if (event.source === 'legacy' || event.snapshot?.version !== 1) return;
 const fields = event.snapshot.fields;
 const keys = compensationProjectionFields(event.formCode);
 const [withheld, adjustment, prior, other, penalties, adjusted, credits, due, total] =
  keys.map(key => declaredCents(fields[key]));
 const tax = withheld ?? difference(adjusted, adjustment);
 const correction = adjustment ?? difference(adjusted, withheld);
 if (tax === undefined || correction === undefined) return;
 const taxForRemittance = tax + correction;
 const creditTotal = credits ?? difference(taxForRemittance, due);
 const priorPayments = prior ?? (!event.amended || creditTotal === 0 ? 0 : difference(creditTotal, other));
 // A filed optional other-remittances line may be blank. If a credit total was
 // also filed, it takes precedence when interpreting that blank.
 const otherPayments = other ?? difference(creditTotal, priorPayments)
  ?? (fields[keys[3]]?.trim() === '' ? 0 : undefined);
 if (priorPayments === undefined || otherPayments === undefined) return;
 const principal = taxForRemittance - priorPayments - otherPayments;
 const penalty = penalties ?? difference(total, principal);
 if (penalty === undefined ||
  ![tax, correction, taxForRemittance, priorPayments, otherPayments, principal, penalty, principal + penalty].every(Number.isSafeInteger) ||
  tax < 0 || priorPayments < 0 || otherPayments < 0 || penalty < 0 ||
  (adjusted !== undefined && adjusted !== taxForRemittance) ||
  (credits !== undefined && credits !== priorPayments + otherPayments) ||
  (due !== undefined && due !== principal) ||
  (total !== undefined && total !== principal + penalty)) return;
 return { tax, correction, priorPayments, otherPayments, principal, penalty };
}

function monthlyFilings(events: readonly FilingEvent[], year: string, month: number) {
 const returnPeriod = year + String(month).padStart(2, '0');
 const matches = compensationRemittanceSources.flatMap(code => filingsForPeriod(events, code, returnPeriod, {}).events);
 return matches.sort((a, b) => a.submittedAt - b.submittedAt || a.id.localeCompare(b.id));
}

function canonicalCompensationPeriod(value: string): string {
 // Legacy transport may store an original 1601-C month as MM/YYYY or MMYYYY.
 const period = value.trim();
 const monthFirst = /^(0[1-9]|1[0-2])[-/]?([1-9]\d{3})$/.exec(period);
 return monthFirst ? monthFirst[2] + monthFirst[1] : period.replace(/^(\d{4})-(\d{2})$/, '$1$2');
}

function matchingCompensationSnapshot(event: FilingEvent, values: Record<string, string>) {
 const projection = compensationProjectionFields(event.formCode);
 if (!projection.length) return;
 const field = (id: string) => values['frm1601c:' + id]?.trim() ?? '';
 const legacy = event.formCode === '1601C';
 const month = field('txtMonth') || (legacy ? field('j_id201') : '');
 const period = field('txtYear') + month.padStart(2, '0');
 if (!/^[1-9]\d{3}(0[1-9]|1[0-2])$/.test(period)) return;
 const bounds = filingPeriodBounds(event.formCode, period);
 if (!bounds || period !== canonicalCompensationPeriod(event.returnPeriod)) return;
 if ((event.snapshot?.periodStart && event.snapshot.periodStart !== bounds.periodStart) ||
  (event.snapshot?.periodEnd && event.snapshot.periodEnd !== bounds.periodEnd)) return;
 const tin = [field('txtTIN1'), field('txtTIN2'), field('txtTIN3')];
 const branch = field('txtBranchCode');
 const amendment = legacy ? 'j_id217:' : 'AmendedRtn';
 const choice = field('optAmend');
 const matchAmendment = choice ? choice === (event.amended ? 'Y' : 'N')
  : field(amendment + '_1') === String(event.amended) && field(amendment + '_2') === String(!event.amended);
 if (!tin.every(part => /^\d{3}$/.test(part)) || tin.join('') !== event.tin ||
  !/^\d{4,5}$/.test(branch) || branch.padStart(5, '0') !== event.branch.padStart(5, '0') || !matchAmendment) return;
 const fields = Object.fromEntries(projection.filter(key => Object.hasOwn(values, key)).map(key => [key, values[key]]));
 if (!Object.keys(fields).length) return;
 return { version: 1 as const, ...bounds, identity: event.snapshot?.identity ?? {}, fields };
}

/** Use the immutable upload XML only after matching its filing identity. */
export function withArchivedCompensationDeclaration(event: FilingEvent, values: Record<string, string>): FilingEvent {
 const snapshot = event.source === 'upload' ? matchingCompensationSnapshot(event, values) : undefined;
 return snapshot ? { ...event, snapshot } : event;
}

/** Recover amounts saved on an externally filed copy that is still locked to this filing. */
export function withSubmittedCompensationDeclaration(event: ExternalFilingEvent, record?: CreatedReturn): ExternalFilingEvent {
 const captured = event.snapshot?.fields ?? {};
 if (!record || record.status !== 'Submitted' || record.finalFlag !== '1' || record.submissionHistoryId ||
  record.id !== event.workingCopyId || record.formCode !== event.formCode ||
  record.submissionChannel !== event.channel || record.submittedAt !== event.submittedAt ||
  canonicalCompensationPeriod(record.returnPeriod) !== canonicalCompensationPeriod(event.returnPeriod) ||
  compensationProjectionFields(event.formCode).every(key => Object.hasOwn(captured, key))) return event;

 const recovered = matchingCompensationSnapshot(event, record.values);
 if (!recovered) return event;
 for (const [key, value] of Object.entries(recovered.fields)) {
  if (!Object.hasOwn(captured, key) || value.trim() === captured[key].trim()) continue;
  const amount = declaredCents(value);
  if (amount === undefined || amount !== declaredCents(captured[key])) return event;
 }
 return {
  ...event,
  snapshot: { ...event.snapshot, ...recovered, fields: { ...recovered.fields, ...captured } }
 };
}

function duplicateReceiptIds(months: readonly FilingEvent[][]) {
 const seen = new Map<string, Set<string>>();
 const duplicates = new Set<string>();
 for (const event of months.flat()) {
  const receipt = recordedPayment(event, true);
  if (!receipt || !(receipt.principal || receipt.penalties)) continue;
  const keys = receiptKeys(receipt.payment);
  for (const key of keys.conflicting) {
   const previous = seen.get(key);
   if (previous?.size) {
    duplicates.add(event.id);
    for (const id of previous) duplicates.add(id);
   }
  }
  for (const key of keys.stored) {
   const owners = seen.get(key) ?? new Set<string>();
   owners.add(event.id);
   seen.set(key, owners);
  }
 }
 return duplicates;
}

function reviewMonth(month: number, filings: FilingEvent[], duplicateIds: Set<string>): CompensationRemittanceMonthReview {
 const latest = filings.at(-1);
 const result: CompensationRemittanceMonthReview = { month, status: 'review', issues: [], receipts: [], sourceIds: filings.map(({ id }) => id) };
 if (!latest) return { ...result, status: 'unavailable', issues: ['No filed 1601-C found for this month.'] };
 if (!reliableFilingOrder({ events: filings, latest }))
  result.issues.push('Check the original filing and amendment sequence for this month.');

 let principal = 0;
 let penalties = 0;
 let ambiguousReceipt = false;
 for (const event of filings) {
  const label = event.amended ? 'amended 1601-C' : 'original 1601-C';
  const declaration = compensationDeclaration(event);
  const receipt = recordedPayment(event, true);
  if (!declaration) {
   result.issues.push(`Check the filed amounts on the ${label}. Filed values are missing or inconsistent.`);
  } else {
   if (event === latest) {
    result.declaredWithholding = declaration.tax / 100;
    result.adjustment = declaration.correction / 100;
   }
   if (declaration.priorPayments !== principal)
    result.issues.push(`Prior remittances on the ${label} do not match the earlier recorded principal.`);
   if (declaration.otherPayments)
    result.issues.push(`Review other remittances claimed on the ${label} against their separate evidence.`);
   if (declaration.principal < 0)
    result.issues.push(`Review the overremittance reported on the ${label}.`);
  }
  if (!receipt) {
   if (event.payment || !declaration || declaration.principal !== 0 || declaration.penalty !== 0)
    result.issues.push(`Record the payment receipt for the ${label}.`);
   continue;
  }
  if (declaration && (receipt.principal !== declaration.principal || receipt.penalties !== declaration.penalty))
   result.issues.push(`Compare the receipt principal and penalties with the amounts due on the ${label}.`);

  if (duplicateIds.has(event.id)) {
   ambiguousReceipt = true;
   result.issues.push(`Review a possible duplicate payment receipt on the ${label}.`);
  }
  principal += receipt.principal;
  penalties += receipt.penalties;
  if (receipt.principal || receipt.penalties) result.receipts.push({
   sourceId: event.id, workingCopyId: event.workingCopyId, formCode: event.formCode, returnPeriod: event.returnPeriod,
   amended: event.amended, submittedAt: event.submittedAt, paidOn: receipt.payment.paidOn,
   bank: receipt.payment.bank, reference: receipt.payment.reference, principal: receipt.principal / 100,
   penalties: receipt.penalties / 100
  });
 }
 if (!Number.isSafeInteger(principal + penalties)) {
  ambiguousReceipt = true;
  result.issues.push('Check the recorded receipt amounts before totaling the month.');
 }
 if (!ambiguousReceipt) {
  result.recordedPrincipal = principal / 100;
  result.recordedPenalties = penalties / 100;
 }
 if (!result.issues.length) result.status = 'reconciled';
 return result;
}

export function reviewAnnualCompensationRemittances(context: FilingContext, history: readonly FilingEvent[] | null): CompensationRemittanceMonthReview[] {
 const year = context.returnPeriod;
 if (context.formCode !== '1604C' || !/^[1-9]\d{3}$/.test(year) ||
  (context.values['frm1604c:txtYear'] && context.values['frm1604c:txtYear'] !== year)) return [];
 const events = taxpayerFilings(context, history)?.filter(event => compensationProjectionFields(event.formCode).length)
  .map(event => ({ ...event, returnPeriod: canonicalCompensationPeriod(event.returnPeriod) }));
 const months = Array.from({ length: 12 }, (_, i) => i + 1);
 if (!events) return months.map(month => ({
  month, status: 'unavailable', receipts: [], sourceIds: [], issues: ['Load the filing history to review the month’s payments.']
 }));
 const filings = months.map(month => monthlyFilings(events, year, month));
 const duplicates = duplicateReceiptIds(filings);
 return filings.map((monthFilings, index) => reviewMonth(months[index], monthFilings, duplicates));
}

import { parseIso } from '#lib/components/ui/date-input/date-arithmetic.ts';
import { filedAmount, type FiledPeriod } from './rule-types';
import type { FilingEvent } from './types';

export const monthlyFiledPrincipal = 'frm0619E:txtTax14';
export const firstMonth = 'frm1601EQ:txtRemittanceFirstMonth';
export const secondMonth = 'frm1601EQ:txtRemittanceSecondMonth';
export const quarterWithheld = 'frm1601EQ:txtTotalTaxesWithheld';
export const annualYear = 'frm1604e:txtYear';
export const quarterlyFiledFields = [firstMonth, secondMonth, quarterWithheld];

export function monthsOfQuarter(year: string, quarter: number): string[] {
 return [1, 2].map(offset => year + String((quarter - 1) * 3 + offset).padStart(2, '0'));
}

export function cents(value?: string): number | undefined {
 const amount = filedAmount(value);
 if (!amount || amount.startsWith('-')) return;
 const result = Math.round(Number(amount) * 100);
 return Number.isSafeInteger(result) ? result : undefined;
}

type Payment = NonNullable<FilingEvent['payment']>;
type ReceiptTotal = { principal: number; sourceIds: string[] };

export function recordedPayment(event: FilingEvent, includeNativeUpload = false) {
 const payment = event.source === 'external' || (includeNativeUpload && event.source === 'upload') ? event.payment : undefined;
 if (!payment || !parseIso(payment.paidOn)) return;
 const principal = cents(payment.taxPaid);
 const penalties = cents(payment.penaltiesPaid);
 if (principal === undefined || penalties === undefined) return;
 return { payment, principal, penalties };
}

export function receiptKeys(payment: Payment) {
 const reference = payment.reference?.trim().toUpperCase();
 const fingerprint = JSON.stringify([payment.paidOn, cents(payment.taxPaid), cents(payment.penaltiesPaid)]);
 return {
  stored: ['payment:' + fingerprint, reference ? 'reference:' + reference : 'unreferenced:' + fingerprint],
  conflicting: reference ? ['reference:' + reference, 'unreferenced:' + fingerprint] : ['payment:' + fingerprint]
 };
}

export function reliableFilingOrder(period: FiledPeriod): boolean {
 const originals = period.events.filter(event => !event.amended);
 if (!period.latest || originals.length !== 1) return false;
 const times = new Set<number>();
 for (const event of period.events) {
  if (!Number.isSafeInteger(event.submittedAt) || event.submittedAt <= 0 || times.has(event.submittedAt) ||
   (event.amended && event.submittedAt <= originals[0].submittedAt)) return false;
  times.add(event.submittedAt);
 }
 return true;
}

// Each amendment records an additional payment. Corrections to filing metadata have
// already been removed by the resolver. An incomplete filing chain needs confirmation.
export function totalPayments(period: FiledPeriod, receipts: Set<string>): ReceiptTotal | undefined {
 if (!reliableFilingOrder(period)) return;
 const total: ReceiptTotal = { principal: 0, sourceIds: [] };
 for (const event of period.events) {
  const receipt = recordedPayment(event);
  if (!receipt) return;
  if (receipt.principal || receipt.penalties) {
   const keys = receiptKeys(receipt.payment);
   if (keys.conflicting.some(key => receipts.has(key))) return;
   for (const key of keys.stored) receipts.add(key);
  }
  total.principal += receipt.principal;
  total.sourceIds.push(event.id);
 }
 if (Number.isSafeInteger(total.principal)) return total;
}

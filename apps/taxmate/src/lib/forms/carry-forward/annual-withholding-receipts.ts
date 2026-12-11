import { filingsForPeriod, taxpayerFilings } from './resolve';
import type { FiledPeriod } from './rule-types';
import type { FilingContext, FilingEvent } from './types';
import { annualYear, cents, firstMonth, monthlyFiledPrincipal, monthsOfQuarter, quarterWithheld, receiptKeys, recordedPayment, reliableFilingOrder, secondMonth } from './withholding-payments';

export type AnnualWithholdingReceipt = {
 sourceId: string;
 workingCopyId?: string;
 formCode: string;
 returnPeriod: string;
 amended: boolean;
 submittedAt: number;
 paidOn: string;
 bank?: string;
 reference?: string;
 principal: number;
 penalties: number;
};

export type AnnualWithholdingQuarterReview = {
 quarter: number;
 status: 'reconciled' | 'review' | 'unavailable';
 sourceIds: string[];
 declarationSourceId?: string;
 declarationWorkingCopyId?: string;
 declaredWithholding?: number;
 receipts: AnnualWithholdingReceipt[];
 recordedPrincipal?: number;
 recordedPenalties?: number;
 /** Latest Item 19 less known payment principal. Penalties are accounted for separately. */
 difference?: number;
 issues: string[];
};

type PeriodLookup = (code: string, period: string) => FiledPeriod;

export function reviewWithholdingQuarter(year: string, quarter: number, source: FilingEvent | undefined, lookup: PeriodLookup): AnnualWithholdingQuarterReview {
 const period = year + 'Q' + quarter;
 const quarterly = lookup('1601EQ', period);
 const filed = source?.source !== 'legacy' && source?.snapshot?.version === 1 ? source.snapshot.fields : {};
 const withheld = cents(filed[quarterWithheld]);
 const months = monthsOfQuarter(year, quarter);
 const groups = [
  ...months.map((month, i) => ({ code: '0619E', period: month, filings: lookup('0619E', month), claimed: cents(filed[i ? secondMonth : firstMonth]) })),
  { code: '1601EQ', period, filings: quarterly, claimed: undefined }
 ];
 const review: AnnualWithholdingQuarterReview = {
  quarter, status: 'review', receipts: [], issues: [], sourceIds: [],
  ...(source ? { declarationSourceId: source.id, declarationWorkingCopyId: source.workingCopyId } : {}),
  ...(withheld !== undefined ? { declaredWithholding: withheld / 100 } : {})
 };
 if (!quarterly.events.length) review.issues.push(`Record the submitted 1601EQ for ${period} to compare Item 19 with payments.`);
 else if (!source) review.issues.push(`Identify the latest submitted 1601EQ for ${period} before comparing Item 19.`);
 else if (withheld === undefined) review.issues.push(`Check Item 19 on the filed 1601EQ for ${period}. Its value is unavailable.`);

 const seen = new Map<string, string>();
 let principal = 0;
 let penalties = 0;
 let ambiguous = false;
 for (const group of groups) {
  const label = group.code + ' ' + group.period;
  const events = group.filings.events;
  const monthly = group.code === '0619E';
  const nilMonthly = monthly && group.claimed === 0 && events.every(event =>
   cents(event.snapshot?.fields[monthlyFiledPrincipal]) === 0 &&
   (!event.payment || (cents(event.payment.taxPaid) === 0 && cents(event.payment.penaltiesPaid) === 0))
  );
  if (nilMonthly) continue;
  if (monthly && group.claimed !== undefined && group.claimed > 0 && !events.length) {
   review.issues.push(`Record the missing ${label} payment for the monthly credit claimed on 1601EQ.`);
  }
  if (events.length && !reliableFilingOrder(group.filings)) {
   review.issues.push(`Check the original filing and amendment sequence for ${label}.`);
  }
  let groupPrincipal = 0;
  let missing = false;
  for (const event of events) {
   review.sourceIds.push(event.id);
   const receipt = recordedPayment(event);
   if (!receipt) {
    if (!monthly && withheld === 0 && !event.payment) continue;
    review.issues.push(`Record payment evidence for the ${event.amended ? 'amended' : 'original'} ${label} filing.`);
    missing = true;
    continue;
   }
   const { payment, principal: taxPaid, penalties: penaltiesPaid } = receipt;
   if (taxPaid === 0 && penaltiesPaid === 0) continue;
   const keys = receiptKeys(payment);
   const existing = keys.conflicting.map(key => seen.get(key)).find(Boolean);
   if (existing) {
    ambiguous = true;
    review.issues.push(`Check the possible duplicate payment on ${existing} and ${label} before using the totals.`);
   }
   for (const key of keys.stored) seen.set(key, label);
   review.receipts.push({ sourceId: event.id, workingCopyId: event.workingCopyId, formCode: event.formCode, returnPeriod: event.returnPeriod,
    amended: event.amended, submittedAt: event.submittedAt, paidOn: payment.paidOn,
    bank: payment.bank, reference: payment.reference, principal: taxPaid / 100, penalties: penaltiesPaid / 100 });
   groupPrincipal += taxPaid;
   penalties += penaltiesPaid;
  }
  principal += groupPrincipal;
  if (monthly && withheld !== undefined && group.claimed === undefined) {
   review.issues.push(`Check the credit for ${label} on the quarterly return. Its filed value is unavailable.`);
  } else if (monthly && events.length && !missing && group.claimed !== undefined && groupPrincipal !== group.claimed) {
   review.issues.push(`Compare the recorded payments for ${label} with the credit claimed on 1601EQ.`);
  }
 }
 review.receipts.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.submittedAt - b.submittedAt || a.sourceId.localeCompare(b.sourceId));
 if (!Number.isSafeInteger(principal) || !Number.isSafeInteger(penalties)) {
  review.issues.push('Check the receipt amounts before totaling the quarter.');
  ambiguous = true;
 }
 // A partial total shows how much proof exists. Possible duplicates prevent a defensible total.
 if (!ambiguous) {
  review.recordedPrincipal = principal / 100;
  review.recordedPenalties = penalties / 100;
  if (withheld !== undefined) {
   review.difference = (withheld - principal) / 100;
   if (review.difference > 0) review.issues.push(`Recorded tax payments fall short of 1601EQ ${period} Item 19. Check for missing or partial payments.`);
   else if (review.difference < 0) review.issues.push(`Recorded tax payments exceed 1601EQ ${period} Item 19. Check the receipt amounts and their filing periods.`);
  }
 }
 if (!review.sourceIds.length && !quarterly.events.length && !review.receipts.length) review.status = 'unavailable';
 else if (!review.issues.length) review.status = 'reconciled';
 return review;
}

export function reviewAnnualWithholdingReceipts(context: FilingContext, history: readonly FilingEvent[] | null): AnnualWithholdingQuarterReview[] {
 const year = context.values[annualYear];
 if (context.formCode !== '1604Ev2018' || !/^[1-9]\d{3}$/.test(year ?? '') || context.returnPeriod !== year) return [];
 const events = taxpayerFilings(context, history);
 return [1, 2, 3, 4].map(quarter => {
  if (!events) return { quarter, status: 'unavailable', receipts: [], sourceIds: [], issues: ['Load the filing history to review the quarter’s payments.'] };
  const lookup: PeriodLookup = (code, period) => filingsForPeriod(events, code, period, context.values);
  return reviewWithholdingQuarter(year, quarter, lookup('1601EQ', year + 'Q' + quarter).latest, lookup);
 });
}

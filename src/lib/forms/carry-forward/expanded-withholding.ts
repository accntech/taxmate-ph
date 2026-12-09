import { annualYear, cents, firstMonth, monthlyFiledPrincipal, monthsOfQuarter, receiptKeys, secondMonth, totalPayments } from './withholding-payments';
import { reviewWithholdingQuarter } from './annual-withholding-receipts';
import type { AmountRule, RemittanceAmount, RemittanceRule } from './rule-types';
import type { FilingEvent } from './types';
export { monthlyFiledPrincipal, monthsOfQuarter, quarterlyFiledFields } from './withholding-payments';

function declaration(field: string, amount: number, event: FilingEvent): RemittanceAmount {
 return { field, amount, amountBasis: 'filed-declaration', requiresPaymentConfirmation: true, sourceIds: [event.id] };
}

export const monthlyRemittances: RemittanceRule = (request, source, filedPeriod) => {
 if (request.formCode !== '0619E') return;
 const amount = cents(source.snapshot?.fields[monthlyFiledPrincipal]);
 const month = Number(request.returnPeriod.slice(-2));
 const isFirst = (month - 1) % 3 === 0;
 const field = isFirst ? firstMonth : secondMonth;
 const otherMonth = request.returnPeriod.slice(0, 4) + String(month + (isFirst ? 1 : -1)).padStart(2, '0');
 const otherReceipts = filedPeriod(request.formCode, otherMonth).events.flatMap(({ payment }) =>
  payment && (cents(payment.taxPaid) || cents(payment.penaltiesPaid)) ? receiptKeys(payment).stored : []
 );
 const recorded = totalPayments(filedPeriod(request.formCode, request.returnPeriod), new Set(otherReceipts));
 if (amount === 0 && !recorded?.principal) return [];
 if (recorded) return [{ field, amount: recorded.principal / 100, amountBasis: 'recorded-payment', sourceIds: recorded.sourceIds }];
 return amount === undefined ? undefined : [declaration(field, amount / 100, source)];
};

export const annualExpandedWithholding: AmountRule = {
 sourceCodes: ['1601EQ', '0619E'],
 projectionFields: [],
 contextFields: [annualYear],
 getAmountSources(values) {
  const year = values[annualYear];
  if (!/^\d{4}$/.test(year ?? '')) return [];
  return [1, 2, 3, 4].map(quarter => ({ formCode: '1601EQ', returnPeriod: year + 'Q' + quarter }));
 },
 getRemittances(request, source, filedPeriod) {
  const quarter = Number(request.returnPeriod.slice(-1));
  const review = reviewWithholdingQuarter(request.returnPeriod.slice(0, 4), quarter, source, filedPeriod);
  const withheld = review.declaredWithholding;
  if (withheld === undefined) return;
  if (withheld === 0) return [];
  const field = 'frm1604e:txtSched1TaxWithheld' + quarter;
  if (review.status !== 'reconciled' || review.recordedPenalties === undefined) return [declaration(field, withheld, source)];
  const receipt = review.receipts.length === 1 ? review.receipts[0] : undefined;
  const paymentDetails = receipt && {
   ['frm1604e:txtSched1RemDate' + quarter]: receipt.paidOn,
   ...(receipt.bank && receipt.bank.length <= 50 ? { ['frm1604e:txtSched1BankCode' + quarter]: receipt.bank } : {}),
   ...(receipt.reference && receipt.reference.length <= 50 ? { ['frm1604e:txtSched1TRANo' + quarter]: receipt.reference } : {})
  };
  return [
   { field, ...(paymentDetails ? { paymentDetails } : {}), amount: withheld, sourceIds: review.sourceIds, amountBasis: 'recorded-payment' },
   { field: 'frm1604e:txtSched1Penalties' + quarter, amount: review.recordedPenalties, sourceIds: review.sourceIds, amountBasis: 'recorded-payment' }
  ];
 }
};

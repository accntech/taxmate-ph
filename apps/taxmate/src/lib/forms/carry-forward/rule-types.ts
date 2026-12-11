import type { CarryForwardProposal, FilingEvent } from './types';

export type ReturnValues = Record<string, string>;

export type AmountSource = {
 formCode: string;
 returnPeriod: string;
 predecessorPeriods?: readonly string[];
};

export type CarryForwardAmount = {
 field: string;
 sourceField: string;
 amount: string;
};

export type AmendmentRule = {
 field: string;
 yes: string;
 no: string;
 sourceCodes: readonly string[];
 identityFields?: readonly string[];
};

export type RemittanceAmount = Pick<CarryForwardProposal, 'field' | 'amount' | 'requiresPaymentConfirmation' | 'amountBasis' | 'sourceIds' | 'paymentDetails'>;
export type FiledPeriod = { events: readonly FilingEvent[]; latest?: FilingEvent };
export type RemittanceRule = (request: AmountSource, source: FilingEvent, filedPeriod: (code: string, period: string) => FiledPeriod) => RemittanceAmount[] | undefined;

export type AmountRule = {
 getRemittances?: RemittanceRule;
 sourceCodes: readonly string[];
 projectionFields: readonly string[];
 contextFields?: readonly string[];
 getAmountSources?: (targetValues: ReturnValues) => readonly AmountSource[];
 getAmounts?: (targetValues: ReturnValues, sourceValues: ReturnValues) => readonly CarryForwardAmount[];
};

export type CarryForwardRule = AmountRule & {
 amendment?: AmendmentRule;
 manualReason?: string;
};

export function filedAmount(value: string | undefined): string | undefined {
 const amount = value?.trim();
 return amount && /^-?\d+(?:\.\d{1,2})?$/.test(amount) && Number.isFinite(Number(amount)) ? amount : undefined;
}

export function precedingIncomeQuarter(formCode: string, year: string | undefined, quarter: number): AmountSource[] {
 if (!/^\d{4}$/.test(year ?? '') || (quarter !== 2 && quarter !== 3)) return [];
 return [{
  formCode,
  returnPeriod: `${year}Q${quarter - 1}`,
  predecessorPeriods: quarter === 3 ? [`${year}Q1`] : []
 }];
}

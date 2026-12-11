import type { ExternalPaymentEvidence } from '#lib/ebirforms/created-returns.ts';
import type { FilingHistoryEvent } from '#lib/tauri/return-history.ts';
import type { CarryForwardRule } from './rule-types';

export type FilingEvent = Omit<FilingHistoryEvent, 'source'> & {
	source: FilingHistoryEvent['source'] | 'external';
	supersedesId?: string;
	workingCopyId?: string;
	payment?: ExternalPaymentEvidence;
};

export type FilingContext = {
	formCode: string;
	returnPeriod: string;
	tin: string;
	branch: string;
	values: Record<string, string>;
	identity?: Record<string, string>;
};

export type ResolverRule = Omit<CarryForwardRule, 'projectionFields'> & { revision?: string };

export type FilingDecision = {
	status: 'confirmed' | 'none' | 'ambiguous' | 'unavailable';
	sourceIds: string[];
	candidates: string[];
};

export type CarryForwardProposal = {
	paymentDetails?: Record<string, string>;
	requiresPaymentConfirmation?: boolean;
	amountBasis?: 'recorded-payment' | 'filed-declaration';
	field: string;
	amount: number;
	sourceIds: string[];
	ruleRevision: string;
	formCode: string;
	returnPeriod: string;
};

export type CarryForwardResult = {
	amendment: FilingDecision;
	proposals: CarryForwardProposal[];
	review: { reason: string; sourceIds: string[]; candidateIds?: string[] }[];
};

export type FilingSelection = {
	excludeEventIds?: readonly string[];
	selectedEventIds?: readonly string[];
	distinctEventIds?: readonly string[];
};

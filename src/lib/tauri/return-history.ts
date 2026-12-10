import { invoke } from '@tauri-apps/api/core';

export type SubmittedReturn = {
	id: string;
	/** Unix milliseconds; legacy imports use the saved file's modification time. */
	submittedAt: number;
	formCode: string;
	returnPeriod: string;
	periodEnd?: string;
	hasCreditableWithholding?: boolean;
	taxpayerName: string;
	tin: string;
	amountDue: string;
	amended: boolean;
	savePath: string;
};

export type ReturnHistoryClient = {
	load: () => Promise<SubmittedReturn[]>;
};

export function createReturnHistoryClient(call: typeof invoke = invoke): ReturnHistoryClient {
	return { load: () => call<SubmittedReturn[]>('list_submitted_returns') };
}

export function readFiledReturnXml(id: string) {
	return invoke<{ filename: string; xml: string }>('read_filed_return_xml', { id });
}

export type FilingSnapshot = {
	version: 1;
	periodStart?: string;
	periodEnd?: string;
	hasCreditableWithholding?: boolean;
	identity: Record<string, string>;
	fields: Record<string, string>;
};

export type FilingHistoryQuery = {
	tin: string;
	branch: string;
	formCodes: string[];
	from: string;
	to: string;
	fieldIds: string[];
};

export type FilingHistoryEvent = {
	id: string;
	submittedAt: number;
	formCode: string;
	returnPeriod: string;
	amended: boolean;
	tin: string;
	branch: string;
	source: 'upload' | 'legacy';
	snapshot?: FilingSnapshot;
};

export type FilingHistoryClient = {
	load: (query: FilingHistoryQuery) => Promise<FilingHistoryEvent[]>;
};

export function createFilingHistoryClient(call: typeof invoke = invoke): FilingHistoryClient {
	return { load: (query) => call<FilingHistoryEvent[]>('query_filing_history', { query }) };
}

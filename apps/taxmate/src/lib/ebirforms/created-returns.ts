import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import type { FilingHistoryEvent } from '#lib/tauri/return-history.ts';
import { normalizeCurrencyInput } from '#lib/components/ui/currency-input/currency.ts';
import { parseIso } from '#lib/components/ui/date-input/date-arithmetic.ts';

/** App-managed working copies. Successful TaxMate uploads remain in return history. */
export const externalSubmissionChannels = {
 efps: 'eFPS',
 'legacy-ebirforms': 'Legacy eBIRForms'
} as const;
export type ExternalSubmissionChannel = keyof typeof externalSubmissionChannels;
export type CreatedReturnStatus = 'Draft' | 'Final' | 'Submitted' | 'For resubmission' | 'Simulated';
export type PreparedReturnXml = {
 id: string;
 version: 1;
 preparedAt: number;
 filename: string;
 values: Record<string, string>;
};
export type CreatedReturn = {
 id: string;
 taxpayerId: string;
 formCode: string;
 returnPeriod: string;
 status: CreatedReturnStatus;
 updatedAt: number;
 /** Latest recorded submission for this working copy and return period, in Unix milliseconds. */
 submittedAt?: number;
 submissionHistoryId?: string;
 submissionChannel?: ExternalSubmissionChannel;
 values: Record<string, string>;
 finalFlag: string;
 archived?: boolean;
 preparedXml?: PreparedReturnXml[];
 /** Last inputs supplied by QAP, kept outside the printable/exported form fields. */
 qapSource?: { tin: string; period: string; amended: boolean; fields: Record<string, string> };
 carryForward?: Record<string, { context: string; amount: string; sourceIds: string[]; ruleRevision: string; manual?: boolean; paymentConfirmed?: boolean }>;
 filingReview?: { context: string; selectedEventIds?: string[]; distinctEventIds?: string[]; historyUnavailableConfirmed?: boolean };
};
export type ExternalPaymentEvidence = {
 taxPaid: string;
 penaltiesPaid: string;
 paidOn: string;
 bank?: string;
 reference?: string;
};
export type NativePaymentReceipt = {
 id: string;
 historyId: string;
 workingCopyId: string;
 formCode: '1601C' | '1601Cv2018';
 supersedesId?: string;
 payment: ExternalPaymentEvidence | null;
};
export type ExternalFilingEvent = Omit<FilingHistoryEvent, 'source'> & {
 source: 'external';
 channel: ExternalSubmissionChannel;
 workingCopyId: string;
 previousUpdatedAt: number;
 supersedesId?: string;
 payment?: ExternalPaymentEvidence;
};
export type CreatedReturnsData = {
 version: 1;
 returns: CreatedReturn[];
 archivedTaxpayerIds: string[];
 externalFilings?: ExternalFilingEvent[];
 nativePaymentReceipts?: NativePaymentReceipt[];
};
export type DraftDeletion = { data: CreatedReturnsData; deletedIds: string[] };

export function hasReturnUpload(record: CreatedReturn): boolean {
 return record.submittedAt !== undefined || record.status === 'Submitted' || record.status === 'For resubmission';
}

export function getReturnAccess(record: CreatedReturn): 'editable' | 'final' | 'uploaded' | 'archived' {
 if (record.archived) return 'archived';
 if (hasReturnUpload(record)) return 'uploaded';
 return record.status === 'Final' ? 'final' : 'editable';
}

export function canRecordExternalSubmission(record: CreatedReturn): boolean {
 return !record.archived && (record.submissionChannel !== undefined || !hasReturnUpload(record));
}

const philippineTimeOffset = 8 * 60 * 60 * 1000;

export function formatExternalSubmissionTime(timestamp: number): string {
 return new Date(timestamp + philippineTimeOffset).toISOString().slice(0, 19);
}

export function parseExternalSubmissionTime(value: string): number | undefined {
 if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return;
 const dateTime = value.length === 16 ? `${value}:00` : value;
 const timestamp = Date.parse(`${dateTime}+08:00`);
 if (!Number.isFinite(timestamp) || timestamp < 0 || formatExternalSubmissionTime(timestamp) !== dateTime) return;
 return timestamp;
}

function isCompensationPaymentForm(formCode: unknown): formCode is NativePaymentReceipt['formCode'] {
 return formCode === '1601C' || formCode === '1601Cv2018';
}

export function supportsExternalPaymentEvidence(formCode: string): boolean {
 return formCode === '0619E' || formCode === '1601EQ' || isCompensationPaymentForm(formCode);
}

export function canRecordNativePayment(record: CreatedReturn): record is CreatedReturn & {
 formCode: NativePaymentReceipt['formCode'];
 submissionHistoryId: string;
} {
 return isCompensationPaymentForm(record.formCode) && !record.archived && !record.submissionChannel
  && record.status === 'Submitted' && record.submittedAt !== undefined && !!record.submissionHistoryId;
}

export function normalizeExternalPaymentEvidence(input: unknown, now = Date.now()): ExternalPaymentEvidence | undefined {
 if (!isObject(input) || typeof input.paidOn !== 'string' || !parseIso(input.paidOn) ||
  input.paidOn < '0001-01-01' || input.paidOn > formatExternalSubmissionTime(now).slice(0, 10)) return;
 const taxPaid = paymentAmount(input.taxPaid);
 const penaltiesPaid = paymentAmount(input.penaltiesPaid === '' ? '0' : input.penaltiesPaid);
 if (taxPaid === undefined || penaltiesPaid === undefined) return;
 const bank = paymentText(input.bank);
 const reference = paymentText(input.reference);
 if (bank === null || reference === null) return;
 return { taxPaid, penaltiesPaid, paidOn: input.paidOn, ...(bank ? { bank } : {}), ...(reference ? { reference } : {}) };
}

function paymentAmount(value: unknown): string | undefined {
 if (typeof value !== 'string') return;
 const normalized = normalizeCurrencyInput(value);
 if (!normalized || !/^\d{1,13}(?:\.\d{1,2})?$/.test(normalized)) return;
 return Number(normalized).toFixed(2);
}

function paymentText(value: unknown): string | null | undefined {
 if (value === undefined) return;
 if (typeof value !== 'string' || [...value].length > 120 || /\p{Cc}/u.test(value)) return null;
 return value.trim() || undefined;
}

export function isTaxpayerDraft(record: CreatedReturn, taxpayerId: string): boolean {
 return record.taxpayerId === taxpayerId && record.status === 'Draft' && getReturnAccess(record) === 'editable';
}

export function deleteStoredDrafts(taxpayerId: string, confirmedIds: string[]): DraftDeletion {
 const data = loadCreatedReturnsData();
 const confirmed = new Set(confirmedIds);
 const deletedIds = data.returns
  .filter(record => confirmed.has(record.id) && isTaxpayerDraft(record, taxpayerId))
  .map(record => record.id);
 if (deletedIds.length) {
  const deleted = new Set(deletedIds);
  data.returns = data.returns.filter(record => !deleted.has(record.id));
  saveCreatedReturnsData(data);
 }
 return { data, deletedIds };
}

const storageKey = 'ebirforms-created-returns-v1';
const statuses: CreatedReturnStatus[] = ['Draft', 'Final', 'Submitted', 'For resubmission', 'Simulated'];
function isObject(value: unknown): value is Record<string, unknown> {
 return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isCreatedReturn(value: unknown): value is CreatedReturn {
 return isObject(value) && ['id', 'taxpayerId', 'formCode', 'returnPeriod', 'finalFlag'].every(key => typeof value[key] === 'string')
  && Boolean(value.id) && Boolean(value.taxpayerId) && Boolean(value.formCode)
  && statuses.includes(value.status as CreatedReturnStatus)
  && (!('archived' in value) || typeof value.archived === 'boolean')
  && typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
  && (!('submittedAt' in value) || (typeof value.submittedAt === 'number' && Number.isFinite(new Date(value.submittedAt).getTime())))
  && (!('submissionChannel' in value) || (typeof value.submissionChannel === 'string' && Object.hasOwn(externalSubmissionChannels, value.submissionChannel)))
  && isObject(value.values) && Object.values(value.values).every(item => typeof item === 'string');
}

function isNativePaymentReceipt(value: unknown): value is NativePaymentReceipt {
 const id = (part: unknown) => typeof part === 'string' && part.length > 0 && part.length <= 120;
 return isObject(value) && id(value.id) && id(value.historyId) && id(value.workingCopyId)
  && isCompensationPaymentForm(value.formCode) && (value.supersedesId === undefined || id(value.supersedesId))
  && (value.payment === null || normalizeExternalPaymentEvidence(value.payment) !== undefined);
}
export function loadCreatedReturnsData(): CreatedReturnsData {
 const text = localStorage.getItem(storageKey);
 if (text === null) return { version: 1, returns: [], archivedTaxpayerIds: [] };
 const parsed: unknown = JSON.parse(text);
 if (!isObject(parsed) || parsed.version !== 1 || !Array.isArray(parsed.returns)
  || !parsed.returns.every(isCreatedReturn) || !Array.isArray(parsed.archivedTaxpayerIds)
  || !parsed.archivedTaxpayerIds.every(id => typeof id === 'string')
  || new Set(parsed.returns.map(record => record.id)).size !== parsed.returns.length
  || ('nativePaymentReceipts' in parsed && (!Array.isArray(parsed.nativePaymentReceipts)
   || !parsed.nativePaymentReceipts.every(isNativePaymentReceipt)))) {
  throw new Error('Saved form data is invalid. Existing data was left unchanged.');
 }
 return parsed as CreatedReturnsData;
}
function saveCreatedReturnsData(data: CreatedReturnsData): void {
 localStorage.setItem(storageKey, JSON.stringify(data));
}

function mergeNativePaymentReceipts(current: CreatedReturnsData, incoming: CreatedReturnsData) {
 const persisted = current.nativePaymentReceipts ?? [];
 const merged = new Map(persisted.map(receipt => [receipt.id, receipt]));
 const latest = new Map(persisted.map(receipt => [receipt.historyId, receipt]));
 for (const receipt of incoming.nativePaymentReceipts ?? []) {
  const existing = merged.get(receipt.id);
  if (existing) {
   if (JSON.stringify(existing) !== JSON.stringify(receipt)) throw new Error('Conflicting receipt record. Reload saved forms.');
   continue;
  }
  const record = current.returns.find(item => item.id === receipt.workingCopyId);
  if (!isNativePaymentReceipt(receipt) || !record || !canRecordNativePayment(record)
   || record.formCode !== receipt.formCode || record.submissionHistoryId !== receipt.historyId) {
   throw new Error('The filed return changed. Reload before recording the receipt.');
  }
  if (latest.get(receipt.historyId)?.id !== receipt.supersedesId) {
   throw new Error('The receipt changed. Reload before recording the receipt.');
  }
  merged.set(receipt.id, receipt);
  latest.set(receipt.historyId, receipt);
 }
 return { receipts: [...merged.values()], recorded: merged.size > persisted.length };
}

function mergeBrowserWorkingReturns(current: CreatedReturnsData, data: CreatedReturnsData, locked: boolean): CreatedReturnsData {
 const merged = new Map((current.externalFilings ?? []).map(event => [event.id, event]));
 const updated = new Set<string>();
 for (const event of data.externalFilings ?? []) {
  const existing = merged.get(event.id);
  if (existing) {
   if (JSON.stringify(existing) !== JSON.stringify(event)) throw new Error('Conflicting external filing record. Reload saved forms.');
   continue;
  }
  const prior = [...merged.values()].findLast(filing => filing.workingCopyId === event.workingCopyId);
  if (current.returns.find(record => record.id === event.workingCopyId)?.updatedAt !== event.previousUpdatedAt ||
   prior?.id !== event.supersedesId) {
   throw new Error('The working copy changed. Reload before recording the filing.');
  }
  merged.set(event.id, event);
  updated.add(event.workingCopyId);
 }
 let incomingById: Map<string, CreatedReturn> | undefined;
 for (const record of current.returns) {
  if (!locked || !record.submissionChannel || !record.submittedAt || updated.has(record.id)) continue;
  if (!incomingById) {
   incomingById = new Map();
   for (const item of data.returns) {
    if (!incomingById.has(item.id)) incomingById.set(item.id, item);
   }
  }
  const next = incomingById.get(record.id);
  if (!next || next.submissionChannel !== record.submissionChannel || next.submittedAt !== record.submittedAt) {
   throw new Error('A filing was recorded in another window. Reload saved forms before saving changes.');
  }
 }
 const { receipts, recorded } = mergeNativePaymentReceipts(current, data);
 return {
   ...(recorded ? { ...data, returns: current.returns, archivedTaxpayerIds: current.archivedTaxpayerIds } : data),
   ...(merged.size && { externalFilings: [...merged.values()] }),
   ...(receipts.length && { nativePaymentReceipts: receipts })
 };
}

export function saveBrowserWorkingReturns(data: CreatedReturnsData, expected?: Pick<CreatedReturnsData, 'returns' | 'archivedTaxpayerIds'>): Promise<void> {
 return runPromiseWithCause(Effect.tryPromise(async () => {
  const locks = typeof window === 'undefined' ? undefined : navigator.locks;
  const write = () => {
   const current = loadCreatedReturnsData();
   if (expected && (JSON.stringify(current.returns) !== JSON.stringify(expected.returns)
    || JSON.stringify(current.archivedTaxpayerIds) !== JSON.stringify(expected.archivedTaxpayerIds))) {
    throw new Error('Saved forms changed in another window. Reload and try again.');
   }
   saveCreatedReturnsData(mergeBrowserWorkingReturns(current, data, !!locks));
  };
  if (locks) await locks.request(storageKey, write);
  else write();
 }));
}

/** App-managed working copies. Successful TaxMate uploads remain in return history. */
export const externalSubmissionChannels = {
 efps: 'eFPS',
 'legacy-ebirforms': 'Legacy eBIRForms'
} as const;
export type ExternalSubmissionChannel = keyof typeof externalSubmissionChannels;
export type CreatedReturnStatus = 'Draft' | 'Final' | 'Submitted' | 'For resubmission' | 'Simulated';
export type CreatedReturn = {
 id: string;
 taxpayerId: string;
 formCode: string;
 returnPeriod: string;
 status: CreatedReturnStatus;
 updatedAt: number;
 /** Latest recorded submission for this working copy and return period, in Unix milliseconds. */
 submittedAt?: number;
 submissionChannel?: ExternalSubmissionChannel;
 values: Record<string, string>;
 finalFlag: string;
 archived?: boolean;
};
export type CreatedReturnsData = { version: 1; returns: CreatedReturn[]; archivedTaxpayerIds: string[] };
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
export function loadCreatedReturnsData(): CreatedReturnsData {
 const text = localStorage.getItem(storageKey);
 if (text === null) return { version: 1, returns: [], archivedTaxpayerIds: [] };
 const parsed: unknown = JSON.parse(text);
 if (!isObject(parsed) || parsed.version !== 1 || !Array.isArray(parsed.returns)
  || !parsed.returns.every(isCreatedReturn) || !Array.isArray(parsed.archivedTaxpayerIds)
  || !parsed.archivedTaxpayerIds.every(id => typeof id === 'string')
  || new Set(parsed.returns.map(record => record.id)).size !== parsed.returns.length) {
  throw new Error('Saved form data is invalid. Existing data was left unchanged.');
 }
 return parsed as CreatedReturnsData;
}
export function saveCreatedReturnsData(data: CreatedReturnsData): void {
 localStorage.setItem(storageKey, JSON.stringify(data));
}

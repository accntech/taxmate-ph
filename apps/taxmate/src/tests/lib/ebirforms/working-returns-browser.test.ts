import { afterEach, expect, it, vi } from 'vitest';
import { deleteStoredDrafts, loadCreatedReturnsData, saveBrowserWorkingReturns, type CreatedReturn, type CreatedReturnsData, type ExternalFilingEvent, type NativePaymentReceipt } from '#lib/ebirforms/created-returns.ts';

const draft: CreatedReturn = { id: 'draft', taxpayerId: 'taxpayer', formCode: '1601C', returnPeriod: '202501', status: 'Draft', updatedAt: 9, finalFlag: '0', values: {} };
const event: ExternalFilingEvent = { id: 'filing', previousUpdatedAt: 9, workingCopyId: draft.id, formCode: draft.formCode,
	returnPeriod: draft.returnPeriod, submittedAt: 10, amended: false, tin: '123456789', branch: '00000', source: 'external', channel: 'efps' };
const filed: CreatedReturn = { ...draft, submissionChannel: event.channel, submittedAt: event.submittedAt, status: 'Submitted' };
const data: CreatedReturnsData = { version: 1, returns: [draft], archivedTaxpayerIds: [] };

function storage(initial: CreatedReturnsData) {
	let raw = JSON.stringify(initial);
	const setItem = vi.fn((_key: string, value: string) => { raw = value; });
	vi.stubGlobal('localStorage', { getItem: () => raw, setItem });
	return setItem;
}
afterEach(() => vi.unstubAllGlobals());

it('waits for the browser lock before reading the latest revision and preserves conflicts without writing', async () => {
	const setItem = storage(data);
	let granted!: () => void;
	const request = vi.fn((_name: string, action: () => void) => new Promise<void>((resolve, reject) => {
		granted = () => { try { action(); resolve(); } catch (error) { reject(error); } };
	}));
	vi.stubGlobal('window', {});
	vi.stubGlobal('navigator', { locks: { request } });
	const write = saveBrowserWorkingReturns({ ...data, returns: [filed], externalFilings: [event] });
	expect(setItem).not.toHaveBeenCalled();
	expect(request).toHaveBeenCalledWith('ebirforms-created-returns-v1', expect.any(Function));
	granted();
	await write;
	expect(loadCreatedReturnsData()).toMatchObject({ returns: [filed], externalFilings: [event] });
	const conflict = saveBrowserWorkingReturns(data);
	granted();
	await expect(conflict).rejects.toThrow('A filing was recorded in another window');
	expect(setItem).toHaveBeenCalledTimes(1);
});

it('checks every locked filing by ID when saving reordered working copies', async () => {
	const second = { ...filed, id: 'another', submittedAt: 11 };
	const setItem = storage({ ...data, returns: [filed, second] });
	vi.stubGlobal('window', {});
	vi.stubGlobal('navigator', { locks: { request: async (_name: string, write: () => void) => write() } });
	await saveBrowserWorkingReturns({ ...data, returns: [second, filed] });
	for (const returns of [[second], [second, draft, filed], [filed, { ...second, submittedAt: 12 }]]) {
		await expect(saveBrowserWorkingReturns({ ...data, returns })).rejects.toThrow('A filing was recorded');
	}
	expect(setItem).toHaveBeenCalledTimes(1);
});

it('keeps receipt history, rejects conflicting retries and leaves concurrent return edits intact', async () => {
	const native: CreatedReturn = { ...draft, status: 'Submitted', submittedAt: 10, submissionHistoryId: 'history' };
	const before = { ...data, returns: [native], archivedTaxpayerIds: ['archived'] };
	const setItem = storage(before);
	const receipt: NativePaymentReceipt = { id: 'receipt', historyId: 'history', workingCopyId: draft.id, formCode: '1601C', payment: null };
	await saveBrowserWorkingReturns({ ...data, returns: [], nativePaymentReceipts: [receipt] });
	expect(loadCreatedReturnsData()).toEqual({ ...before, nativePaymentReceipts: [receipt] });
	await expect(saveBrowserWorkingReturns({ ...before, nativePaymentReceipts: [{ ...receipt, id: 'new' }] })).rejects.toThrow('The receipt changed');
	await expect(saveBrowserWorkingReturns({ ...before, nativePaymentReceipts: [{ ...receipt, historyId: 'unknown' }] })).rejects.toThrow('Conflicting receipt');
	const updated = { ...receipt, id: 'new', supersedesId: 'receipt' };
	await saveBrowserWorkingReturns({ ...before, nativePaymentReceipts: [updated] });
	expect(loadCreatedReturnsData().nativePaymentReceipts).toEqual([receipt, updated]);
	expect(setItem).toHaveBeenCalledTimes(2);
});

it('deletes only confirmed editable drafts owned by the taxpayer and skips an empty write', () => {
	const archived = { ...draft, id: 'archived', archived: true };
	const other = { ...draft, id: 'other', taxpayerId: 'another' };
	const setItem = storage({ ...data, returns: [draft, archived, other, { ...filed, id: 'sent' }] });
	const result = deleteStoredDrafts(draft.taxpayerId, [draft.id, archived.id, other.id, 'sent']);
	expect(result.deletedIds).toEqual([draft.id]);
	expect(result.data.returns.map(record => record.id)).toEqual(['archived', 'other', 'sent']);
	expect(loadCreatedReturnsData()).toEqual(result.data);
	expect(deleteStoredDrafts(draft.taxpayerId, [draft.id]).deletedIds).toEqual([]);
	expect(setItem).toHaveBeenCalledTimes(1);
});

it('rejects stale editor and QAP writes in either order under the browser lock', async () => {
	const setItem = storage(data);
	vi.stubGlobal('window', {});
	vi.stubGlobal('navigator', { locks: { request: async (_name: string, write: () => void) => write() } });
	const linked: CreatedReturn = { ...draft, id: 'qap', formCode: '0619E', values: { 'frm0619E:txtTax14': '50.00' },
		qapSource: { period: '202501', amended: false, tin: '12345678900000', fields: { 'frm0619E:txtTax14': '50.00' } } };
	const synced = { ...data, returns: [draft, linked] };
	await saveBrowserWorkingReturns(synced, data);
	await expect(saveBrowserWorkingReturns(data, data)).rejects.toThrow('changed in another window');
	expect(loadCreatedReturnsData()).toEqual(synced);
	const edited = { ...synced, returns: [draft, { ...linked, updatedAt: 10, values: { 'frm0619E:txtTax14': '45.00' } }] };
	await saveBrowserWorkingReturns(edited, synced);
	await expect(saveBrowserWorkingReturns(synced, synced)).rejects.toThrow('changed in another window');
	expect(loadCreatedReturnsData()).toEqual(edited);
	expect(setItem).toHaveBeenCalledTimes(2);
});

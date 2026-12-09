import { beforeEach, describe, expect, it, vi } from 'vitest';
const { submit, profileLoad } = vi.hoisted(() => ({ submit: vi.fn(), profileLoad: vi.fn() }));
vi.mock('$lib/tauri/profile-store', () => ({ createProfileStoreClient: () => ({ load: profileLoad }), formatProfileStoreError: (error: unknown) => String(error) }));
vi.mock('$lib/tauri/submission', () => ({ createSubmissionClient: () => submit, formatSubmissionError: (error: unknown) => String(error) }));
import { ebirformsWorkspace as workspace, createInitialFormValues, initialProfile } from '$lib/ebirforms/ebirforms-workspace.svelte';
import { settings } from '$lib/settings.svelte';

const other = { ...initialProfile, id: '9876543210000', tin1: '987', tin2: '654', tin3: '321', taxpayerName: 'Other Taxpayer' };
let saved: Map<string, string>;
beforeEach(async () => {
 saved = new Map();
 vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) });
 submit.mockReset();
 profileLoad.mockResolvedValue([{ ...initialProfile }, other]);
 workspace.profiles = [{ ...initialProfile }, other];
 workspace.profile = { ...initialProfile };
 workspace.selectedProfileId = initialProfile.id;
 workspace.formValues = createInitialFormValues(initialProfile);
 workspace.finalFlag = '0';
 workspace.submissionReceipt = null;
 workspace.isSubmitting = false;
 await settings.updatePrefs({ submissionMode: 'legacy_sftp' });
});

describe('taxpayer scoped return workspace', () => {
 it('clears prior amounts, final status, and receipt when selecting another taxpayer', async () => {
  workspace.formValues['frm1601EQ:txtTotalAmountDue'] = '999.00';
  workspace.finalFlag = '1';
  workspace.submissionReceipt = { status:'submitted', finalFlag:'1', savePath:'', sendPath:'', message:'Uploaded' };
  workspace.selectTaxpayerProfile(other.id);
  expect(workspace.formValues['frm1601EQ:txtTotalAmountDue']).toBe('0.00');
  expect(workspace.finalFlag).toBe('0');
  expect(workspace.submissionReceipt).toBeNull();
 });
 it('creates a distinct persisted draft and reopens its own values', async () => {
  expect(typeof workspace.createReturn).toBe('function');
  await workspace.loadCreatedReturns();
  const first = workspace.createReturn(initialProfile.id, '1601EQ');
  expect(first).toBeTruthy();
  workspace.formValues['frm1601EQ:txtRemittanceFirstMonth'] = '12.';
  expect(await workspace.saveActiveReturn()).toBe(true);
  const second = workspace.createReturn(other.id, '1601EQ');
  expect(await workspace.saveActiveReturn()).toBe(true);
  expect(second).not.toBe(first);
  expect(workspace.formValues['frm1601EQ:txtRemittanceFirstMonth']).toBe('0.00');
  expect(workspace.openReturn(first!)).toBe(true);
  expect(workspace.profile.id).toBe(initialProfile.id);
  expect(workspace.formValues['frm1601EQ:txtRemittanceFirstMonth']).toBe('12.');
  workspace.createdReturns = [];
  await workspace.loadCreatedReturns();
  expect(workspace.createdReturns).toHaveLength(2);
 });
 it('rejects unknown taxpayers and form types without creating records', async () => {
  expect(typeof workspace.createReturn).toBe('function');
  await workspace.loadCreatedReturns();
  expect(workspace.createReturn('unknown', '1601EQ')).toBeNull();
  expect(workspace.createReturn(initialProfile.id, 'unknown')).toBeNull();
  expect(workspace.createdReturns).toHaveLength(0);
  expect(workspace.openReturn('unknown')).toBe(false);
 });
 it('restores missing preparation defaults without replacing a saved blank', async () => {
  const id = 'older-manual-draft';
  saved.set('ebirforms-created-returns-v1', JSON.stringify({ version: 1, archivedTaxpayerIds: [], returns: [{
   id, taxpayerId: initialProfile.id, formCode: '2000', returnPeriod: '', status: 'Draft', updatedAt: 1,
   finalFlag: '0', values: { 'frm2000:optSection': '' }
  }] }));
  await workspace.loadCreatedReturns();
  expect(workspace.openReturn(id)).toBe(true);
  expect(workspace.formValues['frm2000:AmendedRtn']).toBe('N');
  expect(workspace.formValues['frm2000:optSection']).toBe('');
 });
 it('persists archive and restore metadata across reloads', async () => {
  expect(typeof workspace.archiveTaxpayerProfile).toBe('function');
  await workspace.loadCreatedReturns();
  expect(await workspace.archiveTaxpayerProfile(initialProfile.id)).toBe(true);
  workspace.archivedTaxpayerIds = [];
  await workspace.loadCreatedReturns();
  expect(workspace.archivedTaxpayerIds).toContain(initialProfile.id);
  expect(await workspace.restoreTaxpayerProfile(initialProfile.id)).toBe(true);
  await workspace.loadCreatedReturns();
  expect(workspace.archivedTaxpayerIds).not.toContain(initialProfile.id);
 });
 it('does not claim a draft is stored when local storage rejects the write', async () => {
  expect(typeof workspace.createReturn).toBe('function');
  await workspace.loadCreatedReturns();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('Disk full'); } });
  expect(workspace.createReturn(initialProfile.id, '1601EQ')).toBeTruthy();
  expect(await workspace.saveActiveReturn()).toBe(false);
  expect(workspace.createdReturns).toHaveLength(0);
  expect(workspace.statusMessage).toContain('Disk full');
 });
 it('does not overwrite corrupt storage after a failed load', async () => {
  expect(typeof workspace.loadCreatedReturns).toBe('function');
  saved.set('ebirforms-created-returns-v1', '{broken');
  await workspace.loadCreatedReturns();
  expect(workspace.createReturn(initialProfile.id, '1601EQ')).toBeNull();
  expect(saved.get('ebirforms-created-returns-v1')).toBe('{broken');
 });
});

async function validReturn() {
 const id = workspace.createReturn(initialProfile.id, '1601EQ')!;
 Object.assign(workspace.formValues, {
  'frm1601EQ:txtAddress': 'Test address',
  'frm1601EQ:txtZipCode': '1000',
  'frm1601EQ:txtTelNum': '09171234567',
  'frm1601EQ:txtYear': '2025',
  'frm1601EQ:optQuarter': 'Q1',
  'frm1601EQ:optTaxesWithheld': 'N'
 });
 await workspace.saveActiveReturn();
 return id;
}

describe('working copy lifecycle', () => {
 it('reopens a final return as a draft in the same record', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  await workspace.markFinalCopy();
  expect(workspace.createdReturns.find(item => item.id === id)?.status).toBe('Final');
  expect(await workspace.reopenReturn(id)).toBe(true);
  expect(workspace.createdReturns.find(item => item.id === id)?.status).toBe('Draft');
  await workspace.loadCreatedReturns();
  expect(workspace.createdReturns.find(item => item.id === id)?.finalFlag).toBe('0');
 });
 it('records a successful upload but never labels a dry run submitted', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  await settings.updatePrefs({ submissionMode: 'dry_run' });
  expect(await workspace.submitCurrentReturn()).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  expect(workspace.createdReturns.find(item => item.id === id)?.status).toBe('Draft');
  expect(workspace.createdReturns.find(item => item.id === id)?.submittedAt).toBeUndefined();
  await settings.updatePrefs({ submissionMode: 'legacy_sftp' });
  const uploadedAt = Date.now() - 3_000;
  submit.mockResolvedValue({ status:'submitted', finalFlag:'1', message:'Uploaded', savePath:'', sendPath:'', submittedAt: uploadedAt });
  await workspace.submitCurrentReturn();
  expect(workspace.createdReturns.find(item => item.id === id)?.status).toBe('Submitted');
  const submittedAt = workspace.createdReturns.find(item => item.id === id)?.submittedAt;
  expect(submittedAt).toBe(uploadedAt);
  expect(workspace.createdReturns.find(item => item.id === id)?.updatedAt).toBeGreaterThan(uploadedAt);
  const uploaded = workspace.createdReturns.find(item => item.id === id);
  const before = saved.get('ebirforms-created-returns-v1');
  expect(workspace.openReturn(id)).toBe(true);
  workspace.editFormField('frm1601EQ:txtYear', '2026');
  expect(workspace.formValues['frm1601EQ:txtYear']).toBe('2025');
  expect(await workspace.saveActiveReturn()).toBe(false);
  expect(await workspace.markFinalCopy()).toBe(false);
  expect(await workspace.reopenReturn(id)).toBe(false);
  expect(await workspace.deleteReturn(id)).toBe(false);
  submit.mockClear();
  await workspace.submitCurrentReturn();
  expect(submit).not.toHaveBeenCalled();
  expect(saved.get('ebirforms-created-returns-v1')).toBe(before);
  await workspace.loadCreatedReturns();
  expect(workspace.createdReturns.find(item => item.id === id)).toEqual(uploaded);
 });
 it('reloads a native filing commit without writing the receipt back from the editor', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  const key = 'ebirforms-created-returns-v1';
  const write = vi.fn((name: string, value: string) => saved.set(name, value));
  vi.stubGlobal('localStorage', { getItem: (name: string) => saved.get(name) ?? null, setItem: write });
  const uploadedAt = Date.now();
  submit.mockImplementation(async () => {
   const data = JSON.parse(saved.get(key)!);
   Object.assign(data.returns[0], { status: 'Submitted', submittedAt: uploadedAt, submissionHistoryId: 'native-filing', finalFlag: '1' });
   saved.set(key, JSON.stringify(data));
   return { status: 'submitted', submittedAt: uploadedAt, historyId: 'native-filing', workingCopyCommitted: true, finalFlag: '1', message: 'Uploaded' };
  });

  expect(await workspace.submitCurrentReturn()).toBe(true);
  expect(workspace.createdReturns.find(item => item.id === id)).toMatchObject({
   status: 'Submitted', submittedAt: uploadedAt, submissionHistoryId: 'native-filing'
  });
  expect(write).not.toHaveBeenCalled();
 });
 it('saves incomplete draft edits without invoking the submission client', async () => {
  await workspace.loadCreatedReturns();
  const id = workspace.createReturn(initialProfile.id, '1601EQ')!;
  workspace.formValues['frm1601EQ:txtYear'] = '';
  workspace.formValues['frm1601EQ:txtRemittanceFirstMonth'] = '12.';
  expect(await workspace.saveActiveReturn('Draft')).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  workspace.openReturn(id);
  expect(workspace.formValues['frm1601EQ:txtYear']).toBe('');
  expect(workspace.formValues['frm1601EQ:txtRemittanceFirstMonth']).toBe('12.');
 });
});


describe('navigation and in-flight return isolation', () => {
 it('clears sample and active taxpayer state after a successful empty profile load', async () => {
  await workspace.loadCreatedReturns();
  workspace.createReturn(initialProfile.id, '1601EQ');
  profileLoad.mockResolvedValue([]);
  await workspace.loadTaxpayerProfiles();
  expect(workspace.profiles).toEqual([]);
  expect(workspace.selectedProfileId).toBe('');
  expect(workspace.activeReturnId).toBeNull();
  expect(workspace.profile.taxpayerName).toBe('');
 });
 it('keeps return-specific identity fields when selecting and reloading the same taxpayer', async () => {
  await workspace.loadCreatedReturns();
  const id = workspace.createReturn(initialProfile.id, '1601EQ')!;
  workspace.formValues['frm1601EQ:txtAddress'] = 'Return-specific address';
  workspace.formValues['txtEmail'] = 'return@example.com';
  await workspace.saveActiveReturn();
  workspace.selectTaxpayerProfile(initialProfile.id);
  expect(workspace.formValues['frm1601EQ:txtAddress']).toBe('Return-specific address');
  await workspace.loadTaxpayerProfiles();
  expect(workspace.activeReturnId).toBe(id);
  expect(workspace.formValues['txtEmail']).toBe('return@example.com');
 });
 it('persists the uploaded snapshot, not values edited while awaiting the receipt', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  let finish!: (value: unknown) => void;
  submit.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const pending = workspace.submitCurrentReturn();
  await vi.waitFor(() => expect(submit).toHaveBeenCalled());
  workspace.formValues['frm1601EQ:txtAddress'] = 'Changed during upload';
  finish({ status:'submitted', finalFlag:'1', message:'Uploaded', savePath:'', sendPath:'' });
  await pending;
  const uploaded = workspace.createdReturns.find(item => item.id === id)!;
  expect(uploaded.status).toBe('Submitted');
  expect(uploaded.values['frm1601EQ:txtAddress']).toBe('Test address');
  expect(workspace.formValues['frm1601EQ:txtAddress']).toBe('Changed during upload');
  expect(workspace.finalFlag).toBe('0');
 });
 it('updates the submitted return by captured id after navigation to another taxpayer', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  let finish!: (value: unknown) => void;
  submit.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const pending = workspace.submitCurrentReturn();
  await vi.waitFor(() => expect(submit).toHaveBeenCalled());
  workspace.selectTaxpayerProfile(other.id);
  finish({ status:'submitted', finalFlag:'1', message:'Uploaded', savePath:'', sendPath:'' });
  await pending;
  expect(workspace.createdReturns.find(item => item.id === id)?.status).toBe('Submitted');
  expect(workspace.profile.id).toBe(other.id);
  expect(workspace.finalFlag).toBe('0');
  expect(workspace.submissionReceipt).toBeNull();
 });
});

describe('editing saved return state', () => {
 it('requires reopening a final return before edits can change it', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  await workspace.markFinalCopy();
  workspace.submissionReceipt = { status: 'submitted', finalFlag: '1', message: 'Uploaded', savePath: '', sendPath: '' };
  expect(typeof workspace.editFormField).toBe('function');
  workspace.editFormField('frm1601EQ:txtAddress', 'Corrected address');
  expect(workspace.formValues['frm1601EQ:txtAddress']).toBe('Test address');
  expect(workspace.currentReturnStatus).toBe('Final');
  expect(await workspace.saveActiveReturn()).toBe(false);
  expect(await workspace.reopenReturn(id)).toBe(true);
  workspace.editFormField('frm1601EQ:txtAddress', 'Corrected address');
  expect(workspace.finalFlag).toBe('0');
  expect(workspace.submissionReceipt).toBeNull();
  expect(workspace.hasUnsavedChanges).toBe(true);
  expect(workspace.currentReturnStatus).toBe('Draft');
  expect(workspace.createdReturns.find(item => item.id === id)?.values['frm1601EQ:txtAddress']).toBe('Test address');
 });
 it('leaves a final return unchanged when the same value is entered', async () => {
  await workspace.loadCreatedReturns();
  await validReturn();
  await workspace.markFinalCopy();
  expect(typeof workspace.editFormField).toBe('function');
  workspace.editFormField('frm1601EQ:txtAddress', 'Test address');
  expect(workspace.finalFlag).toBe('1');
  expect(workspace.hasUnsavedChanges).toBe(false);
  expect(workspace.currentReturnStatus).toBe('Final');
 });
 it('removes corrected validation errors without requiring another submission', async () => {
  await workspace.loadCreatedReturns();
  await validReturn();
  workspace.formValues['frm1601EQ:txtYear'] = '';
  workspace.validateReturn();
  expect(workspace.validationErrors['frm1601EQ:txtYear']).toBeTruthy();
  expect(typeof workspace.editFormField).toBe('function');
  workspace.editFormField('frm1601EQ:txtYear', '2025');
  expect(workspace.validationErrors['frm1601EQ:txtYear']).toBeUndefined();
 });
 it('refreshes stored totals when saving while retaining unfinished input', async () => {
  await workspace.loadCreatedReturns();
  const id = await validReturn();
  Object.assign(workspace.formValues, {
   'frm1601EQ:optTaxesWithheld': 'Y',
   'frm1601EQ:txtATC13': 'WI120',
   'frm1601EQ:txtTaxBase13': '100000',
   'frm1601EQ:txtRemittanceFirstMonth': '12.'
  });
  expect(await workspace.saveActiveReturn()).toBe(true);
  const stored = workspace.createdReturns.find(item => item.id === id)!;
  expect(stored.values['frm1601EQ:txtTotalTaxesWithheld']).toBe('2000.00');
  expect(stored.values['frm1601EQ:txtRemittanceFirstMonth']).toBe('12.');
  expect(workspace.hasUnsavedChanges).toBe(false);
 });
 it('retains dirty edits when saving the return fails', async () => {
  await workspace.loadCreatedReturns();
  await validReturn();
  expect(typeof workspace.editFormField).toBe('function');
  workspace.editFormField('frm1601EQ:txtAddress', 'Unsaved correction');
  vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: () => { throw new Error('Disk full'); } });
  expect(await workspace.saveActiveReturn()).toBe(false);
  expect(workspace.hasUnsavedChanges).toBe(true);
  expect(workspace.statusMessage).toContain('Disk full');
 });
});

it('preserves mixed-case email when saving a return', async () => {
 await workspace.loadCreatedReturns();
 const id = workspace.createReturn(initialProfile.id, '1601EQ')!;
 workspace.formValues.txtEmail = 'Saved.Return@Example.COM';
 expect(await workspace.saveActiveReturn()).toBe(true);
 expect(workspace.createdReturns.find(record => record.id === id)?.values.txtEmail).toBe('Saved.Return@Example.COM');
});

it('preserves the stored three-digit branch when selecting a taxpayer', () => {
 const legacy = { ...other, branchCode: '007' };
 workspace.profiles = [legacy];
 workspace.selectTaxpayerProfile(legacy.id);
 expect(workspace.profile.branchCode).toBe('007');
});

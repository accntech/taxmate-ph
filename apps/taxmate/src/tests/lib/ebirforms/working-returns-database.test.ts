import { beforeEach, expect, it, vi } from 'vitest';
const { load, save, saveOne } = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), saveOne: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));
vi.mock('#lib/tauri/working-returns.ts', () => ({ createWorkingReturnsClient: () => ({ load, save, saveOne }) }));
import { ebirformsWorkspace as workspace, initialProfile } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
const empty = {version: 1, returns: [], archivedTaxpayerIds: []};
let original: string;
const writeBackup = vi.fn();
beforeEach(() => {
 original = JSON.stringify(empty);
 writeBackup.mockClear();
 vi.stubGlobal('localStorage', { getItem: () => original, setItem: writeBackup });
 load.mockReset().mockResolvedValue(null);
 save.mockReset().mockResolvedValue(undefined);
 saveOne.mockReset().mockResolvedValue(undefined);
 workspace.profiles = [{...initialProfile}];
 workspace.profile = {...initialProfile};
 workspace.selectedProfileId = initialProfile.id;
 workspace.isSubmitting = false;
});
it('migrates only an uninitialized database and retains legacy storage', async () => {
 expect(await workspace.loadCreatedReturns()).toBe(true);
 expect(save).toHaveBeenCalledWith(empty, { revisions: [], archivedTaxpayerIds: [] });
 expect(original).toBe(JSON.stringify(empty));
 expect(writeBackup).not.toHaveBeenCalled();
 load.mockResolvedValue(empty);
 save.mockClear();
 expect(await workspace.loadCreatedReturns()).toBe(true);
 expect(save).not.toHaveBeenCalled();
});
it('keeps the dirty draft and previous saved records on database failure', async () => {
 await workspace.loadCreatedReturns();
 workspace.createReturn(initialProfile.id, '1601EQ');
 workspace.updateFormValues({'frm1601EQ:txtYear': '2025'});
 saveOne.mockRejectedValue(new Error('Database unavailable'));
 expect(await workspace.saveActiveReturn()).toBe(false);
 expect(workspace.createdReturns).toHaveLength(0);
 expect(workspace.hasUnsavedChanges).toBe(true);
 expect(workspace.statusMessage).toContain('Database unavailable');
});
it('blocks a second snapshot mutation while the first write is pending', async () => {
 await workspace.loadCreatedReturns();
 const id = workspace.createReturn(initialProfile.id, '1601EQ');
 let finish!: () => void;
 saveOne.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
 const pending = workspace.saveActiveReturn();
 expect(workspace.createReturn(initialProfile.id, '1601EQ')).toBeNull();
 workspace.discardReturnChanges();
 expect(workspace.activeReturnId).toBe(id);
 workspace.startNewTaxpayerProfile();
 expect(workspace.selectedProfileId).toBe(initialProfile.id);
 expect(await workspace.deleteReturn(id!)).toBe(false);
 finish();
 expect(await pending).toBe(true);
 expect(workspace.createdReturns).toHaveLength(1);
});
it('deduplicates a pending load and blocks snapshot mutations until it completes', async () => {
 await workspace.loadCreatedReturns();
 workspace.createReturn(initialProfile.id, '1601EQ');
 await workspace.saveActiveReturn();
 let finish!: (value: typeof empty) => void;
 load.mockReturnValue(new Promise(resolve => { finish = resolve; }));
 const first = workspace.loadCreatedReturns();
 const second = workspace.loadCreatedReturns();
 expect(first).toBe(second);
 expect(await workspace.saveActiveReturn()).toBe(false);
 expect(workspace.createReturn(initialProfile.id, '1601EQ')).toBeNull();
 finish(empty);
 expect(await first).toBe(true);
});

it('writes just the new or edited desktop return and its previous revision', async () => {
 const other = { id: 'other', taxpayerId: initialProfile.id, formCode: 'test', status: 'Draft', finalFlag: '0', updatedAt: 1, returnPeriod: '', values: {} };
 load.mockResolvedValue({ ...empty, returns: [other] });
 await workspace.loadCreatedReturns();
 const id = workspace.createReturn(initialProfile.id, '1601EQ');
 expect(await workspace.saveActiveReturn()).toBe(true);
 expect(saveOne).toHaveBeenCalledWith(expect.objectContaining({ id }), null);
 const original = JSON.parse(JSON.stringify(workspace.createdReturns[1]));
 workspace.editFormField('frm1601EQ:txtYear', '2025');
 expect(await workspace.saveActiveReturn()).toBe(true);
 expect(saveOne).toHaveBeenLastCalledWith(expect.objectContaining({ id, returnPeriod: expect.stringContaining('2025') }), original);
 expect(save).not.toHaveBeenCalled();
 expect(workspace.createdReturns[0]).toEqual(other);
});

it('saves a QAP pair in one revision-checked desktop write and retains the prior state on conflict', async () => {
 const other = { id: 'other', taxpayerId: initialProfile.id, formCode: '1601C', status: 'Draft', finalFlag: '0', updatedAt: 7, returnPeriod: '', values: {} };
 load.mockResolvedValue({ ...empty, returns: [other] });
 await workspace.loadCreatedReturns();
 const active = workspace.activeReturnId;
 const drafts = ['1601EQ', '0619E'].map(formCode => {
  const period = formCode === '1601EQ' ? '2026Q1' : '202601';
  const fields = { ['frm' + formCode + (formCode === '1601EQ' ? ':txtTaxBase13' : ':txtTax14')]: '50.00' };
  return { id: formCode, taxpayerId: initialProfile.id, formCode, status: 'Draft' as const, finalFlag: '0', updatedAt: 8,
   returnPeriod: period, values: fields, qapSource: { tin: '99900111100012', period, amended: false, fields } };
 });
 save.mockRejectedValueOnce(new Error('Changed elsewhere'));
 expect(await workspace.saveQapDrafts(drafts)).toBe(false);
 expect(workspace.createdReturns).toEqual([other]);
 expect(await workspace.saveQapDrafts(drafts)).toBe(true);
 expect(save).toHaveBeenLastCalledWith({ ...empty, returns: [other, ...drafts] }, { revisions: [['other', 7, null]], archivedTaxpayerIds: [] });
 expect(saveOne).not.toHaveBeenCalled();
 expect(workspace.activeReturnId).toBe(active);
 expect(workspace.createdReturns).toEqual([other, ...drafts]);
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('#lib/tauri/submission.ts', () => ({
 createSubmissionClient: vi.fn().mockReturnValue(submit),
 formatSubmissionError: String
}));
import { ebirformsWorkspace as workspace, createInitialFormValues, initialProfile } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';

describe('return validation at filing boundaries', () => {
 beforeEach(async () => {
  submit.mockReset();
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
  workspace.activeReturnId = null;
  workspace.formValues = createInitialFormValues(initialProfile);
  workspace.finalFlag = '0';
  await workspace.loadCreatedReturns();
 });
 it('does not mark an incomplete return final', async () => {
  workspace.formValues['frm1601EQ:txtYear'] = '';
  await workspace.markFinalCopy();
  expect(workspace.finalFlag).toBe('0');
 });
 it('does not send an incomplete return to the submission client', async () => {
  workspace.formValues['frm1601EQ:txtYear'] = '';
  await workspace.submitCurrentReturn();
  expect(submit).not.toHaveBeenCalled();
  expect(workspace.statusMessage).toContain('Correct');
 });
 it('rejects taxes withheld Yes with no ATC even when all displayed withholding amounts are zero', async () => {
  workspace.formValues = createInitialFormValues({
   ...initialProfile, address: '123 Example Street', zipCode: '0123', contactNumber: '09171234567'
  });
  Object.assign(workspace.formValues, {
   'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q1', 'frm1601EQ:optTaxesWithheld': 'Y'
  });
  expect(workspace.formValues['frm1601EQ:txtTotalTaxesWithheld']).toBe('0.00');
  await workspace.markFinalCopy();
  expect(workspace.finalFlag).toBe('0');
  expect(workspace.validationErrors).toEqual({
   'frm1601EQ:txtATC13': 'Add at least one ATC for taxes withheld.'
  });
  await workspace.submitCurrentReturn();
  expect(submit).not.toHaveBeenCalled();
  expect(workspace.validationErrors['frm1601EQ:txtATC13']).toBeTruthy();
 });
 it('highlights email characters that the 1601EQ package filename cannot use', async () => {
  workspace.formValues = createInitialFormValues({
   ...initialProfile, address: '123 Example Street', zipCode: '0123',
   contactNumber: '09171234567', email: 'a#b@example.com'
  });
  Object.assign(workspace.formValues, {
   'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q1', 'frm1601EQ:optTaxesWithheld': 'N'
  });

  await workspace.submitCurrentReturn();

  expect(workspace.validationErrors.txtEmail).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
 });

 it('allows saving a draft with an unfinished email', async () => {
  const id = workspace.createReturn(initialProfile.id, '1601EQ');
  workspace.formValues.txtEmail = 'a/b@example.com';

  expect(await workspace.saveActiveReturn('Draft')).toBe(true);

  expect(workspace.createdReturns.find(record => record.id === id)?.values.txtEmail).toBe('a/b@example.com');
  expect(submit).not.toHaveBeenCalled();
 });

 it('preserves unfinished monetary input when saving a draft', async () => {
  const id = workspace.createReturn(initialProfile.id, '1601EQ');
  workspace.formValues['frm1601EQ:txtRemittanceFirstMonth'] = '12.';
  expect(await workspace.saveActiveReturn('Draft')).toBe(true);
  expect(workspace.createdReturns.find(record => record.id === id)?.values['frm1601EQ:txtRemittanceFirstMonth']).toBe('12.');
  expect(submit).not.toHaveBeenCalled();
 });
 it('can validate for Save without clearing ATC draft entries when taxes withheld is No', async () => {
  workspace.formValues = createInitialFormValues({
   ...initialProfile, address: '123 Example Street', zipCode: '0123', contactNumber: '09171234567'
  });
  Object.assign(workspace.formValues, {
   'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q1', 'frm1601EQ:optTaxesWithheld': 'N',
   'frm1601EQ:txtATC13': 'WI120', 'frm1601EQ:txtTaxBase13': '100000'
  });
  const before = { ...workspace.formValues };
  expect(workspace.validateReturn({ applyCalculations: false })).toBe(true);
  expect(workspace.formValues).toEqual(before);
 });
 it('still allows saving incomplete work as a draft', async () => {
  const id = workspace.createReturn(initialProfile.id, '1601EQ');
  workspace.formValues['frm1601EQ:txtYear'] = '';
  expect(await workspace.saveActiveReturn('Draft')).toBe(true);
  expect(workspace.createdReturns.find(record => record.id === id)?.values['frm1601EQ:txtYear']).toBe('');
  expect(submit).not.toHaveBeenCalled();
 });
});

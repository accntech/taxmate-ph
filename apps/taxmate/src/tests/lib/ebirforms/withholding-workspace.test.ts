import { beforeEach, describe, expect, it, vi } from 'vitest';
const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('#lib/tauri/submission.ts', () => ({ createSubmissionClient: () => submit, formatSubmissionError: String }));
import { ebirformsWorkspace as workspace, initialProfile } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
import { settings } from '#lib/settings.svelte.ts';
import { getFormDefinition } from '#lib/forms/index.ts';
import { getManagedTaxpayerValues, getReturnEmail } from '#lib/forms/form-runtime.ts';
import { parseLegacyXml, serializeLegacyXml } from '#lib/legacy/xml.ts';

beforeEach(async () => {
 const data = new Map<string, string>();
 vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
 workspace.profiles = [{ ...initialProfile, address: 'Test street', zipCode: '1000', contactNumber: '1234567' }];
 workspace.profile = workspace.profiles[0];
 workspace.selectedProfileId = initialProfile.id;
 workspace.activeReturnId = null;
 workspace.isSubmitting = false;
 await workspace.loadCreatedReturns();
 submit.mockReset();
 await settings.updatePrefs({ submissionMode: 'legacy_sftp' });
});

describe('withholding return lifecycle', () => {
 it('creates and saves a monthly remittance with its own identity', async () => {
  expect(getFormDefinition('0619E')).toBeDefined();
  const id = workspace.createReturn(initialProfile.id, '0619E');
  expect(id).toBeTruthy();
  workspace.updateFormValues({ 'frm0619E:txtYear': '2026', 'frm0619E:txtMonth': '01', 'frm0619E:optAmend': 'Y', 'frm0619E:txtTax14': '10000', 'frm0619E:txtTax15': '2000', 'frm0619E:txtTax17A': '300' });
  expect(await workspace.saveActiveReturn()).toBe(true);
  const saved = workspace.createdReturns.find(record => record.id === id)!;
  expect(saved.formCode).toBe('0619E');
  expect(saved.returnPeriod).toBe('202601');
  expect(saved.values['frm0619E:txtTax18']).toBe('8300.00');
  expect(saved.values['frm1601EQ:txtYear']).toBeUndefined();
  expect(workspace.returnFilename).toContain('0619E');
  workspace.createReturn(initialProfile.id, '1601EQ');
  expect(workspace.openReturn(id!)).toBe(true);
  expect(workspace.selectedForm?.code).toBe('0619E');
  expect(workspace.formValues['frm0619E:txtTax18']).toBe('8300.00');
 });
 it('allows an unfinished draft without finalizing invalid values', async () => {
  const id = workspace.createReturn(initialProfile.id, '0619F')!;
  expect(id).toBeTruthy();
  workspace.updateFormValues({
   'frm0619F:txtYear': '', 'frm0619F:optWithheld': 'Y', 'frm0619F:txtTaxTypeCode': 'WF', 'frm0619F:txtTax14': '12.'
  });
  expect(await workspace.saveActiveReturn()).toBe(true);
  expect(await workspace.loadCreatedReturns()).toBe(true);
  expect(workspace.openReturn(id)).toBe(true);
  expect(workspace.formValues['frm0619F:txtTax14']).toBe('12.');
  expect(workspace.validateReturn()).toBe(false);
  await workspace.submitCurrentReturn();
  expect(submit).not.toHaveBeenCalled();
 });
 it('submits 1601EQ using the sending preference and persists actual success', async () => {
  const id = workspace.createReturn(initialProfile.id, '1601EQ');
  workspace.updateFormValues({ 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q1', 'frm1601EQ:optTaxesWithheld': 'N' });
  await workspace.saveActiveReturn();
  const revision = workspace.historyRevision;
  submit.mockResolvedValue({status:'submitted',finalFlag:'1',savePath:'return.xml',sendPath:'',message:'Uploaded'});
  await workspace.submitCurrentReturn();
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ mode: 'legacy_sftp', fetchDispatcher: true, formCode:'1601EQ' }));
  expect(workspace.createdReturns.find(record => record.id === id)?.status).toBe('Submitted');
  expect(workspace.historyRevision).toBe(revision + 1);
 });
 it('honors local preparation selected in Settings without marking submitted', async () => {
  const id = workspace.createReturn(initialProfile.id, '1601EQ');
  workspace.updateFormValues({ 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q1', 'frm1601EQ:optTaxesWithheld': 'N' });
  await workspace.saveActiveReturn();
  await settings.updatePrefs({ submissionMode: 'dry_run' });
  expect(await workspace.submitCurrentReturn()).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  expect(workspace.createdReturns.find(record => record.id === id)?.status).toBe('Draft');
  expect(workspace.createdReturns.find(record => record.id === id)?.preparedXml).toHaveLength(1);
 });
 it('validates returns before falling back to local preparation', async () => {
  workspace.createReturn(initialProfile.id, '0619E');
  workspace.updateFormValues({ 'frm0619E:txtMonth': '' });
  await workspace.submitCurrentReturn();
  expect(submit).not.toHaveBeenCalled();
  expect(workspace.validationErrors['frm0619E:txtMonth']).toBeTruthy();
 });
});
it('refreshes profile-owned business and classification when reopening a saved return', async () => {
 const id = workspace.createReturn(initialProfile.id, '0605')!;
 await workspace.saveActiveReturn();
 workspace.profiles = workspace.profiles.map(profile => ({ ...profile, lineOfBusiness:'Professional services', taxpayerClassification:'I' as const }));
 expect(workspace.openReturn(id)).toBe(true);
 expect(workspace.formValues['frm0605:txtLineBus']).toBe('Professional services');
 expect(workspace.formValues['frm0605:txtClassification']).toBe('I');
});
it('refreshes corrected profile address and contact details when reopening a draft', async () => {
 const profile = { ...workspace.profiles[0], address: '', contactNumber: '' };
 workspace.profiles = [profile];
 workspace.profile = profile;
 const id = workspace.createReturn(profile.id, '0619E')!;
 await workspace.saveActiveReturn();
 workspace.profiles = [{ ...profile, address: 'Corrected registered address', contactNumber: '09171234567' }];
 expect(workspace.openReturn(id)).toBe(true);
 expect(workspace.formValues['frm0619E:txtAddress']).toBe('Corrected registered address');
 expect(workspace.formValues['frm0619E:txtTelNum']).toBe('09171234567');
});
it('can finalize a reopened 1601EQ draft after correcting its taxpayer email', async () => {
 const profile = { ...workspace.profiles[0], email: '' };
 workspace.profiles = [profile];
 const id = workspace.createReturn(profile.id, '1601EQ')!;
 workspace.updateFormValues({ 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q1', 'frm1601EQ:optTaxesWithheld': 'N' });
 await workspace.saveActiveReturn();
 await workspace.markFinalCopy();
 expect(workspace.validationErrors.txtEmail).toBeTruthy();

 workspace.profiles = [{ ...profile, email: 'corrected@example.com' }];
 expect(workspace.openReturn(id)).toBe(true);
 await workspace.markFinalCopy();

 expect(workspace.createdReturns.find(record => record.id === id)).toMatchObject({
  status: 'Final', values: { txtEmail: 'corrected@example.com' }
 });
});

it('highlights a missing email on a legacy return before preparing a package', async () => {
 const profile = { ...workspace.profiles[0], email: '', lineOfBusiness: 'Professional services' };
 workspace.profiles = [profile];
 workspace.createReturn(profile.id, '1601E');
 await settings.updatePrefs({ submissionMode: 'dry_run' });

 await workspace.submitCurrentReturn();

 expect(workspace.validationErrors['frm1601E:txtEmail']).toBeTruthy();
 expect(submit).not.toHaveBeenCalled();
});

it('keeps final and simulated taxpayer snapshots unchanged when deriving profile refresh values', () => {
 const changedProfile = { ...workspace.profiles[0], lineOfBusiness: 'New business', taxpayerClassification: 'I' as const };
 expect(getManagedTaxpayerValues('0605', changedProfile, 'Final')).toEqual({});
 expect(getManagedTaxpayerValues('0605', changedProfile, 'Simulated')).toEqual({});
 expect(getManagedTaxpayerValues('1601EQ', changedProfile, 'Final')).toEqual({});
});
it('uses the saved form email consistently instead of a subsequently changed profile email', () => {
 const changedProfile = { ...workspace.profiles[0], email: 'new@example.com' };
 expect(getReturnEmail('0619E', { 'frm0619E:txtEmail': 'saved@example.com' }, changedProfile)).toBe('saved@example.com');
 expect(getReturnEmail('0619E', { 'frm0619E:txtEmail': '' }, changedProfile)).toBe('');
 expect(getReturnEmail('1601EQ', { txtEmail: 'eq@example.com' }, changedProfile)).toBe('eq@example.com');
 expect(getReturnEmail('1601EQ', { txtEmail: '' }, changedProfile)).toBe('');
 expect(getReturnEmail('unsupported-legacy', {}, changedProfile)).toBe('new@example.com');
});

it('keeps escaped saved XML and sends a separate installer-compatible 1601EQ RDO payload', async () => {
 workspace.createReturn(initialProfile.id, '1601EQ');
 workspace.updateFormValues({ 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optTaxesWithheld': 'N',
  'frm1601EQ:optQuarter': 'Q2', 'frm1601EQ:txtTaxpayerName': 'SANTOS & CO' });
 submit.mockResolvedValue({ status: 'submitted', finalFlag: '1', message: 'Uploaded' });
 await workspace.submitCurrentReturn();
 expect(submit).toHaveBeenCalledOnce();
 const request = submit.mock.calls[0][0];
 expect(request.xml).toContain('SANTOS &amp; CO');
 expect(request.rdoXml).toContain('<div>frm1601EQ:txtTaxpayerName=SANTOS & COfrm1601EQ:txtTaxpayerName=</div>');
 expect(request.rdoXml).toContain('<div>frm1601EQ:optWithheld:N=truefrm1601EQ:optWithheld:N=</div>');
 expect(request.rdoXml).toContain('<div>frm1601EQ:optQuarter:2=truefrm1601EQ:optQuarter:2=</div>');
 expect(request.rdoXml).not.toContain('frm1601EQ:optTaxesWithheld=');
});

it('uses five branch digits in both live 1601EQ submission copies', async () => {
 const branch = 'frm1601EQ:txtBranchCode';
 const id = workspace.createReturn(initialProfile.id, '1601EQ');
 await workspace.saveActiveReturn();
 workspace.updateFormValues({ [branch]: '0123', 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optQuarter': 'Q2', 'frm1601EQ:optTaxesWithheld': 'N' });
 submit.mockResolvedValue({ status: 'submitted', finalFlag: '1', message: 'Uploaded' });

 await workspace.submitCurrentReturn();

 expect(submit).toHaveBeenCalledOnce();
 const [request] = submit.mock.calls[0];
 expect(parseLegacyXml(request.xml)[branch]).toBe('00123');
 expect(parseLegacyXml(request.rdoXml)[branch]).toBe('00123');
 expect(request.returnFilename).toContain('12345678800123-');
 expect(request.tin).toBe('123456788');
 expect(workspace.createdReturns.find(record => record.id === id)?.values[branch]).toBe('00123');
 expect(workspace.currentReturnStatus).toBe('Submitted');
 expect(workspace.formValues[branch]).toBe('00123');
});

it('uses five branch digits in local packages for other forms', async () => {
 const branch = 'frm0619E:txtBranchCode';
 const id = workspace.createReturn(initialProfile.id, '0619E')!;
 workspace.updateFormValues({
  [branch]: '007', 'frm0619E:txtYear': '2025', 'frm0619E:txtMonth': '01',
  'frm0619E:txtTaxTypeCode': 'WE', 'frm0619E:optWithheld': 'N'
 });
 expect(await workspace.saveActiveReturn('Draft')).toBe(true);
 await settings.updatePrefs({ submissionMode: 'dry_run' });

 await workspace.submitCurrentReturn();

 expect(workspace.validationErrors).toEqual({});
 expect(submit).not.toHaveBeenCalled();
 const revision = workspace.createdReturns.find(record => record.id === id)?.preparedXml?.[0];
 expect(revision?.values[branch]).toBe('00007');
});

it('keeps saved and prepared XML in the editable app format', async () => {
 const id = workspace.createReturn(initialProfile.id, '1601EQ')!;
 workspace.updateFormValues({ 'frm1601EQ:txtYear': '2025', 'frm1601EQ:optTaxesWithheld': 'N',
  'frm1601EQ:optQuarter': 'Q2', 'frm1601EQ:txtTaxpayerName': 'SANTOS & CO' });
 expect(await workspace.saveActiveReturn('Draft')).toBe(true);
 expect(serializeLegacyXml(workspace.workingReturnXml(id)!.values)).toContain('SANTOS &amp; CO');
 await settings.updatePrefs({ submissionMode: 'dry_run' });
 expect(await workspace.submitCurrentReturn()).toBe(true);
 const revision = workspace.createdReturns.find(record => record.id === id)?.preparedXml?.[0];
 expect(serializeLegacyXml(revision!.values)).toContain('SANTOS &amp; CO');
 expect(submit).not.toHaveBeenCalled();
});

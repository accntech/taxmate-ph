import { expect, it } from 'vitest';
import { getFormDefinition, listForms } from '$lib/forms';
import { calculateReturn, createInitialFormValues, getManagedTaxpayerValues, getReturnAmount, getReturnExportValues, validateReturnValues } from '$lib/forms/form-runtime';

it.each(listForms().map(form => form.code))('validates the primary taxpayer TIN on saved %s returns', (code) => {
 const profile = {
  id: '12345678800000', tin1: '123', tin2: '456', tin3: '788', branchCode: '00000',
  rdoCode: '040', taxpayerName: 'Example taxpayer', address: 'Example St.', address2: '',
  zipCode: '1000', contactNumber: '09171234567', category: 'P', email: 'example@example.com'
 };
 const values = createInitialFormValues(profile, code);
 const fields = getFormDefinition(code)!.fields;
 const tinIds = [1, 2, 3].map(part => fields.find(field => field.profileKey === 'tin' + part ||
  new RegExp(':txtTIN' + part + '$', 'i').test(field.id))!.id);
 expect(tinIds.map(id => values[id])).toEqual(['123', '456', '788']);
 expect(validateReturnValues(code, values)[tinIds[0]]).toBeUndefined();
 for (const invalidTin of [['123', '456', '789'], ['222', '222', '222'], ['999', '999', '999'], ['000', '000', '000']]) {
  const restored = { ...values, ...Object.fromEntries(tinIds.map((id, index) => [id, invalidTin[index]])) };
  expect(validateReturnValues(code, restored)[tinIds[0]]).toBeTruthy();
 }
});
it('does not misrepresent annual remittances as an amount due', () => {
 expect(getReturnAmount('1604C', { 'frm1604c:txtSched1Total': '10000.00' })).toBeUndefined();
 expect(getReturnAmount('0619E', { 'frm0619E:txtTax18': '8300.00' })).toBe('8300.00');
});

it('exports a zero prior credit on an original return while preserving the saved draft value', () => {
 const credit = 'frm0619E:txtTax15';
 const amended = 'frm0619E:optAmend';
 const values = { [amended]: 'N', 'frm0619E:txtTax14': '1000', [credit]: '250' };
 expect(calculateReturn('0619E', values)[credit]).toBe('250');
 expect(getReturnExportValues('0619E', values)[credit]).toBe('0.00');
 expect(getReturnExportValues('0619E', { ...values, [amended]: 'Y' })[credit]).toBe('250');
});

it('omits an inactive 1602Q decedent withdrawal from export without losing the draft entry', () => {
 const year = 'frm1602Q:txtYear';
 const withdrawal = 'frm1602Q:txtSched1Amount15';
 const values = { [year]: '2019', [withdrawal]: '1000' };

 expect(calculateReturn('1602Qv2018', values)[withdrawal]).toBe('1000');
 expect(getReturnExportValues('1602Qv2018', values)[withdrawal]).toBe('');
 expect(getReturnExportValues('1602Qv2018', { ...values, [year]: '2018' })[withdrawal]).toBe('1000');
});

it('normalizes saved email values across every return without altering other text', async () => {
 const { listForms } = await import('$lib/forms');
 const { calculateReturn, getReturnEmail, getReturnEmailFieldId } = await import('$lib/forms/form-runtime');
 const { initialProfile } = await import('$lib/ebirforms/ebirforms-workspace.svelte');
 for (const form of listForms().filter(form => form.status === 'ready')) {
  const emailId = getReturnEmailFieldId(form.code);
  const values = { [emailId]: 'Mixed.Case@Example.COM', reference: 'Keep My Case' };
  expect(calculateReturn(form.code, values)[emailId], form.code).toBe('mixed.case@example.com');
  expect(calculateReturn(form.code, values).reference).toBe('Keep My Case');
  expect(getReturnEmail(form.code, values, initialProfile), form.code).toBe('mixed.case@example.com');
 }
});

it('normalizes profile emails when saving and creating or refreshing returns', async () => {
 const { initialProfile, createInitialFormValues } = await import('$lib/ebirforms/ebirforms-workspace.svelte');
 const { upsertTaxpayerProfile } = await import('$lib/profiles/profile');
 const profile = { ...initialProfile, email: 'Mixed.Case@Example.COM' };
 expect(upsertTaxpayerProfile([], profile)[0].email).toBe('mixed.case@example.com');
 expect(createInitialFormValues(profile).txtEmail).toBe('mixed.case@example.com');
 expect(createInitialFormValues(profile, '0619E')['frm0619E:txtEmail']).toBe('mixed.case@example.com');
 expect(getManagedTaxpayerValues('0619E', profile)['frm0619E:txtEmail']).toBe('mixed.case@example.com');
});

it('maps taxpayer profile fields to the 1601EQ taxpayer section', () => {
 expect(
  getManagedTaxpayerValues('1601EQ', {
   id: '12345678900000',
   tin1: '123',
   tin2: '456',
   tin3: '789',
   branchCode: '0000',
   rdoCode: '040',
   taxpayerName: 'Sample Taxpayer',
   address: '123 Sample Street',
   address2: 'Barangay Example, Makati City',
   zipCode: '1200',
   contactNumber: '09171234567',
   category: 'P',
   email: 'taxpayer@example.com'
  })
 ).toEqual({
  'frm1601EQ:txtTIN1': '123',
  'frm1601EQ:txtTIN2': '456',
  'frm1601EQ:txtTIN3': '789',
  'frm1601EQ:txtBranchCode': '0000',
  'frm1601EQ:txtRDOCode': '040',
  'frm1601EQ:txtTaxpayerName': 'Sample Taxpayer',
  'frm1601EQ:txtAddress': '123 Sample Street',
  'frm1601EQ:txtAddress2': 'Barangay Example, Makati City',
  'frm1601EQ:txtZipCode': '1200',
  'frm1601EQ:txtTelNum': '09171234567',
  'frm1601EQ:optCategory': 'P',
  txtEmail: 'taxpayer@example.com'
 });
});

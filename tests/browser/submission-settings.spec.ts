import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('Form 1704 uses the existing BIR submission action and native request', async ({ page }) => {
 await seedWorkspace(page, 'light', 'loaded', { lineOfBusiness: 'Consulting' }, [{
  id: 'historical-iaet', taxpayerId, formCode: '1704', returnPeriod: '2020-12',
  status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values: {
   'frm1704:periodKind': 'C', 'frm1704:yearEnded': '2020', 'frm1704:endMonth': '12',
   'frm1704:amended': 'N', 'frm1704:incorporation': '2004-01-02', 'frm1704:registeredWithBir': '2004-02-03',
   'frm1704:taxableIncome': '12345.67', 'frm1704:ctcNumber': '01234567', 'frm1704:ctcPlace': 'Makati',
   'frm1704:ctcDate': '2020-02-03', 'frm1704:ctcTax': '100'
  }
 }]);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  native.invoke = (command: string, args: unknown) => {
   if (command === 'submit_return') Reflect.set(window, 'testSubmissionArgs', args);
   return invoke(command, args);
  };
 });
 await page.getByRole('button', { name: /More actions for BIR Form 1704/ }).click();
 await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click({ timeout: 5_000 });
 await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testSubmissionArgs'))).toMatchObject({
  request: {
   formCode: '1704', mode: 'legacy_sftp', fetchDispatcher: true,
   rdoFilename: '00123456300008-1704-122020.xml',
   rdoXml: expect.stringContaining('<div>frm1704:txtTin1=001frm1704:txtTin1=</div>')
  }
 });
});

test('Form 1706 sends the property RDO and title from an existing return', async ({ page }) => {
 await seedWorkspace(page, 'light', 'loaded', {}, [{
  id: 'property-transfer', taxpayerId, formCode: '1706', returnPeriod: '2025-07-01',
  status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values: {
   'frm1706:transactionDate': '2025-07-01', 'frm1706:amended': 'N', 'frm1706:atc': 'IC420',
   'frm1706:transactionKind': 'cash', 'frm1706:landTitle': 'T-1234', 'frm1706:sellingPrice': '800000',
   'frm1706:classification': 'residential', 'frm1706:multipleProperties': 'N', 'frm1706:relief': 'N',
   'frm1706:buyerRdo': '044', 'frm1706:propertyRdo': '045', 'frm1706:buyerTin': '123-456-789-009',
   'frm1706:buyerName': 'Example Buyer', 'frm1706:buyerAddress': 'Example Buyer Address',
   'frm1706:propertyLocation': 'Example Property'
  }
 }]);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  native.invoke = (command: string, args: unknown) => {
   if (command === 'submit_return') Reflect.set(window, 'testSubmissionArgs', args);
   return invoke(command, args);
  };
 });
 await page.getByRole('button', { name: /More actions for BIR Form 1706/ }).click();
 await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
 await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testSubmissionArgs'))).toMatchObject({
  request: {
   formCode: '1706', mode: 'legacy_sftp', fetchDispatcher: true,
   rdoFilename: '00123456300008-1706-07012025_T1234.xml',
   rdoXml: expect.stringContaining('<div>frm1706:txtRDOCode14A=045frm1706:txtRDOCode14A=</div>')
  }
 });
});

test('Form 2000 sends compatible constructive-affixture amounts and blocks a rate mismatch before invoking native', async ({ page }) => {
 const values = {
  'frm2000:txtMonth': '09', 'frm2000:txtYear': '2023', 'frm2000:AmendedRtn': 'N',
  'frm2000:optParty': '2', 'frm2000:txtOtherName': 'Example Counterparty', 'frm2000:txtOtherTIN': '111-222-333-00000',
  'frm2000:optMode': 'Mode2', dstStampRows: '1'
 };
 const record = { taxpayerId, formCode: '2000v2018', status: 'Draft' as const, updatedAt: 1794441600000, finalFlag: '0' };
 await seedWorkspace(page, 'light', 'loaded', { lineOfBusiness: 'Consulting' }, [
  { ...record, id: 'compatible-stamp', returnPeriod: '2023-09', values: { ...values, drpATCCode0: 'DS106', 'frm2000:sched1:txtTaxBase0': '5000000' } },
  { ...record, id: 'incompatible-stamp', returnPeriod: '2023-10', values: {
   ...values, 'frm2000:txtMonth': '10', drpATCCode0: 'DS101', 'frm2000:sched1:txtTaxBase0': '201'
  } }
 ]);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  const requests: unknown[] = [];
  Reflect.set(window, 'testSubmissionRequests', requests);
  native.invoke = (command: string, args: unknown) => {
   if (command === 'submit_return') requests.push(args);
   return invoke(command, args);
  };
 });
 const rowAction = (period: string) => page.getByRole('button', { name: `More actions for BIR Form 2000v2018, ${period}` });
 const send = page.getByRole('menuitem', { name: 'Submit to BIR', exact: true });
 await rowAction('2023-10').click();
 await send.click();
 await expect(page.getByRole('alert').filter({ hasText: 'DS101' })).toBeVisible();
 expect(await page.evaluate(() => Reflect.get(window, 'testSubmissionRequests'))).toHaveLength(0);

 await rowAction('2023-09').click();
 await send.click();
 await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testSubmissionRequests'))).toMatchObject([{
  request: {
   formCode: '2000v2018', mode: 'legacy_sftp', rdoFilename: '00123456300008-2000v2018-092023.xml',
   rdoXml: expect.stringContaining('<div>frm2000:txtLineBus=Consultingfrm2000:txtLineBus=</div>')
  }
 }]);
});

test('Form 2200-P sends production and removal addresses only for the routed revision', async ({ page }) => {
 const record = { taxpayerId, status: 'Draft' as const, updatedAt: 1794441600000, finalFlag: '0' };
 await seedWorkspace(page, 'light', 'loaded', { lineOfBusiness: 'Petroleum manufacturing' }, [
  { ...record, id: 'legacy-petroleum', formCode: '2200P', returnPeriod: '2017-03-10', values: {
   'frm2200P:returnDate': '2017-03-10', 'frm2200P:paymentManner': 'actual', 'frm2200P:taxPayment': '435',
   'frm2200P:productionRegion': 'National Capital Region (NCR)', 'frm2200P:productionProvince': 'No province',
   'frm2200P:productionCity': 'Quezon City', 'frm2200P:productionAddress': 'EXAMPLE PLANT',
   'frm2200P:removalRegion': 'National Capital Region (NCR)', 'frm2200P:removalProvince': 'No province',
   'frm2200P:removalCity': 'City of Pasig', 'frm2200P:removalAddress': 'EXAMPLE WAREHOUSE',
   'frm2200P:schedule1:count': '1', 'frm2200P:schedule1:1:atc': 'XP060', 'frm2200P:schedule1:1:local': '100'
  } },
  { ...record, id: 'revised-petroleum', formCode: '2200Pv2020', returnPeriod: '2024-03-10', values: {
   'frm2200Pv2020:returnDate': '2024-03-10'
  } }
 ]);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  native.invoke = (command: string, args: unknown) => {
   if (command === 'submit_return') Reflect.set(window, 'testSubmissionArgs', args);
   return invoke(command, args);
  };
 });
 const send = page.getByRole('menuitem', { name: 'Submit to BIR', exact: true });
 await page.getByRole('button', { name: /More actions for BIR Form 2200Pv2020,/ }).click();
 await expect(send).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.getByRole('button', { name: /More actions for BIR Form 2200P,/ }).click();
 await send.click();
 const request = () => page.evaluate(() => Reflect.get(window, 'testSubmissionArgs')?.request);
 await expect.poll(request).toMatchObject({
  formCode: '2200P', mode: 'legacy_sftp', fetchDispatcher: true,
  rdoFilename: expect.stringMatching(/^00123456300008-2200P-03102017\d{6}\.xml$/),
  rdoXml: expect.stringContaining('<div>frm2200P:txtPlaceofProd=EXAMPLE PLANTfrm2200P:txtPlaceofProd=</div>')
 });
 expect((await request()).rdoXml).toContain('<div>frm2200P:txtPlaceofRem=EXAMPLE WAREHOUSEfrm2200P:txtPlaceofRem=</div>');
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']] as const) {
 test(`sending preferences persist and control the form action at ${width}px`, async ({ page, browserName }, testInfo) => {
  await page.setViewportSize({ width, height: 960 });
  await seedWorkspace(page, theme);
  await page.goto('/settings');
  const sending = page.getByRole('radiogroup', { name: 'Submission method' });
  const send = sending.getByRole('radio', { name: 'Send to BIR', exact: true });
  const prepare = sending.getByRole('radio', { name: 'Prepare locally', exact: true });
  await expect(send).toBeChecked({ timeout: 15_000 });
  await expect(sending).toHaveAccessibleDescription('Saved automatically. Applies the next time you send or prepare a return.');
  await expect(prepare).toHaveAccessibleDescription('Save a package on this device without uploading it.');
  await send.focus();
  await page.keyboard.press('ArrowRight');
  await expect(prepare).toBeChecked();
  await expect(prepare).toBeFocused();
  await expect(send).not.toBeChecked();
  await page.reload();
  await expect(prepare).toBeChecked();
  const primary = page.getByRole('textbox', { name: 'Primary dispatcher address' });
  const backup = page.getByRole('textbox', { name: 'Backup dispatcher address' });
  const clientVersion = page.getByRole('textbox', { name: 'eBIRForms client version' });
  await expect(primary).toHaveValue('http://birgovph.com/');
  await expect(backup).toHaveValue('http://ws1.birgovph.com/');
  await expect(clientVersion).toHaveValue('7.9.6.0');
  const config = {
   primaryAddress: 'https://primary.example.test/bir/',
   backupAddress: 'https://backup.example.test/bir/',
   clientVersion: '7.9.7.0'
  };
  await primary.fill('https://primary.example.test/?extra=value');
  await page.getByRole('button', { name: 'Save dispatcher settings' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter HTTP or HTTPS dispatcher addresses' })).toBeVisible();
  await primary.fill(config.primaryAddress);
  await backup.fill(config.backupAddress);
  await clientVersion.fill(config.clientVersion);
  await page.getByRole('button', { name: 'Save dispatcher settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Dispatcher settings saved.' })).toBeVisible();
  await page.reload();
  await expect(primary).toHaveValue(config.primaryAddress);
  await expect(backup).toHaveValue(config.backupAddress);
  await expect(clientVersion).toHaveValue(config.clientVersion);
  await expect(prepare).toBeChecked();
  await page.screenshot({ path: testInfo.outputPath('sending-settings.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  const primaryBounds = (await primary.boundingBox())!;
  const backupBounds = (await backup.boundingBox())!;
  const versionBounds = (await clientVersion.boundingBox())!;
  const versionFrame = (await clientVersion.locator('..').boundingBox())!;
  const formBounds = (await page.getByRole('form', { name: 'Dispatcher settings' }).boundingBox())!;
  expect(versionFrame.x + versionFrame.width).toBeLessThanOrEqual(formBounds.x + formBounds.width + 1);
  if (width === 1440) {
   expect(backupBounds.y).toBeCloseTo(primaryBounds.y, 0);
   expect(backupBounds.x).toBeGreaterThan(primaryBounds.x);
   expect(versionBounds.y).toBeCloseTo(primaryBounds.y, 0);
   expect(versionBounds.width).toBeLessThan(primaryBounds.width);
  } else {
   expect(backupBounds.x).toBeCloseTo(primaryBounds.x, 0);
   expect(backupBounds.y).toBeGreaterThan(primaryBounds.y);
  }
  await primary.focus();
  await page.keyboard.press('Tab');
  await expect(backup).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(clientVersion).toBeFocused();
  // On macOS, WebKit uses Option-Tab to include buttons in keyboard traversal.
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
  await expect(page.getByRole('button', { name: 'Save dispatcher settings' })).toBeFocused();
  await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
  await page.getByRole('button', { name: /^More actions for BIR Form/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Prepare locally', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Mock submit', exact: true })).toHaveCount(0);

  await page.goto('/settings');
  await send.check();
  await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
  await page.evaluate(() => {
   const native = Reflect.get(window, '__TAURI_INTERNALS__');
   const invoke = native.invoke;
   native.invoke = (command: string, args: unknown) => {
    if (command === 'submit_return') Reflect.set(window, 'testSubmissionArgs', args);
    return invoke(command, args);
   };
  });
  await page.getByRole('button', { name: /^More actions for BIR Form/ }).click();
  await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testSubmissionArgs'))).toMatchObject({
   request: { dispatcherConfig: config, fetchDispatcher: true, mode: 'legacy_sftp' }
  });
  await expect(page.getByRole('status').filter({ hasText: 'Package prepared locally.' })).toBeVisible();

  await page.goto('/settings');
  await clientVersion.fill('8.0');
  await page.getByRole('button', { name: 'Reset preferences', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(primary).toHaveValue('http://birgovph.com/');
  await expect(backup).toHaveValue('http://ws1.birgovph.com/');
  await expect(clientVersion).toHaveValue('7.9.6.0');
 });
}

test('saving a blank backup keeps it disabled after reload and displays the primary error', async ({ page }) => {
 await seedWorkspace(page);
 await page.goto('/settings');
 const backup = page.getByRole('textbox', { name: 'Backup dispatcher address' });
 await expect(backup).toHaveValue('http://ws1.birgovph.com/', { timeout: 15_000 });
 await backup.fill('');
 await page.getByRole('button', { name: 'Save dispatcher settings' }).click();
 await expect(page.getByRole('status').filter({ hasText: 'Dispatcher settings saved.' })).toBeVisible();
 await page.reload();
 await expect(backup).toHaveValue('');

 await page.getByRole('link').and(page.locator('[href="/ebirforms/taxpayers"]')).click();
 await page.getByRole('link', { name: 'Example Services Corporation', exact: true }).click();
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  native.invoke = (command: string, args: { request?: { dispatcherConfig?: { backupAddress: string } } }) => {
   if (command === 'submit_return') {
    Reflect.set(window, 'testBackupAddress', args.request?.dispatcherConfig?.backupAddress);
    return Promise.reject({ message: 'Primary dispatcher connection failed' });
   }
   return invoke(command, args);
  };
 });
 await page.getByRole('button', { name: /^More actions for BIR Form/ }).click();
 await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
 await expect(page.getByRole('alert')).toContainText('Primary dispatcher connection failed');
 expect(await page.evaluate(() => Reflect.get(window, 'testBackupAddress'))).toBe('');
});

test('tests the displayed dispatcher addresses without saving edits', async ({ page }, testInfo) => {
 await page.setViewportSize({ width: 390, height: 960 });
 await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
 await page.goto('/settings');
 await expect(page.getByRole('heading', { name: 'eBIRForms submission', exact: true })).toBeVisible({ timeout: 15_000 });
 await expect(page.getByText('BIR submission is available for Form 1601-EQ first.')).toHaveCount(0);
 const testConnection = page.getByRole('button', { name: 'Test dispatcher connection' });
 await expect(testConnection).toBeVisible({ timeout: 15_000 });
 await expect(testConnection).toHaveAccessibleDescription('Checks HTTP reachability for the addresses shown without saving changes.');
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  native.invoke = (command: string, args: { backupAddress: string }) => {
   if (command === 'test_dispatcher_connection') {
    Reflect.set(window, 'testDispatcherArgs', args);
    return Promise.resolve({
     primary: { kind: 'http', status: 200 },
     backup: args.backupAddress ? { kind: 'http', status: 404 } : null
    });
   }
   if (command === 'submit_return') throw new Error('Connection test must not invoke submission');
   return invoke(command, args);
  };
 });
 const primary = page.getByRole('textbox', { name: 'Primary dispatcher address' });
 const backup = page.getByRole('textbox', { name: 'Backup dispatcher address' });
 await primary.fill('https://primary.example.test/bir/');
 await backup.fill('https://backup.example.test/bir/');
 await testConnection.click();
 await expect(page.getByRole('status').filter({ hasText: 'Primary dispatcher returned HTTP 200.' })).toBeVisible();
 await expect(page.getByRole('status').filter({ hasText: 'Backup dispatcher returned HTTP 404.' })).toBeVisible();
 expect(await page.evaluate(() => Reflect.get(window, 'testDispatcherArgs'))).toEqual({
  primaryAddress: 'https://primary.example.test/bir/',
  backupAddress: 'https://backup.example.test/bir/'
 });
 const dispatcherForm = page.getByRole('form', { name: 'Dispatcher settings' });
 await dispatcherForm.evaluate(element => element.scrollIntoView({ block: 'center' }));
 await dispatcherForm.screenshot({ path: testInfo.outputPath('dispatcher-connection-narrow.png') });
 expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
 await page.setViewportSize({ width: 1440, height: 960 });
 await dispatcherForm.evaluate(element => element.scrollIntoView({ block: 'center' }));
 await dispatcherForm.screenshot({ path: testInfo.outputPath('dispatcher-connection-desktop.png') });

 await backup.fill('');
 await testConnection.click();
 await expect(page.getByRole('status').filter({ hasText: 'Primary dispatcher returned HTTP 200.' })).toBeVisible();
 await expect(page.getByText('Backup dispatcher returned HTTP 404.')).toHaveCount(0);
 expect(await page.evaluate(() => Reflect.get(window, 'testDispatcherArgs'))).toEqual({
  primaryAddress: 'https://primary.example.test/bir/',
  backupAddress: ''
 });
 await page.reload();
 await expect(primary).toHaveValue('http://birgovph.com/');
 await expect(backup).toHaveValue('http://ws1.birgovph.com/');
});

test('accesses saved submission passwords only on explicit actions', async ({ page }, testInfo) => {
 await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
 await page.addInitScript(() => {
  const wrap = (native: { invoke: (command: string, args: unknown) => Promise<unknown> } | undefined) => {
   if (!native) return native;
   const invoke = native.invoke;
   const status = () => ({
    dispatcherSecretPasswordSaved: sessionStorage.getItem('test-dispatcher-password-saved') === 'true',
    returnCopyPasswordSaved: true
   });
   native.invoke = (command, args) => {
    if (command === 'get_submission_password_status') {
     const reads = Number(sessionStorage.getItem('test-password-status-reads'));
     sessionStorage.setItem('test-password-status-reads', String(reads + 1));
     return Promise.resolve(status());
    }
    if (command === 'save_submission_passwords') {
     const payload = args as { passwords: Record<string, string> };
     if (Object.keys(payload.passwords).length !== 1 || payload.passwords.dispatcherSecretPassword !== 'test-dispatcher-secret') {
      return Promise.reject(new Error('Unexpected credential update payload.'));
     }
     sessionStorage.setItem('test-dispatcher-password-saved', 'true');
     return Promise.resolve(status());
    }
    return invoke(command, args);
   };
   return native;
  };
  let native = wrap(Reflect.get(window, '__TAURI_INTERNALS__'));
  Object.defineProperty(window, '__TAURI_INTERNALS__', {
   configurable: true,
   get: () => native,
   set: value => { native = wrap(value); }
  });
 });

 await page.setViewportSize({ width: 390, height: 960 });
 await page.goto('/settings');
 const form = page.getByRole('form', { name: 'Submission passwords' });
 const dispatcher = form.getByLabel('Dispatcher secret password');
 const returnCopy = form.getByLabel('Return copy password');
 const save = form.getByRole('button', { name: 'Save submission passwords' });
 await expect(dispatcher).toHaveAttribute('type', 'password');
 await expect(returnCopy).toHaveAttribute('type', 'password');
 await expect(returnCopy).toHaveValue('');
 const statusReads = () => page.evaluate(() => Number(sessionStorage.getItem('test-password-status-reads')));
 expect(await statusReads()).toBe(0);
 await expect(returnCopy).not.toHaveAccessibleDescription(/saved on this device/i);
 await expect(save).toBeDisabled();

 await dispatcher.fill('test-dispatcher-secret');
 await save.click();
 await expect(form.getByRole('status')).toHaveText('Submission passwords saved.');
 await expect(dispatcher).toHaveValue('');
 expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-dispatcher-secret');
 expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

 await page.reload();
 await expect(dispatcher).toHaveValue('');
 await expect(returnCopy).toHaveValue('');
 expect(await statusReads()).toBe(0);
 await form.getByRole('button', { name: 'Check saved passwords' }).click();
 await expect(dispatcher).toHaveAccessibleDescription('Saved on this device.');
 await expect(returnCopy).toHaveAccessibleDescription('Saved on this device.');
 expect(await statusReads()).toBe(1);
 await form.screenshot({ path: testInfo.outputPath('submission-passwords-narrow.png') });
 await page.setViewportSize({ width: 1440, height: 960 });
 await form.screenshot({ path: testInfo.outputPath('submission-passwords-desktop.png') });
});

test('submits 0619E directly with its installer filename and payload', async ({ page }, testInfo) => {
 await page.setViewportSize({ width: 390, height: 840 });
 await seedWorkspace(page, 'light', 'loaded', {}, [{
  id: 'monthly-remittance', taxpayerId, formCode: '0619E', returnPeriod: '202601',
  status: 'Draft', updatedAt: 1794441600000, finalFlag: '0',
  values: {
   'frm0619E:txtYear': '2026', 'frm0619E:txtMonth': '01',
   'frm0619E:optAmend': 'N', 'frm0619E:optWithheld': 'N', 'frm0619E:dueDate': '2026-02-10'
  }
 }]);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const invoke = native.invoke;
  native.invoke = (command: string, args: unknown) => {
   if (command !== 'submit_return') return invoke(command, args);
   Reflect.set(window, 'testSubmissionArgs', args);
   return { status: 'submitted', finalFlag: '1', submittedAt: 1794441600000,
    savePath: 'test.xml', sendPath: 'rdo.xml', message: 'Return uploaded by SFTP. BIR acknowledgment is still required.' };
  };
 });
 const actions = page.getByRole('button', { name: 'More actions for BIR Form 0619E, 202601' });
 await actions.click();
 await page.screenshot({ path: testInfo.outputPath('direct-submission-narrow.png') });
 await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
 await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testSubmissionArgs'))).toMatchObject({
  request: {
   formCode: '0619E', mode: 'legacy_sftp', fetchDispatcher: true,
   returnFilename: '00123456300008-0619E-202601.xml',
   rdoFilename: '00123456300008-0619E-012026.xml',
   rdoXml: expect.stringContaining('<div>frm0619E:optAmend:N=truefrm0619E:optAmend:N=</div>')
  }
 });
 await expect(page.getByRole('status').filter({ hasText: 'BIR acknowledgment is still required.' })).toBeVisible();
 await expect(page.getByRole('row', { name: /BIR Form 0619E/ })).toContainText('Submitted');
});

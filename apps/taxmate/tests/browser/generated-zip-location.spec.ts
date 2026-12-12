import { expect, test, type Page } from '@playwright/test';

const path = '/Users/test/Exports/Renamed filing.zip';
const profile = {
  id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
  taxpayerName: 'SAMPLE COMPANY', tradeName: 'SAMPLE COMPANY', taxpayerClassification: 'N',
  rdoCode: '040', address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000',
  category: 'P', contactNumber: '', email: ''
};

async function nativeSave(page: Page, platform = 'macos') {
  await page.addInitScript(({ profile, path, platform }) => {
    const events: unknown[] = [];
    const vat = {
      version: 1, owners: [{ id: profile.id, tin: '001234563', branch: profile.branchCode,
        registered: profile.taxpayerName, rdo: '040', address1: profile.address, address2: profile.address2, start: '1' }],
      months: { [profile.id + ':2025-03:S']: { archived: false, noncreditable: '0.00', rows: [
        { id: crypto.randomUUID(), tin: '999002222', registered: 'CUSTOMER', taxable: '100.00', vat: '12.00' }
      ] } }
    };
    const alpha = {
      version: 1, profiles: [{ id: profile.id, name: profile.taxpayerName, tin: '001234563', branch: '0008',
        rdo: '040', classification: 'N', address: profile.address, phone: '', signatory: '', firstName: '', lastName: '', middleName: '' }],
      filings: [{ id: 'qap', profileId: profile.id, form: '1601EQ', year: 2025, month: 3, amended: false }],
      entries: [{ id: 'payee', filingId: 'qap', schedule: 'D1', values: { registered_name: 'TEST CONSULTING',
        tin: '987654321', branch_code: '0005', atc_code: 'WI010', income_payment: '15000.00',
        tax_rate: '5.00', actual_amt_wthld: '750.00' } }], recipients: []
    };
    Object.assign(window, {
      isTauri: true, zipEvents: events,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback: () => 1, unregisterCallback: () => {},
        async invoke(command: string, args: unknown, options?: { headers?: { path?: string } }) {
          const failure = sessionStorage.getItem('zipFailure');
          if (command === 'desktop_platform') return platform;
          if (command === 'list_taxpayer_profiles') return [profile];
          if (command === 'list_submitted_returns') return [];
          if (command === 'load_working_returns') return { version: 1, returns: [], archivedTaxpayerIds: [] };
          if (command === 'relief_load_workspace') return { data: vat, revision: 'data' };
          if (command === 'alphalist_load_workspace') return { data: alpha, revision: 'data' };
          if (command === 'load_tin_library') return { data: null, revision: 'empty' };
          if (command === 'plugin:dialog|save') {
            events.push('save');
            return failure === 'cancel' ? null : path;
          }
          if (command === 'plugin:fs|write_file' && args instanceof Uint8Array) {
            events.push([decodeURIComponent(options?.headers?.path ?? ''), ...args.slice(0, 2)]);
            if (failure === 'write') throw new Error('Disk full');
          }
          if (command === 'plugin:opener|reveal_item_in_dir') {
            events.push(args);
            if (failure === 'reveal') throw new Error('Unavailable');
          }
          return null;
        }
      }
    });
  }, { profile, path, platform });
}

const events = (page: Page) => page.evaluate(() => Reflect.get(window, 'zipEvents'));
const written = ['save', [path, 80, 75]]; // PK signature

for (const app of ['VAT Relief', 'Alphalist']) {
  test(app + ' offers to reveal the chosen ZIP only after saving', async ({ page }, testInfo) => {
    await nativeSave(page);
    await page.goto(app === 'VAT Relief' ? '/vat-relief/taxpayers/' + profile.id + '/listings' : '/alphalist/filings/qap');
    const generate = page.getByRole('button', { name: 'Generate', exact: true });
    const prompt = page.getByRole('dialog', { name: 'Open ZIP file location?' });
    for (const action of ['Not now', 'Show in folder']) {
      await generate.click();
      if (app === 'VAT Relief') await page.getByRole('button', { name: 'Download ZIP' }).click();
      await expect(prompt).toContainText(path);
      await expect(page.getByRole('dialog')).toHaveCount(1);
      if (action === 'Not now') {
        expect(await events(page)).toEqual(written);
        await page.screenshot({ path: testInfo.outputPath('zip-prompt.png'), animations: 'disabled' });
      }
      await prompt.getByRole('button', { name: action }).click();
      await expect(prompt).toBeHidden();
      await expect(generate).toBeFocused();
    }
    expect(await events(page)).toEqual([...written, ...written, { paths: [path] }]);
  });
}

test('cancel and failed write skip the prompt, failed reveal preserves the saved path', async ({ page }) => {
  await nativeSave(page);
  await page.goto('/alphalist/filings/qap');
  const generate = page.getByRole('button', { name: 'Generate', exact: true });
  const prompt = page.getByRole('dialog', { name: 'Open ZIP file location?' });
  for (const failure of ['cancel', 'write', 'reveal']) {
    await page.evaluate(value => sessionStorage.setItem('zipFailure', value), failure);
    await generate.click();
    await expect(generate).toBeEnabled();
    if (failure === 'cancel') await expect.poll(() => events(page)).toEqual(['save']);
    if (failure === 'write') await expect(page.getByText(/Disk full/).first()).toBeVisible();
    if (failure === 'reveal') {
      await prompt.getByRole('button', { name: 'Show in folder' }).click();
      await expect(page.getByText(/Could not open the folder/).first()).toContainText(path);
    }
    await expect(prompt).toBeHidden();
  }
});

test('mobile saves confirm success without offering a desktop file manager', async ({ page }) => {
  await nativeSave(page, 'android');
  await page.goto('/alphalist/filings/qap');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByText('Alphalist ZIP saved').first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Open ZIP file location?' })).toBeHidden();
  expect(await events(page)).toEqual(written);
});

import { expect, test } from '@playwright/test';
import type { ExternalFilingEvent } from '../../src/lib/ebirforms/created-returns';
import type { Workspace } from '../../src/lib/alphalist/lib/domain';
import { serializeLegacyXml } from '../../src/lib/legacy/xml';

const workspace: Workspace = {
  version: 1,
  profiles: [{
    id: 'agent', name: 'CEDAR TRADING', tin: '123456789', branch: '0000', rdo: '039',
    classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
  }],
  filings: [{ id: 'annual', profileId: 'agent', form: '1604C', year: 2025, month: 12, amended: false }],
  entries: [],
  recipients: []
};
const profile = {
  id: 'agent', taxpayerName: 'CEDAR TRADING', taxpayerClassification: 'N',
  tin1: '123', tin2: '456', tin3: '789', branchCode: '00000', rdoCode: '039',
  address: '', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
};
const paid: ExternalFilingEvent = {
  id: 'payment-record', source: 'external', channel: 'efps', workingCopyId: '1601c-jan', previousUpdatedAt: 1,
  formCode: '1601Cv2018', returnPeriod: '202501', tin: '123456789', branch: '00000', amended: false,
  submittedAt: Date.parse('2025-02-10T09:00:00+08:00'),
  snapshot: {
    version: 1, periodStart: '2025-01-01', periodEnd: '2025-01-31', identity: {},
    fields: {
      'frm1601c:txtTax25': '1000.00', 'frm1601c:txtTax26': '-50.00', 'frm1601c:txtTax27': '950.00',
      'frm1601c:txtTax28': '0.00', 'frm1601c:txtTax29': '0.00', 'frm1601c:txtTax31': '950.00',
      'frm1601c:txtTax35': '12.50', 'frm1601c:txtTax36': '962.50'
    }
  },
  payment: { taxPaid: '950.00', penaltiesPaid: '12.50', paidOn: '2025-02-10', bank: 'Example bank', reference: 'JAN-2025' }
};

test('reviews 1601-C receipts without offering a 1604-C PDF', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.addInitScript(({ workspace, profile, paid }) => {
    localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(workspace));
    localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
    localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
      version: 1, returns: [], archivedTaxpayerIds: [],
      externalFilings: [paid, {
        ...paid, id: 'feb-short-payment', workingCopyId: '1601c-feb', returnPeriod: '202502',
        snapshot: { ...paid.snapshot, periodStart: '2025-02-01', periodEnd: '2025-02-28' },
        payment: { ...paid.payment, taxPaid: '900.00', paidOn: '2025-03-10', reference: 'FEB-2025' }
      }]
    }));
  }, { workspace, profile, paid });
  await page.goto('/alphalist/filings/annual');
  const review = page.getByRole('button', { name: 'Review', exact: true });
  await expect(review).toBeVisible({ timeout: 10_000 });
  await expect(review.locator('svg[aria-hidden="true"]')).toBeVisible();
  await review.click();
  const dialog = page.getByRole('dialog', { name: 'Review 1604-C remittances' });
  const periods = dialog.getByRole('table', { name: 'Remittance periods' });
  await expect(dialog.getByText('1 of 12 months verified', { exact: true })).toBeVisible();
  await expect(periods.getByRole('row', { name: /^January/ })).toContainText('₱950.00');
  const february = periods.getByRole('row', { name: /^February/ });
  const issues = february.locator('summary').filter({ hasText: 'Needs review' });
  await expect(issues).toBeVisible();
  await issues.press('Enter');
  await expect(february.getByText(/Compare the receipt principal and penalties/)).toBeVisible();
  await issues.press('Enter');
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('1604-c-remittance-review.png'), animations: 'disabled' });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: info.outputPath('1604-c-remittance-review-dark.png'), animations: 'disabled' });

  await expect(dialog.getByRole('button', { name: /PDF/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(review).toBeFocused();
});

for (const structured of [true, false]) {
  test(`reviews a TaxMate upload ${structured ? 'from its structured filing' : 'with only archived XML'}`, async ({ page }) => {
    const xml = serializeLegacyXml({
      ...paid.snapshot?.fields, 'frm1601c:txtMonth': '01', 'frm1601c:txtYear': '2025',
      'frm1601c:txtTIN1': '123', 'frm1601c:txtTIN2': '456', 'frm1601c:txtTIN3': '789',
      'frm1601c:txtBranchCode': '00000', 'frm1601c:optAmend': 'N'
    });
    await page.addInitScript(({ workspace, profile, paid, xml, structured }) => {
      const filedXmlReads: string[] = [];
      Object.assign(window, {
        isTauri: true,
        filedXmlReads,
        __TAURI_INTERNALS__: {
          metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
          transformCallback: () => 1,
          async invoke(command: string, args?: { id?: string; sqliteOnly?: boolean }) {
            if (command === 'desktop_platform') return 'macos';
            if (command === 'list_taxpayer_profiles') return [profile];
            if (command === 'alphalist_load_workspace') return { data: workspace, revision: 'workspace' };
            if (command === 'relief_load_workspace' || command === 'load_tin_library') return { data: null, revision: 'empty' };
            if (command === 'load_working_returns') return {
              version: 1, returns: [], archivedTaxpayerIds: [], nativePaymentReceipts: [{
                id: 'native-receipt', historyId: 'uploaded-january', workingCopyId: 'removed-copy',
                formCode: paid.formCode, payment: paid.payment
              }]
            };
            if (command === 'query_filing_history' && args?.sqliteOnly) return [{
              id: 'uploaded-january', source: 'upload', formCode: paid.formCode,
              tin: paid.tin, branch: paid.branch, amended: paid.amended, submittedAt: paid.submittedAt,
              returnPeriod: paid.returnPeriod, snapshot: structured ? paid.snapshot : { ...paid.snapshot, fields: {} }
            }];
            if (command === 'read_filed_return_xml' && args?.id === 'uploaded-january') {
              filedXmlReads.push(args.id);
              return { filename: 'filed.xml', xml };
            }
            if (command === 'list_submitted_returns') return [];
            return null;
          }
        }
      });
    }, { workspace, profile, paid, xml, structured });
    await page.goto('/alphalist/filings/annual');
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Review 1604-C remittances' });
    expect(await page.evaluate(() => (window as Window & { filedXmlReads?: string[] }).filedXmlReads)).toEqual([]);
    await expect(dialog.getByText(`${structured ? 1 : 0} of 12 months verified`, { exact: true })).toBeVisible();
    if (!structured) {
      const january = dialog.getByRole('row', { name: /^January/ });
      await january.getByText('Needs review', { exact: true }).click();
      await expect(january.getByText(/Filed values are missing or inconsistent/)).toBeVisible();
    }
    await expect(dialog.getByRole('button', { name: 'Done', exact: true })).toBeEnabled();
  });
}

test('records an external 1601-C receipt and uses it for 1604-C after reload', async ({ page }) => {
  await page.addInitScript(({ workspace, profile }) => {
    if (localStorage.getItem('ebirforms-created-returns-v1')) return;
    localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(workspace));
    localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
    localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
      version: 1, archivedTaxpayerIds: [], returns: [{
        id: 'monthly', taxpayerId: profile.id, formCode: '1601Cv2018', returnPeriod: '202501',
        status: 'Draft', updatedAt: 1, finalFlag: '0', values: {
          'frm1601c:txtYear': '2025', 'frm1601c:txtMonth': '01', 'frm1601c:optAmend': 'N',
          'frm1601c:txtTax25': '1000.00', 'frm1601c:txtTax33': '12.50'
        }
      }]
    }));
  }, { workspace, profile });
  await page.goto('/ebirforms/taxpayers/agent/forms');
  const row = page.getByRole('row').filter({ hasText: '1601Cv2018' });
  await row.getByRole('button', { name: /^More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Set manual submission date', exact: true }).click();
  const submission = page.getByRole('dialog', { name: 'Set manual submission date', exact: true });
  await submission.getByRole('combobox', { name: 'Filing method' }).click();
  await page.getByRole('option', { name: 'eFPS', exact: true }).dispatchEvent('click');
  for (const [group, fields] of [
    ['Date submitted', [['Month', '02'], ['Day', '10'], ['Year', '2025']]],
    ['Time submitted', [['Hour', '09'], ['Minute', '15'], ['Second', '00']]]
  ] as const) {
    for (const [label, value] of fields) {
      await submission.getByRole('group', { name: group, exact: true }).getByLabel(label, { exact: true }).fill(value);
    }
  }
  await submission.getByLabel('AM or PM', { exact: true }).press('a');
  await submission.getByRole('checkbox', { name: 'Record payment details' }).check();
  await submission.getByRole('button', { name: 'Continue to payment', exact: true }).click();
  const payment = page.getByRole('dialog', { name: 'Payment details', exact: true });
  await payment.getByRole('textbox', { name: 'Tax paid', exact: true }).fill('1000.00');
  await payment.getByRole('textbox', { name: 'Penalties paid', exact: true }).fill('12.50');
  await payment.getByRole('textbox', { name: 'Payment reference', exact: true }).fill('PAY-2025-01');
  const date = payment.getByRole('group', { name: 'Date paid', exact: true });
  for (const [label, value] of [['Month', '02'], ['Day', '10'], ['Year', '2025']]) {
    await date.getByLabel(label, { exact: true }).fill(value);
  }
  await payment.getByRole('button', { name: 'Save submission', exact: true }).click();
  await expect(row).toContainText('Submitted');
  await page.goto('/alphalist/filings/annual');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review 1604-C remittances' });
  const january = review.getByRole('row', { name: /^January/ });
  await expect(january.getByText('₱1,000.00', { exact: true }).first()).toBeVisible();
  await expect(january.getByText('₱12.50', { exact: true })).toBeVisible();
  await expect(review.getByText(/PAY-2025-01/)).toBeVisible();
});

for (const hasSnapshot of [true, false]) {
  test(`recovers 1601-C amounts from the locked submitted copy ${hasSnapshot ? 'with a sparse snapshot' : 'with just a filing mark'}`, async ({ page }) => {
    await page.addInitScript(({ workspace, profile, paid, hasSnapshot }) => {
      if (localStorage.getItem('ebirforms-created-returns-v1')) return;
      localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(workspace));
      localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
      localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
        version: 1, archivedTaxpayerIds: [], externalFilings: hasSnapshot
          ? [{ ...paid, snapshot: { ...paid.snapshot, fields: {} }, payment: undefined }]
          : [],
        returns: [{
          id: paid.workingCopyId, taxpayerId: profile.id, formCode: paid.formCode, returnPeriod: paid.returnPeriod,
          status: 'Submitted', finalFlag: '1', submittedAt: paid.submittedAt, updatedAt: paid.submittedAt + 1,
          submissionChannel: paid.channel,
          values: {
            ...paid.snapshot?.fields, 'frm1601c:txtYear': '2025', 'frm1601c:txtMonth': '01', 'frm1601c:optAmend': 'N',
            'frm1601c:txtTIN1': '123', 'frm1601c:txtTIN2': '456', 'frm1601c:txtTIN3': '789', 'frm1601c:txtBranchCode': '00000',
            'frm1601c:txtTax28': '', 'frm1601c:txtTax29': '', 'frm1601c:txtTax30': '0.00'
          }
        }]
      }));
    }, { workspace, profile, paid, hasSnapshot });
    const filing = '/alphalist/filings/annual';
    await page.goto(filing);
    const review = page.getByRole('dialog', { name: 'Review 1604-C remittances' });
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    const january = review.getByRole('row', { name: /^January/ });
    await january.getByText('Needs review', { exact: true }).click();
    await expect(january.getByText('Record the payment receipt for the original 1601-C.', { exact: true })).toBeVisible();
    await expect(january).not.toContainText('Filed values are missing');

    await page.goto('/ebirforms/taxpayers/agent/forms');
    const row = page.getByRole('row').filter({ hasText: '1601Cv2018' });
    await row.getByRole('button', { name: /^More actions/ }).click();
    await page.getByRole('menuitem', { name: 'Set manual submission date', exact: true }).click();
    const submission = page.getByRole('dialog', { name: 'Set manual submission date', exact: true });
    await submission.getByRole('checkbox', { name: 'Record payment details' }).check();
    await submission.getByRole('button', { name: 'Continue to payment', exact: true }).click();
    const payment = page.getByRole('dialog', { name: 'Payment details', exact: true });
    await payment.getByRole('textbox', { name: 'Tax paid', exact: true }).fill('950.00');
    await payment.getByRole('textbox', { name: 'Penalties paid', exact: true }).fill('12.50');
    const date = payment.getByRole('group', { name: 'Date paid', exact: true });
    for (const [label, value] of [['Month', '02'], ['Day', '10'], ['Year', '2025']]) {
      await date.getByLabel(label, { exact: true }).fill(value);
    }
    await payment.getByRole('button', { name: 'Save submission', exact: true }).click();
    await expect(payment).toBeHidden();
    const storedWithheld = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).externalFilings.at(-1).snapshot.fields['frm1601c:txtTax25']
    );
    expect(storedWithheld).toBe('1000.00');
    await page.goto(filing);
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    await expect(january.getByText('₱950.00', { exact: true })).toBeVisible();
    await expect(january.getByText('₱1,000.00', { exact: true })).toBeVisible();
    await expect(january.getByText('Verified', { exact: true })).toBeVisible();
  });
}

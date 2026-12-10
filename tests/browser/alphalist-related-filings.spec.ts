import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { utils, write } from 'xlsx';
import type { Filing, Workspace } from '../../src/lib/alphalist/lib/domain';
import type { ExternalFilingEvent } from '../../src/lib/ebirforms/created-returns';

for (const [form, sourceForm, width] of [['1604E', '1601EQ', 1280], ['1604F', '1601FQ', 390]] as const) {
  test(`reviews and saves ${form} payees from related filings at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 850 });
    if (width === 390) await page.emulateMedia({ colorScheme: 'dark' });
    const annual: Filing = { id: 'annual', profileId: 'agent', form, year: 2025, month: 12, amended: false };
    const workspace: Workspace = {
      version: 1,
      profiles: [{
        id: 'agent', name: 'CEDAR TRADING', tin: '123456789', branch: '0000', rdo: '039',
        classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
      }],
      filings: [annual, { ...annual, id: 'quarterly', form: sourceForm, month: 3 }],
      entries: [{
        id: 'payee', filingId: 'quarterly', schedule: 'D1',
        values: {
          tin: '987654321', branch_code: '0000', registered_name: 'SAMPLE PAYEE',
          atc_code: sourceForm === '1601EQ' ? 'WI010' : 'WI202',
          income_payment: '1000.00', actual_amt_wthld: sourceForm === '1601EQ' ? '50.00' : '100.00',
          tax_rate: sourceForm === '1601EQ' ? '5.00' : '10.00'
        }
      }],
      recipients: []
    };
    await page.addInitScript(data => {
      if (!localStorage.getItem('taxmate.alphalist.v1'))
        localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(data));
    }, workspace);
    await page.goto('/alphalist/filings/annual');

    const open = page.getByRole('button', { name: 'Use related filings', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Review related filing records' });
    await expect(open).toBeVisible({ timeout: 15_000 });
    await open.click();
    await expect.poll(() => dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await expect(dialog.getByText('SAMPLE PAYEE', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(open).toBeFocused();
    await expect(page.getByRole('link', { name: 'SAMPLE PAYEE', exact: true })).toHaveCount(0);

    await open.click();
    await page.screenshot({ path: info.outputPath('review-related-filings.png'), animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Add 1 record', exact: true }).click();
    await expect(dialog).toBeHidden();
    const recipient = page.getByRole('link', { name: 'SAMPLE PAYEE', exact: true });
    await expect(recipient).toHaveCount(1);
    await page.reload();
    await expect(recipient).toHaveCount(1);
    await open.click();
    await expect(dialog.getByRole('button', { name: 'Add 0 records', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

    await page.evaluate(() => {
      const key = 'taxmate.alphalist.v1';
      const saved: Workspace = JSON.parse(localStorage.getItem(key)!);
      const quarterly = saved.filings.find(filing => filing.id === 'quarterly')!;
      const payee = saved.entries.find(entry => entry.id === 'payee')!;
      saved.filings.push({ ...quarterly, id: 'next-quarter', month: 6 });
      saved.entries.push({ ...payee, id: 'payee-next-quarter', filingId: 'next-quarter' });
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await page.reload();
    await open.click();
    await expect(dialog.getByText('Income 2000.00', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: 'Apply 1 change', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(recipient).toHaveCount(1);
  });
}

for (const hasLegacyMark of [false, true]) {
test(hasLegacyMark ? 'flags a legacy payment mark when opening 1604-E directly' :
  'downloads a 1604-E PDF with the reconciled quarter and blanks for missing quarters', async ({ page }) => {
  const workspace: Workspace = {
    version: 1,
    profiles: [{
      id: 'agent', name: 'CEDAR TRADING', tin: '123456789', branch: '0000', rdo: '039',
      classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
    }],
    filings: [{ id: 'annual', profileId: 'agent', form: '1604E', year: 2025, month: 12, amended: false }],
    entries: [],
    recipients: []
  };
  const quarterly: ExternalFilingEvent = {
    id: 'paid-1601eq', source: 'external', channel: 'efps', workingCopyId: 'paid-1601eq', previousUpdatedAt: 1,
    formCode: '1601EQ', returnPeriod: '2025Q1', tin: '123456789', branch: '00000', amended: false,
    submittedAt: Date.parse('2025-04-20T09:15:00+08:00'),
    snapshot: {
      version: 1, periodStart: '2025-01-01', periodEnd: '2025-03-31', identity: {},
      fields: {
        'frm1601EQ:txtTotalTaxesWithheld': '100.00',
        'frm1601EQ:txtRemittanceFirstMonth': '0.00',
        'frm1601EQ:txtRemittanceSecondMonth': '0.00'
      }
    },
    payment: { taxPaid: '100.00', penaltiesPaid: '5.50', paidOn: '2025-04-19' }
  };
  await page.addInitScript(({ workspace, quarterly, hasLegacyMark }) => {
    localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(workspace));
    localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([{
      id: 'agent', taxpayerName: 'CEDAR TRADING', taxpayerClassification: 'N',
      tin1: '123', tin2: '456', tin3: '789', branchCode: '00000', rdoCode: '039',
      address: '', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
    }]));
    localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
      version: 1, archivedTaxpayerIds: [], externalFilings: [quarterly],
      returns: hasLegacyMark ? [{
        id: 'legacy-mark', taxpayerId: 'agent', formCode: '0619E', returnPeriod: '202501',
        status: 'Submitted', submissionChannel: 'legacy-ebirforms', finalFlag: '1', values: {},
        submittedAt: Date.parse('2025-02-10T09:00:00+08:00'), updatedAt: Date.parse('2025-02-10T09:00:00+08:00')
      }] : []
    }));
  }, { workspace, quarterly, hasLegacyMark });
  await page.goto('/alphalist/filings/annual');
  await page.getByRole('button', { name: 'Use related filings', exact: true }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Review 1604-E remittances' });
  const quarter = dialog.getByRole('row', { name: /^Quarter 1/ });
  if (hasLegacyMark) {
    await quarter.getByText('Needs review', { exact: true }).click();
    await expect(quarter.getByText(/Record payment evidence for the original 0619E 202501 filing/)).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Download 1604-E PDF' })).toBeDisabled();
    return;
  }
  await expect(quarter.getByText('₱100.00', { exact: true })).toBeVisible();
  await expect(quarter.getByText('₱5.50', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download 1604-E PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^BIR-1604-E-2025-/);
  const pdf = await PDFDocument.load(await readFile(await file.path()));
  const fields = pdf.getForm();
  expect(fields.getTextField('1601-EQ quarter 1 total amount remitted').getText()).toBe('105.50');
  expect(fields.getTextField('1601-EQ quarter 2 tax withheld').getText()).toBeUndefined();
});
}

test('imports received 2307 detail into SAWT and skips the same workbook on retry', async ({ page }) => {
  const workspace: Workspace = {
    version: 1,
    profiles: [{
      id: 'agent', name: 'CEDAR TRADING', tin: '123456789', branch: '0000', rdo: '039',
      classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
    }],
    filings: [{ id: 'sawt', profileId: 'agent', form: 'SAWT', year: 2025, month: 6, amended: false, sawtReturn: '1701Q' }],
    entries: [],
    recipients: []
  };
  await page.addInitScript(data => {
    if (!localStorage.getItem('taxmate.alphalist.v1'))
      localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(data));
  }, workspace);
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.json_to_sheet([{
    payee_tin: '123456789', payee_branch_code: '00000', period_from: '2025-04-01', period_to: '2025-06-30',
    payor_tin: '000111222', payor_branch_code: '00001', payor_name: 'SAMPLE PAYOR', atc_code: 'WI010',
    income_payment: '20000.00', tax_withheld: '1000.01', tax_rate: '5'
  }]), 'Form 2307 records');
  const buffer = Buffer.from(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  await page.goto('/alphalist/filings/sawt');
  const open = page.getByRole('button', { name: 'Import', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Import records' });
  const upload = async () => {
    await open.click();
    await expect(dialog.getByRole('button', { name: 'Download 2307 template' })).toHaveCount(0);
    await dialog.locator('input[type=file]').setInputFiles({
      name: '2307.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer
    });
  };
  await upload();
  await dialog.getByRole('button', { name: 'Import 1 record', exact: true }).click();
  await expect(dialog.getByText('Import complete')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'SAMPLE PAYOR', exact: true })).toBeVisible();
  await upload();
  await expect(dialog.getByText(/nothing new to import/i)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Import 0 records', exact: true })).toBeDisabled();
});

test('checks 2316 payroll evidence before importing a 1604-C employee', async ({ page }) => {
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
  await page.addInitScript(data => {
    if (!localStorage.getItem('taxmate.alphalist.v1'))
      localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(data));
  }, workspace);
  await page.goto('/alphalist/filings/annual');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Import records' });
  await expect(dialog.getByRole('button', { name: 'Download 2316 / payroll template' })).toBeVisible();
  const employee = {
    employer_tin: '123456789', employer_branch_code: '00000', tax_year: '2025', minimum_wage_earner: 'N',
    tin: '000000123', branch_code: '0000', last_name: 'Dela Cruz', first_name: 'Maria',
    employment_from: '2025-02-01', employment_to: '2025-12-31',
    pres_nontax_13th_month: '30000', pres_total_nontax_comp_income: '30000.00',
    tax_basic_sal: '290000', pres_total_comp: '290000', prev_total_taxable: '10000',
    prev_taxable_basic_salary: '10000', prev_total_nontax_comp_income: '0',
    tax_due: '7500', prev_tax_wthld: '1000', tax_credit_pera: '500', present_withheld_as_adjusted: '6000'
  };
  const upload = async (withPayroll: boolean) => {
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.json_to_sheet([{
      ...employee, ...(withPayroll ? { pres_tax_wthld: '5500', amt_wthld_dec: '500', over_wthld: '0' } : {})
    }]), 'Form 2316 and payroll');
    await dialog.locator('input[type=file]').setInputFiles({
      name: '2316.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
    });
  };
  await upload(false);
  await expect(dialog.getByRole('button', { name: 'Import 0 records', exact: true })).toBeDisabled();
  await expect(dialog.getByText(/Present employer.*tax withheld from the certificate or payroll records/i)).toBeVisible();
  await dialog.getByRole('button', { name: 'Pick another' }).click();
  await upload(true);
  await dialog.getByRole('button', { name: 'Import 1 record', exact: true }).click();
  await expect(dialog.getByText('Import complete')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: /Dela Cruz, Maria/i })).toBeVisible();
});

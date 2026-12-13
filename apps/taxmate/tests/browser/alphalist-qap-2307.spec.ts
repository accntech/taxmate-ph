import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import type { Workspace } from '../../src/lib/alphalist/lib/domain';
import { seedFiledWithholdingReturn } from './fixtures';

// The full Chromium browser includes the PDF viewer, unlike the headless shell.
test.use({ channel: 'chromium' });

const filings = '/alphalist/taxpayers/cedar/filings';
const profile = {
  id: 'cedar', taxpayerName: 'Cedar Trading', taxpayerClassification: 'N',
  tin1: '999', tin2: '001', tin3: '111', branchCode: '00012', rdoCode: '039',
  address: '12 Cedar Street', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(agent => {
    if (!localStorage.getItem('taxmate.taxpayer-profiles.v1'))
      localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([agent]));
  }, profile);
});

const pdfPrompt = (page: Page) => page.getByRole('dialog', { name: 'Open generated PDF?' });

async function keepPdfClosed(page: Page) {
  const prompt = pdfPrompt(page);
  await prompt.getByRole('button', { name: 'Not now' }).click();
  await expect(prompt).not.toBeVisible();
}

async function fillPayee(page: Page) {
  const editor = page.getByRole('form', { name: 'Create Form 2307' });
  await editor.getByRole('textbox', { name: 'TIN / branch' }).fill('9876543210005');
  await editor.getByLabel('Registered name').fill('TEST CONSULTING');
  await editor.getByRole('combobox', { name: 'ATC', exact: true }).click();
  await page.getByPlaceholder('Search code or income').fill('WI010');
  await page.getByRole('option', { name: /WI010/ }).click();
  await editor.getByLabel('Income payment', { exact: true }).fill('15000');
  await expect(editor.getByLabel('Actual tax withheld')).toHaveValue('750.00');
}

test('saves a QAP payee and exports 2307 before 1601-EQ exists, then reuses the filing on sync', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 930 });
  await page.goto(filings);
  await expect(page.getByRole('heading', { name: 'No saved filings' })).toBeVisible();
  const create = page.getByRole('button', { name: 'Create Form 2307' });
  await expect(create).toBeVisible();
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create Form 2307' });
  await dialog.getByRole('spinbutton', { name: 'Month', exact: true }).fill('03');
  await dialog.getByRole('spinbutton', { name: 'Year', exact: true }).fill('2026');
  await dialog.getByRole('button', { name: 'Continue' }).focus();
  await page.screenshot({ path: info.outputPath('2307-dialog-desktop.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Continue' }).click();
  const editor = page.getByRole('form', { name: 'Create Form 2307' });
  await expect(editor).toContainText('Q1 · Mar 2026');
  await expect(editor.getByRole('combobox', { name: 'Schedule' })).toHaveCount(0);
  await fillPayee(page);
  await page.screenshot({ path: info.outputPath('2307-editor.png'), animations: 'disabled', fullPage: true });
  const download = page.waitForEvent('download');
  await editor.getByRole('button', { name: 'Save and download 2307' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('2307-2026-999001111-987654321-0005.pdf');
  await file.saveAs(info.outputPath('2307.pdf'));
  const pdf = await PDFDocument.load(await readFile(await file.path()));
  expect(pdf.getTitle()).toBe('BIR Form 2307 - 2026');
  expect(pdf.getForm().getTextField('Payor Registered Address').getText()).toBe('12 Cedar Street');
  await expect(pdfPrompt(page)).toContainText(file.suggestedFilename());
  await page.screenshot({ path: info.outputPath('2307-open-prompt.png'), animations: 'disabled' });
  expect(page.context().pages()).toHaveLength(1);
  await keepPdfClosed(page);
  expect(page.context().pages()).toHaveLength(1);
  const recipient = page.getByRole('link', { name: 'TEST CONSULTING' });
  await expect(recipient).toBeVisible();
  const saved = async (): Promise<Workspace> => page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1')!));
  const original = await saved();
  expect(await savedReturns(page)).toMatchObject([{ formCode: '1601EQ', returnPeriod: '2026Q1' }]);
  expect(original.filings).toEqual([{ id: expect.any(String), form: '1601EQ', profileId: 'cedar', year: 2026, month: 3, amended: false }]);
  expect(original.entries).toMatchObject([{ filingId: original.filings[0].id, schedule: 'D1', values: { actual_amt_wthld: '750.00' } }]);
  await seedFiledWithholdingReturn(page, '999001111', '00012');
  await page.reload();
  await expect(recipient).toBeVisible();
  expect(await saved()).toMatchObject({ filings: original.filings, entries: original.entries, syncedReturnIds: ['external:fixture-1601eq'] });
});

test('uses the selected taxpayer’s branch and leaves no empty QAP on cancel', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(agent => {
    localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([agent, { ...agent, id: 'other', branchCode: '00013' }]));
  }, profile);
  await page.goto('/alphalist/taxpayers/other/filings');
  const create = page.getByRole('button', { name: 'Create Form 2307' });
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create Form 2307' });
  await expect(dialog).toContainText('0013');
  await expect(dialog.getByRole('combobox', { name: 'Withholding agent' })).toHaveCount(0);
  const month = dialog.getByRole('spinbutton', { name: 'Month', exact: true });
  await month.fill('13');
  const proceed = dialog.getByRole('button', { name: 'Continue' });
  await proceed.click();
  await expect(month).toHaveAttribute('aria-invalid', 'true');
  await month.fill('02');
  await dialog.getByRole('spinbutton', { name: 'Year', exact: true }).fill('2026');
  await proceed.focus();
  await page.screenshot({ path: info.outputPath('2307-dialog.png'), animations: 'disabled' });
  await proceed.click();
  const editor = page.getByRole('form', { name: 'Create Form 2307' });
  await expect(editor).toContainText('Q1 · Feb 2026');
  await expect(page).toHaveURL(/taxpayers\/other\/filings\/2307\/new/);
  await page.screenshot({ path: info.outputPath('2307-narrow.png'), animations: 'disabled', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await editor.getByRole('button', { name: 'Save and download 2307' }).click();
  await expect(editor.getByText(/Enter a registered name/)).toBeVisible();
  await editor.getByLabel('Registered name').fill('UNSAVED');
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('heading', { name: 'No saved filings' })).toBeVisible();
  await expect(page).toHaveURL('/alphalist/taxpayers/other/filings');
  expect(await page.evaluate(() => localStorage.getItem('taxmate.alphalist.v1'))).toBeNull();
});

test('does not bypass an archived QAP', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
      version: 1, profiles: [{
        id: 'cedar', name: 'Cedar Trading', tin: '999001111', branch: '0012', rdo: '039',
        classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
      }],
      filings: [{ id: 'old', profileId: 'cedar', form: '1601EQ', year: 2026, month: 3, amended: false, archived: true }],
      entries: [], recipients: []
    }));
  });
  await page.goto(filings);
  const create = page.getByRole('button', { name: 'Create Form 2307' });
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create Form 2307' });
  await dialog.getByRole('spinbutton', { name: 'Month', exact: true }).fill('03');
  await dialog.getByRole('spinbutton', { name: 'Year', exact: true }).fill('2026');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByText(/Restore the archived QAP/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(create).toBeFocused();
});

test('keeps the payee in the existing QAP when PDF generation fails and allows retry', async ({ page }) => {
  await page.goto(filings);
  await seedFiledWithholdingReturn(page, '999001111', '00012');
  await page.reload();
  const existing = page.getByRole('link', { name: /^1601EQ.*Mar 2026/ });
  await expect(existing).toBeVisible();
  const href = await existing.getAttribute('href');
  await page.goto(filings + '/2307/new?period=03%2F2026');
  await fillPayee(page);
  await page.route('**/certificate-templates/2307.pdf', route => route.fulfill({ status: 503 }), { times: 1 });
  await page.getByRole('button', { name: 'Save and download 2307' }).click();
  await expect(page).toHaveURL(href!);
  await expect(page.getByText(/QAP record saved. Retry Generate Form 2307/)).toBeVisible();
  await expect(pdfPrompt(page)).not.toBeVisible();
  await page.reload();
  const amend = page.getByRole('region', { name: 'Linked returns' }).getByRole('button', { name: 'Create amended draft' });
  await amend.click();
  const confirm = page.getByRole('dialog', { name: 'Create amended draft?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).not.toBeVisible();
  expect(await savedReturns(page)).toHaveLength(0);
  await amend.click();
  await confirm.getByRole('button', { name: 'Create amended draft' }).click();
  await expect(page.getByRole('link', { name: /1601-EQ · Q1 2026 · Draft/ })).toBeVisible();
  expect(await savedReturns(page)).toMatchObject([{ formCode: '1601EQ', values: { 'frm1601EQ:optAmendedReturn': 'Y' } }]);
  await page.getByRole('button', { name: 'More actions for TEST CONSULTING' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Generate Form 2307 for TEST CONSULTING' }).click();
  const pdfFile = await download;
  expect(pdfFile.suggestedFilename()).toMatch(/^2307-/);
  await expect(pdfPrompt(page)).toContainText(pdfFile.suggestedFilename());
  const popup = page.waitForEvent('popup');
  await pdfPrompt(page).getByRole('button', { name: 'Open PDF' }).click();
  const viewer = await popup;
  await expect(viewer).toHaveURL(/^blob:/);
  const preview = await page.evaluate(async url => {
    const response = await fetch(url);
    return { type: response.headers.get('content-type'), size: (await response.arrayBuffer()).byteLength };
  }, viewer.url());
  expect(preview).toEqual({ type: 'application/pdf', size: (await readFile(await pdfFile.path())).length });
  await viewer.close();
  await expect(pdfPrompt(page)).not.toBeVisible();
  const saved: Workspace = await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1')!));
  expect(saved.filings).toHaveLength(1);
  expect(saved.entries).toHaveLength(1);
});

async function savedReturns(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1') ?? '{"returns":[]}').returns) as
    Promise<import('../../src/lib/ebirforms/created-returns').CreatedReturn[]>;
}

test('opens linked monthly and quarterly drafts and updates the same drafts on edit and delete', async ({ page }, info) => {
  await page.goto(filings + '/2307/new?period=01%2F2026');
  await fillPayee(page);
  await page.getByRole('button', { name: 'Save and download 2307' }).click();
  await expect(pdfPrompt(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pdfPrompt(page)).not.toBeVisible();
  const monthly = page.getByRole('link', { name: /0619-E · 01\/2026 · Draft/ });
  const quarterly = page.getByRole('link', { name: /1601-EQ · Q1 2026 · Draft/ });
  await expect(monthly).toBeVisible();
  await expect(quarterly).toBeVisible();
  const initial = await savedReturns(page);
  expect(initial).toMatchObject([
    { formCode: '1601EQ', returnPeriod: '2026Q1', values: { 'frm1601EQ:txtTaxBase13': '15000.00', 'frm1601EQ:txtTotalAmountDue': '750.00' } },
    { formCode: '0619E', returnPeriod: '202601', values: { 'frm0619E:txtTax14': '750.00', 'frm0619E:txtTax18': '750.00' } }
  ]);
  await page.reload();
  await expect(monthly).toBeVisible();
  await page.screenshot({ path: info.outputPath('linked-drafts-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 850 });
  await page.screenshot({ path: info.outputPath('linked-drafts.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const detail = page.url();
  await monthly.click();
  await expect(page).toHaveURL(new RegExp('forms/0619E[?]return=' + initial[1].id));
  await expect(page.locator('[id="frm0619E:txtTax14"]')).toHaveValue('750.00');
  await page.goto(detail);
  await quarterly.click();
  await expect(page).toHaveURL(new RegExp('forms/1601EQ[?]return=' + initial[0].id));
  await expect(page.getByText(/WI010/).first()).toBeVisible();
  await page.goto(detail);
  await page.getByRole('button', { name: 'More actions for TEST CONSULTING' }).click();
  await page.getByRole('menuitem', { name: 'Edit TEST CONSULTING', exact: true }).click();
  await page.getByLabel('Income payment', { exact: true }).fill('20000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(monthly).toBeVisible();
  expect(await savedReturns(page)).toMatchObject([
    { id: initial[0].id, values: { 'frm1601EQ:txtTotalAmountDue': '1000.00' } },
    { id: initial[1].id, values: { 'frm0619E:txtTax14': '1000.00' } }
  ]);
  await page.getByRole('button', { name: 'More actions for TEST CONSULTING' }).click();
  await page.getByRole('menuitem', { name: 'Delete TEST CONSULTING', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await expect(page.getByRole('link', { name: 'TEST CONSULTING' })).toHaveCount(0);
  expect(await savedReturns(page)).toMatchObject([
    { id: initial[0].id, values: { 'frm1601EQ:txtATC13': '', 'frm1601EQ:txtTotalAmountDue': '0.00' } },
    { id: initial[1].id, values: { 'frm0619E:txtTax14': '0.00' } }
  ]);
});

test('retries a failed draft save from the saved QAP without duplicating the payee or crediting a payment', async ({ page }) => {
  await page.addInitScript(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'ebirforms-created-returns-v1') {
        Storage.prototype.setItem = store;
        throw new Error('Cannot save working returns');
      }
      return store.call(this, key, value);
    };
  });
  await page.goto(filings + '/2307/new?period=02%2F2026');
  await fillPayee(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save and download 2307' }).click();
  await download;
  await keepPdfClosed(page);
  await expect(page.getByText(/QAP saved. Could not sync drafts/)).toBeVisible();
  expect(await savedReturns(page)).toHaveLength(0);
  await page.getByRole('button', { name: 'Sync drafts' }).click();
  await expect(page.getByRole('link', { name: /0619-E · 02\/2026 · Draft/ })).toBeVisible();
  expect(await savedReturns(page)).toMatchObject([
    { formCode: '1601EQ', values: { 'frm1601EQ:txtTotalRemittances': '0.00', 'frm1601EQ:txtTotalAmountDue': '750.00' } },
    { formCode: '0619E', returnPeriod: '202602', values: { 'frm0619E:txtTax14': '750.00' } }
  ]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('taxmate.alphalist.v1')!).entries)).toHaveLength(1);
});

test('generating 2307 for an existing QAP links drafts and a later month shares the same quarter', async ({ page }) => {
  await page.goto(filings + '/2307/new?period=01%2F2026');
  await fillPayee(page);
  await page.getByRole('button', { name: 'Save and download 2307' }).click();
  await keepPdfClosed(page);
  await expect(page.getByRole('link', { name: /0619-E · 01\/2026/ })).toBeVisible();
  // Simulate QAP records from before draft linking was available.
  await page.evaluate(() => localStorage.removeItem('ebirforms-created-returns-v1'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sync drafts' })).toBeVisible();
  await page.getByRole('button', { name: 'More actions for TEST CONSULTING' }).click();
  await page.getByRole('menuitem', { name: 'Generate Form 2307 for TEST CONSULTING' }).click();
  await keepPdfClosed(page);
  await expect(page.getByRole('link', { name: /0619-E · 01\/2026/ })).toBeVisible();
  const [quarter, january] = await savedReturns(page);
  await page.goto(filings + '/2307/new?period=02%2F2026');
  await fillPayee(page);
  await page.getByRole('button', { name: 'Save and download 2307' }).click();
  await keepPdfClosed(page);
  await expect(page.getByRole('link', { name: /0619-E · 02\/2026/ })).toBeVisible();
  expect(await savedReturns(page)).toMatchObject([
    { id: quarter.id, values: { 'frm1601EQ:txtTaxBase13': '30000.00', 'frm1601EQ:txtTotalAmountDue': '1500.00' } },
    january,
    { returnPeriod: '202602', values: { 'frm0619E:txtTax14': '750.00' } }
  ]);
});

test('offers the desktop viewer only for a saved 2307 and opens by job ID after confirmation', async ({ page }, info) => {
  await page.goto(filings + '/2307/new?period=03%2F2026');
  await fillPayee(page);
  await page.getByRole('button', { name: 'Save and download 2307' }).click();
  await keepPdfClosed(page);
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const destination = '/tmp/taxmate/2307-certificate.pdf';
  await page.evaluate(path => {
    const events: string[] = [];
    let tries = 0;
    Object.assign(window, {
      isTauri: true,
      certificateEvents: events,
      __TAURI_INTERNALS__: {
        async invoke(command: string, args: { path?: string; bytes?: number[]; jobId?: string }) {
          if (command === 'plugin:dialog|save') {
            events.push('picker');
            return ++tries === 1 ? null : path;
          }
          if (command === 'save_certificate_pdf') {
            if (args.path !== path || String.fromCharCode(...(args.bytes ?? []).slice(0, 5)) !== '%PDF-') throw new Error('Invalid PDF');
            if (tries === 2) throw { message: 'Disk full' };
            events.push('save ' + args.jobId);
          }
          if (command === 'open_generated_pdf') {
            events.push('open ' + args.jobId);
            throw { message: 'No PDF viewer' };
          }
        }
      }
    });
  }, destination);
  const events = () => page.evaluate(() => (window as Window & { certificateEvents?: string[] }).certificateEvents!);
  const generate = async () => {
    await page.getByRole('button', { name: 'More actions for TEST CONSULTING' }).click();
    await page.getByRole('menuitem', { name: 'Generate Form 2307 for TEST CONSULTING' }).click();
  };
  await generate();
  await expect.poll(events).toEqual(['picker']);
  await expect(pdfPrompt(page)).not.toBeVisible();
  await generate();
  await expect(page.getByText('Disk full')).toBeVisible();
  await expect(pdfPrompt(page)).not.toBeVisible();
  await generate();
  await expect(pdfPrompt(page)).toContainText(destination);
  const before = await events();
  expect(before).toEqual(['picker', 'picker', 'picker', expect.stringMatching(/^save .+/)]);
  await page.screenshot({ path: info.outputPath('2307-open-dark.png'), animations: 'disabled' });
  await pdfPrompt(page).getByRole('button', { name: 'Open PDF' }).click();
  await expect(page.getByText(/Could not open Form 2307.*No PDF viewer.*2307-certificate.pdf/)).toBeVisible();
  expect(await events()).toEqual([...before, before[3].replace('save ', 'open ')]);
  await expect(pdfPrompt(page)).not.toBeVisible();
});

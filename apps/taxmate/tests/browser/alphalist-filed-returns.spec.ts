import { expect, test, type Page } from '@playwright/test';
import type { CreatedReturn, ExternalFilingEvent } from '../../src/lib/ebirforms/created-returns';
import type { SubmittedReturn } from '../../src/lib/tauri/return-history';
import { serializeLegacyXml } from '../../src/lib/legacy/xml';
import { sawtReturnRows } from '../../src/lib/forms/sawt-return-rows';

const filed = (id: string, formCode: string, returnPeriod: string, amended = false): SubmittedReturn => ({
  id, formCode, returnPeriod, amended, taxpayerName: 'Cedar Trading', tin: '9990011110012',
  submittedAt: 1794441600000, savePath: 'submitted.xml', amountDue: '0.00'
});

async function installHistory(page: Page, {
  externalFilings = [], workingReturns = [], extraReturns = [], filedXml = {}
}: {
  externalFilings?: ExternalFilingEvent[];
  workingReturns?: CreatedReturn[];
  extraReturns?: SubmittedReturn[];
  filedXml?: Record<string, string>;
} = {}) {
  await page.addInitScript(({ returns, externalFilings, workingReturns, filedXml }) => {
    const filedXmlReads: string[] = [];
    const profile = {
      id: 'cedar', taxpayerName: 'Cedar Trading', taxpayerClassification: 'N',
      tin1: '999', tin2: '001', tin3: '111', branchCode: '00012', rdoCode: '039',
      address: '', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
    };
    Object.assign(window, {
      isTauri: true,
      filedXmlReads,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback: () => 1,
        async invoke(command: string, args?: { data?: unknown; id?: string; sqliteOnly?: boolean }) {
          if (command === 'desktop_platform') return 'macos';
          if (command === 'list_taxpayer_profiles') return [profile];
          if (command === 'list_submitted_returns') return args?.sqliteOnly ? returns : [];
          if (command === 'read_filed_return_xml' && args?.id) {
            filedXmlReads.push(args.id);
            if (filedXml[args.id]) return { filename: 'filed.xml', xml: filedXml[args.id] };
          }
          if (command === 'load_working_returns') {
            const updatedFilings = JSON.parse(localStorage.getItem('alpha-external-test') ?? 'null');
            return { version: 1, returns: workingReturns, archivedTaxpayerIds: [], externalFilings: updatedFilings ?? externalFilings };
          }
          if (command === 'alphalist_load_workspace') {
            const revision = localStorage.getItem('alpha-test') ?? 'null';
            return { data: JSON.parse(revision), revision };
          }
          if (command === 'alphalist_save_workspace') {
            const revision = JSON.stringify(args?.data);
            localStorage.setItem('alpha-test', revision);
            return revision;
          }
          if (command === 'relief_load_workspace' || command === 'load_tin_library') return { data: null, revision: 'empty' };
          return null;
        }
      }
    });
  }, { externalFilings, workingReturns, filedXml, returns: [
    filed('eq', '1601EQ', '2025Q2', true),
    filed('eq-duplicate', '1601EQ', '2025Q2', true),
    filed('eq-original', '1601EQ', '2025Q2'),
    filed('fq', '1601FQ', '2025Q3'),
    filed('decedent', '1621', '2025Q4'),
    filed('vat', '1600VTv2018', '202505'),
    filed('percentage', '1600PTv2018', '202506'),
    filed('compensation', '1604C', '2025'),
    filed('expanded', '1604Ev2018', '2025'),
    filed('final', '1604F', '2025'),
    { ...filed('income', '1701Qv2018', '2025Q3'), hasCreditableWithholding: true },
    { ...filed('income-zero', '1701Qv2018', '2025Q4'), hasCreditableWithholding: false },
    filed('corporate', '1702Qv2018C', '2025Q1'),
    { ...filed('corporate-snapshot', '1702Qv2018C', '2025Q1'), periodEnd: '2024-05-31', hasCreditableWithholding: true },
    filed('unsupported', '0619E', '202506'),
    { ...filed('other-branch', '1601FQ', '2025Q4'), tin: '9990011110000' },
    ...extraReturns
  ] });
}

test('automatically saves Alphalist filings from eBIRForms history', async ({ page }) => {
  await installHistory(page);
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const table = page.getByRole('region', { name: 'Filings table' });
  const amended = table.getByRole('link', { name: /^1601EQ.*Jun 2025.*Amended/ });
  await expect(amended).toBeVisible({ timeout: 15_000 });
  await expect(amended).toHaveCount(1);
  await expect(table.getByRole('link', { name: /^1601EQ.*Jun 2025.*Original/ })).toBeVisible();
  for (const form of ['1601FQ', '1621', '1600VT', '1600PT', '1604C', '1604E', '1604F']) {
    await expect(table.getByRole('link', { name: new RegExp('^' + form) })).toHaveCount(1);
  }
  await expect(table.getByRole('link', { name: /^SAWT.*1701Q.*Sep 2025/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*1701Q.*Dec 2025/ })).toHaveCount(0);
  await expect(table.getByRole('link', { name: /^SAWT.*1702Q.*May 2024/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*1702Q.*Mar 2025/ })).toHaveCount(0);
  await expect(table.getByRole('link', { name: /^0619E/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New filing', exact: true })).toHaveCount(0);
  const filingUrl = await amended.getAttribute('href');
  await page.reload();
  await expect(amended).toHaveAttribute('href', filingUrl!);
  await expect(amended).toHaveCount(1);
  await page.goto('/alphalist/filings');
  await expect(amended).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'New filing', exact: true })).toHaveCount(0);
});

test('backfills returns recorded as submitted through Legacy eBIRForms and eFPS', async ({ page }) => {
  const external = (id: string, formCode: string, returnPeriod: string): ExternalFilingEvent => ({
    id, workingCopyId: id, previousUpdatedAt: 1794441500000,
    formCode, returnPeriod, amended: false, submittedAt: 1794441600000,
    source: 'external', channel: 'legacy-ebirforms', tin: '999001111', branch: '00012'
  });
  const percentage = external('legacy-percentage', '2551Qv2018', '2025Q1');
  await installHistory(page, {
    extraReturns: [filed('older-vat', '2550Qv2024', '2025Q2')],
    filedXml: {
      'older-vat': '<div>frm2550qv2024:creditableVat=0.01frm2550qv2024:creditableVat=</div>'
    },
    workingReturns: [{
      id: percentage.workingCopyId, taxpayerId: 'cedar', formCode: percentage.formCode,
      returnPeriod: percentage.returnPeriod, status: 'Submitted', finalFlag: '1',
      submissionChannel: percentage.channel, updatedAt: percentage.submittedAt,
      submittedAt: percentage.submittedAt, values: { 'frm2551Qv2018:txt15': '0.01' }
    }],
    externalFilings: [
      external('legacy-qap', '1601EQ', '2025Q4'),
      { ...external('legacy-qap-duplicate', '1601EQ', '2025Q2'), amended: true },
      { ...external('other-branch', '1601EQ', '2025Q1'), branch: '00000' },
      { ...external('efps-annual', '1604Ev2018', '2024'), channel: 'efps' },
      percentage,
      {
        ...external('legacy-sawt', '1701Qv2018', '2025Q1'),
        snapshot: { version: 1, identity: {}, fields: { 'frm1701q:txt58A': '1,250.00' } }
      },
      {
        ...external('legacy-sawt-carried-credit', '1701Qv2018', '2025Q2'),
        snapshot: { version: 1, identity: {}, fields: { 'frm1701q:txt57A': '1,250.00', 'frm1701q:txt58A': '0.00' } }
      }
    ]
  });
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const table = page.getByRole('region', { name: 'Filings table' });
  const qap = table.getByRole('link', { name: /^1601EQ.*Dec 2025.*Original/ });
  await expect(table).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Rows per page' }).click();
  await page.getByRole('menuitemradio', { name: '24 per page' }).click();
  await expect(qap).toBeVisible();
  await expect(table.getByRole('link', { name: /^1604E.*2024/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*1701Q.*Mar 2025/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*2551Q.*Mar 2025/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*2550Q.*Jun 2025/ })).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { filedXmlReads?: string[] }).filedXmlReads)).toEqual([]);
  await expect(table.getByRole('link', { name: /^SAWT.*1701Q.*Jun 2025/ })).toHaveCount(0);
  await expect(table.getByRole('link', { name: /^1601EQ.*Mar 2025/ })).toHaveCount(0);
  await expect(table.getByRole('link', { name: /^1601EQ.*Jun 2025.*Amended/ })).toHaveCount(1);
  const href = await qap.getAttribute('href');
  await page.reload();
  await expect(qap).toHaveAttribute('href', href!);
});

test('expects monthly percentage tax SAWT only for periods before 2018', async ({ page }) => {
  await installHistory(page, {
    extraReturns: [
      { ...filed('historical-percentage', '2551M', '201712'), hasCreditableWithholding: true },
      { ...filed('obsolete-percentage', '2551M', '201801'), hasCreditableWithholding: true }
    ]
  });
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const table = page.getByRole('region', { name: 'Filings table' });
  await expect(table).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Rows per page' }).click();
  await page.getByRole('menuitemradio', { name: '24 per page' }).click();
  await expect(table.getByRole('link', { name: /^SAWT.*2551M.*Dec 2017/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*2551M.*Jan 2018/ })).toHaveCount(0);
});

test('loads structured VAT credit rows for the linked branch without opening archives', async ({ page }) => {
  const fields = {
    'frm2550qv2024:creditableVat': '300', txtNameWithHoldingAgent30: 'First Agency',
    txtIncomePayment30: '10000', txtTotalTaxWithHeld30: '200', txtNameWithHoldingAgent31: 'Second Agency',
    txtIncomePayment31: '5000', txtTotalTaxWithHeld31: '100'
  };
  const sawtRows = sawtReturnRows('2550Qv2024', fields, 2026);
  const otherRows = sawtReturnRows('2550Qv2024', { ...fields, txtNameWithHoldingAgent30: 'Other Agency' }, 2026);
  await installHistory(page, {
    extraReturns: [
      { ...filed('filed-vat-with-rows', '2550Qv2024', '2026Q1'), hasCreditableWithholding: true, sawtRows },
      { ...filed('filed-vat-other-branch', '2550Qv2024', '2026Q1'), tin: '99900111100013', hasCreditableWithholding: true, sawtRows: otherRows },
      { ...filed('filed-vat-other-taxpayer', '2550Qv2024', '2026Q1'), tin: '99900111200012', hasCreditableWithholding: true, sawtRows: otherRows }
    ],
    filedXml: { 'filed-vat-with-rows': serializeLegacyXml(fields) }
  });
  await page.goto('/alphalist/taxpayers/cedar/filings');
  await expect(page.getByRole('link', { name: /^SAWT.*2550Q.*Mar 2026/ })).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => (window as Window & { filedXmlReads?: string[] }).filedXmlReads)).toEqual([]);
  await page.getByRole('link', { name: /^SAWT.*2550Q.*Mar 2026/ }).click();
  const table = page.getByRole('region', { name: 'Recipient records table' });
  await expect(table.getByRole('link', { name: 'First Agency', exact: true })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Second Agency', exact: true })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Other Agency', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(table.getByRole('link', { name: 'First Agency', exact: true })).toHaveCount(1);
  await expect(table.getByRole('link', { name: 'Second Agency', exact: true })).toHaveCount(1);
});

test('keeps a saved Form 1700 SAWT visible without inferring one from salary withholding', async ({ page }) => {
  await installHistory(page, {
    extraReturns: [filed('existing-1700', '1700v2018', '2024'), filed('salary-only', '1700v2018', '2025')],
    filedXml: { 'salary-only': '<div>frm1700:txtPg2I54A=500frm1700:txtPg2I54A=</div>' }
  });
  await page.addInitScript(() => {
    if (localStorage.getItem('alpha-test')) return;
    localStorage.setItem('alpha-test', JSON.stringify({
      version: 1,
      profiles: [{
        id: 'cedar', name: 'Cedar Trading', tin: '999001111', branch: '0012', rdo: '039',
        classification: 'N', address: '', phone: '', signatory: '', firstName: '', lastName: '', middleName: ''
      }],
      filings: [{ id: 'sawt-1700', profileId: 'cedar', form: 'SAWT', year: 2024, month: 12, amended: false, sawtReturn: '1700' }],
      entries: [{ id: 'recipient', filingId: 'sawt-1700', schedule: 'D1', values: { registered_name: 'Retained agent' } }],
      recipients: []
    }));
  });
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const table = page.getByRole('region', { name: 'Filings table' });
  await expect(table).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Rows per page' }).click();
  await page.getByRole('menuitemradio', { name: '24 per page' }).click();
  await expect(table.getByRole('link', { name: /^SAWT.*1700.*2024/ })).toBeVisible();
  await expect(table.getByRole('link', { name: /^SAWT.*1700.*2025/ })).toHaveCount(0);
});

test('hides an existing SAWT filing for a zero-withholding return while preserving its records', async ({ page }) => {
  await installHistory(page);
  await page.addInitScript(() => {
    if (localStorage.getItem('alpha-test')) return;
    localStorage.setItem('alpha-test', JSON.stringify({
      version: 1,
      profiles: [{
        id: 'cedar', name: 'Cedar Trading', tin: '999001111', branch: '0012', rdo: '039',
        classification: 'N', address: '', phone: '', signatory: '', firstName: '', lastName: '', middleName: ''
      }],
      filings: [{ id: 'sawt-zero', profileId: 'cedar', form: 'SAWT', year: 2025, month: 12, amended: false, sawtReturn: '1701Q' }],
      entries: [{ id: 'recipient', filingId: 'sawt-zero', schedule: 'D1', values: { registered_name: 'Retained recipient' } }],
      recipients: [],
      syncedReturnIds: ['income-zero']
    }));
  });
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const table = page.getByRole('region', { name: 'Filings table' });
  await expect(table.getByRole('link', { name: /^SAWT.*1701Q.*Sep 2025/ })).toBeVisible({ timeout: 15_000 });
  await expect(table.getByRole('link', { name: /^SAWT.*1701Q.*Dec 2025/ })).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alpha-test')!));
  expect(saved.filings).toContainEqual(expect.objectContaining({ id: 'sawt-zero' }));
  expect(saved.entries).toContainEqual(expect.objectContaining({ id: 'recipient', filingId: 'sawt-zero' }));
});

test('keeps an existing filing and does not recreate it after deletion', async ({ page }) => {
  const external: ExternalFilingEvent = {
    id: 'external-eq', workingCopyId: 'return-eq', previousUpdatedAt: 1794441500000,
    formCode: '1601EQ', returnPeriod: '2025Q2', amended: true, submittedAt: 1794441600000,
    source: 'external', channel: 'legacy-ebirforms', tin: '999001111', branch: '00012'
  };
  await installHistory(page, { externalFilings: [external] });
  await page.addInitScript(() => {
    if (localStorage.getItem('alpha-test')) return;
    localStorage.setItem('alpha-test', JSON.stringify({
      version: 1,
      profiles: [{
        id: 'cedar', name: 'Cedar Trading', tin: '999001111', branch: '0012', rdo: '039',
        classification: 'N', address: '', phone: '', signatory: '', firstName: '', lastName: '', middleName: ''
      }],
      filings: [{ id: 'existing-eq', profileId: 'cedar', form: '1601EQ', year: 2025, month: 6, amended: true, archived: true }],
      entries: [{ id: 'recipient', filingId: 'existing-eq', schedule: 'D1', values: { registered_name: 'Existing recipient' } }],
      recipients: []
    }));
  });
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const existing = page.getByRole('link', { name: /^1601EQ.*Jun 2025.*Archived/ });
  await expect(existing).toHaveAttribute('href', '/alphalist/taxpayers/cedar/filings/existing-eq', { timeout: 15_000 });
  await page.goto('/alphalist/taxpayers/cedar/filings/existing-eq');
  await expect(page.getByRole('region', { name: 'Recipient records table' }).getByText('Existing recipient', { exact: true })).toBeVisible();
  await page.goto('/alphalist/taxpayers/cedar/filings');
  const row = page.getByRole('row').filter({ has: existing });
  await row.getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog', { name: 'Delete filing?' }).getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await expect(existing).toHaveCount(0);
  await page.evaluate(event => {
    const correction = { ...event, id: 'external-eq-correction', supersedesId: event.id, submittedAt: event.submittedAt + 1 };
    localStorage.setItem('alpha-external-test', JSON.stringify([event, correction]));
  }, external);
  await page.reload();
  await expect(page.getByRole('link', { name: /^1601EQ.*Jun 2025.*Original/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^1601EQ.*Jun 2025.*(Archived|Amended)/ })).toHaveCount(0);
});

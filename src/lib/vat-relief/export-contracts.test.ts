import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { CFB, read, utils, write } from 'xlsx';
import { fiscalPeriodForMonth, fiscalQuarterMonths, fiscalQuarterOptions, fiscalYearLabel, monthEndDate } from './fiscal-period';
import { buildLibroVatZip } from './libro-dat';
import { listingWorkbookTemplate, previewListingWorkbook } from './listing-workbook';
import { exportDat, cleanOwner, cleanRow, freshWorkspace, emptyMonth, monthKey, displayMonth, displayName, localMonth, peso, totals } from './relief';
import { vatListingHref, vatListingKind, vatListingsHref } from './routes';
import type { ReliefWorkspace } from '$lib/profiles/linked-taxpayers';

const owner = { id: 'owner', ...cleanOwner({ tin: '001234563', registered: 'Café Taxpayer', trade: 'Test & Co', rdo: '040', address1: 'Street', start: '11' }) };
const counterparty = { tin: '999002222', registered: 'Café Customer' };
const person = { tin: '999002333', first: 'Ada', last: 'Luna', middle: 'S', address2: 'City' };

function quarterWorkspace(): ReliefWorkspace {
  const workspace = freshWorkspace();
  workspace.owners.push(owner);
  const rows = [
    { ...counterparty, taxable: '100.50', vat: '12.06' },
    { ...counterparty, taxable: '-0.50', vat: '-0.06' },
    { ...person, taxable: '1.00', vat: '0.12' }
  ];
  workspace.months[monthKey(owner, '2025-11', 'S')] = {
    ...emptyMonth(), rows: rows.map((row, index) => ({ id: String(index), ...cleanRow('S', row, owner.tin) }))
  };
  workspace.months[monthKey(owner, '2026-01', 'P')] = {
    ...emptyMonth(), noncreditable: '1.00',
    rows: [person, counterparty].map((row, index) => ({
      id: String(index), ...cleanRow('P', { ...row, services: '25.50', vat: '3.06' }, owner.tin)
    }))
  };
  return workspace;
}

it('preserves quarterly DAT and worksheet XML bytes with grouped sales, purchases and credits', async () => {
  const { name, bytes } = await buildLibroVatZip(quarterWorkspace(), owner, '2026', '1');
  expect(name).toBe('vat-relief-2025-11-2026-01.zip');
  const archive = CFB.read(bytes, { type: 'array' });
  const digests: Record<string, string> = {};
  for (const file of archive.FileIndex) {
    if (file.name.endsWith('.DAT')) {
      digests[file.name] = createHash('sha256').update(file.content).digest('hex');
    } else if (file.name.endsWith('.xlsx')) {
      const book = CFB.read(file.content, { type: 'array' });
      for (const part of book.FileIndex.filter((part: { name: string }) => /^sheet\d+\.xml$/.test(part.name))) {
        digests[file.name + '/' + part.name] = createHash('sha256').update(part.content).digest('hex');
      }
      const { Sheets } = read(file.content, { type: 'array' });
      expect(Sheets.SALES.K19).toMatchObject({ f: 'SUM(K15:K16)', v: 113.12 });
      expect(Sheets.PURCHASES.M19).toMatchObject({ f: 'SUM(M15:M16)', v: 6.12 });
    }
  }
  expect(digests).toMatchInlineSnapshot(`
    {
      "001234563P012026.DAT": "56d9d2cee0035664aad4ba340ad8546c51a563703f73e9e8a62c475a4ba0d397",
      "001234563S112025.DAT": "b1b955b8ebe733f09c41010259c7c71d3544f3991ed05e4f0e38133e3da20b38",
      "11302025-01312026.xlsx/sheet1.xml": "a5ea6c0d6cc63a81ff7ce3de288a80200e0c974060675e3b531aa39d36a4ffc9",
      "11302025-01312026.xlsx/sheet2.xml": "063418898e95f6124a085f987724386634f052596f00ea0a8470f99f2ae20d1f",
    }
  `);
});

it('reports a bad quarter, empty quarter, contradictory identity, or invalid VAT bucket before shipping a ZIP', async () => {
  const workspace = quarterWorkspace();
  await expect(buildLibroVatZip(workspace, owner, '2026', '5')).rejects.toThrow('Choose a valid fiscal year and quarter.');
  await expect(buildLibroVatZip(workspace, owner, '2026', '3')).rejects.toThrow('No sales or purchases entries for this quarter.');
  const sale = workspace.months[monthKey(owner, '2025-11', 'S')];
  sale.rows[1].registered = 'Different name';
  await expect(buildLibroVatZip(workspace, owner, '2026', '1')).rejects.toThrow('Sales · November 2025. Review conflicting counterparty details');
  sale.rows[1].registered = counterparty.registered;
  workspace.months[monthKey(owner, '2026-01', 'P')].noncreditable = '9.00';
  await expect(buildLibroVatZip(workspace, owner, '2026', '1')).rejects.toThrow('Noncreditable input VAT');
});

it.each(['S', 'P', 'I', 'V'] as const)('builds and reads the %s workbook template and rejects formula input', kind => {
  const { buffer } = listingWorkbookTemplate(kind);
  const workbook = read(buffer, { type: 'array', cellNF: true });
  const sheetName = workbook.SheetNames[1];
  expect(workbook.SheetNames[0]).toBe('Instructions');
  expect(workbook.Sheets.Instructions.A7.v).toBe('Column');
  const empty = previewListingWorkbook(kind, owner.tin, new Uint8Array(buffer));
  expect(empty.errors[0]).toMatchObject({ rowNumber: 2, message: 'Enter at least one listing entry.' });
  const sheet = workbook.Sheets[sheetName];
  sheet.A2 = { t: 'n', v: 1, f: '1+0' };
  const invalid = previewListingWorkbook(kind, owner.tin, new Uint8Array(write(workbook, { type: 'array', bookType: 'xlsx' })));
  expect(invalid.errors[0]).toMatchObject({ rowNumber: 2, message: 'Paste the value from this formula.' });
  expect(invalid.willCreate).toBe(0);
});

it('preserves leading-zero text, validates rows, and rejects mixed-validity workbook imports', () => {
  const { buffer } = listingWorkbookTemplate('S');
  const workbook = read(buffer, { type: 'array', cellNF: true });
  const sheet = workbook.Sheets.Sales;
  utils.sheet_add_aoa(sheet, [['001002003', '009', 'Customer'], ['invalid', '', 'Other']], { origin: 'A2' });
  const preview = previewListingWorkbook('S', owner.tin, new Uint8Array(write(workbook, { type: 'array', bookType: 'xlsx' })));
  expect(preview.totalRows).toBe(2);
  expect(preview.rows[0]).toMatchObject({ tin: '001002003', branch: '00009' });
  expect(preview.errors).toEqual([{ rowNumber: 3, field: 'Entry', message: 'Enter a 9-digit counterparty TIN.' }]);
  expect(preview.canImport).toBe(false);
});

it('round-trips every fiscal month and quarter including leap-day and calendar-year boundaries', () => {
  for (let start = 1; start <= 12; start++) {
    const options = fiscalQuarterOptions(start);
    expect(options).toHaveLength(4);
    for (const { value, label } of options) {
      const months = fiscalQuarterMonths('2024', value, start);
      expect(months).toHaveLength(3);
      expect(label).toContain(displayMonth(months[0]).split(' ')[0]);
      for (const month of months) expect(fiscalPeriodForMonth(month, start)).toEqual({ year: '2024', quarter: value });
    }
  }
  expect(monthEndDate('2024-02')).toBe('02/29/2024');
  expect(fiscalYearLabel('2024', 1)).toBe('2024');
  expect(fiscalYearLabel('2024', 11)).toBe('2023–2024');
});

it('keeps all listing route names, new-listing targets, and unknown route behavior', () => {
  for (const [name, kind] of [['sales', 'S'], ['purchases', 'P'], ['importations', 'I'], ['nonresident-services', 'V']] as const) {
    expect(vatListingKind(name)).toBe(kind);
    const path = '/vat-relief/taxpayers/owner/listings/2025-02/' + name;
    expect(vatListingHref('owner', '2025-02', kind)).toBe(path);
    expect(vatListingHref('owner', '2025-02', kind, true)).toBe(path + '?new=true');
  }
  expect(vatListingKind('unknown')).toBeUndefined();
  expect(vatListingsHref('owner')).toBe('/vat-relief/taxpayers/owner/listings');
});

it('keeps the Manila month boundary, signed peso formatting, and listing VAT totals', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2024-01-31T16:15:00Z'));
    expect(localMonth()).toBe('2024-02');
  } finally {
    vi.useRealTimers();
  }
  expect(displayName(person)).toBe('Luna Ada S');
  expect(peso(-123456789n)).toBe('₱-1,234,567.89');
  expect(totals('S', [{ exempt: '5.50', zero: '2', taxable: '-1.11', vat: '-0.13' }])).toEqual({
    base: -111n, vat: -13n, net: 639n, exempt: 550n, zero: 200n
  });
});

it('sorts consolidated sales by name and importations by assessment date and numeric entry', () => {
  const sales = exportDat(owner, '2024-02', 'S', {
    rows: [{ ...counterparty, registered: 'Z', taxable: '1' }, { ...person, registered: 'A', taxable: '2' }]
  }).split('\r\n');
  expect(sales[1]).toContain('"A"');
  expect(sales[2]).toContain('"Z"');
  const common = { registered: 'Seller', imported: '2024-02-01', assessment: '2024-02-02', country: 'Japan' };
  const imports = exportDat(owner, '2024-02', 'I', { rows: [
    { ...common, entry: '10' }, { ...common, entry: '2' }, { ...common, assessment: '2024-02-01', entry: '99' }
  ] }).split('\r\n');
  expect(imports.slice(1, 4).map(line => line.split(',')[2])).toEqual(['"99"', '"2"', '"10"']);
  expect(() => cleanRow('S', { ...counterparty, taxable: '1.234' }, owner.tin)).toThrow(/Use up to 11 digits and 2 decimal places/);
});

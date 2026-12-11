import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { readWorkbook, writeWorkbook } from 'minkexcel';
import { fiscalPeriodForMonth, fiscalQuarterMonths, fiscalQuarterOptions, fiscalYearLabel, monthEndDate } from '#lib/vat-relief/fiscal-period.ts';
import { buildLibroVatZip } from '#lib/vat-relief/libro-dat.ts';
import { listingWorkbookTemplate, previewListingWorkbook } from '#lib/vat-relief/listing-workbook.ts';
import { exportDat, cleanOwner, cleanRow, freshWorkspace, emptyMonth, monthKey, displayMonth, displayName, localMonth, peso, totals } from '#lib/vat-relief/relief.ts';
import { vatListingHref, vatListingKind, vatListingsHref } from '#lib/vat-relief/routes.ts';
import type { ReliefWorkspace } from '#lib/profiles/linked-taxpayers.ts';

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

it('produces the expected quarterly DAT and worksheet XML with grouped sales, purchases and credits', async () => {
  const { name, bytes } = await buildLibroVatZip(quarterWorkspace(), owner, '2026', '1');
  expect(name).toBe('vat-relief-2025-11-2026-01.zip');
  const archive = unzipSync(bytes);
  const digests: Record<string, string> = {};
  for (const [path, contents] of Object.entries(archive)) {
    const name = path.split('/').at(-1)!;
    if (name.endsWith('.DAT')) {
      digests[name] = createHash('sha256').update(contents).digest('hex');
    } else if (name.endsWith('.xlsx')) {
      for (const [partPath, part] of Object.entries(unzipSync(contents))) {
        if (/^xl\/worksheets\/sheet\d+\.xml$/.test(partPath)) {
          digests[name + '/' + partPath.split('/').at(-1)] = createHash('sha256').update(part).digest('hex');
        }
      }
      const workbook = await readWorkbook(contents);
      expect(workbook.getWorksheet('SALES')!.getCell('K19').value).toMatchObject({ formula: 'SUM(K15:K16)', result: 113.12 });
      expect(workbook.getWorksheet('PURCHASES')!.getCell('M19').value).toMatchObject({ formula: 'SUM(M15:M16)', result: 6.12 });
    }
  }
  expect(digests).toMatchInlineSnapshot(`
    {
      "001234563P012026.DAT": "56d9d2cee0035664aad4ba340ad8546c51a563703f73e9e8a62c475a4ba0d397",
      "001234563S112025.DAT": "b1b955b8ebe733f09c41010259c7c71d3544f3991ed05e4f0e38133e3da20b38",
      "11302025-01312026.xlsx/sheet1.xml": "528df9b1c74d365ed7fbc8739f6562622fcdbf723fa3878f13ee07d4bed3d8bd",
      "11302025-01312026.xlsx/sheet2.xml": "ff7cf1dfd97a09a761ad0688c440d0e5d0cf9606881d163393f9616908696972",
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

it.each(['S', 'P', 'I', 'V'] as const)('builds and reads the %s workbook template and rejects formula input', async kind => {
  const { buffer } = await listingWorkbookTemplate(kind);
  const workbook = await readWorkbook(buffer, { preservePresentation: true });
  const [instructions, sheet] = workbook.worksheets;
  expect(instructions.name).toBe('Instructions');
  expect(instructions.getCell('A7').value).toBe('Column');
  expect(sheet.getCell(kind === 'V' ? 'L2' : 'A2').numFmt).toBe('@');
  const empty = await previewListingWorkbook(kind, owner.tin, buffer);
  expect(empty.errors[0]).toMatchObject({ rowNumber: 2, message: 'Enter at least one listing entry.' });
  sheet.getCell('A2').value = { formula: '1+0', result: 1 };
  const invalid = await previewListingWorkbook(kind, owner.tin, await writeWorkbook(workbook));
  expect(invalid.errors[0]).toMatchObject({ rowNumber: 2, message: 'Paste the value from this formula.' });
  expect(invalid.willCreate).toBe(0);
});

it('preserves leading-zero text, validates rows, and rejects mixed-validity workbook imports', async () => {
  const { buffer } = await listingWorkbookTemplate('S');
  const workbook = await readWorkbook(buffer);
  const sheet = workbook.getWorksheet('Sales')!;
  sheet.getRow(2).values = ['001002003', '009', 'Customer'];
  sheet.getRow(3).values = ['invalid', '', 'Other'];
  const preview = await previewListingWorkbook('S', owner.tin, await writeWorkbook(workbook));
  expect(preview.totalRows).toBe(2);
  expect(preview.rows[0]).toMatchObject({ tin: '001002003', branch: '00009' });
  expect(preview.errors).toEqual([{ rowNumber: 3, field: 'Entry', message: 'Enter a 9-digit counterparty TIN.' }]);
  expect(preview.canImport).toBe(false);
});

it('enforces the listing row limit even when entry rows are sparse', async () => {
  const { buffer } = await listingWorkbookTemplate('S');
  const workbook = await readWorkbook(buffer);
  const sheet = workbook.getWorksheet('Sales')!;
  sheet.getCell('C10001').value = 'Last allowed row';
  const withinLimit = await previewListingWorkbook('S', owner.tin, await writeWorkbook(workbook));
  expect(withinLimit.willCreate).toBe(1);

  sheet.getCell('C10002').value = 'Beyond the row limit';
  const overLimit = await previewListingWorkbook('S', owner.tin, await writeWorkbook(workbook));
  expect(overLimit.errors).toEqual([
    { rowNumber: 1, field: 'Worksheet', message: 'Use up to 10,000 entry rows per workbook.' }
  ]);
});

const legacyListings = new URL('./fixtures/legacy-vat-listings.xls', import.meta.url);

it('imports formatted identifiers and both styled and bare serial dates from a 1904 Excel workbook', async () => {
  const preview = await previewListingWorkbook('I', owner.tin, await readFile(legacyListings));

  expect(preview.canImport).toBe(true);
  expect(preview.rows[0]).toMatchObject({
    entry: '0000000123', assessment: '2024-02-29', imported: '2024-02-28'
  });
});

it('rejects a styled number for the nonexistent February 29, 1900', async () => {
  const { buffer } = await listingWorkbookTemplate('I');
  const workbook = await readWorkbook(buffer);
  const sheet = workbook.getWorksheet('Importations')!;
  sheet.getRow(2).values = ['001', 59, 'Supplier', '1900-02-28', 'Japan'];
  sheet.getRow(3).values = ['002', 60, 'Supplier', '1900-02-28', 'Japan'];
  sheet.getCell('B2').numFmt = 'yyyy-mm-dd';
  sheet.getCell('B3').numFmt = 'yyyy-mm-dd';

  const preview = await previewListingWorkbook('I', owner.tin, await writeWorkbook(workbook));

  expect(preview.rows).toHaveLength(1);
  expect(preview.rows[0].assessment).toBe('1900-02-28');
  expect(preview.errors).toEqual([
    { rowNumber: 3, field: 'Entry', message: 'Assessment / release date must be a valid date.' }
  ]);
});

it('rejects an Excel 97–2003 formula with an empty cached value and reports its actual row', async () => {
  const preview = await previewListingWorkbook('S', owner.tin, await readFile(legacyListings));

  expect(preview.canImport).toBe(false);
  expect(preview.errors).toEqual([{ rowNumber: 3, field: 'VATable sales', message: 'Paste the value from this formula.' }]);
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

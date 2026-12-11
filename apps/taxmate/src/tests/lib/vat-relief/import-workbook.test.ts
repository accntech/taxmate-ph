import { readFileSync } from 'node:fs';
import { Workbook, writeWorkbook } from 'minkexcel';
import { expect, it } from 'vitest';
import { readImportWorkbook } from '#lib/spreadsheets/import-workbook.ts';

const legacy = readFileSync(new URL('./fixtures/legacy-vat-listings.xls', import.meta.url));

it('retains the displayed identifier and date system from a BIFF8 import', async () => {
  const { sheets, date1904 } = await readImportWorkbook(legacy, { sheetName: 'Importations', maxRows: 10 });
  expect(date1904).toBe(true);
  expect(sheets[0].rows[1][0]).toMatchObject({ value: 123, text: '0000000123' });
  expect(sheets[0].rows[1][1]).toMatchObject({
    value: new Date('2024-02-29T00:00:00Z'), dateSerial: 43889,
  });
  expect(sheets[0].rows[1][3]?.value).toBe(43888);
});

it('detects BIFF8 formulas that have an empty cached result', async () => {
  const { sheets } = await readImportWorkbook(legacy, { sheetName: 'Sales', maxRows: 10 });
  expect(sheets[0].rows[2][10]?.formula).toBe(true);
});

it('retains XLSX validation metadata and the worksheet extent beyond the preview', async () => {
  const workbook = new Workbook();
  workbook.properties.date1904 = true;
  workbook.addWorksheet('Instructions').getCell('A1').value = 'Use the Sales worksheet.';
  const sales = workbook.addWorksheet('Sales');
  sales.getCell('A1').value = 'Identifier';
  sales.getCell('A3').value = 123;
  sales.getCell('A3').numFmt = '00000';
  sales.getCell('B3').value = { formula: '1+2' };
  sales.getCell('C4').value = { error: '#VALUE!' };

  const result = await readImportWorkbook(await writeWorkbook(workbook), { sheetName: 'Sales', maxRows: 3 });
  expect(result.date1904).toBe(true);
  expect(result.sheets).toHaveLength(1);
  expect(result.sheets[0]).toMatchObject({ firstRow: 0, firstColumn: 0, lastRow: 3, lastColumn: 2 });
  expect(result.sheets[0].rows).toHaveLength(3);
  expect(result.sheets[0].rows[1]).toEqual([]);
  expect(result.sheets[0].rows[2]).toMatchObject([{ value: 123, text: '00123' }, { formula: true }]);
});

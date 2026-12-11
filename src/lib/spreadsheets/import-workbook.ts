import { readWorkbook, type Cell, type ReadOptions, type Worksheet } from 'minkexcel';

export type ImportCell = {
  value: string | number | boolean | Date | null;
  dateSerial?: number;
  text: string;
  formula: boolean;
  error: boolean;
};

export type ImportSheet = {
  name: string;
  rows: (ImportCell | undefined)[][];
  firstRow: number;
  firstColumn: number;
  lastRow: number;
  lastColumn: number;
};

function importCell(cell: Cell): ImportCell {
  const raw = cell.value;
  const formula = cell.legacyFormula === true
    || (raw !== null && typeof raw === 'object' && 'formula' in raw);
  const error = raw !== null && typeof raw === 'object' && 'error' in raw;
  const value = raw === null || typeof raw !== 'object' || raw instanceof Date
    ? raw
    : formula || error ? null : cell.text;
  let text = cell.text;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    const sections = cell.numFmt.split(';');
    const mask = (value === 0 && sections.length >= 3 ? sections[2] : sections[0]).trim();
    if (/^0+$/.test(mask)) text = String(value).padStart(mask.length, '0');
  }
  return { value, dateSerial: cell.importDateSerial, text, formula, error };
}

function importSheet(sheet: Worksheet, maxRows: number): ImportSheet {
  const result: ImportSheet = {
    name: sheet.name, rows: [], firstRow: -1, firstColumn: -1, lastRow: -1, lastColumn: -1,
  };
  sheet.eachRow((row, rowNumber) => {
    const rowIndex = rowNumber - 1;
    result.firstRow = result.firstRow === -1 ? rowIndex : result.firstRow;
    result.lastRow = rowIndex;
    row.eachCell((cell, columnNumber) => {
      const columnIndex = columnNumber - 1;
      if (result.firstColumn === -1 || columnIndex < result.firstColumn) result.firstColumn = columnIndex;
      if (columnIndex > result.lastColumn) result.lastColumn = columnIndex;
      if (rowNumber <= maxRows) {
        while (result.rows.length <= rowIndex) result.rows.push([]);
        result.rows[rowIndex][columnIndex] = importCell(cell);
      }
    });
  });
  return result;
}

export async function readImportWorkbook(
  bytes: Uint8Array,
  { sheetName, sheetSelection, maxRows }: {
    sheetName?: string;
    sheetSelection?: readonly (string | number)[];
    maxRows: number;
  },
): Promise<{ sheets: ImportSheet[]; date1904: boolean }> {
  const options: ReadOptions = {
    sheetSelection: sheetName === undefined ? sheetSelection : [sheetName], validationMetadata: true,
    fileBytes: 32 * 1024 * 1024, rows: Math.max(65_536, maxRows), columns: 256, cells: 1_000_000,
  };
  const workbook = await readWorkbook(bytes, options);
  return {
    sheets: workbook.worksheets.map(sheet => importSheet(sheet, maxRows)),
    date1904: workbook.properties.date1904 === true,
  };
}

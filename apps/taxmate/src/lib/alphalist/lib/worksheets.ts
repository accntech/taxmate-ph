import { Workbook, writeWorkbook } from "minkexcel";
import {
  formFor,
  issues,
  uid,
  type Entry,
  type Filing,
} from "./domain";
import {
  alphalistDataSheet, checkWorksheetCells, filingWorksheetLabels, isBlankWorksheetRow, maxAlphalistRecords,
  readAlphalistWorkbook, readWorksheetHeader, worksheetValue, type AlphalistImportWorkbook,
} from "./worksheet-columns";
import { filingWorkbookGuide } from "./filing-workbook-guide";
import { addImportWorkbookGuide } from "./import-workbook-guide";

export function exportWorksheet(filing: Filing, entries: Entry[]) {
  const labels = filingWorksheetLabels(filing);
  const keys = [...labels.keys()].slice(1);
  const rows = [
    [...labels.values()],
    ...entries.map(({ schedule, values }) => [
      schedule,
      ...keys.map((key) => values[key] || ""),
    ]),
  ];
  const workbook = new Workbook();
  if (!entries.length) {
    addImportWorkbookGuide(workbook, filingWorkbookGuide(filing, alphalistDataSheet, labels));
  }
  const sheet = workbook.addWorksheet(alphalistDataSheet);
  sheet.addRows(rows);
  rows[0].forEach((name, index) => {
    sheet.getColumn(index + 1).width = Math.max(13, name.length + 4);
  });
  sheet.autoFilter = { from: "A1", to: sheet.getCell(rows.length, labels.size).address };
  if (!entries.length) {
    const formattedRows = 250;
    for (const key of ["tin", "branch_code"]) {
      const index = keys.indexOf(key);
      if (index === -1) continue;
      for (let row = 2; row <= formattedRows + 1; row++) {
        const cell = sheet.getCell(row, index + 2);
        cell.value = "";
        cell.numFmt = "@";
      }
    }
  }
  return writeWorkbook(workbook);
}

export async function importWorksheet(filing: Filing, bytes: Uint8Array): Promise<Entry[]> {
  const { entries, errors } = previewWorksheet(filing, await readAlphalistWorkbook(bytes));
  if (errors.length) {
    const firstRow = errors[0].rowNumber;
    throw new Error(`Worksheet row ${firstRow}: ${errors.filter(error => error.rowNumber === firstRow).map(error => error.message).join(" ")}`);
  }
  return entries;
}

export function previewWorksheet(filing: Filing, workbook: AlphalistImportWorkbook) {
  const sheet = workbook.sheets.find(sheet => sheet.name === alphalistDataSheet) ?? workbook.sheets[0];
  if (!sheet || sheet.lastRow < 0)
    throw new Error("The workbook has no Alphalist records sheet.");
  const labels = filingWorksheetLabels(filing);
  if (
    sheet.firstRow !== 0 ||
    sheet.firstColumn !== 0 ||
    sheet.lastRow > maxAlphalistRecords ||
    sheet.lastColumn >= labels.size
  )
    throw new Error(
      "Use the Alphalist worksheet template with up to 10,000 records.",
    );
  const header = readWorksheetHeader(sheet, labels);
  if (
    header[0] !== "schedule" ||
    new Set(header).size !== header.length ||
    header.includes("")
  )
    throw new Error(
      "Use the worksheet template downloaded from this filing. The first column must be Schedule.",
    );
  checkWorksheetCells(sheet);
  const entries: Entry[] = [];
  const errors: { rowNumber: number; field: string; message: string }[] = [];
  for (let rowIndex = 1; rowIndex < sheet.rows.length; rowIndex++) {
    const row = sheet.rows[rowIndex];
    if (isBlankWorksheetRow(row)) continue;
    const values: Record<string, string> = {};
    for (const [n, key] of header.slice(1).entries()) {
      values[key] = worksheetValue(row[n + 1]);
    }
    if (/^\d{1,4}$/.test(values.branch_code || ""))
      values.branch_code = values.branch_code.padStart(4, "0");
    const entry = {
      id: uid(),
      filingId: filing.id,
      schedule: worksheetValue(row[0]).trim().toUpperCase(),
      values,
    };
    const fieldErrors: Record<string, string> = {};
    const problems = issues(entry, filing, fieldErrors);
    if (problems.length) {
      for (const message of new Set(problems)) {
        const key = Object.keys(fieldErrors).find(key => fieldErrors[key] === message);
        const field = formFor(filing).schedules.find(schedule => schedule.id === entry.schedule)
          ?.fields.find(field => field.key === key)?.label;
        errors.push({ rowNumber: rowIndex + 1, field: field ?? "Record", message });
      }
    } else {
      entries.push(entry);
    }
  }
  return { entries, errors, totalRows: entries.length + new Set(errors.map(error => error.rowNumber)).size };
}

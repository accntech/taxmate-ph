import { compensationFieldLabels } from "./compensation-entry-layout";
import { formFor, type Filing } from "./domain";
import { readImportWorkbook, type ImportCell, type ImportSheet } from "../../spreadsheets/import-workbook";

export const maxAlphalistRecords = 10_000;
export const alphalistDataSheet = "Alphalist records";

export function readAlphalistWorkbook(bytes: Uint8Array, additionalSheets: readonly string[] = []) {
  return readImportWorkbook(bytes, {
    maxRows: maxAlphalistRecords + 2,
    sheetSelection: [0, alphalistDataSheet, ...additionalSheets],
  });
}

export type AlphalistImportWorkbook = Awaited<ReturnType<typeof readAlphalistWorkbook>>;

const fieldLabels: Record<string, string> = {
  address1: "Address line 1",
  address2: "Address line 2",
};

const compensationLabels: Record<string, string> = {
  ...compensationFieldLabels(false),
  nontax_basic_sal: "Present employer non-taxable basic salary or statutory minimum wage",
  pres_nontax_basic_smw_month: "Present employer monthly statutory minimum wage",
  pres_nontax_basic_smw_year: "Present employer annual statutory minimum wage",
  prev_nontax_basic_smw: "Previous employer non-taxable basic salary or statutory minimum wage",
};

export function filingWorksheetLabels(filing: Pick<Filing, "form">) {
  const labels = new Map<string, string>([["schedule", "Schedule"]]);
  const overrides = filing.form === "1604C" ? compensationLabels : fieldLabels;
  for (const schedule of formFor(filing).schedules) {
    for (const { key, label } of schedule.fields) {
      labels.set(key, overrides[key] ?? label);
    }
  }
  return labels;
}

export function readWorksheetHeader(sheet: ImportSheet, labels: ReadonlyMap<string, string>) {
  const keys = new Map<string, string>();
  for (const [key, label] of labels) {
    keys.set(key, key);
    keys.set(label, key);
  }
  return Array.from({ length: sheet.lastColumn + 1 }, (_, index) =>
    keys.get(String(sheet.rows[0]?.[index]?.value ?? "").trim()) ?? "");
}

export function checkWorksheetCells(sheet: ImportSheet) {
  for (const [rowIndex, row] of sheet.rows.entries()) {
    for (const [columnIndex, cell] of row.entries()) {
      if (!cell?.formula && !cell?.error) continue;
      let letters = "";
      for (let column = columnIndex + 1; column > 0; column = Math.floor((column - 1) / 26)) {
        letters = String.fromCharCode(65 + (column - 1) % 26) + letters;
      }
      throw new Error(`Cell ${letters}${rowIndex + 1} has a formula or error. Paste the resulting values before importing.`);
    }
  }
}

export function isBlankWorksheetRow(row: (ImportCell | undefined)[]) {
  return row.every(cell => cell?.value == null || cell.value === "");
}

export function worksheetValue(cell: ImportCell | undefined) {
  const value = cell?.value ?? "";
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
}

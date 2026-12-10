import { read, utils, write } from "xlsx";
import {
  formFor,
  issues,
  uid,
  type Entry,
  type Filing,
} from "./domain";
import { filingWorksheetLabels, readWorksheetHeader } from "./worksheet-columns";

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
  const sheet = utils.aoa_to_sheet(rows);
  sheet["!cols"] = rows[0].map((name) => ({
    wch: Math.max(13, name.length + 4),
  }));
  sheet["!autofilter"] = { ref: sheet["!ref"]! };
  const workbook = utils.book_new();
  if (!entries.length) {
    const formattedRows = 250;
    for (const key of ["tin", "branch_code"]) {
      const column = keys.indexOf(key) + 1;
      if (!column) continue;
      for (let row = 1; row <= formattedRows; row++) {
        sheet[utils.encode_cell({ r: row, c: column })] = { t: "s", v: "", z: "@" };
      }
    }
    sheet["!ref"] = utils.encode_range({ r: 0, c: 0 }, { r: formattedRows, c: keys.length });
    const instructions = utils.aoa_to_sheet([
      [`Form ${filing.form} import instructions`],
      ["Enter one recipient record per row starting at row 2 on Alphalist records."],
      ["Keep the column names. Use Excel text format for TIN and branch code so leading zeros are retained."],
      ["Enter dates as YYYY-MM-DD and amounts with up to two decimal places. Paste values in place of formulas."],
      ["An import appends records. Importing the same workbook again creates duplicates."],
      [],
      ["Schedule", "Column"],
      ...formFor(filing).schedules.flatMap(schedule =>
        schedule.fields.map(field => [schedule.id, labels.get(field.key)]),
      ),
    ]);
    instructions["!merges"] = Array.from({ length: 5 }, (_, row) =>
      utils.decode_range(`A${row + 1}:B${row + 1}`));
    instructions["!cols"] = [{ wch: 18 }, { wch: 82 }];
    utils.book_append_sheet(workbook, instructions, "Instructions");
  }
  utils.book_append_sheet(workbook, sheet, "Alphalist records");
  const bytes: ArrayBuffer = write(workbook, {
    type: "array",
    bookType: "xlsx",
    compression: true,
  });
  return new Uint8Array(bytes);
}

export function importWorksheet(filing: Filing, bytes: Uint8Array): Entry[] {
  const { entries, errors } = previewWorksheet(filing, bytes);
  if (errors.length) {
    const firstRow = errors[0].rowNumber;
    throw new Error(`Worksheet row ${firstRow}: ${errors.filter(error => error.rowNumber === firstRow).map(error => error.message).join(" ")}`);
  }
  return entries;
}

export function previewWorksheet(filing: Filing, bytes: Uint8Array) {
  const maxRows = 10000;
  const workbook = read(bytes, {
    type: "array",
    sheetRows: maxRows + 2,
    cellDates: true,
    cellFormula: true,
    cellHTML: false,
    sheets: [0, "Alphalist records"],
  });
  const sheet = workbook.Sheets["Alphalist records"] ?? workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.["!ref"])
    throw new Error("The workbook has no Alphalist records sheet.");
  const range = utils.decode_range(sheet["!fullref"] ?? sheet["!ref"]);
  const labels = filingWorksheetLabels(filing);
  if (
    range.s.r !== 0 ||
    range.s.c !== 0 ||
    range.e.r > maxRows ||
    range.e.c >= labels.size
  )
    throw new Error(
      "Use the Alphalist worksheet template with up to 10,000 records.",
    );
  const data = utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: true,
  });
  const [head, ...rows] = data;
  const header = readWorksheetHeader(head, labels);
  if (
    header[0] !== "schedule" ||
    new Set(header).size !== header.length ||
    header.includes("")
  )
    throw new Error(
      "Use the worksheet template downloaded from this filing. The first column must be Schedule.",
    );
  for (const [address, cell] of Object.entries(sheet)) {
    if (
      !address.startsWith("!") &&
      cell &&
      typeof cell === "object" &&
      ("f" in cell || "F" in cell || cell.t === "e")
    )
      throw new Error(
        `Cell ${address} has a formula or error. Paste the resulting values before importing.`,
      );
  }
  const entries: Entry[] = [];
  const errors: { rowNumber: number; field: string; message: string }[] = [];
  for (const [index, row] of rows.entries()) {
    if (row.every((value) => value === "")) continue;
    const values: Record<string, string> = {};
    for (const [n, key] of header.slice(1).entries()) {
      const value = row[n + 1] ?? "";
      values[key] =
        value instanceof Date
          ? value.toISOString().slice(0, 10)
          : String(value);
    }
    if (/^\d{1,4}$/.test(values.branch_code || ""))
      values.branch_code = values.branch_code.padStart(4, "0");
    const entry = {
      id: uid(),
      filingId: filing.id,
      schedule: String(row[0]).trim().toUpperCase(),
      values,
    };
    const fieldErrors: Record<string, string> = {};
    const problems = issues(entry, filing, fieldErrors);
    if (problems.length) {
      for (const message of new Set(problems)) {
        const key = Object.keys(fieldErrors).find(key => fieldErrors[key] === message);
        const field = formFor(filing).schedules.find(schedule => schedule.id === entry.schedule)
          ?.fields.find(field => field.key === key)?.label;
        errors.push({ rowNumber: index + 2, field: field ?? "Record", message });
      }
    } else {
      entries.push(entry);
    }
  }
  return { entries, errors, totalRows: entries.length + new Set(errors.map(error => error.rowNumber)).size };
}

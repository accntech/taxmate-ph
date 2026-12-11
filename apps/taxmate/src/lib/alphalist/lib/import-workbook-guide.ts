import type { Workbook } from "minkexcel";

export function importWorkbookGuide({
  title, dataSheet, rowInstructions, repeatImports, details,
}: {
  title: string;
  dataSheet: string;
  rowInstructions: string;
  repeatImports: string;
  details: string[][];
}) {
  return [
    [title],
    [],
    ["Start here"],
    ["1. Check the filing", "Use the taxpayer, form and period shown in the Alphalist filing where you downloaded this workbook."],
    ["2. Fill in the workbook", `Open the ${dataSheet} tab. Enter your first record in row 2.`],
    ["", rowInstructions],
    ["", "Keep the tab name and the column headings in row 1. Leave out summary rows."],
    ["", "Use the example below to see what goes in each column. Replace every example value with your own."],
    ["3. Save your work", "Save a copy as an Excel workbook (.xlsx). The limit is 10,000 records and 32 MB per file."],
    ["4. Import and review", "In the same Alphalist filing, click Import, then Choose .xlsx or .xls file. Select the saved workbook."],
    ["", "If the preview lists errors, fix those Excel rows and save. Click Pick another to load the corrected file."],
    ["", "Check how many records will be added. Click the import button showing that count, then click Done."],
    [],
    ["How to enter values"],
    ["TIN and branch code", "Set these cells to Text before typing or pasting so Excel keeps leading zeros such as 0000."],
    ["Amounts and rates", "Enter amounts like 20000.00 without a currency symbol or thousands separators."],
    ["", "Use up to two decimal places. For a 5% rate, enter 5 as a number and keep the cell in General format."],
    ["Dates", "Enter dates as YYYY-MM-DD, for example 2026-04-30."],
    ["Copying from another sheet", "In Excel, use Paste Special → Values so the cells contain results instead of formulas."],
    ["Importing again", repeatImports],
    [],
    ...details,
  ];
}

export function addImportWorkbookGuide(workbook: Workbook, rows: string[][]) {
  const sheet = workbook.addWorksheet("Instructions");
  sheet.addRows(rows);
  const firstColumn = Math.max(27, ...rows.filter(row => row.length > 1).map(row => row[0].length + 3));
  const instructionColumn = Math.max(72, ...rows.filter(row => row.length === 3).map(row => row[1].length + 3));
  [firstColumn, instructionColumn, 25].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    if (row.length === 1 || row.length === 2) {
      sheet.mergeCells(rowNumber, row.length, rowNumber, 3);
    }
  });
}

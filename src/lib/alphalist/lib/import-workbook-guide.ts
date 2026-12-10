import { utils } from "xlsx";

export function importWorkbookGuide({
  title, dataSheet, rowInstructions, repeatImports, details,
}: {
  title: string;
  dataSheet: string;
  rowInstructions: string;
  repeatImports: string;
  details: string[][];
}) {
  const rows = [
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
  const sheet = utils.aoa_to_sheet(rows);
  const firstColumn = Math.max(27, ...rows.filter(row => row.length > 1).map(row => row[0].length + 3));
  const instructionColumn = Math.max(72, ...rows.filter(row => row.length === 3).map(row => row[1].length + 3));
  sheet["!cols"] = [{ wch: firstColumn }, { wch: instructionColumn }, { wch: 25 }];
  sheet["!merges"] = rows.flatMap((row, r) =>
    row.length === 1 ? [{ s: { r, c: 0 }, e: { r, c: 2 } }]
      : row.length === 2 ? [{ s: { r, c: 1 }, e: { r, c: 2 } }] : [],
  );
  return sheet;
}

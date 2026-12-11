import { Workbook, writeWorkbook, type CellValue } from "minkexcel";

export async function workbookBuffer(sheetName: string, rows: CellValue[][]): Promise<Buffer> {
  const workbook = new Workbook();
  workbook.addWorksheet(sheetName).addRows(rows);
  return Buffer.from(await writeWorkbook(workbook));
}

export function recordsWorkbookBuffer(sheetName: string, record: Record<string, CellValue>): Promise<Buffer> {
  return workbookBuffer(sheetName, [Object.keys(record), Object.values(record)]);
}

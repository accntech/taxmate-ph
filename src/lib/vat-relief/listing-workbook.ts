import { Workbook, writeWorkbook } from 'minkexcel';
import type { ImportDialogPreview } from '#lib/components/ui/import-dialog/index.ts';
import { readImportWorkbook, type ImportCell } from '#lib/spreadsheets/import-workbook.ts';
import type { ListingField, ListingKind } from './listing-view';
import { cleanRow, lists } from './relief';

const maxRows = 10_000;
const formattedRows = 250;
const branchField: ListingField = { key: 'branch', label: 'Branch code', type: 'text', max: 5 };
const identifiers = new Set(['tin', 'branch', 'entry', 'receipt']);

function columnsFor(kind: ListingKind): ListingField[] {
	const columns = lists[kind].columns;
	return kind === 'S' || kind === 'P' ? [columns[0], branchField, ...columns.slice(1)] : columns;
}

function columnInstruction(kind: ListingKind, field: ListingField): string {
	switch (field.key) {
		case 'tin':
			return `${kind === 'P' ? 'Required' : 'Optional'}. Enter exactly 9 digits as text, including leading zeros.`;
		case 'branch':
			return 'Optional. Enter 3 to 5 digits as text. Requires a TIN. Shorter codes are padded to 5 digits.';
		case 'registered':
			return kind === 'I' ? 'Required. Enter the foreign seller’s name.' : 'Enter the organization’s registered name or fill in the individual name columns.';
		case 'last':
		case 'first':
		case 'middle':
			return 'Use for an individual when the registered name is blank.';
		case 'entry':
			return 'Required. Enter the import entry number as text, including leading zeros.';
		case 'receipt':
			return 'Required when VAT is nonzero. Enter the receipt number as text, including leading zeros.';
		case 'paid':
			return 'Required when VAT is nonzero. Enter an Excel date or YYYY-MM-DD.';
		case 'country':
		case 'nature':
			return 'Required.';
		case 'from':
		case 'to':
			return 'Required. Enter an Excel date or YYYY-MM-DD. The end date must be on or after the start date.';
		default:
			if (field.type === 'date') return 'Required. Enter an Excel date or YYYY-MM-DD.';
			if (field.type === 'amount') {
				if (field.key === 'vat') return 'Enter the actual VAT amount in pesos. A blank cell imports as zero.';
				return 'Enter the amount in pesos, with up to 2 decimals. A blank cell imports as zero.';
			}
			return 'Optional. Enter the address as a single line.';
	}
}

export async function listingWorkbookTemplate(kind: ListingKind) {
	const sheetName = lists[kind].title;
	const columns = columnsFor(kind);
	const workbook = new Workbook();
	const instructions = workbook.addWorksheet('Instructions');
	instructions.addRows([
		[`How to fill in the ${sheetName} template`],
		['1. Enter one listing entry per row in the ' + sheetName + ' sheet, starting on row 2.'],
		['2. Keep the sheet name and column headings as supplied. Leave unused cells blank.'],
		['3. Paste values only. Set identifier cells to Text before entering codes or receipt numbers.'],
		['4. Save as .xlsx and import into the intended taxpayer and month. Review the row count before importing.'],
		[],
		['Column', 'What to enter', 'Limit'],
		...columns.map(field => [
			field.label, columnInstruction(kind, field),
			field.type === 'amount' ? '11 digits + 2 decimals' : field.type === 'date' ? '' : `${field.max} characters`
		])
	]);
	for (let row = 1; row <= 5; row += 1) instructions.mergeCells(row, 1, row, 3);
	instructions.columns = [{ width: 30 }, { width: 105 }, { width: 25 }];

	const sheet = workbook.addWorksheet(sheetName);
	sheet.addRow(columns.map(({ label }) => label));
	sheet.columns = columns.map(({ label }) => ({ width: Math.max(18, label.length + 3) }));
	for (let row = 2; row <= formattedRows + 1; row += 1) {
		columns.forEach(({ key, type }, column) => {
			const format = identifiers.has(key) ? '@' : type === 'date' ? 'yyyy-mm-dd' : type === 'amount' ? '#,##0.00' : undefined;
			if (format) sheet.getCell(row, column + 1).numFmt = format;
		});
	}
	const buffer = Uint8Array.from(await writeWorkbook(workbook));
	return { buffer, filename: sheetName.toLowerCase().replaceAll(' ', '-') + '-template.xlsx' };
}

function cellValue(cell: ImportCell, field: ListingField, date1904: boolean) {
	if (cell.formula) throw new Error('Paste the value from this formula.');
	if (cell.error || typeof cell.value === 'boolean') throw new Error('Enter a valid value.');
	const value = cell.dateSerial ?? cell.value;
	if (field.type === 'date') {
		if (value instanceof Date) return value.toISOString().slice(0, 10);
		if (typeof value === 'number') {
			const days = Math.floor(value);
			if (!Number.isFinite(days) || days < 0 || days > 2_958_465) throw new Error('Enter an Excel date or YYYY-MM-DD.');
			// Excel's 1900 calendar includes two serials that are not Gregorian dates.
			if (!date1904 && days === 0) return '1900-01-00';
			if (!date1904 && days === 60) return '1900-02-29';
			const firstDay = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
			const leapDay = !date1904 && days > 60 ? 1 : 0;
			return new Date(firstDay + (days - leapDay) * 86_400_000).toISOString().split('T')[0];
		}
	}
	if (identifiers.has(field.key) && typeof value === 'number' && /^0\d+$/.test(cell.text)) return cell.text;
	return String(value ?? '').trim();
}

function hasValue(cell?: ImportCell): cell is ImportCell {
	return !!cell && (cell.formula || cell.error || String(cell.value ?? '').trim() !== '');
}

type WorkbookPreview = ImportDialogPreview & { rows: Record<string, string>[] };

function workbookError(rowNumber: number, field: string, message: string): WorkbookPreview {
	return { rows: [], totalRows: 0, errors: [{ rowNumber, field, message }], willCreate: 0, willSkipDuplicate: 0, canImport: false };
}

export async function previewListingWorkbook(kind: ListingKind, ownerTin: string, bytes: Uint8Array): Promise<WorkbookPreview> {
	const sheetName = lists[kind].title;
	if (bytes.byteLength > 32 * 1024 * 1024) return workbookError(1, 'Workbook', 'Choose a file of 32 MB or less.');
	const columns = columnsFor(kind);
	let workbook: Awaited<ReturnType<typeof readImportWorkbook>>;
	try {
		workbook = await readImportWorkbook(bytes, { sheetName, maxRows: maxRows + 2 });
	} catch {
		return workbookError(1, 'Workbook', 'Choose a readable Excel workbook.');
	}

	const sheet = workbook.sheets.find(({ name }) => name === sheetName);
	if (!sheet || sheet.lastRow < 0) return workbookError(1, 'Worksheet', `Use the ${sheetName} sheet from the blank template.`);
	if (sheet.lastRow > maxRows) return workbookError(1, 'Worksheet', `Use up to ${maxRows.toLocaleString('en-US')} entry rows per workbook.`);
	if (sheet.lastColumn >= columns.length || columns.some(({ label }, column) => sheet.rows[0]?.[column]?.value !== label)) {
		return workbookError(1, 'Column headings', `Keep the ${sheetName} template column headings and their order.`);
	}

	const rows: WorkbookPreview['rows'] = [];
	const errors: WorkbookPreview['errors'] = [];
	let totalRows = 0;
	for (let r = 1; r <= sheet.lastRow; r += 1) {
		const cells = sheet.rows[r];
		if (!cells?.some(hasValue)) continue;
		totalRows += 1;
		const values: Record<string, string> = {};
		const previousErrors = errors.length;
		columns.forEach((field, index) => {
			const cell = cells[index];
			if (!hasValue(cell)) return;
			try {
				values[field.key] = cellValue(cell, field, workbook.date1904);
			} catch (cause) {
				errors.push({ rowNumber: r + 1, field: field.label, message: (cause as Error).message });
			}
		});
		if (errors.length !== previousErrors) continue;
		try {
			rows.push(cleanRow(kind, values, ownerTin));
		} catch (cause) {
			errors.push({ rowNumber: r + 1, field: 'Entry', message: (cause as Error).message });
		}
	}
	if (!totalRows) return workbookError(2, 'Worksheet', 'Enter at least one listing entry.');
	const canImport = errors.length === 0;
	return { rows, totalRows, errors, canImport, willCreate: canImport ? rows.length : 0, willSkipDuplicate: 0 };
}

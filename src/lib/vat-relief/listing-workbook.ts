import * as Either from 'effect/Either';
import { read, SSF, utils, write, type CellObject } from 'xlsx';
import type { ImportDialogPreview } from '$lib/components/ui/import-dialog';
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

export function listingWorkbookTemplate(kind: ListingKind) {
	const sheetName = lists[kind].title;
	const columns = columnsFor(kind);
	const sheet = utils.aoa_to_sheet([columns.map(({ label }) => label)]);
	for (let row = 1; row <= formattedRows; row += 1) {
		columns.forEach(({ key, type }, col) => {
			const format = identifiers.has(key) ? '@' : type === 'date' ? 'yyyy-mm-dd' : type === 'amount' ? '#,##0.00' : undefined;
			if (format) sheet[utils.encode_cell({ r: row, c: col })] = { t: 's', v: '', z: format };
		});
	}
	sheet['!ref'] = utils.encode_range({ r: 0, c: 0 }, { r: formattedRows, c: columns.length - 1 });
	sheet['!cols'] = columns.map(({ label }) => ({ wch: Math.max(18, label.length + 3) }));

	const instructions = utils.aoa_to_sheet([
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
	instructions['!merges'] = Array.from({ length: 5 }, (_, row) => utils.decode_range(`A${row + 1}:C${row + 1}`));
	instructions['!cols'] = [{ wch: 30 }, { wch: 105 }, { wch: 25 }];

	const workbook = utils.book_new();
	utils.book_append_sheet(workbook, instructions, 'Instructions');
	utils.book_append_sheet(workbook, sheet, sheetName);
	const buffer: ArrayBuffer = write(workbook, { type: 'array', bookType: 'xlsx', compression: true });
	return { buffer, filename: sheetName.toLowerCase().replaceAll(' ', '-') + '-template.xlsx' };
}

function cellValue(cell: CellObject, field: ListingField, date1904: boolean) {
	if (cell.f || cell.F) throw new Error('Paste the value from this formula.');
	if (cell.t === 'e' || cell.t === 'b') throw new Error('Enter a valid value.');
	if (field.type === 'date' && cell.t === 'n') {
		const date = SSF.parse_date_code(Number(cell.v), { date1904 });
		if (!date) throw new Error('Enter an Excel date or YYYY-MM-DD.');
		return [String(date.y).padStart(4, '0'), String(date.m).padStart(2, '0'), String(date.d).padStart(2, '0')].join('-');
	}
	if (identifiers.has(field.key) && cell.t === 'n' && /^0\d+$/.test(cell.w ?? '')) return cell.w!;
	return String(cell.v ?? '').trim();
}

function hasValue(cell?: CellObject): cell is CellObject {
	return !!cell && (cell.f != null || cell.F != null || String(cell.v ?? '').trim() !== '');
}

type WorkbookPreview = ImportDialogPreview & { rows: Record<string, string>[] };

function workbookError(rowNumber: number, field: string, message: string): WorkbookPreview {
	return { rows: [], totalRows: 0, errors: [{ rowNumber, field, message }], willCreate: 0, willSkipDuplicate: 0, canImport: false };
}

export function previewListingWorkbook(kind: ListingKind, ownerTin: string, bytes: Uint8Array): WorkbookPreview {
	const sheetName = lists[kind].title;
	if (bytes.byteLength > 32 * 1024 * 1024) return workbookError(1, 'Workbook', 'Choose a file of 32 MB or less.');
	const columns = columnsFor(kind);
	const parsed = Either.try(() =>
		read(bytes, { type: 'array', sheets: sheetName, sheetRows: maxRows + 1, cellHTML: false, cellFormula: true })
	);
	if (Either.isLeft(parsed)) return workbookError(1, 'Workbook', 'Choose a readable Excel workbook.');
	const workbook = parsed.right;

	const sheet = workbook.Sheets[sheetName];
	if (!sheet?.['!ref']) return workbookError(1, 'Worksheet', `Use the ${sheetName} sheet from the blank template.`);
	const range = utils.decode_range(sheet['!fullref'] ?? sheet['!ref']);
	if (range.e.r > maxRows) return workbookError(1, 'Worksheet', `Use up to ${maxRows.toLocaleString('en-US')} entry rows per workbook.`);
	if (range.e.c >= columns.length || columns.some(({ label }, c) => sheet[utils.encode_cell({ r: 0, c })]?.v !== label)) {
		return workbookError(1, 'Column headings', `Keep the ${sheetName} template column headings and their order.`);
	}

	const rows: WorkbookPreview['rows'] = [];
	const errors: WorkbookPreview['errors'] = [];
	const date1904 = workbook.Workbook?.WBProps?.date1904 === true;
	let totalRows = 0;
	for (let r = 1; r <= range.e.r; r += 1) {
		const cells = columns.map((_, c) => sheet[utils.encode_cell({ r, c })] as CellObject | undefined);
		if (!cells.some(hasValue)) continue;
		totalRows += 1;
		const values: Record<string, string> = {};
		const previousErrors = errors.length;
		columns.forEach((field, index) => {
			const cell = cells[index];
			if (!hasValue(cell)) return;
			try {
				values[field.key] = cellValue(cell, field, date1904);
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

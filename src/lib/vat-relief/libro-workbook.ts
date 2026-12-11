import type { Workbook } from 'minkexcel';
import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { monthEndDate } from './fiscal-period';

const currencyFormat = '###,###,###,##0.00';
const salesHeadings = [
	'GROSS SALES', 'EXEMPT SALES', 'ZERO-RATED SALES', 'TAXABLE SALES', 'OUTPUT TAX', 'GROSS TAXABLE SALES'
];
const purchaseHeadings = [
	'GROSS PURCHASES', 'EXEMPT PURCHASES', 'ZERO-RATED PURCHASES', 'TAXABLE PURCHASES',
	'PURCHASE OF SERVICES', 'PURCHASE OF CAPITAL GOODS', 'PURCHASE OF GOODS OTHER THAN CAPITAL GOODS',
	'INPUT TAX', 'GROSS TAXABLE PURCHASE'
];

const fullName = (last: string, first: string, middle: string) =>
	[last && first ? `${last},` : last, first, middle].filter(Boolean).join(' ');

// Libro's reconciliation layout consumes the generated DAT rows, whose text fields contain no commas or quotes.
const fields = (line: string) => line.split(',').map(value => value.replace(/^"|"$/g, ''));

function datCents(value: string) {
	const negative = value.startsWith('-');
	const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
	const magnitude = BigInt(whole + fraction.padEnd(2, '0'));
	return negative ? -magnitude : magnitude;
}

function populateWorkbook(workbook: Workbook, files: { content: string }[]) {
	const owner = fields(files[0].content.split('\n', 1)[0]);
	for (const source of ['S', 'P']) {
		const sales = source === 'S';
		const sheet = workbook.addWorksheet(sales ? 'SALES' : 'PURCHASES');
		const headings = sales ? salesHeadings : purchaseHeadings;
		[10, 13, 35, 35, 40, ...headings.map(() => 14)].forEach((width, index) => {
			sheet.getColumn(index + 1).width = width;
		});
		const header = {
			A1: sales ? 'SALES TRANSACTION' : 'PURCHASE TRANSACTION',
			A2: 'RECONCILIATION OF LISTING FOR ENFORCEMENT',
			A6: `TIN : ${owner[2]}`,
			A7: `OWNER'S NAME: ${owner[3] || fullName(owner[4], owner[5], owner[6])}`,
			A8: `OWNER'S TRADE NAME : ${owner[7]}`,
			A9: `OWNER'S ADDRESS : ${[owner[8], owner[9]].filter(Boolean).join(' ')}`,
			A11: 'TAXABLE', B11: 'TAXPAYER', C11: 'REGISTERED NAME',
			D11: sales ? 'NAME OF CUSTOMER' : 'NAME OF SUPPLIER',
			E11: sales ? "CUSTOMER'S ADDRESS" : "SUPPLIER'S ADDRESS",
			A12: 'MONTH', B12: 'IDENTIFICATION', D12: '(Last Name, First Name, Middle Name)', B13: 'NUMBER'
		};
		for (const [address, value] of Object.entries(header)) sheet.getCell(address).value = value;
		headings.forEach((heading, index) => {
			sheet.getCell(11, index + 6).value = 'AMOUNT OF';
			sheet.getCell(12, index + 6).value = heading;
		});
		for (let column = 1; column <= 5 + headings.length; column++) {
			sheet.getCell(14, column).value = `(${column})`;
			for (let row = 1; row <= 14; row++) sheet.getCell(row, column).font = { bold: true, size: 10 };
		}
		let row = 15;
		const totals = headings.map(() => 0n);
		for (const file of files) {
			const [header, ...lines] = file.content.trimEnd().split('\n');
			if (fields(header)[1] !== source) continue;
			const records = lines.map(fields).sort((a, b) =>
				(sales ? a[2].localeCompare(b[2]) : 0) || a[3].localeCompare(b[3]) || a[4].localeCompare(b[4]));
			for (const record of records) {
				const amounts = record.slice(9, sales ? 13 : 15).map(datCents);
				const [exempt, zeroRated] = amounts;
				const taxable = sales ? amounts[2] : amounts[2] + amounts[3] + amounts[4];
				const vat = amounts[sales ? 3 : 5];
				const values = [exempt + zeroRated + taxable, exempt, zeroRated, taxable,
					...(sales ? [] : amounts.slice(2, 5)), vat, taxable + vat];
				const identity = [record[record.length - 1], record[2] || '   -   -   ', record[3],
					fullName(record[4], record[5], record[6]), [record[7], record[8]].filter(Boolean).join(' ')];
				identity.forEach((value, index) => {
					const cell = sheet.getCell(row, index + 1);
					cell.value = value;
					cell.font = { size: 10 };
				});
				values.forEach((value, index) => {
					const cell = sheet.getCell(row, index + 6);
					cell.value = Number(value) / 100;
					cell.numFmt = currencyFormat;
					cell.font = { size: 10 };
					totals[index] += value;
				});
				row++;
			}
		}
		const totalRow = row + 2;
		const totalLabel = sheet.getCell(totalRow, 1);
		totalLabel.value = 'Grand Total :';
		totalLabel.font = { bold: true, size: 10 };
		totals.forEach((total, index) => {
			const col = sheet.getColumn(index + 6).letter;
			const cell = sheet.getCell(totalRow, index + 6);
			cell.value = row === 15 ? 0 : { formula: `SUM(${col}15:${col}${row - 1})`, result: Number(total) / 100 };
			cell.numFmt = currencyFormat;
			cell.font = { bold: true, size: 10 };
		});
		const footer = sheet.getCell(totalRow + 2, 1);
		footer.value = 'END OF REPORT';
		footer.font = { size: 10 };
	}
}

function workbookDate(month: string) {
	return monthEndDate(month).replaceAll('/', '');
}

export function buildLibroWorkbook(files: { content: string }[], firstMonth: string, lastMonth: string) {
	return runPromiseWithCause(Effect.gen(function* () {
		const { Workbook, writeWorkbook } = yield* Effect.tryPromise(() => import('minkexcel'));
		const workbook = yield* Effect.try(() => {
			const book = new Workbook();
			populateWorkbook(book, files);
			return book;
		});
		const name = `${workbookDate(firstMonth)}-${workbookDate(lastMonth)}.xlsx`;
		const bytes = yield* Effect.tryPromise(() => writeWorkbook(workbook));
		return { name, bytes };
	}));
}

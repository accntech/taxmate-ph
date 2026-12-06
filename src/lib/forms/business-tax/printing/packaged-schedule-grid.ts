import type { ScheduleColumn } from './packaged-schedule-layout';

const fieldColumn = '[data-package-column]';
// The petroleum schedule fits fourteen fields on one portrait sheet.
const petroleumWeights = [64, 129, 100, 93, 120, 108, 70, 75, 80, 66, 60, 107, 98, 110];

function markers(cell: HTMLTableCellElement): HTMLElement[] {
	return cell.matches(fieldColumn) ? [cell] : [...cell.querySelectorAll<HTMLElement>(fieldColumn)];
}

function cellCount(row: HTMLTableRowElement): number {
	return Array.from(row.cells).reduce((total, cell) => total + cell.colSpan, 0);
}

function clearWidth(element: HTMLElement): void {
	element.removeAttribute('width');
	element.style.removeProperty('width');
}

function spreadColumns(table: HTMLTableElement, weights: number[]): void {
	if (!weights.length) return;
	for (const group of table.querySelectorAll(':scope > colgroup, :scope > col')) group.remove();
	clearWidth(table);
	for (const row of table.rows) for (const cell of row.cells) clearWidth(cell);
	const group = document.createElement('colgroup');
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	for (const weight of weights) {
		const column = document.createElement('col');
		column.style.width = `${100 * weight / total}%`;
		group.append(column);
	}
	table.insertBefore(group, table.tHead ?? table.tBodies[0] ?? table.tFoot);
	table.classList.add('packaged-schedule-grid');
}

function columnWeight(column: ScheduleColumn): number {
	const label = column.label;
	if (column.rowNumber) return 16;
	if (/^ATC$|^Alphanumeric tax code$/i.test(label)) return 66;
	if (/particulars|description|issuer|corporate stock|location|address|place of removal|name of (?:item|corp)/i.test(label)) return 165;
	if (/certificate|declaration|TCT|date|item\/product/i.test(label)) return 106;
	if (/rate|unit of measure|bracket/i.test(label)) return 84;
	if (/conjugal|exclusive/i.test(label)) return 108;
	if (/amount|value|price|due|cost|loss|gain|sales/i.test(label)) return 92;
	return 76;
}

function trimHeader(table: HTMLTableElement, count: number): void {
	const rows = [...table.tHead?.rows ?? []];
	const first = rows[0];
	if (!first) return;
	for (const cell of [...first.cells]) {
		if (cellCount(first) <= count) break;
		if (!cell.textContent?.trim()) cell.remove();
	}
	const end = first.cells[first.cells.length - 1];
	const overhang = cellCount(first) - count;
	if (overhang > 0 && end?.colSpan > overhang) end.colSpan -= overhang;
	for (const row of rows) {
		if (row.cells.length === 1 && row.cells[0].colSpan > 1) row.cells[0].colSpan = count;
	}
}

function sizeFooter(
	table: HTMLTableElement,
	tracks: number[],
	destinations: Map<number, number>,
): void {
	const count = tracks.length;
	const rows = [...(table.tFoot?.rows ?? table.tBodies[0]?.rows ?? [])];
	for (const row of rows) {
		const cells = [...row.cells];
		const amounts = cells.filter(cell => cell.matches('[data-package-total]'));
		if (!amounts.length) {
			if (cells.length === 1) cells[0].colSpan = count;
			continue;
		}
		let cursor = 0;
		let intervening: HTMLTableCellElement[] = [];
		for (const cell of cells) {
			const position = destinations.get(Number(cell.dataset.packageTotal));
			if (position === undefined) {
				intervening.push(cell);
				continue;
			}
			const space = position - cursor;
			const label = intervening.find(candidate => candidate.textContent?.trim());
			const selected = label ?? intervening[0];
			for (const candidate of intervening) if (candidate !== selected && !candidate.textContent?.trim()) candidate.remove();
			const retained = intervening.filter(candidate => row.contains(candidate));
			if (space < retained.length) continue;
			if (retained.length) {
				for (const previous of retained) previous.colSpan = 1;
				retained[0].colSpan = space - retained.length + 1;
			} else if (space > 0) {
				const inset = document.createElement('td');
				inset.colSpan = space;
				cell.before(inset);
			}
			cell.colSpan = 1;
			cursor = position + 1;
			intervening = [];
		}
		if (cursor < count && intervening.length) intervening[0].colSpan = count - cursor;
	}
}

function leafCount(cell: HTMLTableCellElement): number {
	const nested = cell.querySelector('table');
	if (!nested) return cell.colSpan;
	return Math.max(...Array.from(nested.rows, row => Array.from(row.cells).reduce((sum, item) => sum + leafCount(item), 0)), 1);
}

function sizeNested(table: HTMLTableElement, weights: number[]): void {
	const rows = [...table.rows];
	const guide = rows.find(row => Array.from(row.cells).reduce((sum, cell) => sum + leafCount(cell), 0) === weights.length);
	if (!guide) {
		// Some source grouping rows describe wider logical columns by proportions,
		// for example the cosmetic Non-Invasive / Invasive split.
		const row = rows.length === 1 ? rows[0] : undefined;
		const parts = Array.from(row?.cells ?? [], cell =>
			cell.style.width.endsWith('%') ? Number.parseFloat(cell.style.width) : 0);
		if (parts.length < 2 || parts.some(part => part <= 0)) return;
		const total = parts.reduce((sum, part) => sum + part, 0);
		let consumed = 0;
		let start = 0;
		const widths = parts.map(part => {
			consumed += part;
			const end = Math.round(weights.length * consumed / total);
			const width = weights.slice(start, end).reduce((sum, value) => sum + value, 0);
			start = end;
			return width;
		});
		if (widths.every(width => width > 0)) spreadColumns(table, widths);
		return;
	}
	const spans = Array.from(guide.cells, leafCount);
	let start = 0;
	const widths = spans.flatMap((span, index) => {
		const selected = weights.slice(start, start + span);
		start += span;
		const cell = guide.cells[index];
		const child = cell.querySelector('table');
		if (child) {
			cell.classList.add('packaged-schedule-nested');
			sizeNested(child, selected);
		}
		if (cell.colSpan > 1 && !child) return selected;
		return [selected.reduce((sum, width) => sum + width, 0)];
	});
	spreadColumns(table, widths);
	for (const row of rows) {
		if (row.cells.length === 1 && row !== guide && !row.cells[0].querySelector('table')) {
			row.cells[0].colSpan = widths.length;
		}
	}
}

/** Keep the imported header, entries and totals on a common set of tracks. */
export function alignPackagedSchedule(
	panel: HTMLElement,
	table: HTMLTableElement,
	prototype: HTMLTableRowElement,
	columns: ScheduleColumn[],
	footerTable?: HTMLTableElement,
	omitEditorGutters = false
): void {
	const headers = [...panel.querySelectorAll<HTMLTableElement>(':scope > table[data-package-header]')];
	if (omitEditorGutters) {
		const headerRows = headers.flatMap(header => Array.from(header.tHead?.rows ?? []));
		for (const row of [prototype, ...headerRows]) {
			row.cells[0].remove();
			row.cells[row.cells.length - 1].remove();
		}
		for (const row of Array.from(footerTable?.tFoot?.rows ?? [])) {
			row.cells[row.cells.length - 1].remove();
		}
	}
	const headerCount = Math.max(...headers.flatMap(header => Array.from(header.tHead?.rows ?? [], cellCount)), 0);
	const bodyCount = cellCount(prototype);
	const compoundOrdinal = prototype.querySelector<HTMLElement>('td > [data-package-column="0"]');
	const parent = compoundOrdinal?.parentElement;
	if (columns[0].rowNumber && parent && markers(parent as HTMLTableCellElement).length > 1 && !parent.querySelector('table')) {
		const numberCell = document.createElement('td');
		numberCell.append(compoundOrdinal);
		parent.before(numberCell);
	}
	for (const cell of [...prototype.cells]) {
		// The live schedule sometimes includes selection and hidden editor cells.
		const editorCell = !markers(cell).length && !cell.textContent?.trim();
		if (editorCell && (cellCount(prototype) > headerCount && headerCount > 0 || cell.style.display === 'none' || compoundOrdinal && cellCount(prototype) > bodyCount)) cell.remove();
		if (cell.rowSpan > 1) cell.rowSpan = 1;
	}
	const cells = [...prototype.cells];
	const petroleum = table.id === 'frm2200P:sched1Table';
	const useSourceWidths = table.hasAttribute('data-package-source-column-widths');
	const destinations = new Map<number, number>();
	const leafTracks: number[] = [];
	const nestedRanges: number[][] = [];
	const tracks = cells.flatMap(cell => {
		const keys = markers(cell).map(marker => Number(marker.dataset.packageColumn));
		const sourceWidth = useSourceWidths ? Number.parseFloat(cell.getAttribute('width') ?? '') || 0 : 0;
		const weight = keys.map(key => {
			const configuredWidth = petroleum ? petroleumWeights[key] : omitEditorGutters ? columns[key].width : undefined;
			return sourceWidth || (configuredWidth ?? columnWeight(columns[key]));
		});
		nestedRanges.push(weight);
		if (cell.colSpan > 1 && !weight.length) {
			const spacer = Array.from({ length: cell.colSpan }, () => 20);
			leafTracks.push(...spacer);
			return spacer;
		}
		const groupWeight = weight.reduce((sum, item) => sum + item, 0) || sourceWidth || 22;
		if (cell.querySelector('table') && keys.length > 1) {
			keys.forEach((key, index) => destinations.set(key, leafTracks.length + index));
			leafTracks.push(...weight);
		} else {
			for (const key of keys) destinations.set(key, leafTracks.length);
			leafTracks.push(groupWeight);
		}
		return [groupWeight];
	});
	for (const [index, cell] of cells.entries()) {
		const nested = cell.querySelector('table');
		if (nested) {
			cell.classList.add('packaged-schedule-nested');
			sizeNested(nested, nestedRanges[index]);
		}
	}
	spreadColumns(table, tracks);
	// Native cosmetics headings have separate summary, classification and detail
	// tables. Their last heading gives the same three groups their bodies unpack.
	const groupedHeader = headers.length > 1 ? headers.at(-1)?.tHead?.rows[0] : undefined;
	const groupWidths = Array.from(groupedHeader?.cells ?? [], leafCount);
	const grouped = groupWidths.reduce((sum, width) => sum + width, 0) === leafTracks.length
		&& groupWidths.some(width => width > 1);
	for (const header of headers) {
		if (grouped && header !== table && header.tHead?.rows[0]?.cells.length === groupWidths.length) {
			let start = 0;
			const widths = groupWidths.map((width, index) => {
				const values = leafTracks.slice(start, start + width);
				start += width;
				const cell = header.tHead!.rows[0].cells[index];
				const nested = cell.querySelector('table');
				if (nested) {
					cell.classList.add('packaged-schedule-nested');
					sizeNested(nested, values);
				}
				return values.reduce((sum, value) => sum + value, 0);
			});
			spreadColumns(header, widths);
			continue;
		}
		trimHeader(header, tracks.length);
		for (const [index, cell] of Array.from(header.tHead?.rows[0]?.cells ?? []).entries()) {
			const nested = cell.querySelector('table');
			if (nested && nestedRanges[index]?.length) {
				cell.classList.add('packaged-schedule-nested');
				sizeNested(nested, nestedRanges[index]);
			}
		}
		if (header !== table) spreadColumns(header, tracks);
	}
	if (footerTable && footerTable !== table) {
		sizeFooter(footerTable, leafTracks, destinations);
		spreadColumns(footerTable, leafTracks);
	}
}

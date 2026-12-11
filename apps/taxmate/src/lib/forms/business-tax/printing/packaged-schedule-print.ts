import { loadPrintTemplate } from './print-template';
import type { BusinessTaxField, BusinessTaxSection, Values } from '../types';
import { moneyValue } from '../types';
import { alignPackagedSchedule } from './packaged-schedule-grid';
import { matchesScheduleColumn, scheduleLabel, type ScheduleColumn, type ScheduleLayout, type ScheduleRecord } from './packaged-schedule-layout';

type PrintValue = (field: BusinessTaxField) => HTMLElement;

export type ScheduleTemplates = Map<string, HTMLTemplateElement[]>;

const sourceHtml = import.meta.glob<string>('./packaged-schedule-templates/*.html', { query: '?raw', import: 'default' });

export async function loadScheduleTemplates(code: string): Promise<ScheduleTemplates> {
	const load = sourceHtml[`./packaged-schedule-templates/${code.toLowerCase()}.html`];
	if (!load) return new Map();
	const documentFragment = await loadPrintTemplate(load, 'schedule', code);
	const templates: ScheduleTemplates = new Map();
	for (const fragment of documentFragment.content.querySelectorAll<HTMLTemplateElement>('template[data-section][data-band]')) {
		if (!fragment.content.querySelector('table')) throw new Error(`Missing eBIRForms schedule table for Form ${code}.`);
		const section = fragment.dataset.section!;
		const entries = templates.get(section) ?? [];
		entries[Number(fragment.dataset.band)] = fragment;
		templates.set(section, entries);
	}
	return templates;
}

function clearDuplicateIdentifiers(row: HTMLElement): void {
	row.removeAttribute('id');
	for (const node of row.querySelectorAll('[id], [name], [for]')) {
		node.removeAttribute('id');
		node.removeAttribute('name');
		node.removeAttribute('for');
	}
}

function putCellValue(cell: HTMLElement, ...nodes: Node[]): void {
	cell.replaceChildren(...nodes);
}

function fieldLine(field: BusinessTaxField, value: PrintValue): HTMLElement {
	const line = document.createElement('span');
	line.className = 'packaged-schedule-field';
	const label = document.createElement('span');
	label.textContent = field.label;
	line.append(label, value(field));
	return line;
}

function footerLabel(label: string): string {
	return scheduleLabel(label)
		.replace(/^\d+[a-z]?\s+/, '')
		.replace(/^(?:sub)?total\s+/, '')
		.replace(/capital (gains|losses)$/, (_, part: string) => part === 'gains' ? 'capital gain' : 'capital loss');
}

function appendTotals(
	table: HTMLTableElement,
	footer: HTMLTableSectionElement,
	columns: ScheduleColumn[],
	totals: BusinessTaxField[],
	value: PrintValue
): void {
	const sourceSlots = [...footer.querySelectorAll<HTMLElement>('[data-package-total]')];
	const used = new Set<HTMLElement>();
	const remaining: BusinessTaxField[] = [];
	for (const field of totals) {
		const index = columns.findIndex(column => [column.label, ...column.fields].some(label =>
			footerLabel(label) === footerLabel(field.label)));
		const exact = sourceSlots.find(slot => slot.dataset.packageTotalField?.toLowerCase() === field.id.toLowerCase() && !used.has(slot))
			?? sourceSlots.find(slot => Number(slot.dataset.packageTotal) === index && !used.has(slot));
		const slot = exact ?? (totals.length === 1 && sourceSlots.length === 1 ? sourceSlots[0] : undefined);
		if (slot && !used.has(slot)) {
			used.add(slot);
			const printed = value(field);
			putCellValue(slot, printed);
			slot.classList.toggle('workpaper-number', printed.classList.contains('workpaper-number'));
		} else {
			remaining.push(field);
		}
	}
	for (const slot of sourceSlots) if (!used.has(slot)) putCellValue(slot);
	if (remaining.length) {
		const cell = footer.insertRow().insertCell();
		cell.colSpan = Array.from(table.tBodies[0]?.rows[0]?.cells ?? [])
			.reduce((total, cell) => total + cell.colSpan, 0) || columns.length;
		cell.append(...remaining.map(field => fieldLine(field, value)));
	}
}

function makeScheduleTables(
	section: BusinessTaxSection,
	layout: ScheduleLayout,
	templates: HTMLTemplateElement[],
	records: ScheduleRecord[],
	totals: BusinessTaxField[],
	values: Values,
	value: PrintValue,
	footerValue: PrintValue,
	firstNumber: number
): HTMLElement[] {
	const bands = layout.bands ?? [layout.columns.map((_, index) => index)];
	const usedFields = records.map(() => new Set<string>());
	return bands.map((indexes, band) => {
		const finalBand = band === bands.length - 1;
		const columns = indexes.map(index => layout.columns[index]);
		const source = templates[band];
		if (!source) throw new Error(`Missing original continuation table for ${section.title}.`);
		const panel = document.createElement('div');
		panel.className = 'packaged-schedule-band';
		panel.lang = 'en';
		panel.append(source.content.cloneNode(true));
		const table = panel.querySelector<HTMLTableElement>('table[data-package-table], table:has(tbody tr[data-package-row])');
		const prototype = table?.querySelector<HTMLTableRowElement>('tbody tr[data-package-row]');
		if (!table || !prototype) throw new Error(`Missing original continuation row for ${section.title}.`);
		for (const nativeTable of panel.children) {
			if (nativeTable instanceof HTMLTableElement) nativeTable.classList.add('packaged-schedule-table');
		}
		table.dataset.packagedScheduleSource = layout.bandSources?.[band] ?? layout.source;
		table.dataset.packagedScheduleBand = String(band);
		table.dataset.packagedScheduleRowSource = source.dataset.sourceRow;
		const footerTable = panel.querySelector<HTMLTableElement>('table[data-package-footer]') ?? table;
		let footer = footerTable.tFoot ?? (footerTable !== table ? footerTable.tBodies[0] : undefined);
		const body = prototype.closest<HTMLTableSectionElement>('tbody')!;
		alignPackagedSchedule(panel, table, prototype, columns, footer ? footerTable : undefined, layout.omitEditorGutters);
		const columnSpan = Array.from(prototype.cells).reduce((total, cell) => total + cell.colSpan, 0);
		prototype.remove();
		if (!finalBand || !totals.length) {
			if (footerTable !== table) footerTable.remove();
			else footer?.remove();
			footer = undefined;
		}
		for (const [index, record] of records.entries()) {
			const row = prototype.cloneNode(true) as HTMLTableRowElement;
			clearDuplicateIdentifiers(row);
			body.append(row);
			row.dataset.packagedScheduleRecord = String(record.number);
			const shown = record.fields.filter(field => field.visible?.(values) !== false);
			for (const [columnIndex, column] of columns.entries()) {
				const cell = row.querySelector<HTMLElement>(`[data-package-column="${columnIndex}"]`);
				if (!cell) throw new Error(`Missing original continuation column ${columnIndex + 1} for ${section.title}.`);
				if (/^(?:ATC|Alphanumeric tax code)$/i.test(column.label)) {
					cell.classList.add('packaged-schedule-identifier');
				}
				if (/particulars|description|corporate stock|issuer|location|address|place of removal|name of (?:item|corp)/i.test(column.label)) {
					cell.classList.add('packaged-schedule-description');
				}
				if (column.rowNumber) {
					const ordinal = column.rowNumberPrefix
						? `${column.rowNumberPrefix}${record.number - firstNumber + 1}` : String(record.number);
					putCellValue(cell, document.createTextNode(ordinal));
					continue;
				}
				const matching = shown.filter(field =>
					matchesScheduleColumn(field, column.fields, section.columns?.[record.fields.indexOf(field)]));
				matching.forEach(field => usedFields[index].add(field.id));
				const filled = matching.filter(field => field.type === 'money'
					? Boolean((field.editorValue?.(values) ?? values[field.id] ?? field.defaultValue)?.trim())
					: value(field).textContent !== '—');
				const fields = filled.length ? filled : matching.slice(0, 1);
				if (fields.length === 1) {
					const field = fields[0];
					const printed = value(field);
					const raw = values[field.id];
					if (/^(?:atc|alphanumeric tax code)$/i.test(column.label.trim()) && raw && /^[A-Z]{2}\d{3}$/i.test(raw)) {
						printed.textContent = raw;
					}
					if (/^frm2200M(?:v2018)?:/.test(field.id) && printed.textContent !== '—') {
						if (field.id.endsWith(':importedRate')) printed.textContent += '%';
						if (field.id.endsWith(':effectiveRate')) {
							const unit = field.id.replace(/:effectiveRate$/, ':unit');
							printed.textContent += values[unit] === 'Metric tonne' ? '/MT' : '%';
						}
					}
					const content: Node[] = [];
					if (column.numberBeforeValue) {
						const number = document.createElement('strong');
						number.textContent = `${record.number - firstNumber + 1}. `;
						content.push(number);
					}
					putCellValue(cell, ...content, printed);
					cell.classList.toggle('workpaper-number', printed.classList.contains('workpaper-number'));
				} else if (fields.length > 1) {
					putCellValue(cell, ...fields.map(field => fieldLine(field, value)));
				} else {
					putCellValue(cell);
				}
			}
			if (finalBand) {
				const extra = shown.filter(field => {
					const stored = values[field.id]?.trim();
					const basisIsInHeading = field.computed && field.label === 'Unit of measure or price bracket' &&
						stored === 'Market value' && columns.some(column => /market value/i.test(column.label));
					return !usedFields[index].has(field.id) && stored && stored !== field.defaultValue && !basisIsInHeading;
				});
				if (extra.length) {
					const details = body.insertRow();
					details.className = 'packaged-schedule-extra';
					const cell = details.insertCell();
					cell.colSpan = columnSpan;
					cell.append(...extra.map(field => fieldLine(field, value)));
				}
			}
		}
		if (finalBand && totals.length) appendTotals(table, footer ?? table.createTFoot(), columns, totals, footerValue);
		return panel;
	});
}

export function appendPackagedSchedule(
	page: HTMLElement,
	addPage: () => HTMLElement,
	section: BusinessTaxSection,
	layout: ScheduleLayout,
	templates: HTMLTemplateElement[],
	records: ScheduleRecord[],
	totals: BusinessTaxField[],
	values: Values,
	height: number,
	value: PrintValue
): HTMLElement {
	const rollup = layout.rollup;
	const footerValue: PrintValue = field => {
		const printed = value(field);
		if (!rollup || !records.some(record => record.number > rollup.slot)) return printed;
		const column = layout.columns.find(column => [column.label, ...column.fields].some(label =>
			footerLabel(label) === footerLabel(field.label)));
		if (!column) return printed;
		const total = records.filter(record => record.number >= rollup.slot)
			.reduce((sum, record) => sum + moneyValue(values[record.fields.find(candidate =>
				matchesScheduleColumn(candidate, column.fields))?.id ?? '']), 0);
		printed.textContent = total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
		return printed;
	};
	const estateRealProperty = page.dataset.workpaperCode === '1801' && layout.source === '#tblSched1';
	const revisedEstateRealProperty = page.dataset.workpaperCode === '1801v2018' && layout.bandSources?.[0] === '#tbl_RealProp';
	let offset = 0;
	while (offset < records.length) {
		const container = document.createElement('section');
		container.className = 'packaged-schedule-continuation';
		container.dataset.packagedSchedule = section.title;
		if (page.dataset.workpaperCode === '1707' || page.dataset.workpaperCode === '1800' || page.dataset.workpaperCode === '2200AN' ||
			 ['2200M', '2200Mv2018', '2200P', '2200S'].includes(page.dataset.workpaperCode ?? '') || estateRealProperty || revisedEstateRealProperty) {
			container.classList.add('packaged-source-schedule');
		}
		const title = document.createElement('h2');
		title.textContent = (layout.title ?? section.title) + (offset ? ' (continued)' : '');
		if (estateRealProperty) {
			const scheduleName = document.createElement('strong');
			scheduleName.textContent = title.textContent;
			title.replaceChildren('DETAILS OF PROPERTY', document.createElement('br'), scheduleName);
		}
		page.append(container);
		const last = records.length - offset;
		const limit = Math.min(last, layout.capacity ?? last);
		const draw = (count: number) => {
			const tables = makeScheduleTables(section, layout, templates, records.slice(offset, offset + count),
				count === last ? totals : [], values, value, footerValue, records[0].number);
			if (revisedEstateRealProperty) {
				container.replaceChildren(...tables);
				return page.getBoundingClientRect().height <= height;
			}
			for (const nativeTitle of tables[0].querySelectorAll<HTMLTableRowElement>('thead > tr:has(> :only-child[colspan])')) {
				const shownTitle = scheduleLabel(nativeTitle.textContent ?? '');
				const printedTitle = scheduleLabel(layout.title ?? section.title);
				if (shownTitle && (shownTitle === printedTitle || printedTitle.startsWith(`${shownTitle} attach additional `))) {
					nativeTitle.hidden = true;
				}
			}
			container.replaceChildren(title, ...tables);
			return page.getBoundingClientRect().height <= height;
		};

		let lower = 1;
		let upper = limit;
		let best = 0;
		while (lower <= upper) {
			const count = (lower + upper) >>> 1;
			if (draw(count)) {
				best = count;
				lower = count + 1;
			} else {
				upper = count - 1;
			}
		}
		const hasEarlierContent = page.childElementCount > 2;
		if (hasEarlierContent && (!best || (best === 1 && last > 1 && limit > 1))) {
			container.remove();
			page = addPage();
			continue;
		}
		// Reserve a second row for the final sheet when a bound or long record
		// pushes the totals off the preceding sheet.
		const count = best === last - 1 && best > 2 ? best - 1 : Math.max(1, best);
		draw(count);
		offset += count;
		if (offset < records.length) page = addPage();
	}
	return page;
}

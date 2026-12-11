import { formatPrintAmount, formatPrintPaymentAmount, isPaymentDetailsSection } from '#lib/printing/print-amount.ts';
import { businessTaxDisplayValue, businessTaxFormNumber, businessTaxProfileField, businessTaxSectionRows } from '..';
import type { BusinessTaxDefinition, BusinessTaxField, BusinessTaxSection, Values } from '../types';
import { scheduleLayout, type ContinuationSection, type ScheduleLayout, type ScheduleRecord } from './packaged-schedule-layout';
import { appendPackagedSchedule, type ScheduleTemplates } from './packaged-schedule-print';
import paginationStyles from '../../shared/withholding-print.css?raw';
import workpaperStyles from './return-workpaper.css?raw';

export const returnWorkpaperStyles = `${paginationStyles}\n${workpaperStyles}`;

type PrintBlock = {
	title: string;
	section: string;
	groups: HTMLElement[][];
	columns?: HTMLElement;
	schedule?: { section: ContinuationSection; layout: ScheduleLayout; records: ScheduleRecord[]; totals: BusinessTaxField[] };
};
type WorkpaperOptions = {
	heading?: string;
	scheduleTemplates?: ScheduleTemplates;
	separateSchedules?: boolean;
};
const numberedLabel = /^(\d+[A-Z]?)\s+(.+)$/;
const optionalSection = /(?:^tax agent\b|^schedule\b|allowable deductions)/i;

function hasEnteredValue(field: BusinessTaxField, values: Values): boolean {
	return !field.computed && field.visible?.(values) !== false &&
		Boolean(values[field.id]?.trim()) && values[field.id] !== field.defaultValue;
}

function label<K extends keyof HTMLElementTagNameMap>(tag: K, content: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	node.textContent = content;
	return node;
}

function valueOf(field: BusinessTaxField, values: Values): string {
	const stored = values[field.id] ?? field.defaultValue;
	const selected = field.options?.find(option => option.value === stored);
	const display = field.editorValue?.(values) ?? (selected?.code && selected.description
		? `${selected.code} · ${selected.description}` : businessTaxDisplayValue(field, stored));
	return field.type === 'date' ? display.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1') : display;
}

function valueElement(field: BusinessTaxField, values: Values, payment: boolean): HTMLElement {
	const display = valueOf(field, values);
	const value = label('span', field.type !== 'money' ? display || '—'
		: payment ? formatPrintPaymentAmount(display) : formatPrintAmount(display));
	value.dataset.workpaperField = field.id;
	if (['money', 'decimal', 'number'].includes(field.type)) value.classList.add('workpaper-number');
	if (field.computed) value.classList.add('workpaper-total');
	return value;
}

function fieldRows(fields: BusinessTaxField[], values: Values, payment: boolean): HTMLElement[] {
	const compositeChildren = new Set(fields.flatMap(field => field.editorDateSegments
		? Object.values(field.editorDateSegments).filter(id => id !== field.id)
		: field.editorMonthYear ? [field.editorMonthYear.monthId] : []));
	return fields.flatMap(field => {
		if (compositeChildren.has(field.id) || field.visible?.(values) === false || ['tin2', 'tin3', 'branchCode'].includes(field.profileKey ?? '')) return [];
		const row = document.createElement('div');
		row.className = 'workpaper-field';
		const [, number = '', description = field.label] = numberedLabel.exec(field.label) ?? [];
		const value = valueElement(field, values, payment);
		if (field.profileKey === 'tin1') {
			const tin = ['tin1', 'tin2', 'tin3', 'branchCode'].map(key => fields.find(part => part.profileKey === key))
				.map(part => part ? values[part.id] : '');
			value.textContent = tin.some(Boolean) ? tin.join('-') : '—';
		} else if (field.editorDateSegments) {
			const { month, day, year } = field.editorDateSegments;
			const date = [values[month], values[day], values[year]];
			value.textContent = date.some(Boolean) ? date.join('/') : '—';
		} else if (field.editorMonthYear) {
			const date = [values[field.editorMonthYear.monthId], values[field.id]];
			value.textContent = date.some(Boolean) ? date.join('/') : '—';
		}
		const caption = field.profileKey === 'tin1' ? 'Taxpayer Identification Number' : field.editorDateLabel ?? field.editorMonthYear?.label ?? description;
		row.append(label('span', number), label('span', caption), value);
		return [row];
	});
}

function amountLayout(section: BusinessTaxSection, values: Values, payment: boolean): { nodes: HTMLElement[]; columns?: HTMLElement } {
	const layout = section.editorAmounts;
	if (!layout) return { nodes: fieldRows(section.fields, values, payment) };
	const fields = new Map(section.fields.filter(field => field.visible?.(values) !== false).map(field => [field.id, field]));
	const details = new Set(Object.values(layout.descriptionFields ?? {}));
	const rows = layout.rows ?? section.fields.filter(field => !details.has(field.id)).map(field => [field.id]);
	const heading = document.createElement('div');
	heading.className = 'workpaper-amounts workpaper-amounts-head';
	heading.style.setProperty('--workpaper-columns', String(layout.columns.length));
	heading.append(label('span', 'Item'), label('span', 'Description'), ...layout.columns.map(name => label('span', name)));
	const included = new Set<string>();
	const nodes = rows.flatMap(row => {
		const cells = row.map(id => id ? fields.get(id) : undefined);
		const first = cells.find(Boolean);
		if (!first) return [];
		cells.forEach(field => { if (field) included.add(field.id); });
		const [, number = '', description = first.label] = numberedLabel.exec(first.label) ?? [];
		const item = document.createElement('div');
		item.className = 'workpaper-amounts';
		item.style.setProperty('--workpaper-columns', String(layout.columns.length));
		const detailId = layout.descriptionFields?.[first.id];
		const note = detailId && fields.get(detailId);
		const noteText = note ? valueOf(note, values) : '';
		item.append(label('span', number), label('span', noteText ? `${description} · ${noteText}` : description));
		for (let column = 0; column < layout.columns.length; column++) {
			const field = cells[column];
			item.append(field ? valueElement(field, values, payment) : label('span', '—'));
		}
		return [item];
	});
	return { columns: nodes.length ? heading : undefined,
		nodes: [...nodes, ...fieldRows(section.fields.filter(field => !included.has(field.id) && !details.has(field.id)), values, payment)] };
}

function scheduleRows(section: BusinessTaxSection, values: Values, payment: boolean): HTMLElement[] {
	const rows = businessTaxSectionRows(section, values);
	return rows.flatMap((row, index) => {
		const fields = row.filter(field => field.visible?.(values) !== false);
		if (!fields.some(field => hasEnteredValue(field, values))) return [];
		const record = document.createElement('section');
		record.className = 'workpaper-record';
		const heading = document.createElement('div');
		heading.className = 'workpaper-record-heading';
		heading.append(label('h3', `Entry ${index + 1}`));
		const details = document.createElement('dl');
		for (const field of fields) {
			const column = section.columns?.[row.indexOf(field)];
			const entry = document.createElement('div');
			const value = document.createElement('dd');
			value.append(valueElement(field, values, payment));
			entry.append(label('dt', column || field.label), value);
			const primary = section.editorDrawer?.amount;
			if (primary && /^(?:[A-Z] )?(?:Excise )?tax due$/i.test(primary) && field.label === primary) {
				const total = document.createElement('dl');
				total.className = 'workpaper-record-primary';
				total.append(entry);
				heading.append(total);
			} else {
				details.append(entry);
			}
		}
		record.append(heading, details);
		return [record];
	});
}

function sectionBlocks(form: BusinessTaxDefinition, values: Values): PrintBlock[] {
	return form.sections.flatMap<PrintBlock>(section => {
		if (section.visible?.(values) === false || section.editorContentsVisible?.(values) === false) return [];
		const continuation = section as ContinuationSection;
		const layout = scheduleLayout(form.code, section.title);
		if (layout && continuation.scheduleRecords?.length) {
			const totals = [...new Map([...section.fields, ...section.editorTotals ?? []]
				.filter(field => field.visible?.(values) !== false)
				.map(field => [field.id, field])).values()];
			return [{ title: section.title, section: section.page ?? '1', groups: [],
				schedule: { section: continuation, layout, records: continuation.scheduleRecords, totals } }];
		}
		const payment = isPaymentDetailsSection(section.title);
		const rows = scheduleRows(section, values, payment);
		const optional = payment || optionalSection.test(section.title);
		if (optional && !rows.length && !section.fields.some(field => {
			if (hasEnteredValue(field, values)) return true;
			return field.computed && field.visible?.(values) !== false && field.type === 'money' &&
				Number(values[field.id]?.replaceAll(',', '')) !== 0 && Boolean(values[field.id]?.trim());
		})) return [];
		if (!optional && !rows.length && (section.repeat || section.rows?.some(row => row.some(field => field.required)))) {
			rows.push(label('p', 'No entries'));
		}
		const { nodes: fields, columns } = amountLayout(section, values, payment);
		const included = new Set(section.fields.map(field => field.id));
		const extra = fieldRows((section.editorTotals ?? []).filter(field => !included.has(field.id)), values, payment);
		const nodes = [...rows, ...fields, ...extra];
		if (!nodes.length) return [];
		const tailStart = section.printKeepTogetherFrom
			? fields.findIndex(row => [...row.querySelectorAll<HTMLElement>('[data-workpaper-field]')]
				.some(field => field.dataset.workpaperField === section.printKeepTogetherFrom))
			: -1;
		const groups = rows.length > 3
			? [rows.slice(0, 2), ...rows.slice(2, -1).map(row => [row]), [rows.at(-1)!, ...fields, ...extra]]
			: rows.length || /^Declaration and representative/i.test(section.title)
				? [nodes]
				: tailStart >= 0
					? [...fields.slice(0, tailStart).map(node => [node]), [...fields.slice(tailStart), ...extra]]
					: nodes.map(node => [node]);
		return [{ title: section.title, section: section.page ?? '1', groups, columns }];
	});
}

/** Paginate measured content before the common print engine adds page numbers and draft marks. */
export function renderReturnWorkpaper(
	surface: HTMLElement,
	form: BusinessTaxDefinition,
	values: Values,
	width: number,
	height: number,
	{ heading = 'TaxMate · Return preparation workpaper', scheduleTemplates = new Map(), separateSchedules = false }: WorkpaperOptions = {}
): void {
	const nameField = businessTaxProfileField(form, 'taxpayerName');
	const taxpayer = nameField ? values[nameField] : '';
	function addPage(source: string): HTMLElement {
		const page = document.createElement('section');
		page.className = 'withholding-print-page-content return-workpaper';
		page.dataset.sourcePage = source;
		page.dataset.workpaperCode = form.code;
		page.style.width = `${width}px`;
		const header = document.createElement('header');
		header.append(label('p', heading), label('h1', form.title),
			label('p', `BIR Form ${businessTaxFormNumber(form.code)}`));
		if (taxpayer) header.append(label('p', taxpayer));
		page.append(header);
		surface.append(page);
		return page;
	}
	function addSection(page: HTMLElement, title: string, columns?: HTMLElement): HTMLElement {
		const section = document.createElement('section');
		section.append(label('h2', title));
		if (columns) section.append(columns.cloneNode(true));
		page.append(section);
		return section;
	}
	let page: HTMLElement | undefined;
	for (const block of sectionBlocks(form, values)) {
		page ??= addPage(block.section);
		if (block.schedule) {
			const { section, layout, records, totals } = block.schedule;
			if (separateSchedules && page.querySelector('[data-packaged-schedule]')) page = addPage(block.section);
			page = appendPackagedSchedule(page, () => addPage(block.section), section, layout, scheduleTemplates.get(section.title) ?? [], records, totals,
				values, height, field => valueElement(field, values, false));
			continue;
		}
		let currentPage = page;
		let section = addSection(currentPage, block.title, block.columns);
		function place(nodes: HTMLElement[]): void {
			const firstInSection = section.childElementCount === (block.columns ? 2 : 1);
			const firstOnPage = firstInSection && currentPage.childElementCount === 2;
			section.append(...nodes);
			if (currentPage.getBoundingClientRect().height <= height) return;
			if (firstOnPage) {
				if (nodes.length === 1) return;
				for (const node of nodes) node.remove();
				for (const node of nodes) place([node]);
				return;
			}
			if (firstInSection) section.remove();
			currentPage = addPage(block.section);
			section = addSection(currentPage, firstInSection ? block.title : `${block.title} (continued)`, block.columns);
			place(nodes);
		}
		for (const nodes of block.groups) place(nodes);
		page = currentPage;
	}
	if (!page) addPage('1');
}

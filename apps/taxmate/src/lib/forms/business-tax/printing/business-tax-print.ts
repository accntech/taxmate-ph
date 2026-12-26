import type { PaperSource } from '../../shared/paper-patterns';
import { formatPrintAmount, formatPrintPaymentAmount, isPaymentDetailsSection } from '#lib/printing/print-amount.ts';
import { businessTaxDisplayValue, businessTaxFields, businessTaxSectionFields, businessTaxSectionRows } from '..';
import { currentStockTaxFrom, isManualStockReturn, stockExchangeDetails, stockRate } from '../percentage/percentage-stock';
import { businessTaxContinuationRows, type BusinessTaxDefinition, type BusinessTaxField, type Values } from '../types';
import paginationStyles from '../../shared/withholding-print.css?raw';
import sourceStyles from './business-tax-print.css?raw';
import { loadPrintTemplate } from './print-template';
import { expandRevisedVatSchedules } from './vat-revised-print';
export { paginateRevisedVatSchedules } from './vat-revised-print';

const templates = import.meta.glob<PaperSource>('./print-layouts/*.json', { import: 'default' });
const revisionStyles = import.meta.glob<string>('./*-print-layout.css', { query: '?raw', import: 'default', eager: true });
export const businessTaxPrintStyles = [paginationStyles, sourceStyles, ...Object.values(revisionStyles)].join('\n');

const transactionChoices: Record<string, string> = {
	'frm2552:rdoPg1I11TransactionLSE': 'LSE',
	'frm2552:rdoPg1I11TransactionPrimary': 'Primary',
	'frm2552:rdoPg1I11TransactionSecondary': 'Secondary'
};

function printValue(field: BusinessTaxField, values: Values, format?: string, payment = false): string {
	const visible = format === 'stored' || field.visible?.(values) !== false;
	if (field.type === 'money') {
		const formatAmount = payment ? formatPrintPaymentAmount : formatPrintAmount;
		return formatAmount(visible ? values[field.id] : undefined);
	}
	if (!visible) return '';
	if (format === 'raw') return values[field.id] ?? '';
	const value = businessTaxDisplayValue(field, values[field.id]);
	if (format === 'code') return value.split(' · ', 1)[0];
	if (field.type === 'date') return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
	if (field.type === 'decimal' && field.computed && value) return `${value}%`;
	return value;
}

function printRows(body: HTMLElement, rows: { number: number; cells: string[] }[]): void {
	for (const { number, cells } of rows) {
		const row = document.createElement('tr');
		const index = document.createElement('th');
		index.scope = 'row';
		index.textContent = String(number);
		if (body.dataset.printRowIndex !== 'none') row.append(index);
		for (const value of cells) {
			const cell = document.createElement('td');
			if (/^-?\d[\d,./%-]*$/.test(value)) cell.className = 'business-tax-print-number';
			cell.textContent = value;
			row.append(cell);
		}
		body.append(row);
	}
}

function addContinuation(
	surface: HTMLElement, formCode: string, title: string, columns: string[], rows: { number: number; cells: string[] }[]
): void {
	const formNumber = formCode === '2551' ? '2551Q' : formCode.replace(/v\d+$/, '');
	for (let offset = 0; offset < rows.length; offset += businessTaxContinuationRows) {
		const page = document.createElement('section');
		page.className = 'withholding-print-page-content business-tax-print-form wh-continuation-page original-continuation';
		page.dataset.sourcePage = 'continuation';
		const heading = document.createElement('h2');
		heading.textContent = `Form ${formNumber} · Additional transactions`;
		const table = document.createElement('table');
		const caption = table.createCaption();
		caption.textContent = title;
		const header = table.createTHead().insertRow();
		for (const title of ['Item', ...columns]) {
			const cell = document.createElement('th');
			cell.scope = 'col';
			const dateFormat = '(MM/DD/YYYY)';
			if (title.endsWith(dateFormat)) {
				cell.append(title.slice(0, -dateFormat.length));
				const format = document.createElement('span');
				format.className = 'business-tax-print-unbroken';
				format.textContent = dateFormat;
				cell.append(format);
			} else {
				cell.textContent = title;
			}
			header.append(cell);
		}
		printRows(table.createTBody(), rows.slice(offset, offset + businessTaxContinuationRows));
		if (formCode === '2552v2018') {
			page.classList.add('stock-2018-continuation');
			const paper = document.createElement('div');
			paper.id = 'formPaper';
			paper.append(heading, table);
			page.append(paper);
		} else {
			page.append(heading, table);
		}
		surface.append(page);
	}
}

function fillControls(surface: HTMLElement, fields: Map<string, BusinessTaxField>, values: Values, paymentAmounts: ReadonlySet<string>): void {
	for (const input of surface.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')) {
		const choice = input instanceof HTMLInputElement && (input.type === 'radio' || input.type === 'checkbox');
		const field = fields.get(input.dataset.printField ?? input.id) ?? fields.get(input.name);
		if (!field) {
			if (input.dataset.printField && !(input instanceof HTMLSelectElement)) {
				input.dataset.businessTaxPrintField = input.dataset.printField;
				input.value = values[input.dataset.printField] ?? '';
			}
			continue;
		}
		if (choice) {
			const selected = values[field.id];
			const sourceChoice = input.dataset.printOption ?? transactionChoices[input.id] ?? input.value;
			input.checked = field.visible?.(values) !== false && (input.type === 'checkbox'
				? ['Y', 'true', '1', 'on'].includes(selected)
				: sourceChoice === selected);
			continue;
		}
		const value = printValue(field, values, input.dataset.printFormat, paymentAmounts.has(field.id));
		if (input instanceof HTMLSelectElement) {
			const label = document.createElement('span');
			label.id = input.id;
			label.className = 'business-tax-print-choice';
			label.dataset.printValue = '';
			label.dataset.businessTaxPrintField = field.id;
			label.textContent = value;
			input.replaceWith(label);
		} else {
			input.dataset.businessTaxPrintField = field.id;
			if (field.profileKey === 'branchCode') input.dataset.printValueKind = 'branch';
			else if (field.profileKey && /^(?:tin[123]|rdoCode|zipCode)$/.test(field.profileKey)) input.dataset.printValueKind = 'code';
			else if (field.type === 'date') input.dataset.printValueKind = 'date';
			else if (/(?:year|forYr|YearEnded|yearNo2)$/i.test(field.id)) input.dataset.printValueKind = 'year';
			if (input.type === 'date') input.type = 'text';
			input.value = value;
		}
	}
}

function alignTableFields(surface: HTMLElement, fields: Map<string, BusinessTaxField>): void {
	for (const input of surface.querySelectorAll<HTMLInputElement>('input[data-business-tax-print-field]')) {
		const cell = input.closest('td');
		if (!cell || cell.querySelectorAll('input, select, table').length !== 1) continue;
		const item = (cell.textContent ?? '').trim();
		if (item && !/^\d{1,2}(?:\s*[A-Z])?$/.test(item)) continue;

		const field = fields.get(input.dataset.businessTaxPrintField ?? '');
		const description = input.hasAttribute('data-print-wrap');
		const classification = input.dataset.printFormat === 'code' || /^frm2552:txtATC1[2-4]A$/.test(input.id);
		const stockQuantity = input.closest('.stock-2018 #Part4to5') && field?.type === 'number';
		const amount = field?.type === 'money' || stockQuantity || input.style.textAlign === 'right';
		if (!amount && !description && !classification) continue;

		const line = document.createElement('div');
		line.className = 'business-tax-print-cell-line';
		input.remove();
		if (item) {
			const label = document.createElement('span');
			label.append(...cell.childNodes);
			line.append(label);
		}
		if (description) {
			const value = document.createElement('span');
			value.id = input.id;
			value.className = 'business-tax-print-description';
			value.textContent = input.value;
			line.append(value);
		} else {
			input.style.textAlign = classification ? 'center' : 'right';
			line.append(input);
		}
		cell.replaceChildren(line);
		cell.classList.add('business-tax-print-field-cell');
	}
}

export function fitBusinessTaxValues(surface: HTMLElement): void {
	const minimumCodeSizePt = 6.5;
	const context = document.createElement('canvas').getContext('2d');
	if (!context) return;
	const fields = surface.querySelectorAll<HTMLElement>(
		'input[data-business-tax-print-field], ' +
		'[data-workpaper-code="2200M"] .packaged-source-schedule td > .workpaper-number'
	);
	for (const field of fields) {
		const input = field instanceof HTMLInputElement ? field : undefined;
		const text = input?.value ?? field.textContent ?? '';
		if (!text) continue;
		const frame = field.closest<HTMLElement>('.withholding-print-page');
		const zoom = Number(frame?.style.getPropertyValue('--withholding-page-scale')) || 1;
		const style = getComputedStyle(field);
		const width = field.getBoundingClientRect().width / zoom;
		const insets = [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth]
			.reduce((total, inset) => total + parseFloat(inset), 0);
		const value = style.textTransform === 'uppercase' ? text.toUpperCase() : text;
		const originalSize = parseFloat(style.fontSize);
		const available = width - insets - 1;
		if (available <= 0) continue;

		// Keep profile codes readable when a shorter paper size scales down the page.
		const kind = field.dataset.printValueKind;
		const minimumSize = kind === 'code' || kind === 'branch' ? minimumCodeSizePt / (0.75 * zoom) : 0;
		const size = Math.max(originalSize, minimumSize);
		context.font = `${style.fontWeight} ${size}px ${input ? 'Arial' : style.fontFamily}`;
		const textWidth = context.measureText(value).width;
		const fittedSize = textWidth > available ? size * available / textWidth : size;
		if (fittedSize !== originalSize) {
			// Hold the box in place when it is sized by character count.
			if (input && !input.closest('.business-tax-print-cell-line')) input.style.width = style.width;
			field.style.fontSize = `${fittedSize}px`;
		}
	}
}

function labelManualStockCopy(surface: HTMLElement, code: string, values: Values): void {
	const { atc, description, foreign } = stockExchangeDetails(code, values);
	for (const title of surface.querySelectorAll('[data-stock-copy-title]')) {
		title.textContent = `TaxMate manual filing copy · ${atc}`;
	}
	if (foreign) {
		for (const label of surface.querySelectorAll('[data-stock-exchange-description]')) {
			label.textContent = description;
		}
	}
	const reference = surface.querySelector<HTMLTableSectionElement>('.stock-atc-reference tbody');
	if (reference) {
		reference.replaceChildren();
		const row = reference.insertRow();
		const taxCode = document.createElement('th');
		taxCode.scope = 'row';
		taxCode.textContent = atc;
		row.append(taxCode);
		row.insertCell().textContent = description;
		row.insertCell().textContent = `${stockRate(currentStockTaxFrom)}%`;
	}
}

export async function renderBusinessTaxPaper(surface: HTMLElement, form: BusinessTaxDefinition, values: Values): Promise<void> {
	const load = templates[`./print-layouts/${form.code.toLowerCase()}.json`];
	if (!load) throw new Error(`No printable layout is available for ${form.code}.`);
	const template = await loadPrintTemplate(load, 'paper', form.code);
	surface.append(template);
	for (const page of surface.querySelectorAll<HTMLElement>('.withholding-print-page-content')) {
		page.classList.add('business-tax-print-form');
		page.dataset.businessTaxCode = form.code;
		page.dataset.businessTaxPrintPage = page.dataset.sourcePage;
	}

	if (form.code === '2550Qv2024') expandRevisedVatSchedules(surface, form, values);
	const fields = new Map(businessTaxFields(form, values).map(field => [field.id, field]));
	const paymentAmounts = new Set(form.sections.filter(section => isPaymentDetailsSection(section.title))
		.flatMap(section => businessTaxSectionFields(section, values).filter(field => field.type === 'money').map(field => field.id)));
	fillControls(surface, fields, values, paymentAmounts);
	const manualStock = isManualStockReturn(form.code, values);
	if (manualStock) labelManualStockCopy(surface, form.code, values);
	alignTableFields(surface, fields);
	const rate = surface.querySelector('[data-stock-lse-rate]');
	const period = rate ? form.period(values) : '';
	if (rate && period) {
		const date = period.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
		rate.textContent = `${stockRate(date)}%`;
	}
	const boundFields = new Set([...surface.querySelectorAll<HTMLElement>('[data-business-tax-print-field]')]
		.map(field => field.dataset.businessTaxPrintField));
	for (const page of surface.querySelectorAll<HTMLElement>('[data-print-section]')) {
		const section = form.sections.find(section => section.title === page.dataset.printSection);
		if (section?.visible?.(values) === false) page.remove();
	}
	for (const section of form.sections) {
		if (!section.repeat || section.visible?.(values) === false) continue;
		const key = section.repeat.countKey;
		const rows = businessTaxSectionRows(section, values).flatMap((fields, index) => {
			const cells = fields.map(field => printValue(field, values));
			return fields.some((field, column) => !field.computed && (field.type === 'money'
				? field.visible?.(values) !== false && values[field.id]?.trim() : cells[column].trim()))
				? [{ number: index + 1, cells, fields }] : [];
		});
		// A single Item 19 description and amount already appear in the main form.
		if (form.code === '2550Qv2024' && key === 'taxmate:vat:2024:19:count' &&
			values['frm2550qv2024:addSpecifyNo19'] !== 'VARIOUS') continue;
		const optionalPage = surface.querySelector(`[data-print-schedule="${key}"]`);
		if (optionalPage && !rows.length) {
			optionalPage.remove();
			continue;
		}
		const body = surface.querySelector<HTMLElement>(`[data-print-rows="${key}"], [data-stock-rows="${key}"]`);
		const capacity = Number(body?.dataset.printCapacity ?? section.repeat.printRows);
		let remaining: typeof rows;
		if (body) {
			const printRowsForSource = rows.slice(0, capacity);
			if (key === 'stockTradeRows1') {
				printRows(body, printRowsForSource.map(row => ({ ...row, cells: row.cells.slice(1) })));
				const mixed = printRowsForSource.filter(row => row.cells[0]).map(row => ({ ...row, cells: [row.cells[0]] }));
				addContinuation(surface, form.code, 'Taxable stock transactions · Transaction types', ['Type'], mixed);
			} else {
				printRows(body, printRowsForSource);
			}
			remaining = rows.slice(capacity);
		} else {
			remaining = rows.filter(row => row.fields.some(field => !boundFields.has(field.id)));
		}
		const columns = section.columns ?? rows[0]?.fields.map(field => field.label) ?? [];
		const title = manualStock && key === 'stockTradeRows1'
			? `Taxable stock transactions · ${stockExchangeDetails(form.code, values).atc}`
			: section.title;
		addContinuation(surface, form.code, title, columns, remaining);
	}
	const paymentDetails = [...fields.values()]
		.filter(field => field.id.startsWith('taxmate:vat-payment:') && !boundFields.has(field.id) &&
			(field.type !== 'money' || (field.visible?.(values) !== false && values[field.id]?.trim())))
		.map(field => [field.label, printValue(field, values, undefined, true)])
		.filter(([, value]) => value.trim())
		.map((cells, index) => ({ number: index + 1, cells }));
	addContinuation(surface, form.code, 'Additional payment details', ['Field', 'Value'], paymentDetails);
	for (const page of surface.querySelectorAll('[data-print-omit-empty]')) {
		const hasRows = Boolean(page.querySelector('tbody[data-print-rows] > tr'));
		const hasAmounts = [...page.querySelectorAll<HTMLInputElement>('input[data-business-tax-print-field]:not([data-print-reference-value])')]
			.some(input => input.value.trim() && !/^[+-]?0+(?:\.0+)?%?$/.test(input.value.trim()));
		if (!hasRows && !hasAmounts) page.remove();
	}
}

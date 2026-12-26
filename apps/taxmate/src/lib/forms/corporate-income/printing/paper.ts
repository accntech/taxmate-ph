import type { PaperSource } from '../../shared/paper-patterns';
import { corporatePaperSource } from './paper-source';
import { fillFourBranchCodeBoxes } from '#lib/printing/branch-code-boxes.ts';
import { formatPrintAmount, formatPrintPaymentAmount, isPaymentDetailsSection } from '#lib/printing/print-amount.ts';
import { corporateAttachmentInstances, corporateFields } from '..';
import { legacyMixedRateLabel, legacyMixedSpecialRate } from '../mixed/atc';
import { corporateContinuationRowsPerPage as rowsPerPage } from '../continuation-pagination';
import type { CorporateForm, CorporateSection, CorporateValues } from '../types';
import { loadPrintTemplate } from '../../shared/print-template';

import branchCodeStyles from '#lib/printing/branch-code-boxes.css?raw';
import sharedPrintStyles from '../../shared/withholding-print.css?raw';
import sourceStyles from '../../individual-income/printing/templates/source-layout.css?raw';
import printStyles from './paper.css?raw';

const templates = import.meta.glob<PaperSource>('./layouts/form-*.json', { import: 'default' });
export const corporatePaperStyles = `${sharedPrintStyles}\n${sourceStyles}\n${printStyles}\n${branchCodeStyles}`;

/** Fill unused Legal height with roomier schedule rows at the already fitted form width. */
export function expandLegalMixedSchedule(surface: HTMLElement, rendererAllowance: number): void {
	const schedule = surface.querySelector<HTMLElement>('[data-print-live-border]:has(#BodyPage2)');
	const sheet = schedule?.closest<HTMLElement>('.withholding-print-page');
	if (!schedule || !sheet) return;
	const rows = [...schedule.querySelectorAll<HTMLTableRowElement>(
		'#BodyPage2 > table > tbody > tr > td > table > tbody > tr:has(> td > input[data-corporate-field]):not(:has(table))'
	)];
	if (!rows.length) return;
	const scale = Number(sheet.style.getPropertyValue('--withholding-page-scale'));
	const chromeBand = parseFloat(sheet.style.getPropertyValue('--withholding-chrome-band'));
	const limit = sheet.getBoundingClientRect().bottom - chromeBand - rendererAllowance;
	const available = limit - schedule.getBoundingClientRect().bottom;
	if (available <= 0) return;
	const heights = rows.map(row => row.getBoundingClientRect().height / scale);
	const applyGrowth = (growth: number) => {
		rows.forEach((row, index) => { row.style.height = `${heights[index] + growth}px`; });
	};
	// Row minimum heights can round independently under WebView zoom. Measure the resulting table.
	let fitting = 0;
	let upper = (available / rows.length + 2) / scale;
	for (let attempt = 0; attempt < 8; attempt++) {
		const growth = (fitting + upper) / 2;
		applyGrowth(growth);
		if (schedule.getBoundingClientRect().bottom <= limit) fitting = growth;
		else upper = growth;
	}
	if (fitting > 0) applyGrowth(fitting);
	else for (const row of rows) row.style.removeProperty('height');
}

function appendContinuation(surface: HTMLElement, section: CorporateSection, values: CorporateValues, form: CorporateForm) {
	for (let offset = 0; offset < section.rows.length; offset += rowsPerPage) {
		const page = document.createElement('div');
		page.className = 'corporate-source-sheet withholding-print-page-content original-continuation';
		const heading = document.createElement('h2');
		heading.textContent = section.title;
		const table = document.createElement('table');
		const columns = section.columns ?? section.rows[0]?.fields.map(field =>
			field.label || (field.kind === 'money' ? 'Amount' : 'Details')) ?? [];
		const headers = ['Item', 'Description', ...columns];
		const header = table.createTHead().insertRow();
		for (const title of headers) {
			const cell = document.createElement('th');
			cell.scope = 'col';
			cell.textContent = title;
			header.append(cell);
		}
		const body = table.createTBody();
		for (const row of section.rows.slice(offset, offset + rowsPerPage)) {
			const line = body.insertRow();
			line.insertCell().textContent = row.item?.toUpperCase() ?? '';
			line.insertCell().textContent = row.label;
			for (const field of row.fields) {
				const cell = line.insertCell();
				const value = values[field.id] ?? field.defaultValue ?? '';
				cell.textContent = field.kind === 'money' ? formatPrintAmount(value, form.decimals ?? 2) : value;
			}
		}
		page.append(heading, table);
		surface.append(page);
	}
}

export async function renderCorporatePaper(surface: HTMLElement, form: CorporateForm, values: CorporateValues): Promise<void> {
	const { file, create } = corporatePaperSource(form.code);
	const load = templates[file];
	if (!load) throw new Error(`No printable layout is available for ${form.code}.`);
	const template = await loadPrintTemplate(load, 'corporate-paper', form.code, create);
	const fields = corporateFields(form);
	const paymentFields = new Set(form.pages.flatMap(page => page.sections
		.filter(section => isPaymentDetailsSection(section.title))
		.flatMap(section => section.rows.flatMap(row => row.fields.map(field => field.id)))));
	const definitions = new Map(fields.map(field => [field.id, field]));
	const byChoiceId = new Map(fields.flatMap(field => field.options
		?.filter(option => option.value.includes(':')).map(option => [option.value, field] as const) ?? []));
	const fixed = template.querySelectorAll<HTMLElement>('[data-source-page]:not([data-corporate-attachment])');
	surface.append(...fixed);
	const variants = template.querySelectorAll<HTMLElement>('[data-corporate-attachment]');
	for (const { id, title, group } of corporateAttachmentInstances(form, values)) {
		const attachmentFields = group.templatePages.flatMap(page => page.sections.flatMap(section => section.rows.flatMap(row => row.fields)));
		for (const field of attachmentFields) definitions.set(field.id.replaceAll('AttM', id), field);
		for (const source of variants) {
			const copy = source.cloneNode(true) as HTMLElement;
			copy.innerHTML = copy.innerHTML.replaceAll('AttM', id);
			copy.id = copy.id.replaceAll('AttM', id);
			copy.dataset.sourcePage = id;
			copy.setAttribute('aria-label', title);
			surface.append(copy);
		}
	}
	for (const section of form.continuations?.(values) ?? []) appendContinuation(surface, section, values, form);
	if (form.code === '1702MXv2018' || form.code === '1702MXv2018C') {
		// Let the schedule columns use more paper width with the same text proportions.
		for (const page of surface.querySelectorAll<HTMLElement>('.corporate-source-sheet')) {
			page.dataset.formCode = form.code;
			page.style.width = '1160px';
		}
	}
	for (const control of surface.querySelectorAll<HTMLElement>('[data-corporate-field]')) {
		const sourceId = control.dataset.corporateField!;
		const definition = definitions.get(sourceId) ?? definitions.get(control.id) ?? byChoiceId.get(control.id);
		const id = definitions.has(sourceId) ? sourceId : definition?.id ?? sourceId;
		const active = !form.fieldApplies || form.fieldApplies(id, values);
		let value = active ? values[id] ?? values[sourceId] ?? definition?.defaultValue : '';
		if (control instanceof HTMLInputElement && control.type === 'radio' && definition?.kind === 'checkbox') {
			control.type = 'checkbox';
		}
		if (control instanceof HTMLInputElement && control.type === 'radio') {
			if (value !== undefined) control.checked = [control.id, control.value].includes(value) ||
				(id === sourceId && control.name !== id && value === 'Y' && !definition?.options);
			continue;
		}
		if (control instanceof HTMLInputElement && control.type === 'checkbox') {
			if (value !== undefined) control.checked = ['Y', 'true', '1', 'on', control.value].includes(value) && value !== 'N';
			continue;
		}
		if (control.hasAttribute('data-print-branch-boxes')) {
			control.dataset.fieldId = sourceId;
			fillFourBranchCodeBoxes(control, value ?? '');
			continue;
		}
		if (value === undefined && definition?.kind !== 'money') continue;
		value ??= '';
		if (form.code === '1702MX' && sourceId === legacyMixedSpecialRate && value) {
			value = legacyMixedRateLabel(Number(value) * 100);
		}
		if (definition?.kind === 'money') {
			const format = paymentFields.has(id) ? formatPrintPaymentAmount : formatPrintAmount;
			value = format(value, form.decimals ?? 2);
			control.style.textAlign = 'right';
		}
		if (sourceId === form.year && (form.code === '1702EX' || form.code.startsWith('1702RT') || control.getAttribute('maxlength') === '2' || sourceId.endsWith(':txtYrEndYear'))) {
			value = value.slice(-2);
		}
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) value = `${value.slice(5).replace('-', '/')}/${value.slice(0, 4)}`;
		if (control.dataset.choice !== undefined) value = value === control.dataset.choice ? 'X' : '';
		if (control.dataset.datePart !== undefined) value = value.split('/')[Number(control.dataset.datePart)] ?? '';
		if (control.dataset.slice) {
			const [start, end] = control.dataset.slice.split(':').map(Number);
			value = value.slice(start, end);
		}
		control.dataset.fieldId = sourceId;
		if (control instanceof HTMLSelectElement) {
			const option = Array.from(control.options).find(option => option.value === value);
			const label = document.createElement('span');
			label.className = 'corporate-print-choice';
			label.dataset.corporateField = sourceId;
			label.dataset.fieldId = sourceId;
			label.dataset.printValue = '';
			label.textContent = option?.label.trim() || value;
			control.replaceWith(label);
		} else if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
			control.value = value;
		} else {
			control.dataset.printValue = '';
			control.textContent = value;
		}
	}
}

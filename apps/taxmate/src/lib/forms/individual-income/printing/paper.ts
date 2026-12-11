import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { formatPrintAmount, formatPrintPaymentAmount } from '#lib/printing/print-amount.ts';
import type { IncomeForm } from '..';
import { legacy1700IncomeSourceChecked } from '../form-1700/compensation';
import { calculateIndividualIncome, incomeAmountDecimals, incomeCalculatedFields, incomeOutputValues, incomePageApplies, incomePaymentFieldIds, isIncomeAmount } from '..';
import { revisedActivityFieldId, revisedActivityRegime, revisedActivityRegimeApplies, revisedActivitySlots } from '../form-1701/annual-2018-activities';
import { juneActivityFieldId, juneActivityRegimeId, juneActivitySlots, juneActivityTemplateId } from '../form-1701/annual-june-activities';
import { incomeIncludesSpouse } from '../profile-fields';
import { is1701MSOverpaymentSelected, overpaymentOptions1701MS } from '../short-returns/form-1701ms-overpayment';
import branchCodeStyles from '#lib/printing/branch-code-boxes.css?raw';
import sourceStyles from './templates/source-layout.css?raw';
import paginationStyles from '../../shared/withholding-print.css?raw';
import paperStyles from './paper.css?raw';

const templates = import.meta.glob<string>('./templates/form-*.html', { query: '?raw', import: 'default' });

export const legacy1700PrintStyles = `${paginationStyles}\n${paperStyles}\n${branchCodeStyles}`;
export const individualIncomePaperStyles = `${sourceStyles}\n${legacy1700PrintStyles}`;

export async function loadIndividualIncomePaper(code: string): Promise<string> {
	const load = templates[`./templates/form-${code.toLowerCase()}.html`];
	if (!load) throw new Error(`No printable layout is available for ${code}.`);
	const resource = Effect.tryPromise({
		try: load,
		catch: cause => ({ _tag: 'IncomePaperLoadFailure' as const, code, cause })
	});
	return runPromisePreservingError(Effect.mapError(resource, failure => failure.cause));
}

export type PaperControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export function paperControls(root: ParentNode): PaperControl[] {
	return [...root.querySelectorAll<PaperControl>('[data-income-field]')];
}

export function fitLegacyIncomePrintValues(root: ParentNode): void {
	for (const slot of root.querySelectorAll<HTMLElement>(':is(.legacy-1700-print-value, .legacy-1701-print-value) > [data-legacy-print-id]')) {
		if (!slot.textContent || slot.firstElementChild) continue;
		const box = slot.parentElement!;
		const style = getComputedStyle(slot);
		const size = parseFloat(style.fontSize);
		const spacing = parseFloat(style.letterSpacing) || 0;
		const width = slot.getBoundingClientRect().width - spacing;
		if (width > box.clientWidth && box.clientWidth > 0) {
			// Leave room for the final digit or letter next to a ruling.
			const scale = (box.clientWidth - 1) / width;
			slot.style.fontSize = `${size * scale}px`;
			if (spacing > 0) slot.style.letterSpacing = `${spacing * scale}px`;
		}
	}
}

export function renderIncomePrintChoices(root: ParentNode, form: IncomeForm): void {
	// Display the selected label in the dropdown's slot.
	if (!['1700v2018', '1701v2018', '1701A', '1701Q', '1701Qv2018'].includes(form.code)) return;
	for (const control of root.querySelectorAll<HTMLSelectElement>('select[data-income-field]')) {
		const label = document.createElement('span');
		label.id = control.id;
		label.className = 'individual-income-print-choice';
		label.dataset.incomeField = control.dataset.incomeField;
		label.dataset.fieldId = control.id;
		label.dataset.printValue = '';
		label.style.width = `${control.getBoundingClientRect().width}px`;
		const text = control.selectedOptions[0]?.text.trim() ?? '';
		label.textContent = form.code === '1701A' && control.id.includes('drpATCCode') ? text.split('-')[0].trim() : text;
		control.replaceWith(label);
	}
}

export function visiblePaperPages(root: ParentNode, form: IncomeForm, values: Record<string, string>): HTMLElement[] {
	return [...root.querySelectorAll<HTMLElement>('[data-income-page]')].filter(page => incomePageApplies(form, page.dataset.incomePage!, values));
}

export function expandRevisedActivityPaper(root: ParentNode, form: IncomeForm, values: Record<string, string>): void {
	if (form.code !== '1701v2018') return;
	const templates = [...root.querySelectorAll<HTMLElement>('[data-income-page$="TYPE"]')];
	if (!templates.length) return;
	if (incomePageApplies(form, '1mTYPE', values)) {
		const joint = incomeIncludesSpouse(form.code, values);
		for (const slot of revisedActivitySlots(values)) {
			const regime = revisedActivityRegime(values, slot);
			if (!regime || !(revisedActivityRegimeApplies(values, false, regime) ||
				(joint && revisedActivityRegimeApplies(values, true, regime)))) continue;
			for (const template of templates) {
				const page = template.cloneNode(true) as HTMLElement;
				for (const control of paperControls(page)) {
					control.dataset.incomeField = revisedActivityFieldId(control.dataset.incomeField!, slot);
					const id = control.id;
					control.id = `${id}-${slot}`;
					if (control.name.endsWith('TYPE')) control.name = control.dataset.incomeField;
					for (const label of page.querySelectorAll<HTMLLabelElement>('label[for]')) {
						if (label.htmlFor === id) label.htmlFor = control.id;
					}
				}
				templates[0].before(page);
			}
		}
	}
	for (const template of templates) template.remove();
}

export function expandJuneActivityPaper(root: ParentNode, form: IncomeForm, values: Record<string, string>): void {
	if (form.code !== '1701') return;
	const templates = [...root.querySelectorAll<HTMLElement>('[data-income-page$="TYPE"]')];
	if (!templates.length) return;
	const joint = incomeIncludesSpouse(form.code, values);
	for (const { slot, regime } of juneActivitySlots(values, joint)) {
		for (const template of templates) {
			const page = template.cloneNode(true) as HTMLElement;
			page.dataset.incomePage = juneActivityFieldId(template.dataset.incomePage!, slot);
			page.dataset.juneActivityRegime = regime;
			for (const control of paperControls(page)) {
				const field = control.dataset.incomeField!;
				control.dataset.incomeField = juneActivityFieldId(field, slot);
				control.id = juneActivityFieldId(control.id, slot);
				if (field !== control.dataset.incomeField) control.dataset.fieldId = field;
				control.name = juneActivityFieldId(control.name, slot);
			}
			for (const label of page.querySelectorAll<HTMLLabelElement>('label[for]'))
				label.htmlFor = juneActivityFieldId(label.htmlFor, slot);
			templates[0].before(page);
		}
	}
	for (const template of templates) template.remove();
}

export function renderIndividualIncomeValues(root: ParentNode, form: IncomeForm, values: Record<string, string>, errors: Record<string, string> = {}): void {
	const calculated = incomeOutputValues(form, calculateIndividualIncome(form, values));
	const computed = incomeCalculatedFields(form, values);
	const profileFields = new Set(Object.values(form.identity));
	const paymentFields = incomePaymentFieldIds(form.code);
	// Legacy profile names occupy separate boxes and the taxpayer may complete those boxes.
	if (form.code === '1700' || form.code === '1701') profileFields.delete(form.identity.taxpayerName!);
	for (const control of paperControls(root)) {
		const key = control.dataset.incomeField!;
		const template = form.code === '1701' ? juneActivityTemplateId(key) : key;
		let value = calculated[key] ?? '';
		if (template === juneActivityRegimeId) {
			value = control.closest<HTMLElement>('[data-june-activity-regime]')?.dataset.juneActivityRegime ?? value;
		} else if (!value && template !== key && /^frm1701:txtPg[1-5]m(?:TIN[1-4]|BranchCode|RegisteredName)TYPE$/.test(template)) {
			value = values[template] ?? '';
		}
		if (isIncomeAmount(form, template)) {
			const format = paymentFields.has(template) ? formatPrintPaymentAmount : formatPrintAmount;
			value = format(value, incomeAmountDecimals(form));
		}
		if (key === form.year && /^\d{2}$/.test(value) === false && ['1700', '1701'].includes(form.code) && value.length === 4) value = value.slice(-2);
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) value = value.slice(5).replace('-', '/') + '/' + value.slice(0, 4);
		const incomingError = errors[key] ?? errors[control.id];
		if (incomingError) {
			control.setAttribute('aria-invalid', 'true');
			control.title = incomingError;
		} else {
			control.removeAttribute('aria-invalid');
			control.removeAttribute('title');
		}
		const readonly = computed.has(key) || (profileFields.has(key) && !!value);
		if (control instanceof HTMLInputElement && control.type === 'radio') {
			control.checked = control.value === value;
			control.disabled = readonly;
		} else if (control instanceof HTMLInputElement && control.type === 'checkbox') {
			const disposition = form.code === '1701MS' ? overpaymentOptions1701MS.find(option => option.choice === key) : undefined;
			if (disposition) control.checked = is1701MSOverpaymentSelected(disposition, calculated);
			else if (form.code === '1700' && /^frm1700:SourceOfIncome_[12]$/.test(key)) control.checked = legacy1700IncomeSourceChecked(key, value);
			else control.checked = control.dataset.incomeChoice ? control.value === value : ['Y', '1', 'true', 'on'].includes(value);
			control.disabled = readonly;
		} else if (control instanceof HTMLSelectElement) {
			if (control.value !== value) control.value = value;
			control.disabled = readonly;
		} else {
			control.readOnly = readonly;
			if (control.value !== value) control.value = value;
		}
	}
}

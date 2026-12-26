import type { PaperSource } from '../../shared/paper-patterns';
import { realPropertyPaper } from './real-property-print';
import propertyStyles from './real-property-print.css?raw';
import type { PrintPaperSize } from '#lib/printing/profiles.ts';
import { loadPrintTemplate } from './print-template';
import { businessTaxDisplayValue, businessTaxSectionFields } from '..';
import { loadScheduleTemplates } from './packaged-schedule-print';
import { fillStructuredExciseSchedules } from './packaged-structured-excise-print';
import { prepareStockDeclaration } from './packaged-stock-print';
import { renderReturnWorkpaper, returnWorkpaperStyles } from './return-workpaper';
import { scheduleRecords, scheduleRollup, type ContinuationSection } from './packaged-schedule-layout';
import type { BusinessTaxDefinition, BusinessTaxField, Values } from '../types';
import { formatPrintAmount, formatPrintPaymentAmount, isPaymentDetailsSection } from '#lib/printing/print-amount.ts';
import { fillImageSchedule } from './packaged-image-schedule-print';
import { fillBeveragePaymentArtwork, fillLegacyPaymentArtwork, reuseStockPaymentArtwork } from './packaged-image-payment-print';
import capitalFields from '../packaged-data/packaged-capital-fields.json';
import exciseFields from '../packaged-data/packaged-excise-fields.json';
import transferFields from '../packaged-data/packaged-transfer-fields.json';
import packagedStyles from './packaged-tax-print.css?raw';
import imageStyles from './packaged-image-print.css?raw';

const templates = import.meta.glob<PaperSource>('./packaged-print-layouts/*.json', { import: 'default' });
const aliasesByForm: Record<string, Record<string, string | string[]>> = {
	...capitalFields, ...exciseFields, ...transferFields
};
// These revisions print their populated continuation schedules as separate attachments.
const separateScheduleRevisions = new Set([
	'1707', '1707Av2021', '1800', '1801', '1801v2018',
	'2200Av2020', '2200AN', '2200ANv2018', '2200M', '2200Mv2018', '2200P', '2200Pv2020', '2200Tv2020'
]);
const exciseScheduleAttachmentHeadings = new Set(['2200M', '2200Mv2018', '2200P', '2200Pv2020', '2200S', '2200Tv2020']);
const stockPaymentFirstItems = new Map([
	['1707v2018', 19], ['1800v2018', 20], ['1707Av2021', 22], ['1801v2018', 25], ['2000v2018', 20], ['2000OTv2018', 22], ['2200Av2020', 25], ['2200ANv2018', 25], ['2200Cv2018', 25], ['2200Mv2018', 25],
	['2200Pv2020', 25], ['2200Tv2020', 25]
]);
const alwaysPrintPayments = new Set(['1706', '1707', '1707v2021', ...stockPaymentFirstItems.keys()]);

export const packagedTaxPrintStyles = `${returnWorkpaperStyles}\n${packagedStyles}\n${imageStyles}\n${propertyStyles}`;

function printableValue(field: BusinessTaxField, values: Values, override?: string): string {
	if (field.visible?.(values) === false) return '';
	const raw = override ?? values[field.id] ?? field.defaultValue ?? '';
	if (field.type === 'date') return raw.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
	if (field.options?.find(option => option.value === raw)?.code) return raw;
	return (override === undefined ? field.editorValue?.(values) : undefined) ?? businessTaxDisplayValue(field, raw);
}

function compositePart(raw: string, part: string): string {
	const date = /^(\d{4})(?:-(\d{2})-(\d{2}))?$/.exec(raw);
	if (part === 'year') return date?.[1] ?? '';
	if (part === 'month') return date?.[2] ?? '';
	if (part === 'day') return date?.[3] ?? '';
	const tin = /^(\d{3})-?(\d{3})-?(\d{3})(?:-?(\d{3,5}))?$/.exec(raw);
	const parts: Record<string, number> = { tin1: 1, tin2: 2, tin3: 3, branch: 4 };
	return tin?.[parts[part]] ?? '';
}

function putValue(slot: HTMLElement, field: BusinessTaxField, value: string, raw: string, selectChoice: boolean): boolean {
	if (slot instanceof HTMLInputElement && ['radio', 'checkbox'].includes(slot.type)) {
		if (!selectChoice && slot.type === 'radio' && slot.value !== raw) return false;
		slot.checked = selectChoice || (slot.type === 'radio' ? slot.value === raw : ['Y', 'true', '1'].includes(raw));
		return slot.checked;
	}
	if (selectChoice) value = '✓';
	if (slot instanceof HTMLInputElement && /^frm1707Av2021:txtS[12]C2NameOfCorporateStockI\d+$/.test(slot.id)) {
		const text = document.createElement('span');
		text.className = 'packaged-print-wrapped-value';
		text.id = slot.id;
		text.textContent = value;
		slot.replaceWith(text);
		slot = text;
	} else if (slot instanceof HTMLInputElement) {
		slot.type = 'text';
		slot.value = value;
		slot.setAttribute('value', value);
		slot.dataset.businessTaxPrintField = field.id;
	} else if (slot instanceof HTMLSelectElement || slot instanceof HTMLTextAreaElement) {
		const text = document.createElement('span');
		text.className = 'packaged-print-choice';
		text.id = slot.id;
		text.dataset.printValue = '';
		slot.replaceWith(text);
		slot = text;
		slot.textContent = value;
	} else if (['SPAN', 'FONT'].includes(slot.tagName) || /^rdo(?:Select\d*|Container)$/i.test(slot.id)) {
		slot.textContent = value;
	} else {
		return false;
	}
	slot.dataset.packagedField = field.id;
	if (['money', 'number', 'decimal'].includes(field.type)) {
		slot.classList.add('packaged-print-number');
	}
	return true;
}

function indexSlots(surface: HTMLElement, fields: Map<string, BusinessTaxField>, paymentAmounts: ReadonlySet<string>): Map<string, HTMLElement[]> {
	for (const slot of surface.querySelectorAll('.packaged-image-coordinate-layer :is(span, font)[id]')) {
		slot.textContent = '';
	}
	const slots = new Map<string, HTMLElement[]>();
	for (const slot of surface.querySelectorAll<HTMLElement>('input, select, textarea, span[id], font[id], [id^="rdoSelect"], [id="rdoContainer"]')) {
		if (slot.hasAttribute('data-package-static')) continue;
		const names = new Set([slot.id, slot.getAttribute('name')].filter(Boolean));
		for (const name of names) {
			const key = name!.toLowerCase();
			const matches = slots.get(key) ?? [];
			matches.push(slot);
			slots.set(key, matches);
		}
		if (slot instanceof HTMLInputElement) {
			slot.removeAttribute('checked');
			slot.checked = false;
			if (!['checkbox', 'radio'].includes(slot.type)) {
				const field = fields.get(slot.id) ?? fields.get(slot.name);
				// Source-only amount cells use a literal decimal zero in the packaged template.
				const amount = field ? field.type === 'money' : slot.defaultValue === '0.00';
				const payment = (field && paymentAmounts.has(field.id)) || slot.closest('[data-package-payment]');
				slot.value = amount && !payment ? formatPrintAmount(undefined) : '';
				slot.setAttribute('value', slot.value);
			}
		} else if (slot instanceof HTMLSelectElement) {
			slot.selectedIndex = -1;
		}
	}
	return slots;
}

function fitImageText(surface: HTMLElement): void {
	const selectors = [
		".packaged-image-coordinate-layer [data-packaged-field$='Region']",
		".packaged-image-coordinate-layer [id^='Print_txtS1C2NameOfCorporateStockI'][data-packaged-field]",
		".packaged-image-coordinate-layer [id^='Print_txtS2C2NameOfCorporateStockI'][data-packaged-field]"
	].join(',');
	for (const value of surface.querySelectorAll<HTMLElement>(selectors)) {
		const available = value.parentElement?.clientWidth ?? 0;
		const text = value.textContent ?? '';
		if (!available || !text.trim()) continue;
		value.classList.add('packaged-image-fitted-text');
		if (value.id.startsWith('Print_') && value.offsetWidth > available) {
			const middle = Math.floor(text.length / 2);
			const before = text.lastIndexOf(' ', middle);
			const after = text.indexOf(' ', middle);
			const split = before < 0 ? after : after < 0 || middle - before <= after - middle ? before : after;
			if (split > 0) {
				value.replaceChildren(text.slice(0, split + 1), document.createElement('br'), text.slice(split + 1));
			}
		}
		const width = value.offsetWidth;
		if (width) value.style.transform = `scaleX(${Math.min(1, (available - 2) / (width + 5))})`;
	}
}

export function fitPackagedImageTextToFrame(surface: HTMLElement): void {
	for (const value of surface.querySelectorAll<HTMLElement>('.packaged-image-fitted-text')) {
		const cell = value.parentElement?.getBoundingClientRect();
		if (!cell?.width) continue;
		const range = document.createRange();
		range.selectNodeContents(value);
		const visibleWidth = Math.max(0, ...Array.from(range.getClientRects(), rect => rect.right - cell.left));
		if (visibleWidth <= cell.width - 1) continue;
		const current = new DOMMatrixReadOnly(getComputedStyle(value).transform).a;
		value.style.transform = `scaleX(${current * (cell.width - 2) / visibleWidth})`;
	}
}

function hasValue(field: BusinessTaxField, values: Values, payment = false): boolean {
	const value = printableValue(field, values);
	if (!value.trim() || (payment && !formatPrintPaymentAmount(value))) return false;
	return field.computed ? !/^[+-]?0+(?:\.0+)?%?$/.test(value)
		: values[field.id] !== field.defaultValue;
}

function preparePaymentArtwork(surface: HTMLElement, form: BusinessTaxDefinition, values: Values, bound: Set<string>): void {
	const code = form.code;
	const firstStockPaymentItem = stockPaymentFirstItems.get(code);
	if (firstStockPaymentItem !== undefined) {
		reuseStockPaymentArtwork(surface, firstStockPaymentItem, bound, form.category === 'Excise Tax' ? 'IV' : 'III');
		return;
	}
	const image = surface.querySelector<HTMLImageElement>('.packaged-legacy-payment-artwork > img, [data-package-page="image"] .packaged-image-coordinate-layer > img');
	const legacyPayment = code === '1706' || code === '1707' || code === '2000' || code === '2000OT';
	if (!image || (!legacyPayment && code !== '2200S')) return;
	const paymentFields = form.sections.filter(section => isPaymentDetailsSection(section.title))
		.flatMap(section => businessTaxSectionFields(section, values))
		.filter(field => field.type === 'money' || hasValue(field, values))
		.map(field => {
			const value = printableValue(field, values);
			return { id: field.id, value: field.type === 'money' ? formatPrintPaymentAmount(value) : value };
		});
	if (legacyPayment) {
		fillLegacyPaymentArtwork(code, image,
			paymentFields, bound);
		return;
	}
	fillBeveragePaymentArtwork(image,
		paymentFields, bound);
}

function mineralScheduleDue(form: string, atc: string, date: string): string | undefined {
	switch (form) {
		case '2200M':
			return ({ XM010: 'frm2200M:txtL1', XM020: 'frm2200M:txtL2' } as Record<string, string>)[atc];
		case '2200Mv2018': {
			const year = Number(date.slice(0, 4));
			const index = atc === 'XM020' ? 4 : atc === 'XM010' && year >= 2018 ? Math.min(year - 2017, 3) : 0;
			return index ? `frm2200M:txtSched1_TotalTaxDue${index}` : undefined;
		}
	}
}

function remainingSections(form: BusinessTaxDefinition, values: Values, bound: Set<string>, overflow: Set<string>, paymentAmounts: ReadonlySet<string>): ContinuationSection[] {
	const needsPrint = (field: BusinessTaxField) => (!bound.has(field.id) || overflow.has(field.id))
		&& !(alwaysPrintPayments.has(form.code) && /:paymentType[012]$/.test(field.id))
		&& !(form.code === '1800v2018' && /:paymentMethod2[0-2]$/.test(field.id))
		&& !(form.code === '1801v2018' && /:(?:cash|check|tax)Method$/.test(field.id))
		&& !((form.code === '2000' || form.code === '2000v2018') && /:paymentMode2[0-3]$/.test(field.id))
		&& !((form.code === '2000OT' || form.code === '2000OTv2018') && /:paymentMode2[2-5]$/.test(field.id))
		&& hasValue(field, values, paymentAmounts.has(field.id));
	return form.sections.flatMap<ContinuationSection>(section => {
		if (section.visible?.(values) === false || section.editorContentsVisible?.(values) === false) return [];
		if ((stockPaymentFirstItems.has(form.code) || form.code === '1706' || form.code === '1707' || form.code === '2000' || form.code === '2000OT' || form.code === '2200S') && isPaymentDetailsSection(section.title)) {
			const details = businessTaxSectionFields(section, values).filter(needsPrint);
			const part = form.category === 'Excise Tax' || form.code === '2000' || form.code === '2000OT' ? 'IV' : 'III';
			return details.length ? [{ ...section, title: `Part ${part} — Supplemental payment details`,
				fields: details, rows: undefined }] : [];
		}
		const records = scheduleRecords(section, values).filter(record => record.fields.some(needsPrint));
		const retain = (field: BusinessTaxField) => needsPrint(field) || (records.length > 0 && field.computed);
		const fields = section.fields.filter(retain);
		const editorTotals = section.editorTotals?.filter(retain);
		if (!records.length && !fields.length && !editorTotals?.length) return [];
		return [{ ...section, rows: records.map(record => record.fields), scheduleRecords: records, repeat: undefined, fields, editorTotals }];
	});
}

export async function renderPackagedTaxPaper(
	surface: HTMLElement,
	form: BusinessTaxDefinition,
	values: Values,
	width: number,
	height: number,
	paperSize: PrintPaperSize = 'legal'
): Promise<void> {
	if (form.code === '1706') {
		surface.append(realPropertyPaper(paperSize, values));
	} else {
		const load = templates[`./packaged-print-layouts/${form.code.toLowerCase()}.json`];
		if (!load) throw new Error(`No packaged eBIRForms layout is available for ${form.code}.`);
		const template = await loadPrintTemplate(load, 'packaged-paper', form.code);
		surface.append(template);
	}
	prepareStockDeclaration(surface, form.code, values);

	const allFields = new Map(form.sections
		.flatMap(section => [...businessTaxSectionFields(section, values), ...section.editorTotals ?? []])
		.map(field => [field.id, field]));
	const paymentAmounts = new Set(form.sections.filter(section => isPaymentDetailsSection(section.title))
		.flatMap(section => businessTaxSectionFields(section, values).filter(field => field.type === 'money').map(field => field.id)));
	const slots = indexSlots(surface, allFields, paymentAmounts);
	const fields = new Map(form.sections.filter(section => section.visible?.(values) !== false &&
		section.editorContentsVisible?.(values) !== false)
		.flatMap(section => [...businessTaxSectionFields(section, values), ...section.editorTotals ?? []])
		.map(field => [field.id, field]));
	const { sourceValues, continuationIds } = scheduleRollup(form.code, form.sections, values);
	const printedValues = { ...values, ...sourceValues };
	const aliases = aliasesByForm[form.code] ?? {};
	const bound = new Set<string>();
	const populated = new Set<HTMLElement>();
	const fill = (field: BusinessTaxField, targets: string | string[], part?: string, choice?: string, override?: string) => {
		if (field.visible?.(values) === false && field.type !== 'money') return;
		const raw = values[field.id] ?? field.defaultValue ?? '';
		if (choice !== undefined && choice !== raw) return;
		const display = part ? compositePart(printedValues[field.id] ?? raw, part)
			: printableValue(field, printedValues, override);
		const format = paymentAmounts.has(field.id) ? formatPrintPaymentAmount : formatPrintAmount;
		const value = field.type === 'money' && !part ? format(display) : display;
		for (const id of typeof targets === 'string' ? [targets] : targets) {
			for (const slot of slots.get(id.toLowerCase()) ?? []) {
				if (!surface.contains(slot)) continue;
				const page = slot.closest<HTMLElement>('[data-package-page]');
				const cents = field.type === 'money' && page?.dataset.packagePage === 'image' && /^txtTax/i.test(slot.id)
					? slots.get(`${id.toLowerCase()}_2`)?.find(candidate => page.contains(candidate)) : undefined;
				const amount = cents && /^-?[\d,]+\.\d{2}$/.test(value) ? value.split('.') : undefined;
				if (!putValue(slot, field, amount?.[0] ?? value, raw, choice !== undefined)) continue;
				if (amount && cents) {
					cents.textContent = amount[1];
					slot.dataset.packagedValue = value;
				}
				if (!part || value) bound.add(field.id);
				const scheduleIdentification = page?.dataset.packagePage === 'image-schedule' &&
					/^txtSched1(?:TIN[123]|BranchCode|TaxpayerName)$/i.test(slot.id);
				if (!scheduleIdentification && (value || choice !== undefined) && hasValue(field, values)) {
					if (page) populated.add(page);
				}
			}
		}
	};
	for (const [alias, targets] of Object.entries(aliases)) {
		const match = /^([^#=]+)(?:#([^=]+)|=(.*))?$/.exec(alias);
		const field = match && fields.get(match[1]);
		if (field) fill(field, targets, match[2], match[3]);
	}
	const structuredContinuationValues = fillStructuredExciseSchedules(form, values, slots, bound,
		(field, target, value) => fill(field, target, undefined, undefined, value));
	const scheduleDues = new Map<string, BusinessTaxField[]>();
	for (const field of fields.values()) {
		if (form.category !== 'Excise Tax' || !/:\d+:due$/.test(field.id)) continue;
		const atc = values[field.id.replace(/:due$/, ':atc')];
		const date = values[`frm${form.code}:returnDate`] ?? '';
		const target = atc && mineralScheduleDue(form.code, atc, date);
		if (!target) continue;
		const group = scheduleDues.get(target) ?? [];
		group.push(field);
		scheduleDues.set(target, group);
	}
	for (const [target, group] of scheduleDues) {
		if (group.length === 1 && !bound.has(group[0].id)) fill(group[0], target);
	}
	for (const field of fields.values()) {
		if (!bound.has(field.id)) fill(field, field.id);
	}
	const imageContinuationValues = fillImageSchedule(form, values, slots, bound, populated);
	fitImageText(surface);

	for (const row of surface.querySelectorAll<HTMLElement>('[data-package-payment]')) {
		if (row.parentElement?.hasAttribute('data-package-payment')) continue;
		const group = [...row.parentElement!.children].filter(child => child.hasAttribute('data-package-payment'));
		const hasPayment = group.some(part => [...part.querySelectorAll<HTMLElement>('[data-packaged-field]')]
			.some(slot => {
				const field = fields.get(slot.dataset.packagedField!)!;
				return hasValue(field, values, paymentAmounts.has(field.id));
			}));
		if (!hasPayment && !alwaysPrintPayments.has(form.code)) row.hidden = true;
	}
	preparePaymentArtwork(surface, form, values, bound);
	for (const page of surface.querySelectorAll<HTMLElement>('[data-package-page]')) {
		const kind = page.dataset.packagePage;
		if ((kind === 'schedule' || kind === 'image-schedule') && !populated.has(page)) {
			page.remove();
			continue;
		}
		page.classList.add('business-tax-print-form');
		page.dataset.businessTaxCode = form.code;
		page.dataset.packagedCode = form.code;
	}
	const continuationSubtotals = { ...structuredContinuationValues, ...imageContinuationValues };
	const continuationValues = { ...values, ...continuationSubtotals };
	const sections = remainingSections(form, continuationValues, bound, continuationIds, paymentAmounts);
	if (sections.length) {
		const sourcePage = surface.querySelector<HTMLElement>('.packaged-print-page:last-child');
		const continuation = document.createElement('div');
		surface.append(continuation);
		const separateSchedules = separateScheduleRevisions.has(form.code);
		const scheduleTemplates = await loadScheduleTemplates(form.code);
		const hasAttachment = sections.some(section => section.scheduleRecords?.length && scheduleTemplates.has(section.title));
		if (hasAttachment) {
			for (const note of surface.querySelectorAll<HTMLElement>('[data-package-attachment-note]')) note.hidden = false;
		}
		// The annual gain attachment's original header, body and subtotal tables are 900 px wide.
		const workpaperWidth = form.code === '1707Av2021' && hasAttachment ? Math.max(width, 900) : width;
		renderReturnWorkpaper(continuation, { ...form, sections }, continuationValues, workpaperWidth, height * workpaperWidth / width, {
			heading: hasAttachment && exciseScheduleAttachmentHeadings.has(form.code) ? 'Schedule attachment' : 'TaxMate · Return continuation',
			scheduleTemplates, separateSchedules
		});
		for (const total of continuation.querySelectorAll<HTMLElement>('[data-package-total] [data-workpaper-field]')) {
			if (!Object.hasOwn(continuationSubtotals, total.dataset.workpaperField!)) continue;
			const label = total.closest('[data-package-total]')?.previousElementSibling;
			if (!label) continue;
			const caption = document.createElement('strong');
			caption.textContent = 'Subtotal of entries on this attachment';
			label.replaceChildren(caption);
		}
		const sheet = continuation.firstElementChild as HTMLElement;
		const sourceBox = sourcePage?.getBoundingClientRect();
		const sourceWidth = Math.max(sourceBox?.width ?? 0, sourcePage?.scrollWidth ?? 0);
		const available = sourceBox ? height * Math.max(1, sourceWidth / width) - sourceBox.height : 0;
		const coverHeader = sheet.querySelector('header')?.getBoundingClientRect().height ?? 0;
		const inlineHeight = sheet.getBoundingClientRect().height - coverHeader + 26;
		// A few scalar values can remain with the source page if it only needs
		// a modest reduction in scale. A schedule still needs its full space.
		const slack = inlineHeight <= 120 && !sheet.querySelector('.workpaper-record, .packaged-schedule-table') ? 72 : 0;
		if (continuation.childElementCount === 1 && sourcePage &&
			!(separateSchedules && hasAttachment) &&
			!sourcePage.dataset.packagePage?.startsWith('image') &&
			inlineHeight < available + slack) {
			sheet.classList.remove('withholding-print-page-content');
			sheet.classList.add('packaged-inline-continuation');
			sheet.style.removeProperty('width');
			const heading = document.createElement('h2');
			heading.textContent = 'Return continuation';
			sheet.querySelector('header')?.replaceWith(heading);
			sourcePage.append(sheet);
		} else {
			continuation.replaceWith(...continuation.children);
		}
		continuation.remove();
	}
}

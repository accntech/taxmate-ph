import { beverages } from '../excise/excise-products';
import { enteredScheduleField, scheduleRecords } from './packaged-schedule-layout';
import { moneyString, moneyValue, type BusinessTaxDefinition, type Values } from '../types';

type ArtworkRow = {
	exempt?: string;
	sales?: string;
	taxable: string;
	due: string;
};
type RowAmounts = { exempt: number; sales: number; taxable: number; due: number };

const currency = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

// These are the fixed labels printed on the April 2014 artwork, not calculation tables.
const alcoholRows: Record<string, [group: string, row: string, rates: number[]]> = {
	XA035: ['xa1', '1', [15, 20, 20, 20, 20]],
	XA036: ['xa1', '2', [20, 20, 20.8, 21.63, 22.5]],
	XA061: ['xa2', '1', [260, 270.4, 281.22, 292.47, 304.16]],
	XA062: ['xa2', '2', [728, 757.12, 787.4, 818.9, 851.66]],
	XA070: ['xa2', '3', [31.2, 32.45, 33.75, 35.1, 36.5]],
	XA080: ['xa2', '4', [62.4, 64.9, 67.5, 70.2, 73]],
	XA055: ['xa3', '1', [17, 19, 21, 23.5, 24.44]],
	XA056: ['xa3', '2', [21, 22, 23, 23.5, 24.44]],
	XA057: ['xa3', '3', [29.12, 30.28, 31.5, 32.76, 34.07]]
};
const alcoholAdditionalBrackets: Partial<Record<number, number>> = { 2014: 21.39, 2015: 22.25, 2016: 23.14 };

const tobaccoRows: Record<string, [row: number, rates: number[]]> = {
	XT020: [3, [1.5, 1.56, 1.62, 1.68, 1.75]],
	XT035: [4, [20, 20, 20, 20, 20]],
	XT036: [5, [5, 5.2, 5.41, 5.62, 5.85]],
	XT040: [6, [12, 15, 18, 21, 30]],
	XT140: [7, [12, 17, 21, 25, 30]],
	XT150: [8, [25, 27, 28, 29, 30]]
};
const tobaccoInspectionRows: Record<string, [row: number, rate: number]> = {
	XT080: [0, 0.5], XT090: [1, 0.1], XT100: [2, 0.02], XT110: [3, 0.03]
};

function artworkRow(form: string, atc: string, year: number, rate: number): ArtworkRow | undefined {
	if (!/^(?:XA|XB|XT)\d{3}$/.test(atc)) return;
	switch (form) {
		case '2200S': {
			const index = beverages.findIndex(product => product.code === atc && product.rate === rate);
			if (index < 0) return;
			return { sales: 'txtSalesValue' + index, taxable: 'txtVolumeRemovals' + index, due: 'txtBasicTaxDue' + index };
		}
		case '2200A': {
			const row = alcoholRows[atc];
			if (!row) return;
			const [group, number, rates] = row;
			const additional = atc === 'XA056' && alcoholAdditionalBrackets[year] === rate;
			if (!additional && rates[year - 2014] !== rate) return;
			const suffix = `${additional ? 'XA056' : ''}${number}${year}`;
			return { exempt: `${group}_exempt${suffix}`, taxable: `${group}_taxable${suffix}`, due: `${group}_exciseTaxDue${suffix}` };
		}
		case '2200T': {
			const tobacco = tobaccoRows[atc];
			const inspection = tobaccoInspectionRows[atc];
			const prefix = inspection?.[1] === rate ? 'txtIns' : 'txtPro';
			if (prefix === 'txtPro' && tobacco?.[1][year - 2013] !== rate) return;
			const index = prefix === 'txtIns' ? String(inspection[0]) : `${tobacco[0]}${year}`;
			return { exempt: `${prefix}Exempt${index}`, taxable: `${prefix}Taxable${index}`, due: `${prefix}BasicTaxDue${index}` };
		}
	}
}

function noteScheduleAttachment(total: HTMLElement): void {
	const amount = total.parentElement!;
	const note = document.createElement('div');
	note.style.cssText = `position:absolute;left:16px;top:${parseFloat(amount.style.top) + 22}px;width:600px;font-size:11px`;
	note.textContent = 'The grand total includes the entries in the Schedule 1 attachment.';
	amount.after(note);
}

export function fillImageSchedule(
	form: BusinessTaxDefinition,
	values: Values,
	slots: Map<string, HTMLElement[]>,
	bound: Set<string>,
	populated: Set<HTMLElement>
): Values {
	if (!['2200A', '2200S', '2200T'].includes(form.code)) return {};
	const total = slots.get('totaltaxdue')?.[0];
	const page = total?.closest<HTMLElement>('[data-package-page="image-schedule"]');
	if (!total || !page) return {};
	const year = Number(values[`frm${form.code}:returnDate`]?.slice(0, 4));
	const rows = new Map<string, { source: ArtworkRow; amounts: RowAmounts; currencyBase: boolean }>();
	let attachmentDue = 0;
	let hasAttachment = false;
	for (const section of form.sections) {
		if (section.visible?.(values) === false || section.editorContentsVisible?.(values) === false) continue;
		for (const record of scheduleRecords(section, values)) {
			const atcField = record.fields.find(field => field.id.endsWith(':atc'));
			if (!atcField) continue;
			const atc = values[atcField.id];
			const prefix = atcField.id.slice(0, -3);
			const rate = values[prefix + 'effectiveRate'];
			const due = moneyValue(values[prefix + 'due']);
			const source = rate && artworkRow(form.code, atc, year, moneyValue(rate));
			const currencyBase = ['XA035', 'XT035'].includes(atc);
			const taxable = form.code === '2200S' ? 'volume' : currencyBase ? 'taxableValue' : 'taxableQuantity';
			const exempt = currencyBase ? 'exemptValue' : 'exemptQuantity';
			const represented = ['atc', 'rateOverride', taxable, form.code === '2200S' ? 'salesValue' : exempt];
			const includesOtherDetails = record.fields.some(field => enteredScheduleField(field, values) &&
				!represented.includes(field.id.slice(prefix.length)));
			if (!source || includesOtherDetails || Object.values(source).some(id =>
				!slots.get(id.toLowerCase())?.some(slot => page.contains(slot)))) {
				attachmentDue += due;
				hasAttachment = true;
				continue;
			}
			const row = rows.get(source.due) ?? { source, amounts: { exempt: 0, sales: 0, taxable: 0, due: 0 }, currencyBase };
			row.amounts.exempt += moneyValue(values[prefix + exempt]);
			row.amounts.sales += moneyValue(values[prefix + 'salesValue']);
			row.amounts.taxable += moneyValue(values[prefix + taxable]);
			row.amounts.due += due;
			rows.set(source.due, row);
			for (const field of record.fields) bound.add(field.id);
		}
	}
	for (const { source, amounts, currencyBase } of rows.values()) {
		for (const [column, id] of Object.entries(source) as [keyof ArtworkRow, string][]) {
			const format = currencyBase || column === 'sales' || column === 'due' ? currency : quantity;
			for (const slot of slots.get(id.toLowerCase()) ?? []) {
				if (page.contains(slot)) slot.textContent = format.format(amounts[column]);
			}
		}
	}
	if (!rows.size) populated.delete(page);
	else {
		populated.add(page);
		// These fixed artwork IDs are monetary columns; quantity and rate columns
		// have different IDs, except on the ad valorem rows with a currency base.
		for (const [id, candidates] of slots) {
			const amount = /^(?:txtsalesvalue\d+|txt(?:pro|ins)?basictaxdue\d+|xa\d_excisetaxdue\w+|xa1_(?:exempt|taxable)1\d{4}|txtpro(?:exempt|taxable)4\d{4})$/.test(id);
			if (!amount) continue;
			for (const candidate of candidates) {
				if (page.contains(candidate) && !candidate.textContent?.trim()) candidate.textContent = currency.format(0);
			}
		}
	}
	if (!hasAttachment) return {};
	if (rows.size) noteScheduleAttachment(total);
	const scheduleKey = form.code === '2200S' ? 'schedule1' : 'schedule1-2';
	return { [`frm${form.code}:${scheduleKey}:total`]: moneyString(attachmentDue) };
}

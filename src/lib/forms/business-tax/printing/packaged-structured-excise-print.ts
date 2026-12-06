import { alcohol } from '../excise/excise-products';
import { enteredScheduleField, scheduleRecords } from './packaged-schedule-layout';
import { moneyString, moneyValue, type BusinessTaxDefinition, type BusinessTaxField, type Values } from '../types';

type Slots = Map<string, HTMLElement[]>;
type Bind = (field: BusinessTaxField, target: string, value?: string) => void;

type SourceRow = {
	fields: Record<string, string>;
	single?: boolean;
};

const datedAlcoholGroups: Partial<Record<string, string>> = {
	XA035: '1A', XA036: '1B', XA061: '2A', XA062: '2A', XA070: '2B',
	XA080: '2C', XA090: '2D', XA055: '3A', XA056: '3A', XA057: '3B'
};
const datedTobaccoGroups: Partial<Record<string, string>> = {
	XT020: '2', XT035: '3A', XT036: '3B', XT040: '4A', XT155: '4B', XT160: '5',
	XT170: '7A', XT180: '7B'
};
const tobaccoInspection = new Set(['XT080', 'XT090', 'XT100', 'XT110', 'XT190', 'XT200']);

const legacyAutomobile: SourceRow = {
	fields: {
		atc: 'frm2200AN:sched1Atc0', description: 'frm2200AN:sched1Other0',
		effectiveRate: 'frm2200AN:sched1TaxRate0', exemptUnits: 'frm2200AN:sched1ExemptA0',
		taxableUnits: 'frm2200AN:sched1TaxableA0', exemptValue: 'frm2200AN:sched1ExemptB0',
		taxableValue: 'frm2200AN:sched1TaxableB0', due: 'frm2200AN:sched1ExciseTaxDue0'
	},
	single: true
};

const totalsBySchedule: Record<string, Record<string, string>> = {
	'2200Av2020': { 'schedule1-2': 'frm2200Av2020:txtSched1_TotalDue', 'schedule1-3': 'frm2200Av2020:txtSched1_TotalDue' },
	'2200Tv2020': { 'schedule1-2': 'frm2200Tv2020:txtSched1_TotalDue', 'schedule1-3': 'frm2200Tv2020:txtSched1_TotalDue' },
	'2200AN': { schedule1: 'frm2200AN:totalTaxDue' },
	'2200ANv2018': { schedule1a: 'frm2200ANv2018:txtBasicExciseTaxDue', schedule1b: 'frm2200ANv2018:txtBasicExciseTaxDueNonEssentialGoods' },
	'2200Pv2020': { schedule1: 'frm2200P:txtSched1TotalTaxDue' }
};

function sourceRate(text: string): number | undefined {
	const label = text.trim();
	if (/^exempt$/i.test(label)) return 0;
	const amount = /^(?:P\s*)?(\d[\d,]*(?:\.\d+)?)%?$/i.exec(label)?.[1];
	return amount === undefined ? undefined : moneyValue(amount);
}

function datedRowId(code: string, atc: string, date: string): string | undefined {
	const year = date.slice(0, 4);
	const january2020 = year === '2020' && date < '2020-01-23';
	if (code === '2200Av2020') {
		const group = datedAlcoholGroups[atc];
		if (!group) return;
		if (atc === 'XA056' && year === '2020') return january2020 ? '3A_2020A' : '3B_2020B2';
		if (atc === 'XA062' && year === '2020') return january2020 ? '2A_2020A' : '2A_2020B2';
		const suffix = ['XA056', 'XA062'].includes(atc) || (year === '2020' && !january2020) ? 'B' : '';
		return `${group}_${year}${suffix}`;
	}
	if (tobaccoInspection.has(atc)) return atc.toLowerCase();
	const group = datedTobaccoGroups[atc];
	if (!group || (atc === 'XT170' && january2020)) return;
	if (atc === 'XT160' && year === '2020' && !january2020) return '5_1.23.2020';
	return `${group}_${year}`;
}

function sourceRow(
	code: string, atc: string, date: string, effectiveRate: string, override: string,
	slot: (id: string) => HTMLInputElement | undefined, petroleumRows: Map<string, string>
): SourceRow | undefined {
	if (!/^[A-Z]{2}\d{3}$/.test(atc) || !date || !effectiveRate) return;
	const rate = moneyValue(effectiveRate);
	if (code === '2200AN') return legacyAutomobile;
	if (code === '2200ANv2018') {
		const root = `frm${code}:txt${atc}`;
		const exempt = slot(`${root}Exempt1`);
		const label = exempt?.closest('td')?.previousElementSibling?.textContent ?? '';
		const compatible = sourceRate(label) === rate ||
			(!override && /50% of the applicable tax rate/.test(label));
		if (!compatible) return;
		return { fields: {
			exemptUnits: `${root}Exempt1`, taxableUnits: `${root}Taxable1`,
			exemptValue: `${root}Exempt2`, taxableValue: `${root}Taxable2`, due: `${root}TaxDue`
		} };
	}
	if (code === '2200Pv2020') {
		const row = petroleumRows.get(atc);
		if (!row) return;
		const root = 'frm2200P:txtSched1';
		const printedRate = slot(`${root}ApplicableRate${row}`);
		if (sourceRate(printedRate?.closest('td')?.textContent ?? '') !== rate) return;
		return { fields: {
			place: `${root}PlaceOfRemoval${row}`, local: `${root}LocalManuProd${row}`, imported: `${root}Imported${row}`,
			taxable: `${root}TotTaxRemovals${row}`, taxPaid: `${root}TaxPaidImported${row}`,
			underbond: `${root}UnderBond${row}`, exports: `${root}Exports${row}`, otherExempt: `${root}Others${row}`,
			taxFree: `${root}TotTaxPaid${row}`, due: `${root}BasicExciseTaxDue${row}`
		}, single: true };
	}
	const row = datedRowId(code, atc, date);
	if (!row) return;
	const root = `frm${code}:txtSched1_${row}`;
	const exportCell = slot(`${root}_Export`);
	if (sourceRate(exportCell?.closest('td')?.previousElementSibling?.textContent ?? '') !== rate) return;
	return { fields: {
		exemptQuantity: `${root}_Export`, exemptValue: `${root}_Export`,
		taxableQuantity: `${root}_Taxable`, taxableValue: `${root}_Taxable`, due: `${root}_Due`
	} };
}

function labelUpperAlcoholBracket(slot: (id: string) => HTMLInputElement | undefined): void {
	// Both fermented-liquor brackets in the package repeat the lower-price label.
	const table = slot('frm2200Av2020:txtSched1_3A_2020A_Export')?.closest('table');
	const bracket = [...table?.rows ?? []].find(row => row.cells[0]?.textContent?.trim() === 'XA056');
	const description = bracket?.cells[1]?.querySelector('p');
	const product = alcohol.find(entry => entry.code === 'XA056');
	if (description && product) description.textContent = product.description;
}

function addContinuationNote(total: HTMLInputElement, due: number): void {
	const label = total.closest('td')?.previousElementSibling;
	if (!label) return;
	const note = document.createElement('div');
	const amount = due.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	note.textContent = `Includes ${amount} on the Schedule 1 continuation.`;
	label.append(note);
}

export function fillStructuredExciseSchedules(
	form: BusinessTaxDefinition, values: Values, slots: Slots, bound: Set<string>, bind: Bind
): Values {
	const scheduleTotals = totalsBySchedule[form.code];
	if (!scheduleTotals) return {};
	const slot = (id: string) => slots.get(id.toLowerCase())?.find(element => element instanceof HTMLInputElement);
	if (form.code === '2200Av2020') labelUpperAlcoholBracket(slot);
	const petroleumRows = new Map<string, string>();
	if (form.code === '2200Pv2020') {
		for (const [name, [input]] of slots) {
			const index = /^frm2200p:txtsched1atc(\d+)$/.exec(name)?.[1];
			const product = input?.closest('td')?.textContent?.trim();
			if (index && product) petroleumRows.set(product, index);
		}
	}
	const date = values[`frm${form.code}:returnDate`];
	const rows = new Map<string, { field: BusinessTaxField; value: string }>();
	const totals = new Map<string, { field: BusinessTaxField; due: number; remainder: number; hasRemainder: boolean }>();
	const continuationValues: Values = {};
	for (const section of form.sections) {
		if (section.visible?.(values) === false || section.editorContentsVisible?.(values) === false) continue;
		const total = section.fields.find(field => field.id.endsWith(':total'));
		const schedule = total?.id.split(':')[1] ?? '';
		const totalSlot = scheduleTotals[schedule];
		if (!total || !totalSlot) continue;

		let remainder = 0;
		let hasRemainder = false;
		const selected = scheduleRecords(section, values);
		if (!selected.length) continue;
		for (const record of selected) {
			const fields = record.fields.filter(field => field.visible?.(values) !== false);
			const source = new Map(fields.map(field => [field.id.split(':').at(-1)!, field]));
			const value = (key: string) => values[source.get(key)?.id ?? ''] ?? '';
			const row = sourceRow(form.code, value('atc'), date, value('effectiveRate'), value('rateOverride'), slot, petroleumRows);
			// Check the whole row before printing it so values never straddle two copies.
			const printable = row && Object.entries(row.fields).flatMap(([key, target]) => {
				const field = source.get(key);
				return field ? [{ target, field, value: value(key) }] : [];
			});
			// The printed ATC and matching fixed rate already describe these two choices.
			const needsAnAttachment = [...source].some(([key, field]) =>
				!row?.fields[key] && !['atc', 'rateOverride'].includes(key) && enteredScheduleField(field, values));
			const canBind = row && !needsAnAttachment && printable?.every(({ target, value }) => !value || slot(target))
				&& !(row.single && rows.has(row.fields.due));
			if (!canBind || !printable) {
				hasRemainder = true;
				remainder += moneyValue(value('due'));
				continue;
			}
			for (const entry of printable) {
				if (!entry.value) continue;
				const previous = rows.get(entry.target);
				if (previous) {
					const sum = moneyValue(previous.value) + moneyValue(entry.value);
					entry.value = entry.field.type === 'money' ? moneyString(sum) : sum.toLocaleString('en-US', {
						useGrouping: false, maximumFractionDigits: 12
					});
				}
				rows.set(entry.target, entry);
			}
			for (const field of fields) bound.add(field.id);
		}

		const existing = totals.get(totalSlot);
		totals.set(totalSlot, {
			field: existing?.field ?? total,
			due: (existing?.due ?? 0) + moneyValue(values[total.id]),
			remainder: (existing?.remainder ?? 0) + remainder,
			hasRemainder: Boolean(existing?.hasRemainder || hasRemainder)
		});
		bound.add(total.id);
		continuationValues[total.id] = moneyString(remainder);
	}
	for (const [target, { field, value }] of rows) bind(field, target, value);
	for (const [target, total] of totals) {
		bind(total.field, target, moneyString(total.due));
		const input = slot(target);
		if (input && total.hasRemainder) addContinuationNote(input, total.remainder);
	}
	return continuationValues;
}

import type { BusinessTaxField, BusinessTaxSection, Values } from '../types';
import { businessTaxSectionRows } from '..';
import { moneyString, moneyValue } from '../types';
import capital from '../packaged-data/packaged-capital-schedules.json';
import transfer from '../packaged-data/packaged-transfer-schedules.json';
import excise from '../packaged-data/packaged-excise-schedules.json';

export type ScheduleColumn = {
	label: string;
	fields: string[];
	group?: string;
	rowNumber?: boolean;
	rowNumberPrefix?: string;
	numberBeforeValue?: boolean;
	width?: number;
};

export type ScheduleLayout = {
	source: string;
	title?: string;
	capacity?: number;
	columns: ScheduleColumn[];
	bands?: number[][];
	bandTitles?: string[];
	bandSources?: string[];
	omitEditorGutters?: boolean;
	rollup?: { slot: number; others: string[]; sum: string[]; blank?: string[] };
};

export type ScheduleRecord = { number: number; fields: BusinessTaxField[] };
export type ContinuationSection = BusinessTaxSection & { scheduleRecords?: ScheduleRecord[] };

const layouts: Record<string, Record<string, ScheduleLayout>> = { ...capital, ...transfer, ...excise };

export function scheduleLayout(code: string, sectionTitle: string): ScheduleLayout | undefined {
	return layouts[code]?.[sectionTitle];
}

export function scheduleLabel(label: string): string {
	return label.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matchesScheduleColumn(field: BusinessTaxField, aliases: string[], sourceLabel?: string): boolean {
	const candidates = [field.label, field.editorLabel, sourceLabel];
	return aliases.some(alias => candidates.some(candidate => candidate && scheduleLabel(alias) === scheduleLabel(candidate)));
}

export function enteredScheduleField(field: BusinessTaxField, values: Values): boolean {
	const entered = values[field.id]?.trim();
	return !field.computed && field.visible?.(values) !== false && Boolean(entered) && entered !== field.defaultValue;
}

export function scheduleRecords(section: BusinessTaxSection, values: Values): ScheduleRecord[] {
	return businessTaxSectionRows(section, values).flatMap((fields, index) =>
		fields.some(field => enteredScheduleField(field, values)) ? [{ number: index + 1, fields }] : []);
}

export function scheduleRollup(code: string, sections: BusinessTaxSection[], values: Values) {
	const sourceValues: Values = {};
	const continuationIds = new Set<string>();
	for (const section of sections) {
		const rollup = scheduleLayout(code, section.title)?.rollup;
		if (!rollup || section.visible?.(values) === false || section.editorContentsVisible?.(values) === false) continue;
		const records = scheduleRecords(section, values);
		if (!records.some(record => record.number > rollup.slot)) continue;
		const slot = businessTaxSectionRows(section, values)[rollup.slot - 1];
		if (!slot) continue;
		const overflow = records.filter(record => record.number >= rollup.slot);
		for (const record of overflow) for (const field of record.fields) continuationIds.add(field.id);
		for (const field of slot) {
			if (matchesScheduleColumn(field, rollup.others)) sourceValues[field.id] = 'OTHERS';
			else if (matchesScheduleColumn(field, rollup.blank ?? [])) sourceValues[field.id] = '';
			else if (matchesScheduleColumn(field, rollup.sum)) {
				sourceValues[field.id] = moneyString(overflow.reduce((sum, record) => {
					const amount = record.fields.find(column => column.label === field.label);
					return sum + moneyValue(amount && values[amount.id]);
				}, 0));
			}
		}
	}
	return { sourceValues, continuationIds };
}

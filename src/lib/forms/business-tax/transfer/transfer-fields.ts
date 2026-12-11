import type { DateSegmentIds } from '#lib/components/ui/date-input/date-helpers.ts';
import {
	amount, calendarDate, choice, count, option, range, repeating, rowCount, section, textField,
	yesNo, type Field, type Section, type Values
} from '../percentage/percentage-fields';
import { businessTaxContinuationRows, moneyString, moneyValue } from '../types';

export type TransferSchedule = Section & { validateRows?: (values: Values) => Values };

export type FieldId = (suffix: string) => string;
type Column = readonly [key: string, label: string, type?: Field['type'], mandatory?: boolean, presentation?: Partial<Field>];

export const required = { required: true };
export const yesNoField = (id: string, label: string) =>
	choice(id, label, yesNo, { defaultValue: 'N', required: true });

export function groupedEditorTin(label: string, fields: Field[]): Field[] {
	const [first, ...rest] = fields;
	return [
		{ ...first, editorTin: { label, segmentIds: fields.map(field => field.id) } },
		...rest.map(field => ({ ...field, editorTinOwner: first.id }))
	];
}

export function transferPeriod(ids: DateSegmentIds, label: string, amended: string, sheets: string, atc: string, atcValue: string) {
	return section('Return period', [
		count(ids.month, `1 ${label}`, { required: true, editorDateSegments: ids, editorDateLabel: label }),
		count(ids.day, '1 Day', required),
		count(ids.year, '1 Year', required),
		yesNoField(amended, '2 Amended return?'),
		count(sheets, '3 Sheets attached', { defaultValue: '0' }),
		textField(atc, '4 Alphanumeric Tax Code (ATC)', { computed: true, defaultValue: atcValue })
	]);
}

export function eventDate(values: Values, ids: DateSegmentIds) {
	return calendarDate(values[ids.year] ?? '', values[ids.month] ?? '', values[ids.day] ?? '');
}

const filingDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });

export function validateTransferDate(values: Values, ids: DateSegmentIds, revised: boolean, event: string): Values {
	if ([ids.month, ids.day, ids.year].some(id => !values[id]?.trim())) return {};
	const date = eventDate(values, ids);
	if (!date || date > filingDay.format(new Date())) return { [ids.month]: `Enter a valid ${event} date on or before today.` };
	if (revised && date < '2018-01-01') return { [ids.month]: 'Choose the historical revision for a date before January 2018.' };
	if (!revised && date >= '2018-01-01') return { [ids.month]: 'Choose the January 2018 revision for this date.' };
	if (date < '1998-01-01') return { [ids.month]: 'This revision’s rates apply from January 1, 1998.' };
	return {};
}

export function conditionalCredit(id: string, label: string, amended: string) {
	return amount(id, label, { visible: (values) => values[amended] === 'Y' });
}

export function scheduleField(id: FieldId, schedule: string, row: number, key: string) {
	return id(`${schedule}:${row}:${key}`);
}

export function transferSlots(title: string, page: string, countKey: string, slots: number,
	row: (index: number) => Field[], drawer: NonNullable<Section['editorDrawer']>, continuation = false): Section {
	return {
		...section(title, [], page),
		editorDrawer: { ...drawer, fixedSlots: true },
		repeat: { countKey, initial: slots, printRows: slots, max: continuation ? undefined : slots, editorContinuation: continuation, row }
	};
}

export function transferSchedule(id: FieldId, key: string, title: string, columns: Column[], primary: string, primaryAmount: string, page: string, printRows = businessTaxContinuationRows, computed: string[] = []): TransferSchedule {
	const schedule: TransferSchedule = repeating(title, columns.map(column => column[1]), {
		countKey: id(`${key}Rows`), initial: 1, printRows,
		row: row => columns.map(([column, label, type = 'text', mandatory, presentation]) =>
			textField(scheduleField(id, key, row, column), label, { type, computed: computed.includes(column), editorRequired: mandatory, ...presentation }))
	}, page);
	schedule.editorDrawer = { title: primary, amount: columns.find(([column]) => column === primaryAmount)?.[1] ?? '' };
	schedule.validateRows = values => {
		const errors: Values = {};
		for (const row of scheduleCount(values, id, key)) {
			if (!columns.some(([column]) => !computed.includes(column) && values[scheduleField(id, key, row, column)]?.trim())) continue;
			for (const [column, label, , mandatory] of columns) {
				const field = scheduleField(id, key, row, column);
				if (mandatory && !values[field]?.trim()) errors[field] = `Enter ${label.toLowerCase()} for this item.`;
			}
		}
		return errors;
	};
	return schedule;
}

export function scheduleAmounts(values: Values, id: FieldId, key: string, column: string) {
	return range(rowCount(values, id(`${key}Rows`), 1)).reduce((sum, row) =>
		sum + moneyValue(values[scheduleField(id, key, row, column)]), 0);
}

export function scheduleCount(values: Values, id: FieldId, key: string) {
	return range(rowCount(values, id(`${key}Rows`), 1));
}

export function validateTransferRows(values: Values, ...sections: TransferSchedule[]) {
	return Object.assign({}, ...sections.map(section => section.validateRows?.(values)));
}

export function transferAmendmentOutput(values: Values, amended: string, credit: string): Values {
	return values[amended] === 'Y' ? { ...values } : { ...values, [credit]: '' };
}

// RA 8424 Sections 84 and 99 give the base and marginal rate at each threshold.
export function graduatedTax(base: number, bands: readonly (readonly [threshold: number, fixed: number, rate: number])[]) {
	for (const [threshold, fixed, rate] of bands) {
		if (base > threshold) return fixed + (base - threshold) * rate;
	}
	return 0;
}

export function amountWriter(values: Values) {
	return (id: string, value: number) => {
		values[id] = moneyString(value);
		return moneyValue(values[id]);
	};
}

export function transferOptions(...options: string[]) {
	return options.map(value => option(value, value));
}

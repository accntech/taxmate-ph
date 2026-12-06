import type { BusinessTaxField as Field, BusinessTaxSection as Section, Values } from '../types';
import { businessTaxRowCount as rowCount, moneyString, moneyValue } from '../types';
export { rowCount };

export type { Field, Section, Values };
export const option = (value: string, label: string) => ({ value, label });
export const yesNo = [option('Y', 'Yes'), option('N', 'No')];
export const months = Array.from({ length: 12 }, (_, i) =>
	option(String(i + 1).padStart(2, '0'), new Date(2000, i, 1).toLocaleString('en', { month: 'long' }))
);
export const textField = (id: string, label: string, props: Partial<Field> = {}): Field => ({
	id,
	label,
	type: 'text',
	...props
});
export const amount = (id: string, label: string, props: Partial<Field> = {}): Field => ({
	id,
	label,
	type: 'money',
	...props
});
export const total = (id: string, label: string): Field => amount(id, label, { computed: true, allowNegative: true });
export const choice = (id: string, label: string, options: Field['options'], props: Partial<Field> = {}): Field => ({
	id,
	label,
	type: 'select',
	options,
	...props
});
export const count = (id: string, label: string, props: Partial<Field> = {}): Field => ({
	id,
	label,
	type: 'number',
	...props
});
export const profile = (id: string, label: string, profileKey: Field['profileKey']): Field =>
	textField(id, label, {
		profileKey,
		required: !['lineOfBusiness', 'address2', 'taxpayerClassification'].includes(profileKey ?? '')
	});
export const when = (id: string, value: string) => (values: Values) => values[id] === value;
export const section = (title: string, fields: Field[], page = '1'): Section => ({ title, fields, page });
export const grid = (title: string, columns: string[], rows: Field[][], page = '1'): Section => ({
	title,
	columns,
	rows,
	fields: [],
	page
});
type Repeat = NonNullable<Section['repeat']>;
export const repeating = (title: string, columns: string[], repeat: Repeat, page = '1'): Section => ({
	title,
	columns,
	repeat,
	fields: [],
	page
});
export const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
export const sum = (values: Values, keys: string[]) => keys.reduce((result, id) => result + moneyValue(values[id]), 0);
export function calendarDate(year: string, month: string, day: string) {
	if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day)) return '';
	const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
	const stamp = Date.parse(iso + 'T00:00:00Z');
	return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === iso ? iso : '';
}
export function quarterEnd(values: Values, year: string, month: string, qtr: string) {
	const day = calendarDate(values[year] ?? '', values[month] ?? '', '01');
	if (!day || !/^[1-4]$/.test(values[qtr] ?? '')) return undefined;
	return new Date(Date.UTC(Number(values[year]), Number(values[month]) - 3 * (4 - Number(values[qtr])), 0));
}
export function tinFields(prefix: string, item: string, ids = ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) {
	return ids.map((id, i) =>
		profile(
			prefix + id,
			item + ' ' + ['TIN first segment', 'TIN second segment', 'TIN third segment', 'Branch code'][i],
			(['tin1', 'tin2', 'tin3', 'branchCode'] as const)[i]
		)
	);
}
export function reliefFields(flag: string, detail: string, item: string, freeText = false): Field[] {
	const props = { visible: when(flag, 'Y'), required: true };
	return [
		choice(flag, item + ' Tax relief under a special law or treaty?', yesNo, { defaultValue: 'N', required: true }),
		freeText
			? textField(detail, item + ' Specify the special law or treaty', props)
			: choice(
					detail,
					item + ' Basis for relief',
					[option('1', 'Special rate'), option('2', 'International tax treaty')],
					props
				)
	];
}
export function disposition(id: string, amountId: string, values: [string, string], carry?: string) {
	const options = [option(values[0], 'Refund'), option(values[1], 'Tax credit certificate')];
	if (carry) options.push(option(carry, 'Carry over to the next period'));
	return choice(id, 'If overpaid, select a disposition', options, {
		required: true,
		visible: (v) => moneyValue(v[amountId]) < 0
	});
}
export type Settlement = {
	due: string;
	amended: string;
	previous: string;
	credits: string[];
	totalCredits: string;
	balance: string;
	penalties: string[];
	totalPenalties: string;
	payable: string;
	overpayment: string;
	overpaymentBasis?: string;
	whole?: boolean;
};
export function settle(values: Values, ids: Settlement, zero = false) {
	const write = (key: string, n: number) => (values[key] = moneyString(ids.whole ? Math.round(n) : n));
	write(
		ids.totalCredits,
		zero ? 0 : sum(values, ids.credits) + (values[ids.amended] === 'Y' ? moneyValue(values[ids.previous]) : 0)
	);
	write(ids.balance, moneyValue(values[ids.due]) - moneyValue(values[ids.totalCredits]));
	write(ids.totalPenalties, zero ? 0 : sum(values, ids.penalties));
	write(ids.payable, sum(values, [ids.balance, ids.totalPenalties]));
	if (moneyValue(values[ids.overpaymentBasis ?? ids.payable]) >= 0) values[ids.overpayment] = '';
}
export function exportVisible(values: Values, sections: Section[]) {
	const out = { ...values };
	for (const section of sections) {
		const repeat = section.repeat;
		const rows = repeat
			? range(rowCount(values, repeat.countKey, repeat.initial, repeat.max)).map((i) => repeat.row(i))
			: (section.rows ?? []);
		for (const field of [...section.fields, ...rows.flat()]) {
			if (field.visible?.(values) === false) out[field.id] = field.type === 'money' ? '0.00' : '';
		}
	}
	return out;
}

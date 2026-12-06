import { businessTaxQuarterOptions, businessTaxContinuationRows, businessTaxRowCount, moneyString, moneyValue, type BusinessTaxAmountLayout, type BusinessTaxDefinition, type BusinessTaxField, type BusinessTaxSection, type Values } from '../types';

export const yesNo = [{ value: 'Y', label: 'Yes' }, { value: 'N', label: 'No' }];
export const months = [
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
].map((label, index) => ({ label, value: String(index + 1).padStart(2, '0') }));

export function field(id: string, label: string, type: BusinessTaxField['type'] = 'text', options: Partial<BusinessTaxField> = {}): BusinessTaxField {
	return { id, label, type, ...options };
}

export const amount = (id: string, label: string, computed = false, options: Partial<BusinessTaxField> = {}) =>
	field(id, label, 'money', { computed, ...options });

export const selection = (id: string, label: string, options = yesNo, settings: Partial<BusinessTaxField> = {}) =>
	field(id, label, 'select', { options, ...settings });

export const pageSection = (title: string, fields: BusinessTaxField[], page = '1'): BusinessTaxSection =>
	({ title, fields, page });

export const amountSection = (title: string, fields: BusinessTaxField[], page = '1', editorAmounts: BusinessTaxAmountLayout = { columns: ['Amount'] }): BusinessTaxSection =>
	({ ...pageSection(title, fields, page), editorAmounts });

export function schedule(
	title: string,
	page: string,
	countKey: string,
	row: (index: number) => BusinessTaxField[],
	fields: BusinessTaxField[] = [],
	options: { max?: number; printRows?: number; editorDrawer?: BusinessTaxSection['editorDrawer'] } = {},
): BusinessTaxSection {
	const { max, printRows = businessTaxContinuationRows, editorDrawer } = options;
	return { title, page, fields, editorDrawer, repeat: { countKey, initial: 0, max, printRows, row } };
}

export function rowIndices(values: Values, countKey: string, max = 999): number[] {
	const rows = businessTaxRowCount(values, countKey, 0, max);
	return Array.from({ length: rows }, (_, index) => index);
}

export function calculation(input: Values) {
	const result = { ...input };
	const read = (id: string) => moneyValue(result[id]);
	const write = (id: string, value: number) => {
		result[id] = moneyString(value);
		return read(id);
	};
	const sum = (ids: string[]) => ids.reduce((total, id) => total + read(id), 0);
	return { result, read, write, sum };
}

type PeriodKeys = {
	year: string;
	month: string;
	calendar?: string;
	quarter?: string;
	short?: string;
	from?: string;
	to?: string;
};

export function vatPeriod(keys: PeriodKeys, labels: {
	month: string; year: string; calendar?: string; quarter?: string; short?: string; from?: string; to?: string;
}) {
	const fields = [field(keys.year, labels.year, 'number', {
		required: true,
		maxLength: 4,
		editorMonthYear: {
			monthId: keys.month,
			label: keys.calendar ? 'Year ended' : 'Filing period',
			minYear: 2000,
			calendar: keys.calendar ? { id: keys.calendar, value: 'Y' } : undefined
		}
	})];
	const shortStart = 'taxmate:vat:short-period-from';
	const shortEnd = 'taxmate:vat:short-period-to';
	const isCalendar = (values: Values) => values[keys.calendar!] === 'Y';
	const isShort = (values: Values) => values[keys.short!] === 'Y';
	if (keys.calendar) {
		fields.unshift(selection(keys.calendar, labels.calendar!, [
			{ value: 'Y', label: 'Calendar year' }, { value: 'N', label: 'Fiscal year' },
		], { required: true, defaultValue: 'Y' }));
	}
	fields.push(selection(keys.month, labels.month, months, {
		required: true,
		visible: keys.calendar ? (values) => !isCalendar(values) : undefined,
	}));
	if (keys.quarter && keys.short && keys.from && keys.to) {
		const returnDate = (id: string, label: string) => field(id, label, 'date', {
			computed: true,
			visible: (values) => !isShort(values),
			editorValue: (values) => (values[id] ?? '').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2 / $3 / $1')
		});
		fields.push(
			selection(keys.quarter, labels.quarter!, businessTaxQuarterOptions, { required: true, defaultValue: '1', editorPlaceholder: 'Choose quarter' }),
			selection(keys.short, labels.short!, yesNo, { required: true, defaultValue: 'N' }),
			returnDate(keys.from, labels.from!),
			returnDate(keys.to, labels.to!),
			field(shortStart, labels.from!, 'date', { required: true, visible: isShort }),
			field(shortEnd, labels.to!, 'date', { required: true, visible: isShort }),
		);
	}

	const annualEndMonth = (values: Values) => isCalendar(values) ? 12 : Number(values[keys.month]);
	const yearOf = (values: Values) => Number(values[keys.year]);
	const quarterOf = (values: Values) => Number(values[keys.quarter!] || '1');

	function dates(values: Values): [string, string] | undefined {
		const year = yearOf(values);
		const month = annualEndMonth(values);
		const quarter = quarterOf(values);
		if (!keys.quarter || !isValidYear(year) || !(month >= 1 && month <= 12) || !(quarter >= 1 && quarter <= 4)) return;
		const endMonth = month - (4 - quarter) * 3;
		return [
			new Date(Date.UTC(year, endMonth - 3, 1)).toISOString().slice(0, 10),
			new Date(Date.UTC(year, endMonth, 0)).toISOString().slice(0, 10),
		];
	}

	function bounds(values: Values): [string, string] {
		if (!keys.quarter) {
			const year = yearOf(values);
			const month = annualEndMonth(values);
			if (!isValidYear(year) || !(month >= 1 && month <= 12)) return ['', ''];
			return [
				new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
				new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
			];
		}
		return isShort(values) ? [values[shortStart] ?? '', values[shortEnd] ?? ''] : dates(values) ?? ['', ''];
	}

	function apply(result: Values): void {
		if (!keys.quarter) return;
		if (isCalendar(result)) result[keys.month] = '12';
		[result[keys.from!], result[keys.to!]] = bounds(result);
	}

	function label(values: Values): string {
		const year = yearOf(values);
		const month = annualEndMonth(values);
		if (!isValidYear(year) || !(month >= 1 && month <= 12)) return '';
		if (!keys.quarter) return `${year}-${String(month).padStart(2, '0')}`;
		const [from, to] = dates(values) ?? ['', ''];
		if (!to) return '';
		return isCalendar(values) && !isShort(values)
			? `${year}-Q${quarterOf(values)}`
			: `${isShort(values) ? values[shortStart] || from : from} to ${isShort(values) ? values[shortEnd] || to : to}`;
	}

	function validate(values: Values): Values {
		const errors: Values = {};
		const year = yearOf(values);
		const month = annualEndMonth(values);
		if (keys.calendar && !isCalendar(values) && month === 12) errors[keys.month] = 'Choose the calendar year option for a December year-end.';
		if (!isValidYear(year)) errors[keys.year] = 'Enter a valid four-digit year.';
		const normal = dates(values);
		if (!keys.quarter && isValidYear(year) && month >= 1 && month <= 12) {
			rejectFuturePeriod(`${year}-${String(month).padStart(2, '0')}`, keys.month, errors);
		} else if (normal && !isShort(values)) {
			rejectFutureDate(normal[1], keys.quarter!, errors);
		}
		if (keys.from && keys.to && isShort(values) && values[keys.from] && values[keys.to]) {
			if (!validDate(values[keys.from])) errors[shortStart] = 'Enter a valid start date.';
			if (!validDate(values[keys.to])) errors[shortEnd] = 'Enter a valid end date.';
			else if (values[keys.from] > values[keys.to]) errors[shortEnd] = 'The period end must be on or after the start.';
			if (normal && (values[keys.from] < normal[0] || values[keys.to] > normal[1])) {
				errors[shortStart] = 'Enter a short period within the selected quarter.';
			}
			rejectFutureDate(values[keys.to], shortEnd, errors);
		}
		return errors;
	}

	return { fields, apply, bounds, label, validate };
}

function isValidYear(year: number): boolean {
	return Number.isInteger(year) && year >= 2000 && year <= 9999;
}

export function todayInManila(): string {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
	}).formatToParts(new Date());
	const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value;
	return `${part('year')}-${part('month')}-${part('day')}`;
}

function rejectFuturePeriod(month: string, id: string, errors: Values) {
	if (month > todayInManila().slice(0, 7)) errors[id] = 'Choose a current or past filing period.';
}

function rejectFutureDate(date: string, id: string, errors: Values) {
	if (validDate(date) && date > todayInManila()) errors[id] = 'The return period has not ended.';
}

export function validDate(value: string | undefined): boolean {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(value + 'T00:00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function vatIdentity(prefix: string, items: {
	tin: string; rdo: string; branch: string; name: [string, string]; address: [string, string];
	zip: [string, string]; contact: [string, string]; business?: [string, string]; email?: [string, string];
}): BusinessTaxField[] {
	const profile = (id: string, label: string, profileKey: BusinessTaxField['profileKey'], maxLength?: number) =>
		field(prefix + id, label, 'text', { profileKey, required: true, maxLength });
	return [
		profile('txtTIN1', `${items.tin} TIN segment 1`, 'tin1', 3),
		profile('txtTIN2', `${items.tin} TIN segment 2`, 'tin2', 3),
		profile('txtTIN3', `${items.tin} TIN segment 3`, 'tin3', 3),
		profile(items.branch, `${items.tin} Branch code`, 'branchCode', 5),
		profile('txtRDOCode', `${items.rdo} RDO code`, 'rdoCode'),
		...(items.business ? [profile(items.business[0], items.business[1], 'lineOfBusiness')] : []),
		profile(items.name[0], items.name[1], 'taxpayerName'),
		profile(items.address[0], items.address[1], 'address'),
		profile(items.zip[0], items.zip[1], 'zipCode'),
		profile(items.contact[0], items.contact[1], 'contactNumber'),
		...(items.email ? [profile(items.email[0], items.email[1], 'email')] : []),
	];
}

export function vatPaymentDetails(firstItem: number, page = '1'): BusinessTaxSection {
	const methods = ['Cash or bank debit advice', 'Check', 'Tax debit memo', 'Other'];
	return {
		title: 'Details of payment',
		page,
		editorHidden: true,
		columns: ['Bank or agency', 'Number', 'Date', 'Amount'],
		fields: [field(`taxmate:vat-payment:${firstItem + 3}:description`, `${firstItem + 3} Specify other payment method`)],
		rows: methods.map((method, index) => {
			const item = firstItem + index;
			const name = `${item} ${method}`;
			const key = `taxmate:vat-payment:${item}:`;
			return [
				field(key + 'bank', name + ' bank or agency'),
				field(key + 'number', name + ' number'),
				field(key + 'date', name + ' date', 'date'),
				amount(key + 'amount', name + ' amount'),
			];
		}),
	};
}

export const category: BusinessTaxDefinition['category'] = 'Value-Added Tax';

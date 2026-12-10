import { businessTaxRowCount, maxBusinessTaxRows, moneyString, moneyValue } from './business-tax/types';

type ReturnRowFields = {
	count: string;
	name: string;
	income: string;
	claimedTax: string;
	from: string;
	to?: string;
	firstRow: number;
	creditableFromYear?: number;
};

export type SawtReturnRow = { key: string; values: Record<string, string> };

function legacyVatFields(schedule: 6 | 8): ReturnRowFields {
	const suffix = schedule === 8 ? 'Sch8' : '';
	return {
		count: `taxmate:vat:legacy:${schedule}:count`,
		name: 'txtNameAgent' + suffix,
		income: 'txtIncomePayment' + suffix,
		claimedTax: 'txtAppliedCurr' + suffix,
		from: 'txtPeriodCovered' + suffix,
		firstRow: 0,
		// RMC 36-2021 changed government VAT withholding from final to creditable.
		creditableFromYear: schedule === 8 ? 2021 : undefined,
	};
}

const legacyVat = [legacyVatFields(6), legacyVatFields(8)];
const revisedVat: ReturnRowFields = {
	count: 'taxmate:vat:2024:3:count',
	name: 'txtNameWithHoldingAgent3',
	income: 'txtIncomePayment3',
	claimedTax: 'txtTotalTaxWithHeld3',
	from: 'txtDateCovered3',
	to: 'txtDateCovered3To',
	firstRow: 0,
};
const monthlyPercentage: ReturnRowFields = {
	count: 'percentageCreditRows',
	name: 'frm2551m:txtNameOfWithAgent',
	income: 'frm2551m:txtIncomePayments',
	claimedTax: 'frm2551m:txtApplied',
	from: 'frm2551m:txtPeriodCovered',
	firstRow: 1,
};

const nativeSchedules: Record<string, readonly ReturnRowFields[]> = {
	'2550M': legacyVat,
	'2550Q': legacyVat,
	'2550Qv2024': [revisedVat],
	'2551M': [monthlyPercentage],
};

export function hasSawtReturnRows(formCode: string): boolean {
	return Object.hasOwn(nativeSchedules, formCode);
}

export function nativeSawtScheduleKey(formCode: string): string | undefined {
	return nativeSchedules[formCode]?.[0]?.count;
}

function rowNumbers(values: Record<string, string>, fields: ReturnRowFields): number[] {
	if (Object.hasOwn(values, fields.count)) {
		const count = businessTaxRowCount(values, fields.count, fields.firstRow);
		return Array.from({ length: count }, (_, index) => index + fields.firstRow);
	}
	// Imported legacy XML can have populated rows without the TaxMate row count.
	return Object.keys(values).filter(key => key.startsWith(fields.claimedTax))
		.map(key => key.slice(fields.claimedTax.length))
		.filter(suffix => /^(?:0|[1-9]\d*)$/.test(suffix))
		.map(Number)
		.filter(row => row >= fields.firstRow && row < fields.firstRow + maxBusinessTaxRows)
		.sort((a, b) => a - b);
}

function sourceKey(schedule: string, name: string, from: string, to: string): string {
	const identity = JSON.stringify([schedule, name.toLowerCase().replace(/\s+/g, ' '), from, to]);
	// FNV-1a keeps the persisted key short even for names from imported XML.
	let hash = 0xcbf29ce484222325n;
	for (const byte of new TextEncoder().encode(identity)) {
		hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
	}
	return hash.toString(16);
}

export function sawtReturnRows(formCode: string, values: Record<string, string>, year: number): SawtReturnRow[] {
	const schedules = formCode === '2551M' && year >= 2018 ? [] : nativeSchedules[formCode] ?? [];
	const occurrences = new Map<string, number>();
	return schedules.flatMap(fields => rowNumbers(values, fields).flatMap(row => {
		const tax = moneyValue(values[fields.claimedTax + row]);
		if (tax <= 0) return [];
		const from = values[fields.from + row]?.trim() ?? '';
		const to = fields.to ? values[fields.to + row]?.trim() ?? '' : '';
		const transactionYear = /^\d{4}-\d{2}-\d{2}$/.test(from) ? Number(from.slice(0, 4)) : year;
		if (fields.creditableFromYear && !(transactionYear >= fields.creditableFromYear)) return [];

		const name = values[fields.name + row]?.trim() ?? '';
		const income = moneyValue(values[fields.income + row]);
		const source = sourceKey(fields.count, name, from, to);
		const occurrence = (occurrences.get(source) ?? 0) + 1;
		occurrences.set(source, occurrence);
		return [{
			key: `${source}:${occurrence}`,
			values: {
				...(name ? { registered_name: name } : {}),
				...(income > 0 ? { income_payment: moneyString(income) } : {}),
				actual_amt_wthld: moneyString(tax),
			},
		}];
	}));
}

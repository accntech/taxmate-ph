import { monthlyAtcs } from '$lib/forms/business-tax/percentage/percentage-atcs';
import { legacyVatAtcs } from '$lib/forms/business-tax/vat/vat-legacy';

type Values = Record<string, string>;
export type SubmissionRecord = [id: string, value: string | boolean];
type Insertions = Record<string, SubmissionRecord[]>;

function rowNumbers(values: Values, countKey: string, defaultCount = 0): number[] {
	const count = Number(values[countKey] ?? defaultCount);
	return Array.from({ length: Number.isSafeInteger(count) ? Math.min(999, Math.max(0, count)) : defaultCount }, (_, index) => index);
}

function checkedAtcs(catalog: string[], rows: Map<string, string[]>): SubmissionRecord[] {
	return catalog.map((atc, index) => [`AtcCode${index + 1}`, rows.has(atc)]);
}

function selectedAtcs(values: Values, positions: number[], field: string, columns: string[], catalog: string[]) {
	const rows = new Map<string, string[]>();
	for (const index of positions) {
		const atc = values[field + index];
		if (!atc) continue;
		if (!catalog.includes(atc) || rows.has(atc)) {
			throw new Error(`The installer cannot represent the selected ATC row for ${atc}.`);
		}
		rows.set(atc, columns.map(column => values[column + index] ?? ''));
	}
	return rows;
}

function numberedRows(values: Values, positions: number[], fields: string[], checkedField?: string): SubmissionRecord[] {
	return positions.flatMap(index => [
		...(checkedField ? [[checkedField + index, false] as SubmissionRecord] : []),
		...fields.map((id): SubmissionRecord => [id + index, values[id + index] ?? ''])
	]);
}

function legacyVatRows(code: string, values: Values): Insertions {
	const quarterly = code === '2550Q';
	const prefix = quarterly ? 'frm2550q:' : 'frm2550m:';
	const count = (schedule: string) => rowNumbers(values, `taxmate:vat:legacy:${schedule}:count`);
	// ATC checkbox positions follow getPopulateATC and atcCodes.xml in the installer.
	const catalog = legacyVatAtcs(quarterly).map(({ value }) => value);
	const taxColumns = ['txtAtcCde', 'txtAmountSales', 'txtOutputTax'].map(id => prefix + id);
	const selected = selectedAtcs(values, count('1').map(index => index + 1), taxColumns[0], taxColumns, catalog);
	const ordered = catalog.filter(atc => selected.has(atc));
	const schedules: Insertions = {
		tbllistAtcCode: checkedAtcs(catalog, selected),
		tblSched1Atc: ordered.flatMap((atc, index) => taxColumns.map((id, column): SubmissionRecord => [id + (index + 1), selected.get(atc)![column]])),
		tbodyllistSched2: numberedRows(values, count('2'), ['txtDatePurchased', 'txtDescription', 'txtAmt', 'txtInputTax'], 'chxSched2')
	};
	for (const suffix of ['3A', '3B']) {
		const fields = ['txtDatePurchased', 'txtDescription', 'txtAmt', suffix === '3A' ? 'txtInputTax' : 'txtBalInputTaxPrevious',
			'txtEstLife', 'txtRecogLife', 'txtAllowInputTax', 'txtBalInputTax'];
		schedules[`tbodyllistSched${suffix}`] = numberedRows(values, count(suffix), fields.map(id => id + suffix), 'chxSched' + suffix);
	}
	for (const number of ['6', '7', '8']) {
		const suffix = number === '6' ? '' : 'Sch' + number;
		const details = number === '7' ? ['txtNameMiller', 'txtNameTaxPayer', 'txtORNum', 'txtAmountPaid']
			: ['txtNameAgent', 'txtIncomePayment', 'txtTotalWithheld'];
		const fields = ['txtPeriodCovered', ...details, ...(quarterly ? ['txtPrevious2Mo'] : []), 'txtAppliedCurr'];
		schedules[`tbodyllistSched${number}`] = numberedRows(values, count(number), fields.map(id => id + suffix), 'chxSched' + number);
	}
	return schedules;
}

const revisedVatColumns: Record<string, string[]> = {
	'1': ['txtDatePurchase1', 'txtSourceCode1', 'txtDescription1', 'txtAmountPurchase1', 'txtInputTax1', 'txtEstimatedLife1',
		'txtRecognizedLife1', 'txtAllowedInputTax1', 'txtBalanceInputTax1'],
	'3': ['txtDateCovered3', 'txtDateCovered3To', 'txtNameWithHoldingAgent3', 'txtIncomePayment3', 'txtTotalTaxWithHeld3'],
	'4': ['txtDate4', 'txtDate4To', 'txtNameOfMiller4', 'txtNameOfTaxpayer4', 'txtOfficialReceiptNumber4', 'txtAmountPaid4']
};

export function businessTaxReplacedControls(code: string, schedules: Insertions): Set<string> {
	const ids = new Set<string>();
	if (code === '2550Qv2024') {
		for (const [number, columns] of Object.entries(revisedVatColumns)) {
			if (!schedules[`tblFormSched${number}Table`]?.length) continue;
			for (const column of columns) {
				ids.add(column + '0');
				ids.add(column + '1');
			}
		}
	}
	return ids;
}

function revisedVatRows(values: Values): Insertions {
	const schedules: Insertions = {};
	const count = (schedule: string) => rowNumbers(values, `taxmate:vat:2024:${schedule}:count`);
	for (const [number, columns] of Object.entries(revisedVatColumns)) {
		const entries = numberedRows(values, count(number), columns);
		schedules[`tblFormSched${number}Table`] = entries;
		schedules[`tbodyNewlistSched${number}`] = entries;
	}
	for (const number of ['19', '42', '47', '56']) {
		const field = `frm2550qv2024:totalTaxPayableNo${number}`;
		schedules[`tbodyNo${number}`] = numberedRows(values, count(number), [field + 'Description', field + 'Amount']);
	}
	return schedules;
}

function monthlyPercentageRows(values: Values): Insertions {
	const catalog = monthlyAtcs.map(atc => atc.code);
	const columns = ['txtTaxableAmount', 'txtTaxRate', 'txtTaxDue'];
	const indices = rowNumbers(values, 'percentageAtcRows', 1).map(index => index + 1);
	const selected = selectedAtcs(values, indices, 'atcCode', columns, catalog);
	const ordered = catalog.filter(atc => selected.has(atc));
	const credits = ['txtPeriodCovered', 'txtNameOfWithAgent', 'txtIncomePayments', 'txtTaxWithheld', 'txtApplied'];
	const creditRows = rowNumbers(values, 'percentageCreditRows', 1).flatMap((index): SubmissionRecord[] => {
		const names = credits.map(id => 'frm2551m:' + id);
		const raw = names.map(id => values[id + (index + 1)] ?? '');
		if (raw.every(value => !value || /^0(?:\.0+)?$/.test(value))) return [];
		return names.map((id, column) => [id + index, raw[column] || (column >= 2 ? '0.00' : '')]);
	});
	return {
		tbllistAtcCode: checkedAtcs(catalog, selected),
		tblListSelectedATC: ordered.flatMap((atc, index) => columns.map((id, column): SubmissionRecord => [id + index, selected.get(atc)![column]])),
		tblTaxWithheldClaimedAsTaxCredit: creditRows
	};
}

export function businessTaxSubmissionRows(code: string, values: Values): Insertions {
	if (code === '2550M' || code === '2550Q') return legacyVatRows(code, values);
	if (code === '2550Qv2024') return revisedVatRows(values);
	if (code === '2551M') return monthlyPercentageRows(values);
	return {};
}

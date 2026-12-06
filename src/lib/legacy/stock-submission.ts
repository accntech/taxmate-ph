import { calendarDate, range, rowCount } from '$lib/forms/business-tax/percentage/percentage-fields';
import { currentStockTaxFrom } from '$lib/forms/business-tax/percentage/percentage-stock';
import { moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';

const prefix = 'frm2552:';
const legacyTradeColumns = ['txtDate', 'txtSeller', 'txtBuyer', 'txtIssuingCorp', 'txtNumberShares'];
const revisedTradeColumns = ['Date', 'Seller', 'Buyer', 'Corp', 'NumShares', 'TaxBase', 'TaxRate', 'TaxDue'];
const revisedKinds = ['LSE', 'Primary', 'Secondary'];
// BIR's July 4, 2025 Form 2552 tax advisory applies from July 1.
const manualFilingMessage = 'BIR requires manual filing for Form 2552 transactions from July 1, 2025 under the current advisory.';

export function formatInstallerDate(value: string): string {
	return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
}

function legacyRows(
	values: Values, countKey: string, columns: string[], checkbox: string, textColumn: string
): SubmissionRecord[] {
	const rows = range(rowCount(values, countKey, 1)).filter(index => values[textColumn + index]?.trim());
	return rows.flatMap((source, index): SubmissionRecord[] => [
		[checkbox + (index + 1), false],
		...columns.map((column): SubmissionRecord => [column + (index + 1), values[column + source] ?? ''])
	]);
}

function legacySchedules(values: Values): Record<string, SubmissionRecord[]> {
	return {
		tblTransaction: legacyRows(values, 'stockSummaryRows', ['txtTranClassPartIII', 'txtAmountInvolvePartIII'],
			'chkTaxTransPartIII', 'txtTranClassPartIII'),
		tblTaxTrans: legacyRows(values, 'stockTradeRows1', [...legacyTradeColumns, 'txtTaxableBase', 'selTaxRate', 'txtTaxDue'],
			'chkTaxTrans', 'txtSeller'),
		tblTaxTransNoTax: legacyRows(values, 'stockExemptRows', legacyTradeColumns.map(column => column + 'NoTax'),
			'chkTaxTransModal', 'txtSellerNoTax')
	};
}

function revisedSchedules(values: Values, schedule: number): Record<string, SubmissionRecord[]> {
	const stem = 'Pg2Pt5Sch' + schedule;
	const field = prefix + 'txt' + stem;
	const rows = range(rowCount(values, 'stockTradeRows' + schedule, 5));
	const filledDates = rows.map(row => values[field + 'Date' + row] ?? '');
	if (filledDates.some(date => date >= currentStockTaxFrom)) throw new Error(manualFilingMessage);

	const overflow = rows.slice(4).filter(row => values[field + 'Seller' + row]?.trim());
	if (!overflow.length) return {};
	if (overflow.length === 1) {
		for (const column of revisedTradeColumns) values[field + column + '5'] = values[field + column + overflow[0]];
		return {};
	}

	function table(columns: string[], offset: number): SubmissionRecord[] {
		return overflow.flatMap((row, index) => columns.map((column, columnIndex): SubmissionRecord => {
			const value = values[field + column + row] ?? '';
			const serialized = column === 'Date' ? formatInstallerDate(value) : value;
			return [field + '_' + (index + 1) + 'Col' + (columnIndex + offset), serialized];
		}));
	}

	const schedules = {
		[stem + 'PopTable1st']: table(revisedTradeColumns.slice(0, 3), 1),
		[stem + 'PopTable2nd']: table(revisedTradeColumns.slice(3), 4)
	};
	// With multiple Add More rows, the installer displays their subtotal in row five.
	const subtotal = moneyString(overflow.reduce((total, row) => total + moneyValue(values[field + 'TaxDue' + row]), 0));
	for (const column of revisedTradeColumns.slice(0, 7)) values[field + column + '5'] = 'OTHERS';
	if (schedule === 1) values[field + 'TaxRate5'] = '6/10 of 1%';
	values[field + 'TaxDue5'] = subtotal;
	values[stem + 'SubTotal'] = subtotal;
	values[stem + 'PopLength'] = String(overflow.length);
	return schedules;
}

export function prepareStockSubmission(code: string, draft: Values) {
	const revised = code === '2552v2018';
	const [monthField, dayField, yearField] = (revised
		? ['txtPg1I1Month', 'txtPg1I1Day', 'txtPg1I1Year']
		: ['txtMonth1', 'txtDate', 'txtForYr']).map(id => prefix + id);
	const date = calendarDate(draft[yearField] ?? '', draft[monthField] ?? '', draft[dayField] ?? '');
	if (!date || (revised && date < '2018-01-01')) return undefined;
	if (date >= currentStockTaxFrom) throw new Error(manualFilingMessage);

	const legacySelection = draft[prefix + 'OptTransaction'];
	const legacyLse = ['Y', 'true'].includes(draft[prefix + 'PayPenalties']);
	const kind = legacyLse ? 'LSE' : legacySelection === 'Y' ? 'PRI' : legacySelection === 'N' ? 'SEC' : '';
	const schedule = revisedKinds.indexOf(draft[prefix + 'rdoPg1I11Transaction']) + 1;
	if (revised ? !schedule : !kind) return undefined;
	if (!revised && legacyLse && date < '2018-01-01') {
		throw new Error('The eBIRForms package does not support the 0.5% stock transaction tax rate for dates before January 1, 2018.');
	}

	const [year, month, day] = date.split('-');
	const values = { ...draft, [monthField]: month, [dayField]: day, [yearField]: year };
	const amendedField = revised ? prefix + 'rdoPg1I2Amended' : 'frm2552AmendedRtn';
	const returnPeriod = month + day + year + (revised ? '' : '_' + kind) + (values[amendedField] === 'Y' ? 'V1' : '');
	if (!revised) return { values, returnPeriod, schedules: legacySchedules(values) };

	values[prefix + 'rdoPg1Pt1I5RDO'] = draft[prefix + 'txtPg1I5RDO'];
	values[prefix + 'txtPg1Pt1I9Email'] ||= draft.txtEmail;
	for (const [key, field, label] of [
		['stockSummaryRows', (row: number) => prefix + 'txtPg2P4I' + row + 'TransClass', 'Part IV'],
		['stockExemptRows', (row: number) => prefix + 'txtPg2Pt6Seller' + row, 'Part VI']
	] as const) {
		if (range(rowCount(draft, key, 5)).slice(5).some(row => draft[field(row)]?.trim())) {
			throw new Error(`The eBIRForms package supports up to five Form 2552 entries in ${label}.`);
		}
	}

	// Schedule 1 uses a fixed rate label in both its main and Add More tables.
	for (const row of range(rowCount(values, 'stockTradeRows1', 5))) {
		values[prefix + 'txtPg2Pt5Sch1TaxRate' + row] = '6/10 of 1%';
	}
	return { values, returnPeriod, schedules: revisedSchedules(values, schedule) };
}

export function formatRevisedStockValue(id: string, value: string): string {
	return id === prefix + 'txtPg1Pt1I9Email' ? escape(value) : value.toUpperCase();
}

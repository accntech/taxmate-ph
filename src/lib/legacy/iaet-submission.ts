import { iaetForm } from '$lib/forms/business-tax/capital/capital-iaet';
import { validIsoDate } from '$lib/forms/business-tax/capital/capital-fields';

const prefix = 'frm1704:';
const additions = ['taxExemptIncome', 'excludedIncome', 'finalTaxIncome'] as const;
const reserveFields = [
	'capitalPaidUp', 'priorRetainedEarnings', 'allowableIncrease', 'corporateExpansion', 'assetAcquisition',
	'preExistingObligations', 'legalProhibition', 'philippineInvestment', 'reserveTotal'
] as const;

function installerAmount(value: string): string {
	if (!value) return '0.00';
	const amount = Number(value.replaceAll(',', ''));
	if (!Number.isFinite(amount)) throw new Error('Invalid amount in Form 1704 submission payload.');
	const [whole, cents] = amount.toFixed(2).split('.');
	return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** Original control order and delimiters from BIR-Form1704.hta's `saveEncryptedProfile`. */
export function serializeIaetSubmission(values: Record<string, string>) {
	const field = (name: string) => values[prefix + name] ?? '';
	const periodKind = field('periodKind');
	const year = field('yearEnded');
	const month = periodKind === 'C' ? '12' : field('endMonth').padStart(2, '0');
	if (periodKind !== 'C' && periodKind !== 'F') return undefined;
	if (iaetForm.validate?.(values)[prefix + 'yearEnded']) return undefined;
	// The original month handler treats a December year-end as a calendar filing.
	const fiscalYear = month !== '12';
	const amended = field('amended') === 'Y';
	const records: [string, string | boolean][] = [];
	const add = (id: string, value: string | boolean) => records.push([prefix + id, value]);
	const text = (id: string, source: string, fallback = '') => add(id, field(source) || fallback);
	const money = (id: string, source: string) => add(id, installerAmount(field(source)));
	const dateParts = (source: string) => {
		const value = field(source);
		if (!value) return { year: '', month: '', day: '' };
		if (!validIsoDate(value)) throw new Error('Invalid date in Form 1704 submission payload.');
		const [year, month, day] = value.split('-');
		return { year, month, day };
	};

	add('itemFiscalStartMonth:_1', !fiscalYear);
	add('itemFiscalStartMonth:_2', fiscalYear);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	text('txtSheets', 'sheets', '0');
	// The installer stores the fixed ATC control with a leading digit 1.
	add('txtAtc', '1C370');
	add('monthEnd', month);
	add('txtYearEnded', year);
	for (const part of [1, 2, 3]) text(`txtTin${part}`, `tin${part}`);
	text('txtBranch', 'branch', '00000');
	text('txtRDOCode', 'rdo', '000');
	text('txtLineBus', 'business');
	text('txtName', 'name');
	text('txtAddress', 'address');
	text('txtZipCode', 'zip');
	for (const [item, source] of [['12A', 'incorporation'], ['12B', 'registeredWithBir']]) {
		const date = dateParts(source);
		add(`txt${item}MM`, date.month);
		add(`txt${item}DD`, date.day);
		add(`txt${item}YYYY`, date.year);
	}

	money('txt13', 'taxableIncome');
	for (const [index, source] of additions.entries()) {
		for (let slot = 0; slot < 10; slot++) {
			const stem = `txt${index + 14}`;
			text(stem + String.fromCharCode(65 + slot * 2), `${source}${slot + 1}Description`);
			money(stem + String.fromCharCode(66 + slot * 2), `${source}${slot + 1}Amount`);
		}
	}
	for (const [item, source] of [
		['17A', 'nolco'], ['17B', 'totalAdditions'], ['18', 'adjustedIncome'], ['19', 'incomeTaxPaid'],
		['20', 'dividends'], ['21A', 'reservedNeeds'], ['21B', 'deductions'], ['22', 'iaetBase']
	]) money(`txt${item}`, source);
	add('txt23', '10.00');
	money('txt24', 'taxDue');
	add('txt25', amended ? installerAmount(field('previousTax')) : '0.00');
	for (const [item, source] of [
		['26', 'balance'], ['27A', 'surcharge'], ['27B', 'interest'], ['27C', 'compromise'],
		['27D', 'totalPenalties'], ['28', 'payable']
	]) money(`txt${item}`, source);

	// The signatures are printed lines in the original, outside its electronic data.
	text('txt29', 'ctcNumber');
	text('txt30', 'ctcPlace');
	const certificateDate = dateParts('ctcDate');
	add('txt31Day', certificateDate.day);
	add('txt31Month', certificateDate.month || '00');
	add('txt31Year', certificateDate.year);
	money('txt32', 'ctcTax');
	for (const [index, source] of reserveFields.entries()) money(`sched1Txt${index + 1}`, source);

	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const id of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([id, '']);
	records.push(['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);
	const tab = '\t\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		formCode: '1704',
		returnPeriod: month + year + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2012.0`
	};
}

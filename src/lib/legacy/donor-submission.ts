import { scheduleCount, scheduleField, eventDate, validateTransferDate } from '$lib/forms/business-tax/transfer/transfer-fields';
import { counterpartyTinDigits, type Values } from '$lib/forms/business-tax/types';
import { formatInstallerDate } from './stock-submission';

const formCode = '1800v2018';
const id = (suffix: string) => 'frm1800v2018:' + suffix;
const dateFields = { month: id('txtMonth'), day: id('txtDate'), year: id('txtYear') };
const doneeSlots = ['A', 'B', 'C', 'D', 'E'] as const;
const realPropertyDescription = [
	['txtOCT', 'title'], ['txtTaxDecNo', 'taxDeclaration'], ['txtLocation', 'location'],
	['txtLotImprovement', 'lot'], ['txtClassification', 'classification']
] as const;

function formatAmount(value: string, fallback = '0.00'): string {
	if (!value) return fallback;
	const amount = Number(value.replaceAll(',', ''));
	if (!Number.isFinite(amount)) throw new Error('Invalid amount in Form 1800 submission payload.');
	const [whole, cents] = amount.toFixed(2).split('.');
	return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** Clear-text RDO copy from BIR-Form1800v2018.hta `saveEncryptedProfile`. */
export function serializeDonorSubmission(values: Values) {
	const date = eventDate(values, dateFields);
	if (!date || validateTransferDate(values, dateFields, true, 'donation')[dateFields.month]) return undefined;
	if (Object.entries(values).some(([key, value]) => /^frm1800v2018:txtDonee(?:Name|TIN)Continuation\d+$/.test(key) && value.trim())) {
		throw new Error('The January 2018 Form 1800 electronic package supports up to five donees. Print the return with its additional donee schedule.');
	}

	const [year, month, day] = date.split('-');
	const read = (suffix: string) => values[id(suffix)] ?? '';
	const records: [string, string | boolean][] = [];
	const add = (key: string, value: string | boolean) => records.push([id(key), value]);
	const text = (target: string, source = target) => add(target, read(source));
	const amount = (target: string, source = target, fallback?: string) => add(target, formatAmount(read(source), fallback));
	const property = (schedule: string, row: number, column: string) => values[scheduleField(id, schedule, row, column)] ?? '';
	const amended = read('AmendedRtn') === 'Y';
	const relief = read('TaxTreatyYN') === 'Y';
	add('txtMonth', month);
	add('txtDate', day);
	add('txtYear', year);
	add('AmendedRtn_1', amended);
	add('AmendedRtn_2', !amended);
	add('txtSheets', read('txtSheets') || '00');
	add('txtATC', 'DN 010');
	for (const key of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) text(key);
	add('txtRDOCode', read('txtRDOCode') || '000');
	for (const key of ['txtDonorName', 'txtRegAddress', 'txtRegAddress2', 'txtZipCode', 'txtResAddress', 'txtResAddress2', 'txtZipCode2', 'txtContact']) text(key);
	add('txtEmail', read('txtEmail') || values.txtEmail || '');
	for (const slot of doneeSlots) {
		const tinField = 'txtDoneeTIN' + slot;
		const tin = counterpartyTinDigits(read(tinField));
		if (read(tinField).trim() && !tin) throw new Error(`Enter a valid TIN for Form 1800 donee ${slot}.`);
		text('txtDoneeName' + slot);
		add(tinField, tin);
	}
	add('TaxTreatyYN_Y', relief);
	add('TaxTreatyYN_N', !relief);
	add('TaxTreaty', relief ? read('TaxTreaty') : '');
	for (const key of ['TotalNetGifts', 'DonorTaxDue', 'TaxCredit17A', 'TaxCredit17B']) amount(key);
	add('TaxCredit17C', amended ? formatAmount(read('TaxCredit17C')) : '0.00');
	for (const key of ['TaxCredit17D', 'txtTaxPayable', 'Surcharge', 'Interest', 'Compromise', 'TotalPenalties', 'TotalAmountPayable']) amount(key);

	records.push(['txtTaxAgentNo', read('taxAgentNumber')]);
	records.push(['txtDateIssue', formatInstallerDate(read('taxAgentIssue'))]);
	records.push(['txtDateExpiry', formatInstallerDate(read('taxAgentExpiry'))]);
	for (const item of [20, 21, 22, 23]) {
		if (item === 23) text('txtParticular36');
		text('txtAgency' + item);
		text('txtNumber' + item);
		add('txtDate' + item, formatInstallerDate(read('txtDate' + item)));
		amount('txtAmount' + item, undefined, '');
	}
	for (const part of ['TIN1', 'TIN2', 'TIN3', 'BranchCode']) text('txtPg2' + part, 'txt' + part);
	text('txtPg2TaxpayerName', 'txtDonorName');
	for (const key of ['PersonalProperties', 'RealProperties', 'TotalGifts']) amount(key);
	for (let item = 28; item <= 32; item++) {
		text('txtDeductionTitle' + item);
		amount('txtDeductionAmount' + item);
	}
	for (const key of ['TotalDeductionsAllowed', 'TotalReturnNetGifts', 'TotalPriorNetGifts', 'TotalNetGifts36', 'TotalNetGiftsSubjectToTax']) amount(key);

	// The installer initializes five rows and adds more with zero-based controls.
	const personalRows = Math.max(5, scheduleCount(values, id, 'scheduleA').length);
	const realRows = Math.max(5, scheduleCount(values, id, 'scheduleB').length);
	for (let index = 0; index < personalRows; index++) {
		records.push(['chkscheduleADelete' + index, false]);
		add('schedA:txtParticulars' + index, property('scheduleA', index + 1, 'particulars'));
		add('schedA:txtFairMarketValue' + index, formatAmount(property('scheduleA', index + 1, 'fmv')));
	}
	amount('schedA:txtTotalPayment1');
	for (let index = 0; index < realRows; index++) {
		records.push(['chkScheduleB1Delete' + index, false]);
		for (const [target, source] of realPropertyDescription) add('schedB1:' + target + index, property('scheduleB', index + 1, source));
	}
	for (let index = 0; index < realRows; index++) {
		records.push(['chkScheduleB2Delete' + index, false]);
		add('schedB2:txtArea' + index, property('scheduleB', index + 1, 'area'));
		add('schedB2:txtFTD' + index, property('scheduleB', index + 1, 'declaredValue'));
		add('schedB2:txtFMVperTDperBIRZonalValue' + index, property('scheduleB', index + 1, 'zonalValue'));
		add('schedB2:txtFairMarketValue' + index, formatAmount(property('scheduleB', index + 1, 'fmv')));
	}
	amount('schedB2:txtTotal');
	add('txtCurrentPage', '1');
	add('txtMaxPage', '2');
	add('modLabel', 'Is the term of Debt Instrument less than a year?');
	records.push(['ds106modYes', false], ['ds106modNo', false]);
	add('numOfDays', '0');
	text('txtLineBus');

	// The final flag and submission modals are outside the first closing frmMain tag.
	const separator = '    \n            ';
	const body = records.map(([control, value]) => `<div>${control}=${value}${control}=</div>${separator}`).join('');
	return {
		formCode,
		returnPeriod: month + day + year + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0`
	};
}

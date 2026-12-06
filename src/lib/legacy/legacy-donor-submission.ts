import { eventDate, graduatedTax, scheduleCount, scheduleField, validateTransferDate } from '$lib/forms/business-tax/transfer/transfer-fields';
import { moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';

const formCode = '1800';
const id = (suffix: string) => 'frm1800:' + suffix;
const dateFields = { month: id('txtDateMonth'), day: id('txtDateDay'), year: id('txtDateYear') };
// The brackets and limits used in the July 1999 installer's compute25AB.
const relativeBands = [
	[10_000_000, 1_004_000, .15], [5_000_000, 404_000, .12], [3_000_000, 204_000, .10],
	[1_000_000, 44_000, .08], [500_000, 14_000, .06], [200_000, 2_000, .04], [100_000, 0, .02]
] as const;

function currency(value: number): string {
	const rounded = Math.floor(Math.abs(value) * 100 + 0.50000000001) / 100;
	const [whole, cents] = rounded.toFixed(2).split('.');
	return `${value < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** Clear-text RDO copy from BIR-Form1800.hta `saveEncryptedProfile`. */
export function serializeLegacyDonorSubmission(values: Values) {
	const date = eventDate(values, dateFields);
	if (!date || validateTransferDate(values, dateFields, false, 'donation')[dateFields.month]) return undefined;
	if (Object.entries(values).some(([key, value]) => /^frm1800:(?:txtDonee|txtRelationshipDonee)(?:[3-9]|\d{2,})/.test(key) && value.trim())) {
		throw new Error('The July 1999 Form 1800 electronic package supports up to two donees. Choose the applicable filing channel.');
	}
	const read = (key: string) => values[id(key)] ?? '';
	const num = (key: string) => moneyValue(read(key));
	const strangerBase = num('txt24A');
	const relativeBase = num('txt24B');
	const strangerTax = currency(Math.max(0, strangerBase) * .30);
	const relativeTax = currency(graduatedTax(relativeBase, relativeBands));
	if (strangerTax !== currency(num('txt25A')) || relativeTax !== currency(num('txt25B'))) {
		throw new Error('The installer would compute a different donor’s tax for this July 1999 Form 1800. Choose the applicable filing channel.');
	}
	const amended = read('amendedRtn') === 'Y';
	const relief = read('rdTreaty') === 'Y';
	const reliefBasis = relief ? read('selTreaty') : '0';
	if (relief && !['1', '2'].includes(reliefBasis)) throw new Error('Select a Form 1800 tax relief basis available in the installer.');
	const overpayment = num('txt29') < 0 ? read('opt37') : '';
	if (num('txt29') < 0 && !['R', 'I'].includes(overpayment)) throw new Error('Select a Form 1800 overpayment disposition before electronic filing.');

	const records: SubmissionRecord[] = [];
	const add = (key: string, value: string | boolean) => records.push([id(key), value]);
	const text = (...keys: string[]) => keys.forEach(key => add(key, read(key)));
	const money = (...keys: string[]) => keys.forEach(key => add(key, currency(num(key))));
	const [year, month, day] = date.split('-');
	add('txtDateMonth', month);
	add('txtDateDay', day);
	add('txtDateYear', year);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	add('txtSheets', read('txtSheets') || '0');
	add('txt4', 'DN 010');
	text('txtDonorTIN1', 'txtDonorTIN2', 'txtDonorTIN3', 'txtDonorBranchCode');
	add('txtRDOCode', read('txtRDOCode') || '000');
	text('txtTelNum', 'txtDonorName', 'txtAddress1', 'txtZipCode1', 'txtAddress2', 'txtZipCode2');
	for (const donee of [1, 2]) {
		for (const field of ['TIN1', 'TIN2', 'TIN3', 'BranchCode']) text(`txtDonee${donee}${field}`);
		text('txtRelationshipDonee' + donee, `txtDonee${donee}Name`);
	}
	add('rdTreaty:_1', relief);
	add('rdTreaty:_2', !relief);
	add('selTreaty', reliefBasis);
	money('txt18A', 'txt18B', 'txt19A', 'txt19B', 'txt20A', 'txt20B');
	text('txt21A');
	money('txt21B', 'txt21C');
	text('txt21D');
	money('txt21E', 'txt21F');
	text('txt21G');
	money('txt21H', 'txt21I', 'txt21K', 'txt21L', 'txt22A', 'txt22B', 'txt23A', 'txt23B', 'txt24A', 'txt24B');
	add('txt25A', strangerBase <= 0 ? '0' : strangerTax);
	add('txt25B', relativeBase <= 100_000 ? '0' : relativeTax);
	money('txt25C', 'txt26A', 'txt26B');
	add('txt26C', amended ? currency(num('txt26C')) : '0.00');
	money('txt26D', 'txt27', 'txtSurcharge', 'txtInterest', 'txtCompromise', 'txtTotalPenalties', 'txt29');
	add('opt37:_1', overpayment === 'R');
	add('opt37:_2', overpayment === 'I');
	text('hdnSpsFirstname', 'hdnSpsMidname', 'hdnSpsLastname');

	for (const letter of ['A', 'B']) {
		const schedule = 'schedule' + letter;
		const details = letter === 'A' ? ['particulars'] : ['classification', 'area', 'location', 'taxDeclaration'];
		const field = (row: number, key: string) => values[scheduleField(id, schedule, row, key)] ?? '';
		const rows = scheduleCount(values, id, schedule).filter(row => details.some(key => field(row, key).trim())
			|| moneyValue(field(row, 'stranger')) || moneyValue(field(row, 'relative')));
		// The installer reconstructs contiguous rows by counting the checkbox records.
		for (const [index, row] of rows.entries()) {
			const stranger = moneyValue(field(row, 'stranger'));
			const relative = moneyValue(field(row, 'relative'));
			if (details.some(key => !field(row, key).trim()) || (stranger <= 0 && relative <= 0)) {
				throw new Error(`Complete the property details and gift value in Form 1800 Schedule ${letter}, row ${row}.`);
			}
			records.push([`chxsched${letter}${index}`, false]);
			for (const key of details) records.push([`txtSched${letter}${key[0].toUpperCase()}${key.slice(1)}${index}`, field(row, key)]);
			records.push([`txtSched${letter}Stranger${index}`, currency(stranger)]);
			records.push([`txtSched${letter}Relative${index}`, currency(relative)]);
		}
		const suffix = letter === 'A' ? '' : 'B';
		money('totalStranger' + suffix, 'totalRelative' + suffix);
	}
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const key of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([key, '']);
	records.push(['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const separator = '\t\n            ';
	const body = records.map(([key, value]) => `<div>${key}=${value}${key}=</div>${separator}`).join('');
	return { formCode, returnPeriod: month + day + year + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0` };
}

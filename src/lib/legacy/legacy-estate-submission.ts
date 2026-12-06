import { eventDate, graduatedTax, scheduleCount, scheduleField, validateTransferDate } from '$lib/forms/business-tax/transfer/transfer-fields';
import { moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';

const formCode = '1801';
const id = (suffix: string) => 'frm1801:' + suffix;
const dateFields = { month: id('txtDateMonth'), day: id('txtDateDay'), year: id('txtDateYear') };
// Brackets in the July 2003 installer's compute31.
const bands = [
	[10_000_000, 1_215_000, .20], [5_000_000, 465_000, .15], [2_000_000, 135_000, .11],
	[500_000, 15_000, .08], [200_000, 0, .05]
] as const;
type Column = readonly [control: string, field: string, kind?: 'money' | 'required' | 'positive'];
const realColumns = (suffix: '' | 'X'): readonly Column[] => [
	['txtOCTSched1' + suffix, 'title'], ['txtSched1' + suffix + 'TaxDeclaration', 'taxDeclaration', 'required'],
	['txtSched1' + suffix + 'Location', 'location', 'required'], ['txtClass' + suffix, 'classification', 'required'],
	['txtArea' + suffix, 'area'], ['txtZV' + suffix, 'zonal', 'positive'], ['txtFMV' + suffix, 'assessor', 'positive'],
	['txtFMVConjugal' + suffix, 'conjugal', 'money'], ['txtFMVExclusive' + suffix, 'exclusive', 'money']
];
const stockColumns: readonly Column[] = [
	['txtNameCorp', 'corporation', 'required'], ['txtStockCert', 'certificate', 'required'], ['txtShares', 'shares', 'required'],
	['txtFMVS', 'valuePerShare', 'positive'], ['txtFMVConjugal2', 'conjugal', 'money'], ['txtFMVExclusive2', 'exclusive', 'money']
];
const otherColumns = (number: 3 | 4): readonly Column[] => [
	[number === 3 ? 'txtParticulars' : 'txtParticulars4', 'particulars', 'required'],
	['txtFMVExclusive' + number, 'exclusive', 'money'], ['txtFMVConjugal' + number, 'conjugal', 'money']
];

function currency(value: number): string {
	const rounded = Math.floor(Math.abs(value) * 100 + 0.50000000001) / 100;
	const [whole, cents] = rounded.toFixed(2).split('.');
	return `${value < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** Clear-text RDO format from BIR-Form1801.hta `saveEncryptedProfile`. */
export function serializeLegacyEstateSubmission(values: Values) {
	const date = eventDate(values, dateFields);
	if (!date || validateTransferDate(values, dateFields, false, 'death')[dateFields.month]) return undefined;
	const read = (key: string) => values[id(key)] ?? '';
	const num = (key: string) => moneyValue(read(key));
	const signedTaxable = num('txt28') - num('txt29');
	const due = currency(graduatedTax(signedTaxable, bands));
	if (due !== currency(num('txt31'))) throw new Error('The installer would compute a different estate tax for this July 2003 Form 1801. Choose the applicable filing channel.');
	const stockRows = scheduleCount(values, id, 'schedule2');
	if (stockRows.some(row => values[scheduleField(id, 'schedule2', row, 'classification')]?.trim())) {
		throw new Error('The July 2003 Form 1801 electronic package has no Schedule 2 stock classification field. Choose the applicable filing channel.');
	}
	const relief = read('optTreaty') === 'Y';
	const reliefBasis = relief ? read('lstTaxTreaty') : '0';
	if (relief && !['1', '2'].includes(reliefBasis)) throw new Error('Select a Form 1801 tax relief basis available in the installer.');
	const records: SubmissionRecord[] = [];
	const add = (key: string, value: string | boolean) => records.push([id(key), value]);
	const text = (...keys: string[]) => keys.forEach(key => add(key, read(key)));
	const money = (...keys: string[]) => keys.forEach(key => add(key, currency(num(key))));
	const yesNo = (key: string, fallback = '') => {
		const flag = read(key) || fallback;
		add(key + ':_1', flag === 'Y');
		add(key + ':_2', flag === 'N');
	};
	const amended = read('amendedRtn') === 'Y';
	const [year, month, day] = date.split('-');
	add('txtDateMonth', month);
	add('txtDateDay', day);
	add('txtDateYear', year);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	add('txtSheets', read('txtSheets') || '0');
	add('txt4', 'ES 010');
	text('txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode');
	add('txtRDOCode', read('txtRdoCode') || '000');
	text('txtTINE1', 'txtTINE2', 'txtTINE3', 'txtBranchCodeE', 'txtTaxpayer', 'txtExecutor', 'txtResidence', 'txtAddress', 'txtZip', 'txtTelephone', 'txtRAddress');
	yesNo('optTreaty', 'N');
	add('lstTaxTreaty', reliefBasis);
	for (const key of ['Notice', 'Judicially', 'Return', 'PayTax']) yesNo(key);
	for (let item = 17; item <= 23; item++) for (const column of ['A', 'B', 'C']) money(`txt${item}${column}`);
	money('txt24', 'txt25', 'txt26');
	text('txtOthers27a');
	money('txt27A');
	text('txtOthers27b');
	money('txt27B', 'txt28', 'txt29');
	add('txt30', currency(signedTaxable));
	add('txt31', due);
	money('txt32A');
	add('txt32B', amended ? currency(num('txt32B')) : '0.00');
	money('txt32C', 'txt33', 'txtSurcharge', 'txtCompromise', 'txtInterest', 'txtTotalPenalties', 'txt35');

	function schedule(source: string, wire: string, title: string, columns: readonly Column[], totalsOrder: readonly ['Conj' | 'Exc', 'Conj' | 'Exc']) {
		const field = (row: number, key: string) => values[scheduleField(id, source, row, key)] ?? '';
		const rows = scheduleCount(values, id, source).filter(row => columns.some(([, key, kind]) =>
			kind === 'money' || kind === 'positive' ? moneyValue(field(row, key)) : field(row, key).trim()));
		// The original loader counts these checkboxes to reconstruct contiguous rows.
		for (const [index, row] of rows.entries()) {
			if (columns.some(([, key, kind]) => (kind === 'required' && !field(row, key).trim()) || (kind === 'positive' && moneyValue(field(row, key)) <= 0))
				|| (moneyValue(field(row, 'exclusive')) <= 0 && moneyValue(field(row, 'conjugal')) <= 0)) {
				throw new Error(`Complete the asset details and applicable valuation on ${title}, row ${row}, before electronic filing.`);
			}
			records.push(['chxSched' + wire + index, false]);
			for (const [target, key, kind] of columns) {
				const value = field(row, key);
				records.push([target + index, kind === 'money' || kind === 'positive' ? currency(moneyValue(value)) : value]);
			}
		}
		for (const suffix of totalsOrder) money(`totalSch${wire}Amount${suffix}`);
	}
	schedule('schedule1', '1', 'Schedule 1', realColumns(''), ['Conj', 'Exc']);
	schedule('familyHome', '1X', 'Schedule 1 family home', realColumns('X'), ['Conj', 'Exc']);
	schedule('schedule2', '2', 'Schedule 2', stockColumns, ['Conj', 'Exc']);
	schedule('otherPersonal', '3', 'Schedule 3', otherColumns(3), ['Exc', 'Conj']);
	schedule('taxableTransfers', '4', 'Schedule 4', otherColumns(4), ['Exc', 'Conj']);
	for (let item = 1; item <= 8; item++) {
		if (item === 8) text('txtSc5Desc8');
		money('txtSc5Conjugal' + item, 'txtSc5Exclusive' + item);
	}
	// The July 2003 control names are reversed relative to printed ownership columns.
	add('txtSc5TotalConjugal', currency(num('txt22A')));
	add('txtSc5TotalExclusive', currency(num('txt22B')));
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const key of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([key, '']);
	records.push(['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const separator = '\t\n            ';
	const body = records.map(([key, value]) => `<div>${key}=${value}${key}=</div>${separator}`).join('');
	return { formCode, returnPeriod: month + day + year + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0` };
}

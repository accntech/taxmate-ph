import { validIsoDate } from '$lib/forms/business-tax/capital/capital-fields';
import { eventDate, scheduleCount, scheduleField, validateTransferDate } from '$lib/forms/business-tax/transfer/transfer-fields';
import { moneyValue, type Values } from '$lib/forms/business-tax/types';
import { packagedRdoCodes } from '$lib/profiles/rdo-codes';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { formatInstallerDate } from './stock-submission';

const formCode = '1801v2018';
const id = (suffix: string) => 'frm1801v2018:' + suffix;
const dateFields = { month: id('txtDateMonth'), day: id('txtDateDay'), year: id('txtDateYear') };
type Column = readonly [installer: string, editor: string, format?: 'money' | 'optionalMoney' | 'propertyClass' | 'stockClass' | 'rdo'];
const propertyIdentity = [['Oct', 'title'], ['Td', 'taxDeclaration'], ['Loc', 'location']] as const;
const propertyType = [['Area', 'area'], ['Class', 'classification', 'propertyClass']] as const;
const allocations = [['Exc', 'exclusive', 'money'], ['Conj', 'conjugal', 'money']] as const;
const propertyValues = [['Fmv', 'assessor', 'optionalMoney'], ['Zonal', 'zonal', 'optionalMoney'], ...allocations] as const;
const realPrimary = [...propertyIdentity, ['Lot', 'lot'], ...propertyType] as const;
const familyHome = [...propertyIdentity, ...propertyType, ...propertyValues] as const;
const stock = [
	['Corp', 'corporation'], ['Class', 'classification', 'stockClass'], ['Stock', 'certificate'], ['Shares', 'shares'],
	['FmvPerShare', 'valuePerShare', 'optionalMoney'], ...allocations
] as const;
const otherAsset = [['Particulars', 'particulars'], ...allocations] as const;
const business = [['Name', 'name'], ['Address', 'address'], ['Rdo', 'rdo', 'rdo'], ...allocations] as const;
const propertyClasses = ['RR', 'CR', 'CL', 'GL', 'A', 'X', 'RC', 'CC', 'PS', 'GP', 'I', 'APD'];

function currency(value: number): string {
	// The package's formatCurrency rounds the absolute amount before applying its sign.
	const rounded = Math.floor(Math.abs(value) * 100 + 0.50000000001) / 100;
	const [whole, cents] = rounded.toFixed(2).split('.');
	return `${value < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

function columnValue(value: string, format: Column[2]): string | undefined {
	if (format === 'money') return currency(moneyValue(value));
	if (format === 'optionalMoney') return value ? currency(moneyValue(value)) : '';
	if (format === 'propertyClass') return !value || propertyClasses.includes(value) ? value : undefined;
	if (format === 'stockClass') {
		const classification = value.trim().toLowerCase();
		if (!classification) return '';
		if (classification === 'listed') return 'Listed';
		return ['not listed', 'unlisted'].includes(classification) ? 'Not Listed' : undefined;
	}
	if (format === 'rdo') return !value || value === '000' ? '000' : packagedRdoCodes.includes(value) ? value : undefined;
	return value;
}

/** Clear-text RDO copy from BIR-Form1801v2018.hta `saveEncryptedProfile`. */
export function serializeEstateSubmission(values: Values) {
	const date = eventDate(values, dateFields);
	if (!date || validateTransferDate(values, dateFields, true, 'death')[dateFields.month]) return undefined;
	const read = (name: string) => values[id(name)] ?? '';
	const num = (key: string) => moneyValue(read(key));
	const category = read('categoryNonResident');
	if (category !== 'Y' && category !== 'N') return undefined;
	if (['taxAgentNumber', 'taxAgentIssue', 'taxAgentExpiry'].some(key => read(key).trim())) {
		throw new Error('The January 2018 Form 1801 electronic package does not include the tax agent’s accreditation fields. Choose the applicable filing channel.');
	}
	if (read('taxBank').trim()) throw new Error('The January 2018 Form 1801 electronic package has no bank field for a tax debit memo. Review the payment details before filing.');
	const mainRdo = read('txtRdoCode') || '000';
	if (mainRdo !== '000' && !packagedRdoCodes.includes(mainRdo)) throw new Error('Select an RDO code available in the January 2018 Form 1801 electronic package.');

	const conjugal = num('txtEstAfterDed_B');
	if (conjugal < 0) throw new Error('The installer would compute a different surviving spouse share for this estate. Choose the applicable filing channel.');
	const spouse = moneyValue(currency(conjugal / 2));
	const signedTaxable = num('txtNetEst_C') - spouse;
	// taxRate.xml supplies 0.06 and computeNo18 only applies it to a positive estate.
	const expectedDue = currency(Math.max(0, signedTaxable) * 0.06);
	if (currency(spouse) !== currency(num('txtShareSpouse_C')) || expectedDue !== currency(num('txtEstTaxDue'))) {
		throw new Error('The installer would compute a different surviving spouse share or tax due for this estate. Choose the applicable filing channel.');
	}
	const amended = read('amendedRtn') === 'Y';
	const installment = read('instGranted') === 'Y';
	const frequency = installment ? read('frequency') : '';
	const installmentDate = installment ? read('txtInstallmentYear') : '';
	if (installment && (!['Monthly', 'Quarterly', 'Semiannual', 'Other'].includes(frequency) || !validIsoDate(installmentDate)
		|| (frequency === 'Other' && !read('freqOtherInput').trim()))) {
		throw new Error('Enter the approved frequency and due date for the remaining Form 1801 installments.');
	}

	const records: SubmissionRecord[] = [];
	const add = (name: string, value: string | boolean) => records.push([id(name), value]);
	const text = (name: string, source = name) => add(name, read(source));
	const money = (...names: string[]) => names.forEach(name => add(name, currency(num(name))));
	const yesNo = (name: string) => {
		const yes = read(name) === 'Y';
		add(name + '_1', yes);
		add(name + '_2', !yes);
	};
	const [year, month, day] = date.split('-');
	add('txtDateMonth', month);
	add('txtDateDay', day);
	add('txtDateYear', year);
	yesNo('amendedRtn');
	add('txtSheets', read('txtSheets') || '0');
	add('txtAtc', 'ES 010');
	for (const key of ['tinA_1', 'tinB_1', 'tinC_1', 'branchCode_1']) text(key);
	add('txtRDOCode_1', mainRdo);
	text('registeredName_1');
	text('registeredAddress_1');
	yesNo('categoryNonResident');
	for (const key of ['adminName', 'txtTINE1', 'txtTINE2', 'txtTINE3']) text(key);
	add('txtBranchCodeE', read('txtBranchCodeE').padStart(read('txtBranchCodeE') ? 5 : 0, '0'));
	text('telephoneNumber');
	add('txtEmail', read('txtEmail') || values.txtEmail || '');
	yesNo('optTreaty');
	add('treatyY', read('optTreaty') === 'Y' ? read('treatyY') : '');
	for (const group of ['fileGranted', 'instGranted', 'settled', 'extGranted']) yesNo(group);
	for (const [control, choice] of [['Mon', 'Monthly'], ['Qtr', 'Quarterly'], ['Semi', 'Semiannual'], ['Other', 'Other']]) {
		add('freq_' + control, frequency === choice);
	}
	add('freqOtherInput', frequency === 'Other' ? read('freqOtherInput') : '');
	add('txtTaxableEstate', currency(signedTaxable));
	add('txtTaxRate', '6.0%');
	add('txtEstTaxDue', expectedDue);
	money('txtCredits_ForeignEst');
	add('txtCredits_TaxPrev', amended ? currency(num('txtCredits_TaxPrev')) : '0.00');
	money('txtCredits_Tot', 'txtTaxPayable');
	add('txtInstallmentYear', formatInstallerDate(installmentDate));
	add('txtInstallment', installment ? currency(num('txtInstallment')) : '0.00');
	add('txtTaxPayable_1st', currency(num('txtTaxPayable') - (installment ? num('txtInstallment') : 0)));
	money('txtPen_Surcharge', 'txtPen_Interest', 'txtPen_Compromise', 'txtPen_Tot', 'txtTotPayable');
	for (const method of ['cash', 'check', 'tax', 'others']) {
		if (method === 'others') text('othersDetails');
		if (method !== 'tax') text(method + 'Bank');
		if (method === 'tax') records.push(['frm1801v2018taxkNum', read('taxNum')]);
		else text(method + 'Num');
		add(method + 'Date', formatInstallerDate(read(method + 'Date')));
		add(method + 'Amt', read(method + 'Amt') ? currency(num(method + 'Amt')) : '');
	}
	for (const key of ['tinA', 'tinB', 'tinC', 'branchCode', 'registeredName']) text(key + '_2', key + '_1');
	for (const group of ['RealProp', 'Fam', 'PersonalProp', 'Taxable', 'Business', 'GrossEst', 'OrdDed', 'EstAfterDed']) {
		for (const column of ['A', 'B', 'C']) money('txt' + group + '_' + column);
	}
	money('txtStandardDed_C');
	add('txtFamDed_C', category === 'N' ? currency(num('txtFamDed_C')) : '0.00');
	text('txtOtherDed_Specify');
	money('txtOtherDed_C', 'txtTotalDed_C', 'txtNetEst_C', 'txtShareSpouse_C');
	add('txtNetTaxEst_C', currency(signedTaxable));

	function schedule(source: string, wire: string, title: string, bands: readonly (readonly Column[])[]) {
		const rows = Math.max(2, scheduleCount(values, id, source).length);
		const wireBands = bands.map(columns => Array.from({ length: rows }, (_, index) => columns.map(([target, key, format]) => {
			const row = index + 1;
			const value = columnValue(values[scheduleField(id, source, row, key)] ?? '', format);
			if (value === undefined) throw new Error(`The electronic package cannot represent the ${key} on ${title}, row ${row}.`);
			// The bundled row builder emits an unquoted select ID with a trailing apostrophe.
			const suffix = `${wire}${target}_${row}${format === 'propertyClass' ? "'" : ''}`;
			return { suffix, value, empty: value === '' || (format === 'rdo' && value === '000'), zero: value === '0.00' };
		})));
		for (let index = 0; index < rows; index++) {
			const cells = wireBands.flatMap(band => band[index]).filter(cell => !cell.zero);
			if (cells.some(cell => cell.empty) && cells.some(cell => !cell.empty)) {
				throw new Error(`Complete all required data on ${title}, row ${index + 1}, before electronic filing.`);
			}
		}
		for (const band of wireBands) for (const row of band) for (const cell of row) add(cell.suffix, cell.value);
		money(wire + 'Exc_Total', wire + 'Conj_Total');
	}
	schedule('schedule1', 'sched1', 'Schedule 1', [realPrimary, propertyValues]);
	schedule('familyHome', 'sched1A', 'Schedule 1A', [familyHome]);
	schedule('schedule2', 'sched2', 'Schedule 2', [stock]);
	schedule('otherPersonal', 'sched2A', 'Schedule 2A', [otherAsset]);
	schedule('taxableTransfers', 'sched3', 'Schedule 3', [otherAsset]);
	schedule('businessInterest', 'sched4', 'Schedule 4', [business]);
	let ordinaryExclusive = 0;
	let ordinaryConjugal = 0;
	for (const key of ['Estate', 'Insolvent', 'Unpaid', 'Losses', 'Vanishing', 'Transfer', 'Others']) {
		if (key === 'Others') text('sched5Others_Specify');
		money('sched5' + key + 'Exc', 'sched5' + key + 'Conj');
		ordinaryExclusive += num('sched5' + key + 'Exc');
		ordinaryConjugal += num('sched5' + key + 'Conj');
	}
	add('sched5Exc_Total', currency(ordinaryExclusive));
	add('sched5Conj_Total', currency(ordinaryConjugal));
	add('txtCurrentPage', '1');
	add('txtMaxPage', '2');

	const separator = '\n\t';
	const body = records.map(([key, value]) => `<div>${key}=${value}${key}=</div>${separator}`).join('');
	return { formCode, returnPeriod: month + day + year + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0` };
}

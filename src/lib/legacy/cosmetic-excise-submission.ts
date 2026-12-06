import { businessTaxRowCount, moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';
import { formatInstallerDate } from './stock-submission';

const formCode = '2200Cv2018';
const input = `frm${formCode}:`;
const wire = 'frm2200C:';
const slots = 10;

function currency(value: string | undefined) {
	const [whole, cents] = moneyString(moneyValue(value)).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
}

const summaryFields = [
	['exciseTaxDue', 'I16ExciseTaxDue'],
	['broughtForward', 'I17ABalCarriedOver'],
	['creditableExcise', 'I17BCredExciseTax'],
	['totalCredits', 'I17CTotal'],
	['netTaxDue', 'I18NetTaxDue'],
	['previousPayment', 'I19PmntOnRtrnPrevFiled'],
	['taxStillDue', 'I20TaxStillDue'],
	['surcharge', 'I21ASurcharge'],
	['interest', 'I21BInterest'],
	['compromise', 'I21CCompromise'],
	['totalPenalties', 'I21DTotPenalties'],
	['amountPayable', 'I22AmountPayable'],
	['taxPayment', 'I23ATaxPmntDposit'],
	['penaltyPayment', 'I23BPenalties'],
	['paymentMadeToday', 'I23CTotPmntMade'],
	['balanceToCarry', 'I24BalToCarryOver']
] as const;

const wholePesoTotals = ['totalCredits', 'netTaxDue', 'taxStillDue', 'totalPenalties',
	'amountPayable', 'penaltyPayment', 'paymentMadeToday', 'balanceToCarry'];

const scheduleColumns = [
	['nonInvasiveCount', 'CPPexmpt'],
	['excisableCount', 'CPPexcise'],
	['nonExcisableCount', 'CPPnonexcise'],
	['nonInvasiveReceipts', 'GRnetVat'],
	['excisableReceipts', 'GRexciseNet'],
	['vatExemptReceipts', 'GRexciseExmpt'],
	['nonExcisableReceipts', 'GRnonexcise'],
	['due', 'ACexcise'],
	['vat', 'ACvat'],
	['amountBilled', 'ACtotAmountBill']
] as const;

export function serializeCosmeticExciseSubmission(values: Values) {
	const field = (name: string) => values[input + name] ?? '';
	const date = field('returnDate');
	if (!validDate(date) || date < '2018-01-01') return undefined;
	const [year, month, day] = date.split('-');
	const amended = field('amended') === 'Y';
	const relief = field('relief') === 'Y';
	const manner = field('paymentManner');
	if (!['actual', 'deposit', 'other'].includes(manner)) return undefined;
	const place = resolveExciseSubmissionLocation(field('productionRegion'), field('productionProvince'), field('productionCity'));
	if (!place) throw new Error('Choose a place of business that appears in the eBIRForms Form 2200-C location list.');
	const [region, province, city] = place;

	// saveEncryptedProfile serializes the actual HTA results. Rounding an
	// incompatible TaxMate total here would send a different amount to BIR.
	if (wholePesoTotals.some(name => !Number.isInteger(moneyValue(field(name))))) {
		throw new Error('Form 2200-C installer totals use whole pesos. The saved amounts cannot be represented without changing the totals.');
	}
	if (values['taxmate:vat-payment:27:bank']?.trim()) {
		throw new Error('The Form 2200-C installer has no bank or agency field for item 27.');
	}

	const rows: SubmissionRecord[] = [];
	const add = (id: string, value: string | boolean) => rows.push([wire + id, typeof value === 'string' ? value.toUpperCase() : value]);
	const identity = ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode'].map(field);
	const rdo = field('rdoCode');
	add('txtPg1I1Month', month);
	add('txtPg1I1Day', day);
	add('txtPg1I1Year', year);
	add('rdoPg1I2AmendedYes', amended);
	add('rdoPg1I2AmendedNo', !amended);
	add('txtPg1I3ATC', 'XC010');
	add('txtPg1I4NoSheets', field('sheets') || '0');
	identity.forEach((value, index) => add('txtPg1TIN' + (index + 1), value));
	add('txtPg1I6RDO', rdo);
	add('rdoPg1Pt1I6RDO', rdo);
	add('txtPg1Pt1I7RegisteredName', field('registeredName'));
	add('txtPg1Pt1I8RegisteredAddress', field('registeredAddress'));
	add('txtPg1Pt1I8RegisteredAddress2', field('registeredAddress2'));
	add('txPg1I8ZipCode', field('zipCode'));
	add('txtPg1Pt1I9ContactNumber', field('contact'));
	// The email is the exception to the source's uppercasing rule.
	rows.push([wire + 'txtPg1Pt1I10Email', escape(field('email') || values.txtEmail || '')]);
	add('txtPg1Pt1I11Region', region);
	add('txtPg1Pt1I11Province', province);
	add('txtPg1Pt1I11City', city);
	add('rdoPg1I12TaxReliefYes', relief);
	add('rdoPg1I12TaxReliefNo', !relief);
	add('txtPg1I12TaxReliefSpecify', relief ? field('reliefBasis') : '');
	add('rdoPg1Pt2MOPPaymentActual', manner === 'actual');
	add('rdoPg1Pt2MOPPrepayment', manner === 'deposit');
	add('rdoPg1Pt2MOPOther', manner === 'other');
	add('txtPg1Pt2MOPOtherDesc', manner === 'other' ? field('otherPaymentManner') : '');
	for (const [source, destination] of summaryFields) {
		add('txtPg1P3' + destination, currency(source === 'previousPayment' && !amended ? '' : field(source)));
	}

	for (const id of ['Indiv', 'NonIndiv', 'TaxAcredNo', 'DateOfIssue', 'DateOfExpiry']) {
		add('txtPg1Pt4' + id, '');
	}
	for (const [item, method, columns] of [
		[25, 'Cash', [1, 2, 3]], [26, 'Check', [1, 2, 3]], [27, 'TaxDebit', [0, 2, 3]], [28, 'Others', [2, 3, 4]]
	] as const) {
		const payment = (name: string) => values[`taxmate:vat-payment:${item}:${name}`] ?? '';
		const prefix = 'txtPg1Pt3I' + item;
		if (item === 28) add(prefix + 'OthersC1', payment('description'));
		if (columns[0]) add(prefix + method + 'C' + columns[0], payment('bank'));
		add(prefix + method + 'C' + columns[1], payment('number'));
		add(prefix + 'Date', formatInstallerDate(payment('date')));
		add(prefix + method + 'C' + columns[2], payment('amount') ? currency(payment('amount')) : '');
	}

	identity.forEach((value, index) => add('txtPg2TinC' + (index + 1), value));
	add('txtPg2RegisteredName', field('registeredName'));
	const count = manner === 'deposit' ? 0 : businessTaxRowCount(values, input + 'schedule1:count', 0, slots);
	for (let row = 1; row <= slots; row++) {
		const rowValue = (source: string) => currency(row <= count ? field(`schedule1:${row}:${source}`) : '');
		// The HTA couples the three procedure counts to total billed, not to
		// the tax amount. A zero-excise row can still have a billed amount.
		const counts = scheduleColumns.slice(0, 3).map(([source]) => rowValue(source));
		const billed = rowValue('amountBilled') !== '0.00';
		if (billed ? counts.some(value => value === '0.00') : counts.some(value => value !== '0.00')) {
			throw new Error(`Complete Form 2200-C Schedule 1 row ${row}. The eBIRForms installer requires all three procedure counts when an amount is billed.`);
		}
		for (const [source, destination] of scheduleColumns) {
			add(destination + row, rowValue(source));
		}
	}
	add('ACexciseTotal', currency(count ? field('schedule1:total') : ''));
	add('txtLOB', field('lineOfBusiness'));
	add('txtCurrentPage', '1');
	add('txtMaxPage', '2');
	rows.push(['driveSelectTPExport', '0'], ['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', '']);

	const tab = '    \n            ';
	const body = rows.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return { xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2014.0`, formCode, returnPeriod: month + day + year };
}

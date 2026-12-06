import { revisedDocumentaryOnce } from '$lib/forms/business-tax/documentary-stamp/documentary-stamp-once';
import { businessTaxRowCount, counterpartyTinDigits, moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { formatInstallerDate } from './stock-submission';

const prefix = 'frm2000OT:';
const formCode = '2000OTv2018';
const rateLabels = { DO102: 'P1.50 / P200', DO122: 'P15 / P1,000', DO125: '50% DST paid on original issue' } as const;
const classifications: Readonly<Record<string, string>> = {
	'1': 'RR', '2': 'A', '3': 'Commercial', '4': 'I', '5': 'RC', '6': 'CC', '7': 'Other'
};
const propertyTypes: Readonly<Record<string, string>> = { L: 'Lot', I: 'Improvement' };

function currency(value: number): string {
	const [whole, cents] = value.toFixed(2).split('.');
	return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

/** Clear-text RDO format and field order from BIR-Form2000OTv2018.hta `saveEncryptedProfile`. */
export function serializeDocumentaryOnceSubmission(values: Values) {
	const read = (name: string) => values[prefix + name] ?? '';
	const date = revisedDocumentaryOnce.period(values);
	if (!date || date < '2018-01-01') return undefined;
	const atc = read('ATC');
	const nature = read('rbTransNature');
	const isProperty = nature === 'capital' || nature === 'ordinary';
	const isShares = nature === 'shares';
	if (!(isProperty && atc === 'DO122') && !(isShares && (atc === 'DO102' || atc === 'DO125'))) return undefined;
	for (const item of [22, 23, 24, 25]) {
		if (['txtAgency', 'txtNumber', 'txtDate'].some(field => read(field + item).trim()) || moneyValue(read('txtAmount' + item))) {
			throw new Error('The January 2018 Form 2000-OT electronic package does not include payment details. Review the payment details before choosing a filing method.');
		}
	}
	const otherTin = counterpartyTinDigits(read('txtOtherTIN'));
	if (read('txtOtherTIN').trim() && !otherTin) throw new Error('Enter a valid TIN for the other party on Form 2000-OT.');

	const propertyRows = isProperty ? businessTaxRowCount(values, 'dstOnceRealRows', 0) : 0;
	const shareRows = isShares ? businessTaxRowCount(values, 'dstOnceSharesRows', 0) : 0;
	const propertyValue = (column: string, index: number) => index < propertyRows ? read('sched1A:txt' + column + index) : '';
	const shareValue = (column: string, index: number) => index < shareRows ? read('sched1B:txt' + column + index) : '';
	const rowFmv = (index: number) => Math.max(moneyValue(propertyValue('FMVCol1', index)), moneyValue(propertyValue('FMVCol2', index)));
	const fairMarket = Array.from({ length: propertyRows }, (_, index) => rowFmv(index)).reduce((total, amount) => total + amount, 0);
	const gross = isProperty ? moneyValue(read('Sched2:txtGrossSellingPrice')) : 0;
	const otherBasis = isProperty ? read('Sched2:txtOthers') : '';
	const otherAmount = otherBasis.trim() ? moneyValue(read('Sched2:txtOthersAmount')) : 0;
	const propertyBase = otherBasis.trim() ? otherAmount : Math.max(fairMarket, gross);
	const shareColumn = atc === 'DO125' ? 'DSTPaid' : 'ParValOfShares';
	const shareBase = Array.from({ length: shareRows }, (_, index) => moneyValue(shareValue(shareColumn, index)))
		.reduce((total, amount) => total + amount, 0);
	// TaxComputation in the installer uses different unit rounding on DO102 and DO122.
	const installerTax = atc === 'DO122' ? Math.round(propertyBase / 1000) * 15
		: atc === 'DO102' ? Math.floor(shareBase / 200) * 1.5 : shareBase * 0.5;
	if (currency(propertyBase) !== currency(moneyValue(read('txtTax15')))
		|| currency(shareBase) !== currency(moneyValue(read('txtTax14')))
		|| currency(installerTax) !== currency(moneyValue(read('txtTax17')))) {
		throw new Error(`The installer would compute a different taxable base or tax for ${atc} on Form 2000-OT. Use the applicable filing channel for this return.`);
	}

	const records: SubmissionRecord[] = [];
	const add = (name: string, value: string | boolean) => records.push([prefix + name, value]);
	const text = (name: string, source = name) => add(name, read(source));
	const choice = (name: string, options: readonly string[]) => options.forEach((value, index) => add(`${name}_${index + 1}`, read(name) === value));
	const amended = read('AmendedRtn') === 'Y';
	const transactionDate = formatInstallerDate(date);
	add('txtTransactionDate', transactionDate);
	add('AmendedRtn_1', amended);
	add('AmendedRtn_2', !amended);
	choice('ATC', ['DO102', 'DO122', 'DO125']);
	add('txtSheets', read('txtSheets') || '0');
	for (const key of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode', 'txtRDOCode', 'txtTaxpayerName', 'txtAddress', 'txtAddress2', 'txtZipCode', 'txtTelNum']) text(key);
	records.push(['txtEmail', values.txtEmail ?? '']);
	choice('optParty', ['1', '2']);
	text('txtOtherName');
	text('txtOtherName2');
	add('txtOtherTIN', otherTin);
	choice('rbTransNature', ['shares', 'capital', 'ordinary']);
	add('txtRealLocation', isProperty ? read('txtRealLocation') : '');
	add('txtTax14', currency(shareBase));
	add('txtTax15', currency(propertyBase));
	add('txtTax16', rateLabels[atc]);
	add('txtTax17', currency(installerTax));
	add('txtTax18', currency(amended ? moneyValue(read('txtTax18')) : 0));
	for (const key of ['txtTax19', 'txtTax20A', 'txtTax20B', 'txtTax20C', 'txtTax20D', 'txtTax21']) add(key, currency(moneyValue(read(key))));
	for (const part of ['TIN1', 'TIN2', 'TIN3', 'BranchCode', 'TaxpayerName']) text('txtPg2' + part, 'txt' + part);

	// The original schedules contain blank base rows and support appending more native fields.
	for (let index = 0; index < Math.max(5, propertyRows); index++) {
		records.push(['chkSchedule1ADelete' + index, false]);
		for (const column of ['OCTNo', 'TaxDecNo', 'Loc']) add('sched1A:txt' + column + index, propertyValue(column, index));
	}
	for (let index = 0; index < Math.max(5, propertyRows); index++) {
		records.push(['chkSchedule1A1Delete' + index, false]);
		const type = propertyValue('Lot', index);
		const classification = propertyValue('Classification', index);
		add('sched1A:txtLot' + index, propertyTypes[type] ?? type);
		add('sched1A:txtClassification' + index, classifications[classification] ?? classification);
		add('sched1A:txtArea' + index, propertyValue('Area', index));
		for (const column of ['FMVCol1', 'FMVCol2']) add('sched1A:txt' + column + index, currency(moneyValue(propertyValue(column, index))));
		add('sched1A:txtFMVSubTot' + index, currency(rowFmv(index)));
	}
	add('sched1A:txtFMVTotal', currency(fairMarket));
	for (let index = 0; index < Math.max(3, shareRows); index++) {
		records.push(['chkSchedule1BDelete' + index, false]);
		for (const column of ['NameOfCorpStock', 'NoOfSharesSold', 'StockCertNo']) add('sched1B:txt' + column + index, shareValue(column, index));
		for (const column of ['ParValOfShares', 'DSTPaid']) {
			add('sched1B:txt' + column + index, currency(column === shareColumn ? moneyValue(shareValue(column, index)) : 0));
		}
	}
	add('Sched2:txtGrossSellingPrice', currency(gross));
	add('Sched2:txtTotalFairMarket', currency(fairMarket));
	add('Sched2:txtOthers', otherBasis);
	add('Sched2:txtOthersAmount', currency(otherAmount));
	add('Sched2:txtTaxableBase', currency(propertyBase));
	add('txtCurrentPage', '1');
	add('txtMaxPage', '2');
	text('txtLineBus');

	const separator = '    \n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${separator}`).join('');
	return {
		formCode,
		returnPeriod: transactionDate.replaceAll('/', '') + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0`
	};
}

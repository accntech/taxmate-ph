import { legacyDocumentaryOnce } from '$lib/forms/business-tax/documentary-stamp/documentary-stamp-once';
import { counterpartyTinDigits, moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';

const prefix = 'frm2000OT:';
const atcOptions = {
	DO102: { code: 'DS102', rate: 'P1.50/P200 ' },
	DO122: { code: 'DS122', rate: 'P15/1000 ' },
	DO125: { code: 'DS125', rate: '0.5' }
} as const;

function currency(value: number): string {
	const cents = Math.floor(Math.abs(value) * 100 + 0.50000000001);
	const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return `${value < 0 ? '-' : ''}${whole}.${String(cents % 100).padStart(2, '0')}`;
}

export function serializeLegacyDocumentaryOnceSubmission(values: Values) {
	const date = legacyDocumentaryOnce.period(values);
	if (!date || date < '1900-01-01' || date >= '2018-01-01') return undefined;

	const read = (key: string) => values[prefix + key] ?? '';
	const amount = (key: string) => moneyValue(read(key));
	const nativeAmount = (key: string) => moneyValue(currency(amount(key)));
	const nature = read('NatureOfTrans');
	const isProperty = nature === 'capital' || nature === 'ordinary';
	const isShares = nature === 'shares';
	const atc = read('txtATC');
	if (!(isProperty && atc === 'DO122') && !(isShares && (atc === 'DO102' || atc === 'DO125'))) return undefined;
	const nativeAtc = atcOptions[atc as keyof typeof atcOptions];

	for (const item of [22, 23, 24, 25]) {
		if (['txtAgency', 'txtNumber', 'txtDate'].some(key => read(key + item).trim()) || amount('txtAmount' + item)) {
			throw new Error('The June 2006 Form 2000-OT electronic package does not include payment details. Review the payment details before choosing a filing method.');
		}
	}
	const partyTin = (key: string, party: string) => {
		const tin = counterpartyTinDigits(read(key));
		if (!tin && read(key).trim()) throw new Error(`Enter a valid TIN for the ${party} on Form 2000-OT.`);
		return tin;
	};

	const zonalLand = isProperty ? nativeAmount('txtSched1B') : 0;
	const zonalImprovement = isProperty ? nativeAmount('txtSched2B') : 0;
	const declaredLand = isProperty ? nativeAmount('txtSched1A') : 0;
	const declaredImprovement = isProperty ? nativeAmount('txtSched2A') : 0;
	const zonalTotal = zonalLand + zonalImprovement;
	const declaredTotal = declaredLand + declaredImprovement;
	const crossA = zonalLand + declaredImprovement;
	const crossB = declaredLand + zonalImprovement;
	const fairMarket = Math.max(zonalTotal, declaredTotal, crossA, crossB);
	const selling = isProperty ? nativeAmount('txt12E') : 0;
	const parValue = atc === 'DO102' ? nativeAmount('txt12K') : 0;
	const originalDst = atc === 'DO125' ? nativeAmount('txt12L') : 0;
	const propertyBase = Math.max(fairMarket, selling);
	const shareBase = Math.max(parValue, originalDst);
	const nativeTax = atc === 'DO122' ? Math.ceil(propertyBase / 1000) * 15
		: atc === 'DO102' ? shareBase / 200 * 1.5 : shareBase * 0.5;
	if (currency(propertyBase) !== currency(amount('txtTax13')) || currency(shareBase) !== currency(amount('txtTax14'))
		|| currency(nativeTax) !== currency(amount('txtTax16'))) {
		throw new Error(`The installer would compute a different taxable base or tax for ${atc} on June 2006 Form 2000-OT. Use the applicable filing channel for this return.`);
	}

	const records: SubmissionRecord[] = [];
	const add = (key: string, value: string | boolean) => records.push([prefix + key, value]);
	const [year, month, day] = date.split('-');
	records.push(['frm2000_OT:txtDateMonth', month], ['frm2000_OT:txtDateDay', day], ['frm2000_OT:txtDateYear', year]);
	const amended = read('AmendedRtn') === 'Y';
	add('AmendedRtn_1', amended);
	add('AmendedRtn_2', !amended);
	add('txtSheets', read('txtSheets') || '0');
	add('txtATC', nativeAtc.code);
	for (const key of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) add(key, read(key));
	add('txtRDOCode', read('txtRDOCode') || '000');
	for (const key of ['txtTelNum', 'txtTaxpayerName', 'txtAddress', 'txtZipCode']) add(key, read(key));
	add('NatureOfTrans_1', nature === 'capital');
	add('NatureOfTrans_3', isShares);
	add('NatureOfTrans_2', nature === 'ordinary');
	add('txtSeller', read('txtSeller'));
	add('txtBuyer', read('txtBuyer'));
	add('txtTINS', partyTin('txtTINS', 'seller'));
	add('txtTINB', partyTin('txtTINB', 'buyer'));

	add('opt12_1', isProperty);
	add('txtLRP', isProperty ? read('txtLRP') : '');
	add('txtRDOLP', isProperty ? read('txtRDOLP') : '');
	const classification = isProperty ? read('ClassRealProp') : '';
	for (const id of ['1', '3', '5', '7']) add('ClassRealProp_' + id, classification === id);
	add('ClassRealProptxt', classification === '7' ? read('ClassRealProptxt') : '');
	for (const id of ['2', '4', '6']) add('ClassRealProp_' + id, classification === id);
	for (const key of ['txt12B', 'txt12C', 'txt12D']) add(key, isProperty ? read(key) : '');
	add('txt12E', isProperty ? currency(selling) : '');
	add('txt12F', isProperty ? currency(fairMarket) : '');

	add('opt12_2', isShares);
	add('txt12G', isShares ? read('txt12G') : '');
	add('txt12H', isShares ? partyTin('txt12H', 'issuing corporation') : '');
	for (const key of ['txt12I', 'txt12J']) add(key, isShares ? read(key) : '');
	add('txt12K', isShares ? currency(parValue) : '');
	add('txt12L', isShares ? currency(originalDst) : '');
	add('txtTax13', isProperty ? currency(propertyBase) : '');
	add('txtTax14', isShares ? currency(shareBase) : '');
	add('txtTax15', nativeAtc.rate);
	add('txtTax16', currency(nativeTax));
	add('txtLess', currency(amended ? amount('txtLess') : 0));
	for (const key of ['txtTaxDue', 'txtTax19A', 'txtTax19B', 'txtTax19C', 'txtTax19D', 'txtTax20']) add(key, currency(amount(key)));
	add('opt21:_1', amount('txtTax20') < 0 && read('opt21') === '1');
	add('opt21:_2', amount('txtTax20') < 0 && read('opt21') === '2');

	['DS102', 'DS125', 'DS122'].forEach((code, index) => records.push([`AtcCode${index + 1}`, nativeAtc.code === code]));
	add('txtSched1A', currency(zonalLand));
	add('txtSched1B', currency(zonalImprovement));
	add('txtSched1C', currency(zonalTotal));
	add('txtSched2A', currency(declaredLand));
	add('txtSched2B', currency(declaredImprovement));
	add('txtSched2C', currency(declaredTotal));
	add('txtSched3A', currency(crossA));
	add('txtSched4A', currency(crossB));
	add('txtSched5A', currency(fairMarket));
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const key of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([key, '']);
	records.push(['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const separator = '\t\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${separator}`).join('');
	return {
		formCode: '2000OT',
		returnPeriod: `${month}${day}${year}${amended ? 'V1' : ''}`,
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0`
	};
}

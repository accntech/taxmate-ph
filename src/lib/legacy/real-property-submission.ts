import { validIsoDate } from '$lib/forms/business-tax/capital/capital-fields';
import capitalPrintFields from '$lib/forms/business-tax/packaged-data/packaged-capital-fields.json';
import { counterpartyTinDigits, moneyValue } from '$lib/forms/business-tax/types';
import { formatFiveDigitBranchCode } from '$lib/profiles/profile';
import { isPackagedRdoCode } from '$lib/profiles/rdo-codes';

const prefix = 'frm1706:';
const controls = [
	'txtDateMonth txtDateDay txtDateYear j_id217:_1 j_id217:_2 txtSheets txt4 opt4 txt4C opt4C',
	'txtTIN1 txtTIN2 txtTIN3 txtBranchCode txtRDOCode txtTINB1 txtTINB2 txtTINB3 txtBranchCodeB txtRDOCodeB',
	'txtSellerName txtBuyerName txtSellerAddress txtBuyerAddress txtSellerRAddress txtLocation txtRDOCode14A',
	'j_id391:_1 j_id391:_3 j_id391:_5 j_id391:_8 j_id391:_7 j_id391:_2 j_id391:_4 j_id391:_6',
	'txtTCT txtArea txtTaxDC txtOthers j_id392:_1 j_id392:_2 j_id393:_1 j_id393:_2 j_id394:_1 j_id394:_2',
	'rdTreaty:_1 rdTreaty:_2 selTreaty j_id395:_1 j_id395:_4 j_id395:_2 j_id395:_5 j_id395:_3 txtOthers21',
	'txtSelling txtCost txtMortgage txtTotalP txtAmount txtTotalN txtDateMonthI txtDateDayI txtDateYearI',
	'opt29A txtFMVLand opt29C txtFMVZonal opt29B txtFMVImprovements opt29D txtFMVBIR',
	'opt30A txtGross opt30B txtBid opt30C txtFMVLI opt30D txtInstallment opt30E txtOthers30E opt30F txtOtherss30F txtOthers30F',
	'txtTax txtRate txtLess txtTaxDue txtSurcharge txtInterest txtCompromise txtTotalPenalties txtTotal opt37:_1 opt37:_2'
].join(' ').split(' ');

// The packaged print map locates the same native inputs. Dynamic select IDs and
// controls outside the print surface are supplied from the original HTA below.
const mappedFields = new Map(Object.entries(capitalPrintFields['1706']).flatMap(([source, targets]) =>
	targets.filter(target => target.startsWith(prefix)).map(target => [target.slice(prefix.length), source] as const)
));
const valuationKeys = {
	txtFMVLand: 'declaredLandValue',
	txtFMVZonal: 'zonalLandValue',
	txtFMVImprovements: 'declaredImprovementValue',
	txtFMVBIR: 'birImprovementValue'
} as const;
const optionalMoneyControls = new Set([
	'txtSelling', 'txtCost', 'txtMortgage', 'txtTotalP', 'txtAmount'
]);
const alwaysMoneyControls = new Set([
	'txtTax', 'txtRate', 'txtLess', 'txtTaxDue', 'txtSurcharge', 'txtInterest',
	'txtCompromise', 'txtTotalPenalties', 'txtTotal'
]);

function installerAmount(amount: number): string {
	// The 7.9.6.2 formatCurrency helper rounds absolute values, then restores the sign.
	const cents = Math.floor(Math.abs(amount) * 100 + 0.50000000001);
	const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return (amount < 0 ? '-' : '') + whole + '.' + String(cents % 100).padStart(2, '0');
}

/** BIR-Form1706.hta's saveEncryptedProfile record order, before native compression and encryption. */
export function serializeRealPropertySubmission(values: Record<string, string>) {
	const field = (name: string) => values[prefix + name] ?? '';
	const money = (name: string) => moneyValue(field(name));
	const saleDate = field('transactionDate');
	const dateParts = saleDate.split('-');
	const certificate = field('landTitle').trim().replaceAll('-', '');
	if (!validIsoDate(saleDate) || !certificate || !/^[\p{L}\p{N} _.]+$/u.test(certificate)) return undefined;

	const kind = field('transactionKind');
	if (!['cash', 'foreclosure', 'installment', 'exempt', 'other'].includes(kind)) return undefined;
	const collectionDate = field('collectionDate');
	if (kind === 'installment' && (!validIsoDate(collectionDate) || collectionDate < saleDate
		|| !field('taxableInstallment').trim() || !/^[1-9]\d*$/.test(field('installmentCount')))) return undefined;

	const sellerTin = [field('tin1'), field('tin2'), field('tin3')];
	const sellerBranch = formatFiveDigitBranchCode(field('branch'));
	const buyerTin = counterpartyTinDigits(field('buyerTin'));
	const buyerBranch = formatFiveDigitBranchCode(buyerTin.slice(9) || '000');
	if (sellerTin.some(part => !/^\d{3}$/.test(part)) || !/^\d{5}$/.test(sellerBranch)
		|| !buyerTin || buyerTin.slice(0, 9) === sellerTin.join('')) return undefined;
	const rdos = [field('rdo'), field('buyerRdo'), field('propertyRdo')].map(code => code.trim());
	if (!isPackagedRdoCode(rdos[2])) {
		throw new Error('Enter a valid property RDO code in Item 14A before submitting Form 1706.');
	}
	if (rdos.slice(0, 2).some(code => !isPackagedRdoCode(code))) return undefined;
	if (['sellerName', 'buyerName', 'address', 'buyerAddress', 'propertyLocation'].some(name => !field(name).trim())) return undefined;

	const yesNo = ['Y', 'N'];
	const atc = field('atc');
	const individual = atc === 'II420';
	if (!individual && atc !== 'IC420') return undefined;
	const requiredAnswers = individual ? ['amended', 'multipleProperties', 'principalResidence', 'replaceResidence']
		: ['amended', 'multipleProperties'];
	if (requiredAnswers.some(name => !yesNo.includes(field(name)))) return undefined;
	const classification = field('classification');
	if (!controls.some(key => mappedFields.get(key) === prefix + 'classification=' + classification)
		|| (classification === 'other' && !field('classificationOther').trim())) return undefined;
	const relief = field('relief') || 'N';
	if (!yesNo.includes(relief) || (relief === 'Y' && !['1', '2'].includes(field('reliefDetails')))) return undefined;
	const overpayment = field('overpayment');
	if (money('payable') < 0 && !['R', 'T'].includes(overpayment)) return undefined;

	// Item 30E's installer uses twenty free-form schedule cells. TaxMate's five
	// named schedule values cannot be placed in those cells with verified parity.
	if (individual && field('principalResidence') === 'Y' && field('replaceResidence') === 'Y'
		&& field('reinvestProceeds') === 'Y') {
		throw new Error('Form 1706 submission does not support the principal-residence schedule in Item 30E.');
	}

	const isCashOrForeclosure = kind === 'cash' || kind === 'foreclosure';
	const [declaredLand, zonalLand, declaredImprovements, birImprovements] = Object.values(valuationKeys).map(money);
	const valuations = [declaredLand + declaredImprovements, zonalLand + birImprovements,
		zonalLand + declaredImprovements, declaredLand + birImprovements];
	const fmv = isCashOrForeclosure ? Math.max(...valuations) : 0;
	// compareFMVLI changes the native result only when one combination strictly wins.
	if (fmv > 0 && valuations.filter(value => installerAmount(value) === installerAmount(fmv)).length > 1) {
		throw new Error('Form 1706 submission cannot reproduce the installer calculation for tied fair market values.');
	}

	const gross = money('sellingPrice');
	const bid = money('bidPrice');
	let basis: string;
	let taxableBase: number;
	if (kind === 'cash' || kind === 'foreclosure') {
		if (!(kind === 'cash' ? field('sellingPrice') : field('bidPrice')).trim()) return undefined;
		basis = kind === 'foreclosure' ? 'B' : gross >= fmv ? 'A' : 'C';
		taxableBase = Math.max(fmv, kind === 'cash' ? gross : bid);
	} else if (kind === 'installment') {
		basis = 'D';
		taxableBase = money('taxableInstallment');
	} else {
		if (!field('transactionDetails').trim() || (kind === 'other'
			&& (!field('otherBaseDetails').trim() || !field('otherTaxBase').trim()))) return undefined;
		basis = 'F';
		taxableBase = kind === 'exempt' ? 0 : money('otherTaxBase');
	}

	const priorTax = field('amended') === 'Y' ? money('previousTax') : 0;
	const taxDue = moneyValue(installerAmount(taxableBase * .06));
	const balance = taxDue - priorTax;
	const penalties = money('surcharge') + money('interest') + money('compromise');
	const calculatedTotals = { taxBase: taxableBase, taxDue, balance, totalPenalties: penalties, payable: balance + penalties };
	if (Object.entries(calculatedTotals).some(([name, value]) =>
		installerAmount(money(name)) !== installerAmount(value))) {
		throw new Error('The Form 1706 tax computation differs from the installer calculation. No submission package was created.');
	}

	const [saleYear, saleMonth, saleDay] = dateParts;
	const [collectionYear, collectionMonth, collectionDay] = kind === 'installment'
		? collectionDate.split('-') : ['', '', ''];
	const settings: Record<string, string | boolean> = {
		txtDateMonth: saleMonth, txtDateDay: saleDay, txtDateYear: saleYear,
		txtDateMonthI: collectionMonth, txtDateDayI: collectionDay, txtDateYearI: collectionYear,
		txtSheets: field('sheets') || '0', txt4: 'II420', txt4C: 'IC420',
		txtBranchCode: sellerBranch, txtBranchCodeB: buyerBranch,
		txtTINB1: buyerTin.slice(0, 3), txtTINB2: buyerTin.slice(3, 6), txtTINB3: buyerTin.slice(6, 9),
		txtRDOCode: rdos[0], txtRDOCodeB: rdos[1], txtRDOCode14A: rdos[2],
		'j_id391:_7': classification === 'other' ? field('classificationOther') : '',
		'rdTreaty:_1': relief === 'Y', 'rdTreaty:_2': relief === 'N',
		selTreaty: relief === 'Y' ? field('reliefDetails') : '0',
		'opt37:_2': overpayment === 'T', txtFMVLI: installerAmount(fmv),
		txtGross: kind === 'cash' ? installerAmount(gross) : '',
		txtBid: kind === 'foreclosure' ? installerAmount(bid) : '',
		txtInstallment: kind === 'installment' ? installerAmount(taxableBase) : '',
		txtOthers30E: '', txtOthers30F: basis === 'F' ? installerAmount(taxableBase) : ''
	};
	for (const letter of ['A', 'B', 'C', 'D', 'E', 'F']) settings['opt30' + letter] = letter === basis;
	for (const [key, source] of Object.entries(valuationKeys)) {
		settings[key] = isCashOrForeclosure && (fmv || field(source)) ? installerAmount(money(source)) : '';
	}
	settings.opt29A = isCashOrForeclosure && declaredLand > 0;
	settings.opt29B = isCashOrForeclosure && declaredImprovements > 0;
	settings.opt29C = isCashOrForeclosure && zonalLand > 0;
	settings.opt29D = isCashOrForeclosure && birImprovements > 0;

	const records = controls.map((control): [string, string | boolean] => {
		const source = mappedFields.get(control) ?? '';
		const [key, option] = source.split('=');
		const id = prefix + control;
		if (control in settings) return [id, settings[control]];
		if (option) return [id, values[key] === option];
		const value = values[key] ?? '';
		const useCurrencyFormat = alwaysMoneyControls.has(control) || (value !== '' && optionalMoneyControls.has(control));
		return [id, useCurrencyFormat ? installerAmount(moneyValue(value)) : value];
	});
	for (let index = 1; index <= 20; index++) records.push([prefix + 'txtSchedModal' + index, '']);
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const id of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([id, '']);
	records.push(['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const tab = '\t\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		formCode: '1706',
		// Reserve version 1 for every amendment so it cannot replace the original
		// copy. The native sender allocates a later version if one already exists.
		returnPeriod: saleMonth + saleDay + saleYear + '_' + certificate + (field('amended') === 'Y' ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2012.0`
	};
}

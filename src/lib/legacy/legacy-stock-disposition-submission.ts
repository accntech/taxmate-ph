import { graduatedShareTax, validIsoDate } from '$lib/forms/business-tax/capital/capital-fields';
import capitalPrintFields from '$lib/forms/business-tax/packaged-data/packaged-capital-fields.json';
import { counterpartyTinDigits, moneyValue } from '$lib/forms/business-tax/types';
import { rowCount } from '$lib/forms/business-tax/percentage/percentage-fields';
import { formatFiveDigitBranchCode } from '$lib/profiles/profile';
import { isPackagedRdoCode } from '$lib/profiles/rdo-codes';

const prefix = 'frm1707:';
const controls = [
	'txtDateMonth txtDateDay txtDateYear j_id217:_1 j_id217:_2 txtSheets txt4 opt4 txt4C opt4C',
	'txtTIN1 txtTIN2 txtTIN3 txtBranchCode txtRDOCode txtTINB1 txtTINB2 txtTINB3 txtBranchCodeB txtRDOCodeB',
	'txtSellerName txtBuyerName txtSellerAddress txtBuyerAddress txtSellerZipCode txtBuyerZipCode',
	'TaxRelief_Y TaxRelief_N txtSpecify TaxRelief_CS TaxRelief_IS TaxRelief_FS TaxRelief_O txt16Specify',
	'txt17SellingPrice txt17Cost txt17Mortgage txt17NumberInstallment txt17Amount txt17DateMonth txt17DateDay txt17DateYear txt17Total',
	'txtTax txtLess txtNetCap txtTaxDue txtTaxDue2 txt22CompTaxDue txtLess2 txtTaxPayable txtSurcharge txtInterest',
	'txtCompromise txtTotalPenalties txtTotal'
].join(' ').split(' ');
const mappedFields = new Map(Object.entries(capitalPrintFields['1707']).flatMap(([source, targets]) =>
	targets.filter(target => target.startsWith(prefix)).map(target => [target.slice(prefix.length), source.slice(prefix.length)] as const)
));
const installmentMoney = ['txt17SellingPrice', 'txt17Cost', 'txt17Mortgage', 'txt17Amount', 'txt17Total'];
const moneyControls = new Set([
	'txtTax', 'txtLess', 'txtNetCap', 'txtTaxDue', 'txtTaxDue2', 'txtLess2', 'txtTaxPayable', 'txtSurcharge',
	'txtInterest', 'txtCompromise', 'txtTotalPenalties', 'txtTotal'
]);
const textLimits = { sellerName: 50, buyerName: 50, address: 70, buyerAddress: 70 } as const;

function installerAmount(amount: number): string {
	const cents = Math.floor(Math.abs(amount) * 100 + 0.50000000001);
	const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return (amount < 0 ? '-' : '') + whole + '.' + String(cents % 100).padStart(2, '0');
}

/** The July 1999 HTA's ordered, unencrypted saveEncryptedProfile records. */
export function serializeLegacyStockDispositionSubmission(values: Record<string, string>) {
	const field = (name: string) => values[prefix + name] ?? '';
	const money = (name: string) => moneyValue(field(name));
	const date = field('transactionDate');
	if (!validIsoDate(date) || date < '1904-01-01' || date >= '2018-01-01') {
		throw new Error('Use the July 1999 Form 1707 for transaction dates from 1904 through 2017.');
	}

	const sellerTin = [field('tin1'), field('tin2'), field('tin3')];
	const sellerBranch = formatFiveDigitBranchCode(field('branch'));
	const buyerTin = counterpartyTinDigits(field('buyerTin'));
	const buyerBranch = formatFiveDigitBranchCode(buyerTin.slice(9) || '000');
	const buyerFileTin = buyerTin.slice(0, 9) + buyerBranch;
	if (sellerTin.some(part => !/^\d{3}$/.test(part)) || !/^\d{5}$/.test(sellerBranch) || !buyerTin
		|| buyerFileTin === sellerTin.join('') + sellerBranch) return undefined;
	if (!isPackagedRdoCode(field('rdo').trim()) || !isPackagedRdoCode(field('buyerRdo').trim())) {
		throw new Error('Enter the seller’s and buyer’s RDO codes before submitting the July 1999 Form 1707.');
	}
	if (Object.entries(textLimits).some(([key, limit]) => !field(key).trim() || field(key).length > limit)
		|| ['zip', 'buyerZip'].some(name => !/^\d{4}$/.test(field(name)))) {
		throw new Error('Enter both parties’ names, registered addresses, and four-digit ZIP codes within the July 1999 Form 1707 field limits.');
	}
	const kind = field('transactionKind');
	if (!['cash', 'foreclosure', 'installment', 'other'].includes(kind)
		|| !['Y', 'N'].includes(field('amended')) || !['II030', 'IC110'].includes(field('atc'))) return undefined;
	const installment = kind === 'installment';
	const other = kind === 'other';
	const relief = field('relief') || 'N';
	if (!['Y', 'N'].includes(relief) || (relief === 'Y' && !['1', '2'].includes(field('reliefDetails')))) return undefined;
	const description = field('otherTransaction');
	if (other && (!description.trim() || description.length > 60)) return undefined;
	const collectionDate = field('collectionDate');
	if (installment) {
		if ((collectionDate && (!validIsoDate(collectionDate) || collectionDate < date))
			|| !/^[1-9]\d*$/.test(field('installments'))
			|| ['instPrice', 'periodInstallment', 'firstYearCollection', 'installmentTax'].some(name => !field(name).trim())) return undefined;
		// Item 22 is disabled and valueToItem22 copies Item 17G into it.
		if (installerAmount(money('installmentTax')) !== installerAmount(money('firstYearCollection'))) {
			throw new Error('The July 1999 Form 1707 installer copies Item 17G into Item 22. Submission cannot preserve the two different amounts.');
		}
	} else if (!field('transactionTax').trim()) return undefined;

	const sourceShares = rowCount(values, prefix + 'stockRows', 0);
	if (other && sourceShares) {
		throw new Error('The July 1999 Form 1707 installer disables Schedule 1 for Other transactions. Review the transaction type and share holdings.');
	}
	const shareRows = installment ? 0 : sourceShares;
	if (!installment && !other && !shareRows) return undefined;
	const costRows = installment ? 0 : rowCount(values, prefix + 'costRows', 0);
	const schedules: [string, string][] = [];
	let stockTotal = 0;
	for (let index = 0; index < shareRows; index++) {
		const row = index + 1;
		const name = field('stockName' + row);
		const certificate = field('stockCertificate' + row);
		const quantity = field('stockQuantity' + row);
		const basis = money('stockValue' + row);
		if (!certificate.trim() || certificate.length > 40) {
			throw new Error(`Enter a stock certificate number of up to 40 characters on Schedule 1 row ${row}.`);
		}
		if (!name.trim() || name.length > 50 || !/^\d+$/.test(quantity) || moneyValue(quantity) <= 0 || basis <= 0) return undefined;
		const amount = installerAmount(basis);
		if (amount.length > 17) return undefined;
		stockTotal += moneyValue(amount);
		schedules.push(
			['chxSched1' + index, 'false'], ['txtSched1CorpStockName' + index, name],
			['txtSched1StockCertNum' + index, certificate], ['txtSched1NumOfShares' + index, quantity],
			['txtSched1TaxableBase' + index, amount]
		);
	}
	schedules.push([prefix + 'totalAmount1', installerAmount(stockTotal)]);
	let costTotal = 0;
	for (let index = 0; index < costRows; index++) {
		const row = index + 1;
		const name = field('costParticulars' + row);
		const amount = installerAmount(money('costAmount' + row));
		if (!name.trim() || name.length > 130 || moneyValue(amount) <= 0) return undefined;
		costTotal += moneyValue(amount);
		schedules.push(['chxSched2' + index, 'false'], ['txtSched2Particulars' + index, name], ['txtSched2Amt' + index, amount]);
	}
	schedules.push([prefix + 'totalAmount', installerAmount(costTotal)]);

	const net = stockTotal - costTotal;
	const tax = money(installment ? 'installmentTax' : 'transactionTax');
	if (!installment && !other && relief === 'N' && installerAmount(tax) !== installerAmount(graduatedShareTax(Math.max(net, 0)))) {
		throw new Error('Check Item 21. The July 1999 Form 1707 applies 5% to the first ₱100,000 of gain and 10% to the excess.');
	}
	const previous = field('amended') === 'Y' ? money('previousTax') : 0;
	const balance = moneyValue(installerAmount(tax)) - moneyValue(installerAmount(previous));
	const penalty = ['surcharge', 'interest', 'compromise'].reduce((sum, key) => sum + moneyValue(installerAmount(money(key))), 0);
	const expectTotals = { balance, totalPenalties: penalty, payable: balance + penalty };
	const expectSchedules = { taxBase: stockTotal, allowedCosts: costTotal, netGain: net };
	if (Object.entries({ ...expectTotals, ...(!installment ? expectSchedules : {}) })
		.some(([key, amount]) => installerAmount(money(key)) !== installerAmount(amount))) {
		throw new Error('Review the schedule and settlement amounts. Their totals differ from the July 1999 Form 1707 installer calculation.');
	}

	const [year, month, day] = date.split('-');
	const [collectionYear = '', collectionMonth = '', collectionDay = ''] = collectionDate.split('-');
	const overrides: Record<string, string> = {
		txtDateMonth: month, txtDateDay: day, txtDateYear: year, txtSheets: field('sheets') || '0',
		txt4: 'II030', txt4C: 'IC110', txtBranchCode: sellerBranch, txtRDOCode: field('rdo').trim(),
		txtTINB1: buyerTin.slice(0, 3), txtTINB2: buyerTin.slice(3, 6), txtTINB3: buyerTin.slice(6, 9),
		txtBranchCodeB: buyerBranch, txtRDOCodeB: field('buyerRdo').trim(),
		txtSpecify: relief === 'Y' ? field('reliefDetails') : '0', txt16Specify: other ? description : '',
		txt17NumberInstallment: installment ? field('installments') : '',
		txt17DateMonth: installment ? collectionMonth : '', txt17DateDay: installment ? collectionDay : '',
		txt17DateYear: installment ? collectionYear : '', txt22CompTaxDue: '',
		txtTaxDue: installerAmount(installment ? 0 : tax), txtTaxDue2: installerAmount(installment ? tax : 0),
		txtLess2: installerAmount(previous)
	};
	const records = controls.map((control): [string, string] => {
		const source = mappedFields.get(control) ?? '';
		const [name, choice] = source.split('=');
		const answer = name === 'relief' ? relief : field(name);
		const value = overrides[control] ?? (choice ? String(answer === choice) : moneyControls.has(control)
			? installerAmount(money(name)) : installmentMoney.includes(control) ? (installment ? installerAmount(money(name)) : '')
				: field(name));
		return [prefix + control, value];
	});
	records.push(...schedules);
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', ''],
		['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const tab = '\t\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		formCode: '1707',
		// Reserving V1 avoids overwriting the original. Native allocates later versions.
		returnPeriod: month + day + year + '_' + buyerFileTin + (field('amended') === 'Y' ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2012.0`
	};
}

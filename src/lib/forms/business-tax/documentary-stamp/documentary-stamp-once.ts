import type { BusinessTaxDefinition, BusinessTaxSection, Values } from '../types';
import { businessTaxRowCount, moneyString, moneyValue } from '../types';
import { amount, calendarDate, choice, count, disposition, option, section, textField, total, when } from '../percentage/percentage-fields';
import { amendment, dateField, datePeriod, documentaryCategory, documentaryIdentity, paymentDetails, penalties, previousPayment, sumPenalties, transactionDate } from './documentary-stamp-fields';

const p = 'frm2000OT:';
const amended = p + 'AmendedRtn';
const legacyNature = p + 'NatureOfTrans';
const revisedNature = p + 'rbTransNature';
const legacyCode = p + 'txtATC';
const revisedCode = p + 'ATC';
const revisedDate = p + 'txtTransactionDate';
const legacyDate = { month: 'frm2000_OT:txtDateMonth', day: 'frm2000_OT:txtDateDay', year: 'frm2000_OT:txtDateYear' };
const natureOptions = [
	option('capital', 'Real property classified as a capital asset'),
	option('ordinary', 'Real property classified as an ordinary asset'),
	option('shares', 'Shares not traded through the local stock exchange')
];
const atcOptions = [
	{ value: 'DO102', code: 'DO102', label: 'DO102 · Transfer of shares with par value', description: 'Transfer of shares with par value' },
	{ value: 'DO122', code: 'DO122', label: 'DO122 · Transfer of real property', description: 'Transfer of real property' },
	{ value: 'DO125', code: 'DO125', label: 'DO125 · Transfer of shares without par value', description: 'Transfer of shares without par value' }
];
const classification = ['Residential', 'Agricultural', 'Commercial', 'Industrial', 'Residential condominium', 'Commercial condominium', 'Other']
	.map((name, i) => option(String(i + 1), name));
const property = (id: string) => (v: Values) => ['capital', 'ordinary'].includes(v[id]);
const stock = (id: string) => when(id, 'shares');
const legacyPropertyTitle = 'Schedule 1 · Fair market value of real property';
// Retain the original draft keys by meaning. Packaged print aliases map them to the source item numbers.
const legacyValuation = {
	zonalLand: p + 'txtSched1B',
	zonalImprovement: p + 'txtSched2B',
	declaredLand: p + 'txtSched1A',
	declaredImprovement: p + 'txtSched2A'
};
const realPropertyTitle = 'Schedule 1.A · Real property and fair market value';
const unlistedSharesTitle = 'Schedule 1.B · Unlisted shares sold';
const realPropertyBasisTitle = 'Schedule 2 · Taxable base for real property';
const realRows = 'dstOnceRealRows';
const sharesRows = 'dstOnceSharesRows';
const originalDate = (values: Values) => datePeriod(legacyDate, values);
const currentDate = (values: Values) => {
	const [year, month, day] = (values[revisedDate] ?? '').split('-');
	return calendarDate(year ?? '', month ?? '', day ?? '');
};

function taxInfo(atc: string, base: number, revised: boolean) {
	if (atc === 'DO102') return { rate: revised ? '1.50 / 200' : '0.75 / 200', due: Math.ceil(base / 200) * (revised ? 1.5 : 0.75) };
	if (atc === 'DO122') return { rate: '15 / 1,000', due: Math.ceil(base / 1000) * 15 };
	if (atc === 'DO125') return { rate: '50% of original DST', due: base * 0.5 };
	return { rate: '', due: 0 };
}

function hasMatchingAtc(atc: string, nature: string) {
	return ['capital', 'ordinary'].includes(nature) ? atc === 'DO122' : nature === 'shares' && ['DO102', 'DO125'].includes(atc);
}

function transactionAtc(id: string, label: string, nature: string) {
	return choice(id, label, atcOptions, {
		required: true,
		editorOptions: (value, values) => values[nature]
			? atcOptions.filter(item => item.value === value || hasMatchingAtc(item.value, values[nature]))
			: atcOptions
	});
}

function legacyHasPropertyValuation(values: Values) {
	return ['txtSched1A', 'txtSched1B', 'txtSched2A', 'txtSched2B'].some(id => !!values[p + id]?.trim());
}

function legacyTaxPending(values: Values) {
	const atc = values[legacyCode];
	if (!hasMatchingAtc(atc, values[legacyNature])) return true;
	if (atc === 'DO122') return !legacyHasPropertyValuation(values) && !values[p + 'txt12E']?.trim();
	return !values[p + (atc === 'DO125' ? 'txt12L' : 'txt12K')]?.trim();
}

const legacySections: BusinessTaxSection[] = [
	section('Return period', [
		...transactionDate(legacyDate, 'Date of transaction'), amendment(amended), count(p + 'txtSheets', '3 Sheets attached'),
		transactionAtc(legacyCode, '4 ATC', legacyNature)
	]),
	documentaryIdentity(p, { tin: '5', rdo: '6', tel: '7', name: '8', address: '9', zip: '10' }, false),
	section('Details of transaction', [
		choice(legacyNature, '11A Nature of transaction', natureOptions, { required: true, editorWide: true })
	]),
	section('Seller or transferor', [
		textField(p + 'txtSeller', '11B Seller or transferor name', { required: true, editorRowGroup: 'seller-identity' }),
		textField(p + 'txtTINS', '11D Seller or transferor TIN', { required: true, editorRowGroup: 'seller-identity', editorTin: true })
	]),
	section('Buyer or transferee', [
		textField(p + 'txtBuyer', '11C Buyer or transferee name', { required: true, editorRowGroup: 'buyer-identity' }),
		textField(p + 'txtTINB', '11E Buyer or transferee TIN', { required: true, editorRowGroup: 'buyer-identity', editorTin: true })
	]),
	{ ...section('Real property', [
		textField(p + 'txtLRP', '12 Property location', { required: true }),
		textField(p + 'txtRDOLP', '12 RDO of property location', { required: true }),
		choice(p + 'ClassRealProp', '12A Property classification', classification, { required: true }),
		textField(p + 'ClassRealProptxt', '12A Specify other classification', { required: true, visible: when(p + 'ClassRealProp', '7') }),
		{ ...count(p + 'txt12B', '12B Area in square meters'), type: 'decimal' },
		textField(p + 'txt12C', '12C TCT, OCT or CCT number'), textField(p + 'txt12D', '12D Tax declaration number'),
		amount(p + 'txt12E', '12E Selling price'),
		{ ...total(p + 'txt12F', '12F Fair market value of property sold'), editorPending: v => !legacyHasPropertyValuation(v) }
	]), visible: property(legacyNature) },
	{ ...section('Unlisted shares', [
		textField(p + 'txt12G', '12G Name of issuing corporation', { required: true }), textField(p + 'txt12H', '12H Issuing corporation TIN', { editorTin: true }),
		count(p + 'txt12I', '12I Number of shares sold', { required: true }), textField(p + 'txt12J', '12J Stock certificate number'),
		amount(p + 'txt12K', '12K Par value of shares', { required: true, visible: when(legacyCode, 'DO102') }),
		amount(p + 'txt12L', '12L DST paid on original issue', { required: true, visible: when(legacyCode, 'DO125') })
	]), visible: stock(legacyNature) },
	{ ...section('Tax computation', [
		{ ...total(p + 'txtTax13', '13 Taxable base for real property'), visible: property(legacyNature), editorPending: legacyTaxPending },
		{ ...total(p + 'txtTax14', '14 Taxable base for shares of stock'), visible: stock(legacyNature), editorPending: legacyTaxPending },
		textField(p + 'txtTax15', '15 Tax rate', { computed: true, editorPending: legacyTaxPending }),
		{ ...total(p + 'txtTax16', '16 Tax due'), editorPending: legacyTaxPending },
		previousPayment(p + 'txtLess', '17', amended),
		{ ...total(p + 'txtTaxDue', '18 Tax still due or overpayment'), editorPending: legacyTaxPending },
		...penalties(p + 'txtTax19', '19'),
		{ ...total(p + 'txtTax20', '20 Total payable or overpayment'), editorPending: legacyTaxPending },
		disposition(p + 'opt21', p + 'txtTax20', ['1', '2'])
	]), editorAmounts: { columns: ['Amount'] }, printKeepTogetherFrom: p + 'txtTax13' },
	paymentDetails(p, [22, 23, 24, 25], '1', false),
	{ ...section(legacyPropertyTitle, [
		amount(legacyValuation.zonalLand, '1A Land value', { editorRowGroup: 'zonal-valuation', editorGroup: 'BIR zonal valuation' }),
		amount(legacyValuation.zonalImprovement, '1B Improvement value', { editorRowGroup: 'zonal-valuation' }),
		{ ...total(p + 'txtSched1C', '1C Total BIR valuation'), editorRowGroup: 'zonal-valuation' },
		amount(legacyValuation.declaredLand, '2A Land value', { editorRowGroup: 'declared-valuation', editorGroup: 'Latest tax declaration' }),
		amount(legacyValuation.declaredImprovement, '2B Improvement value', { editorRowGroup: 'declared-valuation' }),
		{ ...total(p + 'txtSched2C', '2C Total tax declaration valuation'), editorRowGroup: 'declared-valuation' },
		total(p + 'txtSched3A', '3A BIR land value and declared improvement value'),
		total(p + 'txtSched4A', '4A Declared land value and BIR improvement value'),
		{ ...total(p + 'txtSched5A', '5A Highest fair market value'), editorPending: v => !legacyHasPropertyValuation(v),
			editorHelp: 'This value feeds Item 12F.' }
	], '2'), visible: property(legacyNature), editorDescription: 'Enter land and improvement values from the tax declaration and BIR zonal valuation. Item 5A determines the highest applicable fair market value.' }
];

const isRevisedProperty = property(revisedNature);
const isRevisedStock = stock(revisedNature);
const fmvTotal = p + 'sched1A:txtFMVTotal';
const propertyValue = (name: string, i: number) => p + 'sched1A:txt' + name + i;
const stockValue = (name: string, i: number) => p + 'sched1B:txt' + name + i;
const taxableBase = p + 'Sched2:txtTaxableBase';
const otherAmount = p + 'Sched2:txtOthersAmount';
const otherDescription = p + 'Sched2:txtOthers';

function revisedTaxPending(values: Values) {
	const atc = values[revisedCode];
	if (!hasMatchingAtc(atc, values[revisedNature])) return true;
	if (atc === 'DO122') {
		if (values[otherDescription]?.trim()) return !values[otherAmount]?.trim();
		if (values[p + 'Sched2:txtGrossSellingPrice']?.trim()) return false;
		const count = businessTaxRowCount(values, realRows, 0);
		return !Array.from({ length: count }, (_, i) => i).some(i =>
			values[propertyValue('FMVCol1', i)]?.trim() || values[propertyValue('FMVCol2', i)]?.trim());
	}
	const amountName = atc === 'DO125' ? 'DSTPaid' : 'ParValOfShares';
	const count = businessTaxRowCount(values, sharesRows, 0);
	return !Array.from({ length: count }, (_, i) => i).some(i => values[stockValue(amountName, i)]?.trim());
}

const revisedSections: BusinessTaxSection[] = [
	section('Return period', [
		dateField(revisedDate, '1 Date of transaction', { required: true }),
		amendment(amended), transactionAtc(revisedCode, '3 ATC', revisedNature), count(p + 'txtSheets', '4 Sheets attached')
	]),
	documentaryIdentity(p, { tin: '5', rdo: '6', name: '7', address: '8', zip: '8A', tel: '9', email: '10' }, true, true),
	section('Details of transaction', [
		choice(p + 'optParty', '11 Other party to the transaction', [option('1', 'Seller, transferor or donor'), option('2', 'Buyer, transferee or donee')], { required: true }),
		textField(p + 'txtOtherName', '11A Name of other party', { required: true }), textField(p + 'txtOtherName2', '11A Name continuation'),
		textField(p + 'txtOtherTIN', '11B Other party TIN', { required: true, editorTin: true })
	]),
	section('Nature of transaction', [
		choice(revisedNature, '12 Nature of transaction', natureOptions, { required: true, editorWide: true }),
		textField(p + 'txtRealLocation', '13 Real property location', { required: true, visible: isRevisedProperty,
			editorHelp: 'Enter the transaction’s property location. Add the location of each individual property in Schedule 1.A.' })
	]),
	{ ...section('Tax computation', [
		{ ...total(p + 'txtTax14', '14 Taxable base for shares of stock'), visible: isRevisedStock, editorPending: revisedTaxPending },
		{ ...total(p + 'txtTax15', '15 Taxable base for real property'), visible: isRevisedProperty, editorPending: revisedTaxPending },
		textField(p + 'txtTax16', '16 Tax rate', { computed: true, editorPending: revisedTaxPending }),
		{ ...total(p + 'txtTax17', '17 Tax due'), editorPending: revisedTaxPending },
		previousPayment(p + 'txtTax18', '18', amended),
		{ ...total(p + 'txtTax19', '19 Tax still due or overpayment'), editorPending: revisedTaxPending },
		...penalties(p + 'txtTax20', '20'),
		{ ...total(p + 'txtTax21', '21 Total amount payable'), editorPending: revisedTaxPending }
	]), editorAmounts: { columns: ['Amount'] } },
	paymentDetails(p, [22, 23, 24, 25], '1', true),
	{
		title: realPropertyTitle, page: '2', visible: isRevisedProperty,
		fields: [total(fmvTotal, 'Total fair market value')],
		editorDescription: 'The main form has five property positions. Additional properties continue in the workpaper.',
		editorDrawer: { title: 'Property location', amount: 'Fair market value', itemLabel: 'property',
			summaryFields: ['Property type', 'OCT, TCT or CCT number'], emptyMessage: 'Add a property to calculate fair market value.' },
		repeat: { countKey: realRows, initial: 0, printRows: 5, editorContinuation: true, row: n => {
			const i = n - 1;
			return [
				textField(propertyValue('OCTNo', i), 'OCT, TCT or CCT number'), textField(propertyValue('TaxDecNo', i), 'Tax declaration number'),
				textField(propertyValue('Loc', i), 'Property location', { required: true }),
				choice(propertyValue('Lot', i), 'Property type', [option('L', 'Land'), option('I', 'Improvement')]),
				choice(propertyValue('Classification', i), 'Classification', classification, { editorGroup: 'Property characteristics', editorPair: true }),
				{ ...count(propertyValue('Area', i), 'Area in square meters', { editorGroup: 'Property characteristics' }), type: 'decimal' },
				amount(propertyValue('FMVCol1', i), 'Fair market value per tax declaration', { editorGroup: 'Valuation sources' }),
				amount(propertyValue('FMVCol2', i), 'Fair market value per BIR zonal value', { editorGroup: 'Valuation sources' }),
				{ ...total(propertyValue('FMVSubTot', i), 'Fair market value'),
					editorPending: v => !v[propertyValue('FMVCol1', i)]?.trim() && !v[propertyValue('FMVCol2', i)]?.trim() }
			];
		} }
	},
	{
		title: unlistedSharesTitle, page: '2', visible: isRevisedStock, fields: [],
		editorDescription: 'Use par value or DST paid on original issue, as applicable. Entries after the first three continue in the workpaper.',
		editorDrawer: { title: 'Name of issuing corporation', itemLabel: 'stock transfer',
			summaryFields: ['Number of shares sold', 'Par value', 'DST paid on original issue'], emptyMessage: 'Add a stock transfer to calculate the taxable base.' },
		repeat: { countKey: sharesRows, initial: 0, printRows: 3, editorContinuation: true, row: n => {
			const i = n - 1;
			return [
				textField(stockValue('NameOfCorpStock', i), 'Name of issuing corporation', { required: true }),
				count(stockValue('NoOfSharesSold', i), 'Number of shares sold', { required: true }),
				textField(stockValue('StockCertNo', i), 'Stock certificate number'),
				amount(stockValue('ParValOfShares', i), 'Par value', { required: true, visible: when(revisedCode, 'DO102') }),
				amount(stockValue('DSTPaid', i), 'DST paid on original issue', { required: true, visible: when(revisedCode, 'DO125') })
			];
		} }
	},
	{ ...section(realPropertyBasisTitle, [
		amount(p + 'Sched2:txtGrossSellingPrice', '1A Gross selling price, foreclosure bid price or net gift'),
		total(p + 'Sched2:txtTotalFairMarket', '1B Total fair market value from Schedule 1.A'),
		textField(otherDescription, '1C Describe a different transaction basis, if applicable',
			{ editorLabel: 'Description of the other transaction basis' }),
		amount(otherAmount, '1C Taxable amount for other transaction', { required: true, visible: v => !!v[otherDescription]?.trim() }),
		{ ...total(taxableBase, '2 Taxable base'), editorPending: revisedTaxPending }
	], '2'), visible: isRevisedProperty, editorAmounts: {
		columns: ['Amount'],
		disclosure: { label: 'Enter another taxable basis', fieldIds: [otherDescription, otherAmount] }
	} }
];

function calculateLegacy(input: Values): Values {
	const v = { ...input };
	const isProperty = property(legacyNature)(v);
	const isStock = stock(legacyNature)(v);
	const atc = v[legacyCode];
	const zonalLand = moneyValue(v[legacyValuation.zonalLand]);
	const zonalImprovement = moneyValue(v[legacyValuation.zonalImprovement]);
	const declaredLand = moneyValue(v[legacyValuation.declaredLand]);
	const declaredImprovement = moneyValue(v[legacyValuation.declaredImprovement]);
	const zonalTotal = zonalLand + zonalImprovement;
	const declaredTotal = declaredLand + declaredImprovement;
	const crossA = zonalLand + declaredImprovement;
	const crossB = declaredLand + zonalImprovement;
	const fmv = Math.max(zonalTotal, declaredTotal, crossA, crossB);
	v[p + 'txtSched1C'] = moneyString(zonalTotal);
	v[p + 'txtSched2C'] = moneyString(declaredTotal);
	v[p + 'txtSched3A'] = moneyString(crossA);
	v[p + 'txtSched4A'] = moneyString(crossB);
	v[p + 'txtSched5A'] = v[p + 'txt12F'] = moneyString(fmv);
	const propertyBase = isProperty ? Math.max(fmv, moneyValue(v[p + 'txt12E'])) : 0;
	const stockBase = isStock ? moneyValue(v[p + (atc === 'DO125' ? 'txt12L' : 'txt12K')]) : 0;
	v[p + 'txtTax13'] = moneyString(propertyBase);
	v[p + 'txtTax14'] = moneyString(stockBase);
	const tax = taxInfo(hasMatchingAtc(atc, v[legacyNature]) ? atc : '', propertyBase + stockBase, false);
	v[p + 'txtTax15'] = tax.rate;
	v[p + 'txtTax16'] = moneyString(tax.due);
	const balance = tax.due - (v[amended] === 'Y' ? moneyValue(v[p + 'txtLess']) : 0);
	v[p + 'txtTaxDue'] = moneyString(balance);
	v[p + 'txtTax20'] = moneyString(balance + sumPenalties(v, p + 'txtTax19'));
	if (moneyValue(v[p + 'txtTax20']) >= 0) v[p + 'opt21'] = '';
	return v;
}

function calculateRevised(input: Values): Values {
	const v = { ...input };
	let propertyBase = 0;
	let stockBase = 0;
	let fairMarket = 0;
	const atc = v[revisedCode];
	if (isRevisedProperty(v)) {
		const count = businessTaxRowCount(v, realRows, 0);
		for (let i = 0; i < count; i++) {
			const fmv = Math.max(moneyValue(v[propertyValue('FMVCol1', i)]), moneyValue(v[propertyValue('FMVCol2', i)]));
			v[propertyValue('FMVSubTot', i)] = moneyString(fmv);
			fairMarket += fmv;
		}
		propertyBase = v[otherDescription]?.trim() ? moneyValue(v[otherAmount])
			: Math.max(fairMarket, moneyValue(v[p + 'Sched2:txtGrossSellingPrice']));
	}
	if (isRevisedStock(v)) {
		const count = businessTaxRowCount(v, sharesRows, 0);
		for (let i = 0; i < count; i++) stockBase += moneyValue(v[stockValue(atc === 'DO125' ? 'DSTPaid' : 'ParValOfShares', i)]);
	}
	v[fmvTotal] = v[p + 'Sched2:txtTotalFairMarket'] = moneyString(fairMarket);
	v[taxableBase] = v[p + 'txtTax15'] = moneyString(propertyBase);
	v[p + 'txtTax14'] = moneyString(stockBase);
	const tax = taxInfo(hasMatchingAtc(atc, v[revisedNature]) ? atc : '', propertyBase + stockBase, true);
	v[p + 'txtTax16'] = tax.rate;
	v[p + 'txtTax17'] = moneyString(tax.due);
	const balance = tax.due - (v[amended] === 'Y' ? moneyValue(v[p + 'txtTax18']) : 0);
	v[p + 'txtTax19'] = moneyString(balance);
	v[p + 'txtTax21'] = moneyString(Math.max(balance, 0) + sumPenalties(v, p + 'txtTax20'));
	return v;
}

export const legacyDocumentaryOnce: BusinessTaxDefinition = {
	code: '2000OT', formNumber: '2000-OT', title: 'Documentary Stamp Tax Declaration/Return for One-Time Transactions', revision: 'June 2006 (ENCS)',
	category: documentaryCategory, submission: 'local-only', editorHeader: { title: 'Documentary Stamp Tax Declaration/Return', subtitle: 'One-Time Transactions' },
	sections: legacySections,
	editorReferences: {
		[p + 'txt12F']: { label: 'Schedule 1', sectionTitle: legacyPropertyTitle },
		[p + 'txtTax13']: { label: 'Item 12F', fieldId: p + 'txt12F' }
	},
	editorBackReferences: { [legacyPropertyTitle]: [{ label: 'Return to Item 12F', fieldId: p + 'txt12F' }] },
	period: originalDate, amount: p + 'txtTax20', amended: when(amended, 'Y'), calculate: calculateLegacy,
	validate(v) {
		const errors: Values = {};
		const date = originalDate(v);
		if (!date || date >= '2018-01-01') errors[legacyDate.month] = 'Enter a transaction date before 2018.';
		if (v[legacyCode] && v[legacyNature] && !hasMatchingAtc(v[legacyCode], v[legacyNature])) errors[legacyCode] = 'Choose the ATC for the selected transaction.';
		return errors;
	}
};

export const revisedDocumentaryOnce: BusinessTaxDefinition = {
	code: '2000OTv2018', formNumber: '2000-OT', title: 'Documentary Stamp Tax Declaration/Return for One-Time Transactions', revision: 'January 2018 (ENCS)',
	category: documentaryCategory, submission: 'local-only', editorHeader: { title: 'Documentary Stamp Tax Declaration/Return', subtitle: 'One-Time Transactions' },
	sections: revisedSections,
	editorReferences: {
		[p + 'txtTax14']: { label: 'Schedule 1.B', sectionTitle: unlistedSharesTitle },
		[p + 'txtTax15']: { label: 'Schedule 2', sectionTitle: realPropertyBasisTitle },
		[p + 'Sched2:txtTotalFairMarket']: { label: 'Schedule 1.A', sectionTitle: realPropertyTitle }
	},
	editorBackReferences: {
		[realPropertyTitle]: [{ label: 'Go to Schedule 2', sectionTitle: realPropertyBasisTitle }],
		[unlistedSharesTitle]: [{ label: 'Return to Item 14', fieldId: p + 'txtTax14' }],
		[realPropertyBasisTitle]: [{ label: 'Return to Item 15', fieldId: p + 'txtTax15' }]
	},
	period: currentDate, amount: p + 'txtTax21', amended: when(amended, 'Y'), calculate: calculateRevised,
	validate(v) {
		const errors: Values = {};
		const date = currentDate(v);
		if (!date || date < '2018-01-01') errors[revisedDate] = 'Enter a transaction date in 2018 or later.';
		if (v[revisedCode] && v[revisedNature] && !hasMatchingAtc(v[revisedCode], v[revisedNature])) errors[revisedCode] = 'Choose the ATC for the selected transaction.';
		if (isRevisedStock(v) && !businessTaxRowCount(v, sharesRows, 0)) errors[revisedNature] = 'Add a stock transfer to Schedule 1.B.';
		if (isRevisedProperty(v) && !businessTaxRowCount(v, realRows, 0) && !v[p + 'Sched2:txtGrossSellingPrice'] && !v[otherAmount])
			errors[revisedNature] = 'Enter the property or a taxable amount in Schedule 2.';
		return errors;
	}
};

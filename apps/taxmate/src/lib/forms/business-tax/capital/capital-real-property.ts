import { isPackagedRdoCode } from '#lib/profiles/rdo-codes.ts';
import {
	addPastDateError, answer, buyerFields, dateField, fieldIds, finishTax, overpaymentField, paymentDetails,
	penaltyFields, previousTax, sellerFields, signatorySections, taxRelief, transactionHeader
} from './capital-fields';
import { amount, choice, count, exportVisible, option, section, textField, total, type Values } from '../percentage/percentage-fields';
import { counterpartyTinDigits, moneyString, moneyValue, type BusinessTaxDefinition } from '../types';

// July 1999 ENCS, items 17–36 and Schedule 1. https://lawphil.net/administ/bir/frms/income/1706.pdf
const id = fieldIds('1706');
const selectKind = (kind: string) => (v: Values) => v[id('transactionKind')] === kind;
const installment = selectKind('installment');
const foreclosure = selectKind('foreclosure');
const otherOrExempt = (v: Values) => ['exempt', 'other'].includes(v[id('transactionKind')]);
const individual = (v: Values) => v[id('atc')] === 'II420';
const principalResidence = (v: Values) => individual(v) && v[id('principalResidence')] === 'Y';
const eligibleResidence = (v: Values) => principalResidence(v) && v[id('replaceResidence')] === 'Y';
const reinvest = (v: Values) => eligibleResidence(v) && v[id('reinvestProceeds')] === 'Y';
const ordinaryValuation = (v: Values) => !otherOrExempt(v) || reinvest(v);
const scheduleTitle = 'Schedule 1 · Unutilized proceeds from sale of principal residence';
const amountColumn = { columns: ['Amount'] };
const transactionKinds = [
	option('cash', 'Cash sale'), option('installment', 'Installment sale'), option('exempt', 'Exempt'),
	option('foreclosure', 'Foreclosure sale'), option('other', 'Others')
];
const basisFields: Record<string, string> = {
	cash: id('sellingPrice'),
	foreclosure: id('bidPrice'),
	installment: id('taxableInstallment'),
	other: id('otherTaxBase')
};
const transactionContext = (v: Values) => {
	const kind = transactionKinds.find(choice => choice.value === v[id('transactionKind')]);
	return kind ? `Transaction type: ${kind.label}` : 'Choose a transaction type to see the applicable taxable basis.';
};
function basisPending(v: Values) {
	if (reinvest(v)) return !v[id('sellingPrice')]?.trim() || !v[id('reinvestedProceeds')]?.trim();
	const kind = v[id('transactionKind')];
	if (kind === 'exempt') return false;
	const source = basisFields[kind];
	return !source || !v[source]?.trim();
}

const sections = [
	transactionHeader(id, [option('II420', 'II420 · Individual'), option('IC420', 'IC420 · Corporation')]),
	{ ...section('Part I · Seller', [
		...sellerFields(id, { tin: 5, rdo: 6, name: 9, address: 11 }),
		textField(id('sellerResidence'), '13 Seller’s residence address', { visible: individual, editorWide: true })
	]), editorIdentityHeading: true },
	section('Part I · Buyer', buyerFields(id)),
	section('Part I · Property and transaction details', [
		textField(id('propertyLocation'), '14 Property location', { required: true, editorWide: true }),
		textField(id('propertyRdo'), '14A Property RDO code', { maxLength: 3 }),
		choice(id('classification'), '15 Property classification', [
			option('residential', 'Residential'), option('commercial', 'Commercial'), option('condo-residential', 'Condominium residential'),
			option('agricultural', 'Agricultural'), option('industrial', 'Industrial'), option('condo-commercial', 'Condominium commercial'),
			option('other', 'Others')
		], { required: true }),
		textField(id('classificationOther'), '15 Other property classification', { required: true, visible: (v) => v[id('classification')] === 'other' }),
		textField(id('landTitle'), '16 TCT, OCT, or CCT number'),
		textField(id('saleArea'), '16 Area sold (sq m)', { type: 'decimal' }),
		textField(id('taxDeclaration'), '16 Tax declaration number'),
		textField(id('otherPropertyDetails'), '16 Other property details', { editorWide: true }),
		answer(id('principalResidence'), '17 Is the property the seller’s principal residence?', { visible: individual }),
		answer(id('replaceResidence'), '18 New principal residence to be acquired or constructed within 18 months?', { visible: individual }),
		answer(id('multipleProperties'), '19 Does the selling price cover more than one property?', {
			editorHelp: 'The Form 1706 instructions call for one return per property for cash or foreclosure sales, or one return per installment payment.'
		}),
		...taxRelief(id, 20, false),
		choice(id('transactionKind'), '21 Type of transaction', transactionKinds, { required: true }),
		textField(id('transactionDetails'), '21 Describe the exempt or other transaction', { required: true, visible: otherOrExempt, editorWide: true })
	]),
	{ ...section('Part I · Installment sale basis', [
		amount(id('installmentSalePrice'), '22 Selling price', { required: true }),
		amount(id('installmentCost'), '23 Cost and expenses'),
		amount(id('assumedMortgage'), '24 Mortgage assumed')
	], '2'), visible: installment, editorDescription: transactionContext },
	{ ...section('Part I · Installment collections', [
		amount(id('initialYearPayments'), '25 Total payments collected during the initial year'),
		amount(id('currentPayment'), '26 Amount of periodic payment', { required: true }),
		count(id('installmentCount'), '27 Number of installments', { required: true }),
		dateField(id('collectionDate'), '28 Date of installment', { required: true })
	], '2'), visible: installment },
	{ ...section('Part I · Fair market value at the time of sale', [
		amount(id('declaredLandValue'), '29A Land value per latest tax declaration'),
		amount(id('declaredImprovementValue'), '29B Value of improvements per latest tax declaration'),
		amount(id('zonalLandValue'), '29C Land value per BIR zonal valuation'),
		amount(id('birImprovementValue'), '29D Value of improvements per BIR rules')
	], '2'), editorAmounts: {
		columns: ['Tax declaration', 'BIR valuation'], widePairedAmounts: true, rows: [
			[id('declaredLandValue'), id('zonalLandValue')],
			[id('declaredImprovementValue'), id('birImprovementValue')]
		]
	}, visible: ordinaryValuation, editorDescription: (v: Values) => installment(v) ? undefined : transactionContext(v) },
	{ ...section('Part I · Determination of taxable base', [
		amount(id('sellingPrice'), '30A Gross selling price', { required: true, visible: (v) => (ordinaryValuation(v) && !installment(v) && !foreclosure(v)) || reinvest(v) }),
		amount(id('bidPrice'), '30B Bid price', { required: true, visible: foreclosure }),
		{ ...total(id('fairMarketValue'), '30C Fair market value of land and improvements'), visible: ordinaryValuation },
		amount(id('taxableInstallment'), '30D Taxable installment excluding interest', { required: true, visible: installment }),
		answer(id('reinvestProceeds'), '30E Apply principal residence relief to the proceeds?', { visible: eligibleResidence }),
		{ ...total(id('unutilizedTaxBase'), '30E Taxable base on the unutilized portion'), visible: reinvest },
		textField(id('otherBaseDetails'), '30F Explain the other basis', { visible: selectKind('other'), required: true }),
		amount(id('otherTaxBase'), '30F Other taxable base', { visible: selectKind('other'), required: true })
	], '2'), editorAmounts: amountColumn, editorDescription: (v: Values) => ordinaryValuation(v) ? undefined : transactionContext(v) },
	{ ...section('Part II · Computation of tax', [
		{ ...total(id('taxBase'), '31 Taxable base'), editorPending: basisPending },
		{ ...total(id('taxDue'), '32 Tax due at 6%'), editorPending: basisPending },
		previousTax(id, '33'),
		{ ...total(id('balance'), '34 Tax payable or overpayment'), editorPending: basisPending },
		...penaltyFields(id, 35),
		{ ...total(id('payable'), '36 Total amount payable or overpayment'), editorPending: basisPending },
		overpaymentField(id)
	], '3'), editorAmounts: amountColumn },
	...signatorySections(id, '3', [37, 38]),
	paymentDetails(id, 39, '3', false, 'Tax debit memo or 5% PERA tax credit certificate'),
	{ ...section(scheduleTitle, [
		total(id('residenceGrossProceeds'), 'Gross proceeds from Item 30A'),
		amount(id('reinvestedProceeds'), 'Proceeds used to acquire or construct the new principal residence', { required: true }),
		total(id('unusedProceeds'), 'Unutilized proceeds'),
		textField(id('unusedShare'), 'Unutilized share of gross proceeds (%)', { type: 'decimal', computed: true }),
		total(id('residenceTaxBase'), 'Taxable portion of gross proceeds or fair market value')
	], '4'), editorAmounts: amountColumn, visible: reinvest }
];

export const realPropertyForm: BusinessTaxDefinition = {
	code: '1706',
	title: 'Capital Gains Tax Return for Onerous Transfer of Real Property',
	category: 'Capital Gains Tax',
	revision: 'July 1999 (ENCS)',
	editorHeader: { title: 'Capital Gains Tax Return', subtitle: 'Onerous transfer of real property classified as a capital asset' },
	editorPageTitles: { '1': 'Transaction and parties', '2': 'Property valuation', '3': 'Computation and declaration', '4': 'Residence proceeds' },
	editorReferences: {
		[id('transactionKind')]: [
			{ label: 'Enter the gross selling price', fieldId: id('sellingPrice'), visible: selectKind('cash') },
			{ label: 'Enter the bid price', fieldId: id('bidPrice'), visible: foreclosure },
			{ label: 'Enter installment details', fieldId: id('installmentSalePrice'), visible: installment },
			{ label: 'Enter the other taxable basis', fieldId: id('otherTaxBase'), visible: selectKind('other') }
		],
		[id('unutilizedTaxBase')]: { label: 'Schedule 1', sectionTitle: scheduleTitle },
		[id('residenceGrossProceeds')]: { label: 'Item 30A', fieldId: id('sellingPrice') },
		[id('taxBase')]: [
			{ label: 'Choose the type of transaction', fieldId: id('transactionKind'), visible: v => !v[id('transactionKind')] },
			{ label: 'Item 30A · Gross selling price', fieldId: id('sellingPrice'), visible: v => !reinvest(v) && selectKind('cash')(v) },
			{ label: 'Item 30B · Bid price', fieldId: id('bidPrice'), visible: v => !reinvest(v) && foreclosure(v) },
			{ label: 'Item 30C · Fair market value', fieldId: id('fairMarketValue'), visible: v => !reinvest(v) && (selectKind('cash')(v) || foreclosure(v)) },
			{ label: 'Item 30D · Taxable installment', fieldId: id('taxableInstallment'), visible: v => !reinvest(v) && installment(v) },
			{ label: 'Item 30E · Unutilized portion', fieldId: id('unutilizedTaxBase'), visible: reinvest },
			{ label: 'Item 30F · Other taxable basis', fieldId: id('otherTaxBase'), visible: v => !reinvest(v) && selectKind('other')(v) }
		]
	},
	editorBackReferences: { [scheduleTitle]: [{ label: 'Return to Item 30E', fieldId: id('unutilizedTaxBase') }] },
	sections,
	amount: id('payable'),
	period: (v) => v[id('transactionDate')] ?? '',
	amended: (v) => v[id('amended')] === 'Y',
	calculate(values) {
		const next = { ...values };
		const value = (key: string) => moneyValue(next[id(key)]);
		const put = (key: string, amount: number) => { next[id(key)] = moneyString(amount); };
		const fairMarketValue = Math.max(value('declaredLandValue'), value('zonalLandValue'))
			+ Math.max(value('declaredImprovementValue'), value('birImprovementValue'));
		const sellingPrice = value('sellingPrice');
		const unusedProceeds = Math.max(0, sellingPrice - value('reinvestedProceeds'));
		const unusedShare = sellingPrice > 0 ? unusedProceeds / sellingPrice : 0;
		const residenceBase = unusedShare * Math.max(sellingPrice, fairMarketValue);
		put('fairMarketValue', fairMarketValue);
		put('residenceGrossProceeds', reinvest(next) ? sellingPrice : 0);
		put('unusedProceeds', reinvest(next) ? unusedProceeds : 0);
		put('unusedShare', reinvest(next) ? unusedShare * 100 : 0);
		put('residenceTaxBase', reinvest(next) ? residenceBase : 0);
		put('unutilizedTaxBase', reinvest(next) ? residenceBase : 0);
		const kind = next[id('transactionKind')];
		const ordinaryBases: Record<string, number> = {
			cash: Math.max(sellingPrice, fairMarketValue),
			foreclosure: Math.max(value('bidPrice'), fairMarketValue),
			installment: value('taxableInstallment'),
			other: value('otherTaxBase')
		};
		const base = reinvest(next) ? residenceBase : ordinaryBases[kind] ?? 0;
		put('taxBase', base);
		put('taxDue', value('taxBase') * 0.06);
		finishTax(id, next, value('taxDue'));
		if (value('payable') >= 0) next[id('overpayment')] = '';
		return next;
	},
	validate(values) {
		const errors: Values = {};
		const saleDate = id('transactionDate');
		const collectionDate = id('collectionDate');
		addPastDateError(errors, values, saleDate, '1904-01-01');
		if (installment(values)) {
			addPastDateError(errors, values, collectionDate);
			const sale = values[saleDate]?.trim();
			const collection = values[collectionDate]?.trim();
			if (sale && collection && !errors[saleDate] && !errors[collectionDate] && collection < sale)
				errors[collectionDate] = 'Enter a collection date on or after the transaction date.';
			const count = id('installmentCount');
			if (values[count]?.trim() && moneyValue(values[count]) <= 0) errors[count] = 'Enter at least one installment.';
		}
		const tin = counterpartyTinDigits(values[id('buyerTin')]);
		const sellerTin = ['tin1', 'tin2', 'tin3'].map(part => values[id(part)]?.trim() ?? '').join('');
		if (values[id('buyerTin')]?.trim() && !tin)
			errors[id('buyerTin')] = 'Enter 9 TIN digits and the branch code if applicable.';
		else if (tin && tin.slice(0, 9) === sellerTin)
			errors[id('buyerTin')] = 'The buyer and seller must have different TINs.';
		const rdo = values[id('buyerRdo')]?.trim();
		if (rdo && !isPackagedRdoCode(rdo)) errors[id('buyerRdo')] = 'Enter a supported buyer RDO code.';
		const propertyRdo = values[id('propertyRdo')]?.trim();
		if (propertyRdo && !isPackagedRdoCode(propertyRdo)) errors[id('propertyRdo')] = 'Enter a supported property RDO code.';
		if (reinvest(values) && moneyValue(values[id('reinvestedProceeds')]) > moneyValue(values[id('sellingPrice')]))
			errors[id('reinvestedProceeds')] = 'Enter an amount no greater than the gross proceeds.';
		return errors;
	},
	output: (values) => exportVisible(values, sections)
};

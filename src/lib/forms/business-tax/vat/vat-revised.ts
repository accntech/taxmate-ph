import { normalizeCurrencyInput } from '#lib/components/ui/currency-input/currency.ts';
import { moneyString, moneyValue, type BusinessTaxDefinition, type Values } from '../types';
import {
	amount, amountSection, calculation, category, field, pageSection, rowIndices, schedule, selection, vatIdentity, vatPaymentDetails,
	validDate, vatPeriod, yesNo,
} from './vat-fields';

const p = 'frm2550qv2024:';
const amend = p + 'AmendedRtn';
const relief = p + 'OptTreaty';
const classification = p + 'taxPayerClassification';
const periodFrom = p + 'RtnPeriodFromNo4';
const periodTo = p + 'RtnPeriodToNo4';
const inputSettlement = p + 'addInputVat';
const totalAmount = p + 'totalPayable';
const countKey = (section: string) => `taxmate:vat:2024:${section}:count`;
const itemAmount = (id: string, label: string, computed = false) => amount(p + id, label, computed);

const sizeOptions = ['Micro', 'Small', 'Medium', 'Large'].map(label => ({ label, value: label.toLowerCase() }));
const otherLines = [
	{ item: '19', description: 'Other credits or payments', total: 'otherCreditsNo19', returnItem: '19' },
	{ item: '42', description: 'Other prior or allowable input tax', total: 'otherSpecify42', returnItem: '42B' },
	{ item: '47', description: 'Other current purchases', total: 'otherSpecify47', returnItem: '47A' },
	{ item: '56', description: 'Other deductions from input tax', total: 'otherSpecify56', returnItem: '56B' },
];
const otherLineTitle = (item: string, description: string) => `${item} ${description} details`;

const period = vatPeriod({
	year: p + 'txtYearNo2', month: p + 'selectedMonthNo2', calendar: p + 'optAmend',
	quarter: p + 'OptQuarter', short: p + 'OptShortPrd', from: periodFrom, to: periodTo,
}, {
	year: '2 Tax year ended', month: '2 Fiscal year-end month', calendar: '1 Accounting period', quarter: '3 Quarter',
	short: '6 Short period return?', from: '4 Return period from', to: '4 Return period to',
});

export function withRevisedVatPeriod(values: Values): Values {
	const result = { ...values };
	period.apply(result);
	return result;
}

const sectionDate = (id: string, label: string) => field(id, label, 'date', { required: true });
const text = (id: string, label: string, maxLength?: number) => field(id, label, 'text', { required: true, maxLength });
const rowAmount = (id: string, label: string) => amount(id, label, false, { required: true });
const coveredPeriod = (from: string, to: string) => [
	{ ...sectionDate(from, 'Period covered from'), editorPair: true },
	{ ...sectionDate(to, 'Period covered to'), editorPair: true },
];

const sections = [
	pageSection('Return details', [
		...period.fields,
		selection(amend, '5 Amended return?', yesNo, { required: true, defaultValue: 'N' }),
	]),
	pageSection('Part I — Background information', [
		...vatIdentity(p, {
			tin: '7', rdo: '8', branch: 'branchCode', name: ['taxpayerName', '9 Taxpayer name'],
			address: ['taxpayerAddress', '10 Registered address'], zip: ['taxpayerZip', '10A ZIP code'],
			contact: ['taxpayerContactNumber', '11 Contact number'], email: ['taxpayerEmailAddress', '12 Email address'],
		}),
		selection(classification, '13 Taxpayer size classification', sizeOptions, { required: true, profileKey: 'taxpayerSize' }),
		selection(relief, '14 Availing of special-law or treaty relief?', yesNo, { required: true, defaultValue: 'N' }),
		field(p + 'specifyInternationalTreaty', '14A Specify tax relief', 'text',
			{ required: true, visible: values => values[relief] === 'Y' }),
	]),
	amountSection('Part II — Total tax payable', [
		itemAmount('excessInputTax', '15 Net VAT payable or excess input tax', true),
		itemAmount('creditableVat', '16 Creditable VAT withheld', true),
		itemAmount('advVatPayment', '17 Advance VAT payments', true),
		amount(p + 'vatPaidReturn', '18 VAT paid in the previously filed return', false, { visible: values => values[amend] === 'Y' }),
		itemAmount('otherCreditsNo19', '19 Other credits or payments', true),
		itemAmount('totalTaxCredits', '20 Total tax credits or payments', true),
		itemAmount('excessCredits', '21 Tax still payable or excess credits', true),
		itemAmount('surcharge', '22 Surcharge'),
		itemAmount('interest', '23 Interest'),
		itemAmount('compromise', '24 Compromise'),
		itemAmount('penalties', '25 Total penalties', true),
		itemAmount('totalPayable', '26 Total amount payable or excess credits', true),
	]),
	{ ...pageSection('Signature and tax agent details', [
		field('taxmate:vat:signatory:name', 'Printed name of signatory or authorized representative'),
		field('taxmate:vat:signatory:title', 'Title or designation'),
		field('taxmate:vat:signatory:tin', 'Signatory TIN'),
		field('taxmate:vat:agent:number', 'Tax agent accreditation or attorney’s roll number'),
		field('taxmate:vat:agent:date-issued', 'Date of issue', 'date'),
		field('taxmate:vat:agent:expiry-date', 'Expiry date', 'date'),
	]), editorHidden: true },
	vatPaymentDetails(27),
	amountSection('Part IV — Sales and output tax', [
		itemAmount('vatableSales', '31A VATable sales'),
		itemAmount('outputVatSales', '31B Output VAT on VATable sales', true),
		itemAmount('zeroRatedSales', '32A Zero-rated sales'),
		itemAmount('exemptSales', '33A Exempt sales'),
		itemAmount('totalSales', '34A Total sales', true),
		itemAmount('outputTaxDue', '34B Total output tax due', true),
		itemAmount('lessOutputVat', '35B Less output VAT on uncollected receivables'),
		itemAmount('addOutputVat', '36B Add output VAT on recovered receivables previously deducted'),
		itemAmount('totalAdjOutput', '37B Total adjusted output tax due', true),
	], '2', {
		columns: ['Sales', 'Output VAT'],
		rows: [
			['vatableSales', 'outputVatSales'], ['zeroRatedSales', null], ['exemptSales', null],
			['totalSales', 'outputTaxDue'], [null, 'lessOutputVat'], [null, 'addOutputVat'], [null, 'totalAdjOutput'],
		].map(row => row.map(id => id && p + id)),
	}),
	amountSection('Part IV — Allowable input tax', [
		itemAmount('inputTaxCarried', '38B Input tax carried over from the previous quarter'),
		itemAmount('inputTaxDeferred', '39B Input tax deferred on capital goods from the previous quarter', true),
		itemAmount('transitionalInputTax', '40B Transitional input tax'),
		itemAmount('presumptiveInputTax', '41B Presumptive input tax'),
		itemAmount('otherSpecify42', '42B Other prior or allowable input tax', true),
		itemAmount('total43', '43B Subtotal of prior and other input tax', true),
	], '2'),
	amountSection('Part IV — Current purchases', [
		itemAmount('domesticPurchase', '44A Domestic purchases'),
		itemAmount('domesticInputTax', '44B Input VAT on domestic purchases', true),
		itemAmount('servicesPurchase', '45A Services rendered by non-residents'),
		itemAmount('serviceInputTax', '45B Input VAT on services rendered by non-residents', true),
		itemAmount('importPurchase', '46A Importations'),
		itemAmount('importInputTax', '46B Input VAT on importations', true),
		itemAmount('otherSpecify47', '47A Other current purchases', true),
		amount('otherSpecify47B', '47B Input VAT on other purchases', true),
		itemAmount('domesticPurchaseNoTax', '48A Domestic purchases with no input tax'),
		itemAmount('vatExemptImports', '49A VAT-exempt importations'),
		itemAmount('totalCurPurchase', '50A Total current purchases', true),
		itemAmount('totalCurInputTax', '50B Total input VAT on current purchases', true),
		itemAmount('totalAvailInputTax', '51B Total available input tax', true),
	], '2', {
		columns: ['Purchases', 'Input VAT'],
		rows: [
			['domesticPurchase', 'domesticInputTax'], ['servicesPurchase', 'serviceInputTax'], ['importPurchase', 'importInputTax'],
			['otherSpecify47', 'otherSpecify47B'], ['domesticPurchaseNoTax', null], ['vatExemptImports', null],
			['totalCurPurchase', 'totalCurInputTax'], [null, 'totalAvailInputTax'],
		].map(row => row.map(id => id && (id === 'otherSpecify47B' ? id : p + id))),
	}),
	amountSection('Part IV — Deductions and net VAT', [
		itemAmount('importCapitalInputTax', '52B Capital goods input tax deferred to the next period', true),
		itemAmount('inputTaxAttr', '53B Input tax attributable to VAT-exempt sales', true),
		itemAmount('vatRefund', '54B VAT refund or tax credit certificate claimed'),
		itemAmount('inputVatUnpaid', '55B Input VAT on unpaid payables'),
		itemAmount('otherSpecify56', '56B Other deductions from input tax', true),
		itemAmount('totalDeductions', '57B Total deductions from input tax', true),
		itemAmount('addInputVat', '58B Input VAT on settled payables that was previously deducted'),
		itemAmount('adjDeductions', '59B Adjusted deductions from input tax', true),
		itemAmount('totalAllowInputTax', '60B Total allowable input tax', true),
		itemAmount('netVatPayable', '61B Net VAT payable or excess input tax', true),
	], '2'),
	schedule('Schedule 1 — Amortized input tax from capital goods', '3', countKey('1'), (row) => {
		const id = (base: string) => base + '1' + (row - 1);
		return [
			sectionDate(id('txtDatePurchase'), 'Purchase or importation date'),
			selection(id('txtSourceCode'), 'Source', [{ value: 'D', label: 'Domestic purchase' }, { value: 'I', label: 'Importation' }], { required: true }),
			text(id('txtDescription'), 'Description', 50),
			rowAmount(id('txtAmountPurchase'), 'Purchase amount excluding VAT'),
			rowAmount(id('txtInputTax'), 'Balance of input tax from the previous period'),
			field(id('txtEstimatedLife'), 'Estimated useful life (months)', 'number', { required: true }),
			field(id('txtRecognizedLife'), 'Recognized life (months)', 'number', { required: true }),
			amount(id('txtAllowedInputTax'), 'Allowable input tax this quarter', true),
			amount(id('txtBalanceInputTax'), 'Input tax carried to next quarter', true),
		];
	}, [
		amount('sched1TotalBalPrev', 'Total balance from the previous period', true),
		amount('sched1TotalBalNext', 'Total deferred to the next period', true),
	], { printRows: 2, editorContinuation: true, editorDrawer: { title: 'Description', amount: 'Allowable input tax this quarter' } }),
	pageSection('Schedule 2 — Input tax attributable to exempt sales', [
		itemAmount('sched2InputTaxDirect', 'Directly attributable input tax'),
		itemAmount('sched2VatExemptSale', 'Exempt sales', true),
		itemAmount('sched2AmountInputTax', 'Input tax not directly attributable'),
		itemAmount('sched2TotalSales', 'Total sales', true),
		itemAmount('sched2TotalRatable', 'Ratable input tax', true),
		itemAmount('sched2TotalAttr', 'Total attributable input tax', true),
	], '3'),
	schedule('Schedule 3 — Creditable VAT withheld', '3', countKey('3'), (row) => {
		const id = (base: string) => base + (row - 1);
		return [
			...coveredPeriod(id('txtDateCovered3'), id('txtDateCovered3To')),
			text(id('txtNameWithHoldingAgent3'), 'Withholding agent', 100),
			rowAmount(id('txtIncomePayment3'), 'Income payment'),
			rowAmount(id('txtTotalTaxWithHeld3'), 'Tax withheld'),
		];
	}, [
		amount('sched3TotalIncome', 'Total income payment', true),
		amount('sched3TotalTax', 'Total tax withheld', true),
	], { printRows: 2, editorContinuation: true, editorDrawer: { title: 'Withholding agent', amount: 'Tax withheld' } }),
	schedule('Schedule 4 — Advance VAT payments', '3', countKey('4'), (row) => {
		const id = (base: string) => base + (row - 1);
		return [
			...coveredPeriod(id('txtDate4'), id('txtDate4To')),
			text(id('txtNameOfMiller4'), 'Name of miller', 100),
			text(id('txtNameOfTaxpayer4'), 'Name of taxpayer', 100),
			{ ...text(id('txtOfficialReceiptNumber4'), 'Official receipt number', 15), editorPair: true },
			rowAmount(id('txtAmountPaid4'), 'Amount paid'),
		];
	}, [amount('sched4AmountPaid', 'Total advance VAT payments', true)], {
		printRows: 2, editorContinuation: true, editorDrawer: { title: 'Name of miller', amount: 'Amount paid' }
	}),
	...otherLines.map(({ item, description, total }) => ({
		...schedule(otherLineTitle(item, description), item === '19' ? '1' : '2', countKey(item), (row) => [
			text(p + `totalTaxPayableNo${item}Description` + (row - 1), 'Details', 50),
			rowAmount(p + `totalTaxPayableNo${item}Amount` + (row - 1), 'Amount'),
		], [], { editorContinuation: true }),
		editorInlineDetails: item === '19' ? { ownerId: p + total, itemLabel: 'Credit or payment' } : undefined
	})),
];

function calculate(values: Values): Values {
	const { result, read, write, sum } = calculation(values);
	const get = (id: string) => read(p + id);
	const put = (id: string, number: number) => write(p + id, number);
	const total = (...names: string[]) => sum(names.map(name => p + name));
	const indices = (n: string) => rowIndices(result, countKey(n));
	const rowSum = (n: string, id: string) => sum(indices(n).map(index => id + index));
	period.apply(result);

	for (const { item, total: amountKey } of otherLines) {
		const amounts = rowSum(item, p + `totalTaxPayableNo${item}Amount`);
		const entries = indices(item);
		result[p + `addSpecifyNo${item}`] = entries.length > 1 ? 'VARIOUS'
			: entries.length ? result[p + `totalTaxPayableNo${item}Description0`] ?? '' : '';
		put(amountKey, write('resultOtherCreditsNo' + item, amounts));
	}

	put('outputVatSales', get('vatableSales') * 0.12);
	const sales = put('totalSales', total('vatableSales', 'zeroRatedSales', 'exemptSales'));
	put('outputTaxDue', get('outputVatSales'));
	put('totalAdjOutput', get('outputTaxDue') - get('lessOutputVat') + get('addOutputVat'));

	let deferredNext = 0;
	let previousBalance = 0;
	for (const index of indices('1')) {
		const id = (name: string) => name + '1' + index;
		const date = result[id('txtDatePurchase')];
		const usable = date && date <= '2021-12-31';
		const balance = usable ? read(id('txtInputTax')) : 0;
		const recognized = read(id('txtRecognizedLife'));
		const months = monthsCovered(result[periodFrom], result[periodTo]);
		const allowed = write(id('txtAllowedInputTax'), recognized > 0 ? balance * Math.min(months, recognized) / recognized : 0);
		deferredNext += write(id('txtBalanceInputTax'), balance - allowed);
		previousBalance += balance;
	}
	put('inputTaxDeferred', write('sched1TotalBalPrev', write('txtTotalAmountOfBalanceofInputTaxFromPrevious', previousBalance)));
	put('importCapitalInputTax', write('sched1TotalBalNext', write('txtTotalAmountOfBalanceofInputTaxToBeCarried', deferredNext)));
	put('total43', total('inputTaxCarried', 'inputTaxDeferred', 'transitionalInputTax', 'presumptiveInputTax', 'otherSpecify42'));

	put('domesticInputTax', get('domesticPurchase') * 0.12);
	put('serviceInputTax', get('servicesPurchase') * 0.12);
	put('importInputTax', get('importPurchase') * 0.12);
	write('otherSpecify47B', get('otherSpecify47') * 0.12);
	put('totalCurPurchase', total('domesticPurchase', 'servicesPurchase', 'importPurchase', 'otherSpecify47',
		'domesticPurchaseNoTax', 'vatExemptImports'));
	put('totalCurInputTax', total('domesticInputTax', 'serviceInputTax', 'importInputTax') + read('otherSpecify47B'));
	put('totalAvailInputTax', total('total43', 'totalCurInputTax'));

	const exempt = put('sched2VatExemptSale', get('exemptSales'));
	put('sched2TotalSales', sales);
	const rateable = put('sched2TotalRatable', sales ? exempt / sales * get('sched2AmountInputTax') : 0);
	const attributable = put('sched2TotalAttr', get('sched2InputTaxDirect') + rateable);
	put('inputTaxAttr', attributable);
	const deductions = put('totalDeductions', total('importCapitalInputTax', 'inputTaxAttr', 'vatRefund', 'inputVatUnpaid', 'otherSpecify56'));
	// Item 59 sums signed deductions. Settling an unpaid purchase restores its input VAT credit (RMC 65-2024 Q20).
	put('adjDeductions', deductions - Math.abs(read(inputSettlement)));
	put('totalAllowInputTax', get('totalAvailInputTax') - get('adjDeductions'));
	put('netVatPayable', get('totalAdjOutput') - get('totalAllowInputTax'));
	put('excessInputTax', get('netVatPayable'));

	write('sched3TotalIncome', write('txtTotalAmountofIncomePayment', rowSum('3', 'txtIncomePayment3')));
	put('creditableVat', write('sched3TotalTax', write('txtTotalAmoungOfTaxWithHeld', rowSum('3', 'txtTotalTaxWithHeld3'))));
	put('advVatPayment', write('sched4AmountPaid', write('txtAmountPaidSched4', rowSum('4', 'txtAmountPaid4'))));
	put('totalTaxCredits', total('creditableVat', 'advVatPayment', 'otherCreditsNo19') +
		(result[amend] === 'Y' ? get('vatPaidReturn') : 0));
	put('excessCredits', get('excessInputTax') - get('totalTaxCredits'));
	put('penalties', total('surcharge', 'interest', 'compromise'));
	put('totalPayable', total('excessCredits', 'penalties'));

	result[p + 'txtPg2TIN1'] = result[p + 'txtTIN1'] ?? '';
	result[p + 'txtPg2TIN2'] = result[p + 'txtTIN2'] ?? '';
	result[p + 'txtPg2TIN3'] = result[p + 'txtTIN3'] ?? '';
	result[p + 'txtPg2BranchCode'] = result[p + 'branchCode'] ?? '';
	result[p + 'Pg2TaxPayer'] = result[p + 'taxpayerName'] ?? '';
	return result;
}

function monthsCovered(from?: string, to?: string): number {
	if (!from || !to) return 3;
	const serial = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
	return Math.min(3, Math.max(0, serial(to) - serial(from) + 1));
}

function validate(values: Values): Values {
	const errors = period.validate(values);
	const checkNonzeroAmount = (id: string) => {
		const amount = normalizeCurrencyInput(values[id] ?? '');
		if (amount && moneyString(Number(amount)) === '0.00') {
			errors[id] = 'Enter an amount greater than zero.';
		}
	};
	for (const { item } of otherLines) {
		for (const i of rowIndices(values, countKey(item))) {
			checkNonzeroAmount(p + `totalTaxPayableNo${item}Amount${i}`);
		}
	}
	for (const i of rowIndices(values, countKey('1'))) {
		const id = 'txtDatePurchase1' + i;
		const date = values[id];
		if (date && !validDate(date)) errors[id] = 'Enter a valid purchase date.';
		else if (date > '2021-12-31') errors[id] = 'Enter a purchase date on or before December 31, 2021.';
		checkNonzeroAmount('txtAmountPurchase1' + i);
		checkNonzeroAmount('txtInputTax1' + i);
		const lifeId = 'txtRecognizedLife1' + i;
		const life = moneyValue(values[lifeId]);
		const estimatedId = 'txtEstimatedLife1' + i;
		const estimated = moneyValue(values[estimatedId]);
		if (!Number.isInteger(estimated) || estimated < 1 || estimated > 60) {
			errors[estimatedId] = 'Enter an estimated useful life from 1 to 60 months.';
		}
		if (!(life > 0 && life <= 60 && life <= estimated)) errors[lifeId] = 'Enter a recognized life between 1 and the lesser of 60 months or the estimated life.';
	}
	const from = values[periodFrom];
	const to = values[periodTo];
	for (const i of rowIndices(values, countKey('3'))) {
		const income = values['txtIncomePayment3' + i];
		const creditId = 'txtTotalTaxWithHeld3' + i;
		if (income?.trim() && moneyValue(income) === 0 && moneyValue(values[creditId]) > 0)
			errors[creditId] = 'Enter the income payment that supports this withholding credit.';
	}
	for (const [section, startBase, endBase] of [['3', 'txtDateCovered3', 'txtDateCovered3To'], ['4', 'txtDate4', 'txtDate4To']]) {
		for (const i of rowIndices(values, countKey(section))) {
			const start = values[startBase + i];
			const end = values[endBase + i];
			if (start && !validDate(start)) errors[startBase + i] = 'Enter a valid start date.';
			else if (start && from && start < from) errors[startBase + i] = 'The date falls before the return period.';
			if (end && !validDate(end)) errors[endBase + i] = 'Enter a valid end date.';
			else if (end && ((to && end > to) || (validDate(start) && end < start))) errors[endBase + i] = 'Choose an end date within the covered period.';
		}
	}
	return errors;
}

/** BIR Form 2550Q April 2024 (ENCS), RMC 68-2024 Annex A and RMC 65-2024 Q20. */
export const revisedVat: BusinessTaxDefinition = {
	code: '2550Qv2024', title: 'Quarterly Value-Added Tax Return', category, revision: 'April 2024 (ENCS)',
	sections, amount: totalAmount, period: period.label, calculate, validate,
	editorHeader: { subtitle: 'Sales, input tax, credits and payments' },
	editorPageTitles: { '1': 'Return details and tax payable', '2': 'Sales, purchases, and net VAT', '3': 'VAT schedules' },
	editorReferences: {
		[p + 'excessInputTax']: { label: 'From Item 61B', fieldId: p + 'netVatPayable' },
		[p + 'netVatPayable']: { label: 'To Item 15', fieldId: p + 'excessInputTax' },
		[p + 'creditableVat']: { label: 'From Schedule 3', fieldId: 'sched3TotalTax' },
		sched3TotalTax: { label: 'To Item 16', fieldId: p + 'creditableVat' },
		[p + 'advVatPayment']: { label: 'From Schedule 4', fieldId: 'sched4AmountPaid' },
		sched4AmountPaid: { label: 'To Item 17', fieldId: p + 'advVatPayment' },
		[p + 'inputTaxDeferred']: { label: 'From Schedule 1', fieldId: 'sched1TotalBalPrev' },
		sched1TotalBalPrev: { label: 'To Item 39B', fieldId: p + 'inputTaxDeferred' },
		[p + 'importCapitalInputTax']: { label: 'From Schedule 1', fieldId: 'sched1TotalBalNext' },
		sched1TotalBalNext: { label: 'To Item 52B', fieldId: p + 'importCapitalInputTax' },
		[p + 'inputTaxAttr']: { label: 'From Schedule 2', fieldId: p + 'sched2TotalAttr' },
		[p + 'sched2TotalAttr']: { label: 'To Item 53B', fieldId: p + 'inputTaxAttr' },
		...Object.fromEntries(otherLines.filter(({ item }) => item !== '19').map(({ item, description, total }) => [
			p + total, { label: `From Item ${item} details`, sectionTitle: otherLineTitle(item, description) },
		])),
	},
	editorBackReferences: Object.fromEntries(otherLines.filter(({ item }) => item !== '19').map(({ item, description, total, returnItem }) => [
		otherLineTitle(item, description), [{ label: `To Item ${returnItem}`, fieldId: p + total }],
	])),
	amended: values => values[amend] === 'Y',
	output: values => ({
		...values,
		txtEmail: values[p + 'taxpayerEmailAddress'] ?? '',
		[inputSettlement]: moneyString(-Math.abs(moneyValue(values[inputSettlement]))),
		[classification]: String(sizeOptions.findIndex(option => option.value === values[classification]) + 1 || ''),
		...(values[amend] !== 'Y' ? { [p + 'vatPaidReturn']: '0.00' } : {}),
		...(values[relief] !== 'Y' ? { [p + 'specifyInternationalTreaty']: '' } : {}),
	}),
};

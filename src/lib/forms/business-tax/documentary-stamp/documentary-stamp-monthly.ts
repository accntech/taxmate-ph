import type { BusinessTaxDefinition, BusinessTaxSection, Values } from '../types';
import { businessTaxRowCount, counterpartyTinDigits, moneyString, moneyValue } from '../types';
import { amount, choice, count, months, option, section, sum, textField, total, when } from '../percentage/percentage-fields';
import { amendment, dateField, datePeriod, documentaryCategory, documentaryIdentity, paymentDetails, penalties, previousPayment, sumPenalties, transactionDate } from './documentary-stamp-fields';
import { documentaryStamp, needsCharterMonths, needsStampOverride, stampCodeOptions } from './documentary-stamp-rates';
import { todayInManila, validDate } from '../vat/vat-fields';

const p = 'frm2000:';
const amended = p + 'AmendedRtn';
const legacyDate = { month: p + 'txtMonth1', day: p + 'txtDate', year: p + 'txtForYr' };
const mode = p + 'optMode';
const legacyMode = p + 'optSection';
const year = p + 'txtYear';
const month = p + 'txtMonth';
const revisedPeriod = (values: Values) => /^\d{4}$/.test(values[year] ?? '') && /^(0[1-9]|1[0-2])$/.test(values[month] ?? '')
	? values[year] + '-' + values[month] : '';
const stampRows = 'dstStampRows';
const meterRows = 'dstLegacyMeterRows';
const isConstructive = when(mode, 'Mode2');
const isElectronic = when(mode, 'Mode1');
const isLoose = (v: Values) => v[mode] === 'Mode2' || v[mode] === 'Mode3';

type Transaction = {
	atc: string; base: string; rate: string; due: string; days: string; charter: string; plan: string; override: string;
};
const transaction = (atc: string, base: string, rate: string, due: string): Transaction => ({
	atc, base, rate, due, days: `${rate}:days`, charter: `${rate}:months`, plan: `${rate}:plan`, override: `${due}:override`
});
const legacySingle = transaction(p + 'txtATC', p + 'txt12B', p + 'txt12C', p + 'txt12D');
const legacyMeterLine = (i: number) => transaction('drpSched1ATC' + i, 'txtTaxBase' + i, 'txtTaxRate' + i, 'txtTaxDue' + i);
const revisedLine = (i: number) => transaction('drpATCCode' + i, p + 'sched1:txtTaxBase' + i, p + 'sched1:txtTaxRate' + i, p + 'sched1:txtTaxDue' + i);
const stamped = (values: Values, row: Transaction) => !!values[row.atc];

function transactionFields(row: Transaction, revised: boolean, regularReturn: boolean) {
	const item = regularReturn ? '4 ' : '';
	return [
		choice(row.atc, item + 'ATC', stampCodeOptions, { required: true, editorWide: true, editorPlaceholder: 'Choose an ATC' }),
		amount(row.base, regularReturn ? '12B Tax base' : 'Tax base', { required: true, visible: v => stamped(v, row) }),
		count(row.days, 'Term in days (for a debt instrument under one year)', { visible: when(row.atc, 'DS106'), maxLength: 3 }),
		count(row.charter, 'Charter term in months', { required: true, visible: v => needsCharterMonths(v[row.atc] ?? '') }),
		choice(row.plan, 'Plan type', [option('annuity', 'Annuity'), option('preneed', 'Pre-need plan')], { required: true, visible: when(row.atc, 'DS112') }),
		textField(row.rate, regularReturn ? '12C Tax rate' : 'Tax rate', { computed: true, visible: v => stamped(v, row) }),
		{ ...total(row.due, regularReturn ? '12D Tax due' : 'Tax due'), editorPending: (v: Values) =>
			!v[row.atc] || !v[needsStampOverride(v[row.atc], revised, revisedPeriod(v)) ? row.override : row.base]?.trim() },
		amount(row.override, 'Verified tax due for this ATC', { required: true, visible: v => needsStampOverride(v[row.atc] ?? '', revised, revisedPeriod(v)) })
	];
}

function calculateTransaction(values: Values, row: Transaction, revised: boolean, period: string) {
	const atc = values[row.atc] ?? '';
	const base = moneyValue(values[row.base]);
	const term = moneyValue(values[needsCharterMonths(atc) ? row.charter : row.days]);
	const result = needsStampOverride(atc, revised, period)
		? { rate: 'Verified amount', due: moneyValue(values[row.override]) }
		: documentaryStamp(atc, base, revised, period, term, values[row.plan]);
	values[row.rate] = result.rate;
	values[row.due] = moneyString(result.due);
	return moneyValue(values[row.due]);
}

function validateTransaction(values: Values, row: Transaction, errors: Values) {
	const base = moneyValue(values[row.base]);
	const atc = values[row.atc];
	if (!atc?.trim()) {
		errors[row.atc] = 'Choose an ATC to start.';
		return;
	}
	if (atc === 'DS106' && (moneyValue(values[row.days]) > 365 || values[row.days] === '0')) errors[row.days] = 'Enter a term between 1 and 365 days.';
	if (needsCharterMonths(atc) && moneyValue(values[row.charter]) < 1) errors[row.charter] = 'Enter at least 1 month.';
	if ((atc === 'DS130' && base > 1000) || (atc === 'DS131' && (base <= 1000 || base > 10000)) || (atc === 'DS132' && base <= 10000))
		errors[row.base] = 'Enter tonnage within the selected ATC range.';
}

const legacyMeterTitle = 'Schedule 1 · Documentary stamps consumed';
const inclusiveMonthPattern = /^(0[1-9]|1[0-2])\/\d{4}$/;

const legacyMeterSchedule: BusinessTaxSection = {
	title: legacyMeterTitle, page: '2', fields: [total(p + 'txtSumTaxDue', 'Total tax due')],
	visible: when(legacyMode, 'B'),
	editorDescription: 'Record stamps consumed in the metering period by ATC. Additional entries continue in the workpaper.',
	editorDrawer: { title: 'ATC', amount: 'Tax due', itemLabel: 'metered transaction', summaryFields: ['Inclusive month from (MM/YYYY)', 'Inclusive month to (MM/YYYY)'], emptyMessage: 'Add a metered transaction to calculate stamps consumed.' },
	repeat: { countKey: meterRows, initial: 0, printRows: 5, editorContinuation: true, row: n => [
		textField('dstMeterFrom' + n, 'Inclusive month from (MM/YYYY)', { required: true, editorMonthYearValue: true, editorGroup: 'Inclusive metering period' }),
		textField('dstMeterTo' + n, 'Inclusive month to (MM/YYYY)', { required: true, editorMonthYearValue: true, editorGroup: 'Inclusive metering period' }),
		...transactionFields(legacyMeterLine(n), false, false)
	] }
};
const [legacySingleAtc, ...legacySingleFields] = transactionFields(legacySingle, false, true);
const legacySections = [
	section('Return period', [
		...transactionDate(legacyDate, 'Date of transaction or purchase'), amendment(amended), count(p + 'txtSheets', '3 Sheets attached'),
		{ ...legacySingleAtc, visible: when(legacyMode, 'A') }
	]),
	documentaryIdentity(p, { tin: '5', rdo: '6', line: '7', name: '8', tel: '9', address: '10', zip: '11' }, false),
	section('Mode of affixture', [choice(legacyMode, 'Mode of affixture', [option('A', 'A · Constructive affixture'), option('B', 'B · Metering machine'), option('C', 'C · Loose documentary stamps')], { required: true, defaultValue: 'A' })]),
	{ ...section('Section A · Documentary stamp purchase or payment', [
		textField(p + 'txt12A', '12A Nature of transaction or particulars', { computed: true }),
		...legacySingleFields,
		textField(p + 'txt12E', '12E First party name'), textField(p + 'txt12F', '12F Other party name'),
		textField(p + 'txt12G', '12G First party TIN', { editorTin: true }), textField(p + 'txt12H', '12H Other party TIN', { editorTin: true })
	]), visible: when(legacyMode, 'A') },
	{ ...section('Section B · Metering machine inventory', [
		dateField(p + 'txt13A', '13A Last purchase date'), amount(p + 'txt13B', '13B Last purchase amount'), amount(p + 'txt13C', '13C Beginning balance'),
		total(p + 'txt13D', '13D Stamps consumed'), total(p + 'txt13E', '13E Balance before this purchase'),
		amount(p + 'meterPurchase', 'Amount purchased')
	]), visible: when(legacyMode, 'B') },
	{ ...section('Metering machine identification', [
		textField(p + 'txt13F', '13F Machine brand', { editorGroup: 'Machine' }),
		textField(p + 'txt13G', '13G Serial number', { editorGroup: 'Machine' }),
		textField(p + 'txt13H', '13H BIR permit number', { editorGroup: 'Registration' }),
		textField(p + 'txt13I', '13I Account number', { editorGroup: 'Registration' })
	]), visible: when(legacyMode, 'B') },
	{ ...section('Section C · Remittance of sold loose stamps', [
		textField(p + 'txt14A', '14A RDO code'), dateField(p + 'txt14B', '14B Date of remittance'),
		dateField(p + 'txt14C', '14C Inclusive transaction date from'), dateField(p + 'txt14D', '14D Inclusive transaction date to'),
		amount(p + 'txt14E', '14E Amount remitted', { required: true })
	]), visible: when(legacyMode, 'C') },
	section('Tax computation', [
		total(p + 'txtTax15', '15 Total tax due, purchased or remitted'), previousPayment(p + 'txtTax16', '16', amended),
		total(p + 'txtTax17', '17 Tax still due or overpayment'), ...penalties(p + 'txtTax18', '18'),
		total(p + 'txtTax19', '19 Total payable or overpayment')
	]),
	paymentDetails(p, [20, 21, 22, 23], '1', false),
	legacyMeterSchedule
];

export const legacyDocumentaryMonthly: BusinessTaxDefinition = {
	code: '2000', title: 'Documentary Stamp Tax Declaration/Return', revision: 'June 2006 (ENCS)', category: documentaryCategory,
	submission: 'local-only', editorHeader: { title: 'Documentary Stamp Tax', subtitle: 'Declaration/Return' },
	sections: legacySections, amount: p + 'txtTax19',
	editorReferences: { [p + 'txt13D']: { label: 'Schedule 1', sectionTitle: legacyMeterTitle } },
	editorBackReferences: { [legacyMeterTitle]: [{ label: 'Return to Item 13D', fieldId: p + 'txt13D' }] },
	period: values => datePeriod(legacyDate, values),
	amended: when(amended, 'Y'),
	calculate(input) {
		const v = { ...input };
		let due = 0;
		switch (v[legacyMode]) {
			case 'B': {
				const count = businessTaxRowCount(v, meterRows, 0);
				const consumed = Array.from({ length: count }, (_, i) => calculateTransaction(v, legacyMeterLine(i + 1), false, '')).reduce((a, b) => a + b, 0);
				v[p + 'txtSumTaxDue'] = v[p + 'txt13D'] = moneyString(consumed);
				v[p + 'txt13E'] = moneyString(sum(v, [p + 'txt13B', p + 'txt13C']) - consumed);
				due = moneyValue(v[p + 'meterPurchase']);
				break;
			}
			case 'C': due = moneyValue(v[p + 'txt14E']); break;
			default: {
				due = calculateTransaction(v, legacySingle, false, '');
				v[p + 'txt12A'] = stampCodeOptions.find(option => option.value === v[legacySingle.atc])?.description ?? '';
			}
		}
		v[p + 'txtTax15'] = moneyString(due);
		const balance = due - (v[amended] === 'Y' ? moneyValue(v[p + 'txtTax16']) : 0);
		v[p + 'txtTax17'] = moneyString(balance);
		v[p + 'txtTax19'] = moneyString(balance + sumPenalties(v, p + 'txtTax18'));
		return v;
	},
	validate(v) {
		const errors: Values = {};
		if (!datePeriod(legacyDate, v)) errors[legacyDate.month] = 'Enter a valid transaction date.';
		if (Number(v[legacyDate.year]) >= 2018) errors[legacyDate.year] = 'Choose the January 2018 revision for transactions from 2018.';
		if (v[legacyMode] === 'A') validateTransaction(v, legacySingle, errors);
		if (v[legacyMode] === 'B') {
			const count = businessTaxRowCount(v, meterRows, 0);
			for (let row = 1; row <= count; row++) {
				validateTransaction(v, legacyMeterLine(row), errors);
				for (const key of ['dstMeterFrom' + row, 'dstMeterTo' + row]) {
					if (v[key] && !inclusiveMonthPattern.test(v[key])) errors[key] = 'Enter a month and four-digit year as MM/YYYY.';
				}
			}
		}
		return errors;
	}
};

const flowOptions = [option('Mode1', 'eDST system'), option('Mode2', 'Constructive affixture'), option('Mode3', 'Loose stamps')];
const partyOptions = [option('1', 'Creditor, mortgagor, or similar party'), option('2', 'Debtor, mortgagee, or similar party'), option('3', 'None')];
const hasParty = (v: Values) => ['1', '2'].includes(v[p + 'optParty']);
const monthlyScheduleTitles = [
	'Schedule 1 · Computation of taxes due for the month',
	'Schedule 2 · Constructive affixture for the month',
	'Schedule 3 · DST payments or purchases for the month',
	'Schedule 4 · Collections on sales of loose stamps'
] as const;
const continuationNote = 'The BIR schedule has three rows on its main sheet. Additional entries continue in the workpaper.';
const scheduleId = (n: number) => `dstSchedule${n}Rows`;
const scheduleField = (n: number, prop: string, i: number) => `${p}sched${n}:txt${prop}${i}`;
const scheduleTotal = (n: number) => scheduleField(n, n === 4 ? 'TotalRemittance' : 'TotalPayment', 1);
const scheduleAmount = (n: number, i: number) => scheduleField(n, n === 4 ? 'AmountRemitted' : 'AmountPaid', i);

function paymentSchedule(n: number, title: string, visible: (values: Values) => boolean): BusinessTaxSection {
	const loose = n === 4;
	return {
		title, page: String(n + 1), visible, fields: [total(scheduleTotal(n), loose ? 'Total remittance' : 'Total payments')],
		editorDescription: loose ? 'Record collections from loose stamps sold through the applicable affixture mode. ' + continuationNote : continuationNote,
		editorDrawer: {
			title: loose ? 'Bank or agency' : 'Payment reference or receipt number',
			amount: 'Amount', itemLabel: loose ? 'remittance' : n === 2 ? 'constructive payment' : 'advance payment or purchase',
			summaryFields: loose ? ['Remittance date', 'Revenue collection officer code', 'Serial number from', 'Serial number to'] : ['Payment date'],
			emptyMessage: loose ? 'Add a remittance to record collections from loose stamps.' :
				n === 2 ? 'Add payments already made through constructive affixture.' : 'Add documentary stamp payments or purchases for the month.'
		},
		repeat: { countKey: scheduleId(n), initial: 0, printRows: 3, editorContinuation: true, row: row => {
			const i = row - 1;
			return [
				...(loose ? [textField(scheduleField(n, 'RCOCode', i), 'Revenue collection officer code', { required: true })] : []),
				dateField(scheduleField(n, loose ? 'RemittanceDate' : 'PaymentDate', i), loose ? 'Remittance date' : 'Payment date', { required: true }),
				textField(scheduleField(n, loose ? 'Bank' : 'Receipt', i), loose ? 'Bank or agency' : 'Payment reference or receipt number', { required: true }),
				amount(scheduleAmount(n, i), 'Amount', { required: true }),
				...(loose ? [textField(scheduleField(n, 'NumberFrom', i), 'Serial number from'), textField(scheduleField(n, 'NumberTo', i), 'Serial number to')] : [])
			];
		} }
	};
}
const revisedSections: BusinessTaxSection[] = [
	section('Return period', [
		choice(month, '1 Month', months, { required: true }),
		count(year, '1 Year', { required: true, maxLength: 4, editorMonthYear: { monthId: month, label: 'Return month', minYear: 2018 } }),
		amendment(amended), count(p + 'txtSheets', '3 Sheets attached')
	]),
	documentaryIdentity(p, { tin: '4', rdo: '5', name: '6', address: '7', zip: '7A', tel: '8', email: '9' }, true),
	section('Other party to the transaction', [
		choice(p + 'optParty', '10 Other party to the transaction', partyOptions, { required: true, defaultValue: '3' }),
		textField(p + 'txtOtherName', '11 Name of the other party', { required: true, visible: hasParty }),
		textField(p + 'txtOtherName2', '11 Name continuation', { visible: hasParty }),
		textField(p + 'txtOtherTIN', '12 Other party TIN', { required: true, visible: hasParty, editorTin: true })
	]),
	{ ...section('Mode of affixture', [choice(mode, '13 Mode of affixture', flowOptions, { required: true })]),
		editorDescription: 'Your selection determines which payment and remittance schedules apply.' },
	section('Section A · eDST and constructive affixture', [
		total(p + 'txtTax14', '14 Tax due for the month'), amount(p + 'txtTax15A', '15A Balance carried over from previous return'),
		total(p + 'txtTax15B', '15B Payment through constructive affixture'), total(p + 'txtTax15C', '15C Advance payments during the month'),
		total(p + 'txtTax15D', '15D Total payments and credits'), total(p + 'txtTax16', '16 Net tax payable, overpayment or carry-over'),
		...penalties(p + 'txtTax17', '17'), total(p + 'txtTax18', '18 Total payable, overpayment or carry-over')
	]),
	{ ...section('Section B · Loose documentary stamp collections', [
		total(p + 'txtTax19', '19 Total stamps sold for the month')
	]), visible: isLoose, editorAmounts: { columns: ['Amount'] } },
	paymentDetails(p, [20, 21, 22, 23], '1', true),
	{
		title: monthlyScheduleTitles[0], page: '2', editorDescription: continuationNote,
		fields: [total(p + 'sched1:txtTotalDue1', 'Total tax due')],
		editorDrawer: { title: 'ATC', amount: 'Tax due', itemLabel: 'taxable transaction', summaryFields: ['Tax base'], emptyMessage: 'Add a taxable transaction to calculate documentary stamp tax for the month.' },
		repeat: { countKey: stampRows, initial: 0, printRows: 3, editorContinuation: true, row: n => transactionFields(revisedLine(n - 1), true, false) }
	},
	paymentSchedule(2, monthlyScheduleTitles[1], isConstructive),
	paymentSchedule(3, monthlyScheduleTitles[2], isElectronic),
	paymentSchedule(4, monthlyScheduleTitles[3], isLoose)
];

export const revisedDocumentaryMonthly: BusinessTaxDefinition = {
	code: '2000v2018', title: 'Monthly Documentary Stamp Tax Declaration/Return', revision: 'January 2018 (ENCS)', category: documentaryCategory,
	submission: 'local-only', editorHeader: { title: 'Monthly Documentary Stamp Tax', subtitle: 'Declaration/Return' },
	sections: revisedSections, amount: p + 'txtTax18', period: revisedPeriod, amended: when(amended, 'Y'),
	editorReferences: {
		[p + 'txtTax14']: { label: 'Schedule 1', sectionTitle: monthlyScheduleTitles[0] },
		[p + 'txtTax15B']: { label: 'Schedule 2', sectionTitle: monthlyScheduleTitles[1] },
		[p + 'txtTax15C']: { label: 'Schedule 3', sectionTitle: monthlyScheduleTitles[2] },
		[p + 'txtTax19']: { label: 'Schedule 4', sectionTitle: monthlyScheduleTitles[3] }
	},
	editorBackReferences: {
		[monthlyScheduleTitles[0]]: [{ label: 'Return to Item 14', fieldId: p + 'txtTax14' }],
		[monthlyScheduleTitles[1]]: [{ label: 'Return to Item 15B', fieldId: p + 'txtTax15B' }],
		[monthlyScheduleTitles[2]]: [{ label: 'Return to Item 15C', fieldId: p + 'txtTax15C' }],
		[monthlyScheduleTitles[3]]: [{ label: 'Return to Item 19', fieldId: p + 'txtTax19' }]
	},
	calculate(input) {
		const v = { ...input };
		const period = revisedPeriod(v);
		const count = businessTaxRowCount(v, stampRows, 0);
		const due = Array.from({ length: count }, (_, i) => calculateTransaction(v, revisedLine(i), true, period)).reduce((a, b) => a + b, 0);
		v[p + 'txtTax14'] = v[p + 'sched1:txtTotalDue1'] = moneyString(due);
		const totals = [isConstructive(v), isElectronic(v), isLoose(v)].map((active, index) => {
			const n = index + 2;
			const count = businessTaxRowCount(v, scheduleId(n), 0);
			const amount = active ? sum(v, Array.from({ length: count }, (_, i) => scheduleAmount(n, i))) : 0;
			v[scheduleTotal(n)] = moneyString(amount);
			return amount;
		});
		const [constructive, advance, remitted] = totals;
		v[p + 'txtTax15B'] = moneyString(constructive);
		v[p + 'txtTax15C'] = moneyString(advance);
		v[p + 'txtTax19'] = moneyString(remitted);
		const previous = moneyValue(v[p + 'txtTax15A']);
		v[p + 'txtTax15D'] = moneyString(previous + constructive + advance);
		const balance = due - previous - constructive - advance;
		const net = isConstructive(v) ? Math.max(balance, 0) : -Math.abs(balance);
		v[p + 'txtTax16'] = moneyString(net);
		v[p + 'txtTax18'] = moneyString(net + sumPenalties(v, p + 'txtTax17'));
		return v;
	},
	validate(v) {
		const errors: Values = {};
		if (!revisedPeriod(v) || Number(v[year]) < 2018) errors[year] = 'Enter a return month in 2018 or later.';
		const tinId = p + 'txtOtherTIN';
		if (hasParty(v) && v[tinId]?.trim() && !counterpartyTinDigits(v[tinId]))
			errors[tinId] = 'Enter 9 TIN digits and the branch code if applicable.';
		const count = businessTaxRowCount(v, stampRows, 0);
		for (let row = 0; row < count; row++) validateTransaction(v, revisedLine(row), errors);
		const today = todayInManila();
		for (const [schedule, active] of [[2, isConstructive], [3, isElectronic], [4, isLoose]] as const) {
			if (!active(v)) continue;
			const rows = businessTaxRowCount(v, scheduleId(schedule), 0);
			for (let row = 0; row < rows; row++) {
				const id = scheduleField(schedule, schedule === 4 ? 'RemittanceDate' : 'PaymentDate', row);
				const date = v[id]?.trim();
				if (date && (!validDate(date) || date > today)) errors[id] = 'Enter a valid date on or before today.';
			}
		}
		return errors;
	}
};

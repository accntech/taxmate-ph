import { moneyValue, type BusinessTaxDefinition, type Values } from '../types';
import {
	amount, amountSection, calculation, category, field, pageSection, rowIndices, schedule, selection, vatIdentity, vatPaymentDetails,
	validDate, vatPeriod, yesNo,
} from './vat-fields';

const vatActivities = [
	['VB010', 'Business services'], ['VB100', 'Hotels and motels'], ['VB101', 'Restaurants and catering'],
	['VB102', 'Securities dealers and lending investors'], ['VB105', 'Road freight'],
	['VB106', 'Domestic ocean-going carriers'], ['VB107', 'Inter-island shipping'], ['VB108', 'Aircraft carriers'],
	['VB109', 'Telephone franchises'], ['VB111', 'Broadcasting franchises'], ['VB112', 'Other franchises'],
	['VB113', 'Non-life insurance'], ['VC010', 'Construction'], ['VD010', 'Public administration and defense'],
	['VH010', 'Community, personal and household services'], ['VI010', 'Importation of goods'],
	['VM010', 'Manufacturing'], ['VM020', 'Food and beverage manufacturing'], ['VM030', 'Cement manufacture'],
	['VM040', 'Tobacco manufacture'], ['VM050', 'Flour manufacture'], ['VM100', 'Pesticide manufacture'],
	['VM110', 'Alcohol manufacture'], ['VM120', 'Petroleum manufacture'], ['VM130', 'Automobile manufacture'],
	['VM140', 'Non-essential goods manufacture'], ['VM150', 'Pharmaceutical manufacture'], ['VM160', 'Sugar manufacture'],
	['VP100', 'Sale of real property'], ['VP101', 'Lease of real property'], ['VP102', 'Intangible property'],
	['VQ010', 'Mining and quarrying'], ['VS010', 'Storage and warehousing'], ['VT010', 'Wholesale and retail trade'],
	];

const quarterlyOnlyActivities = [
	['VB103', 'Taxicabs and utility cars'], ['VB104', 'Tourist buses'],
	['VB110', 'Telegraph franchises'], ['VB114', 'Books'], ['VB115', 'Newspapers'],
	['VE010', 'Exporters and traders'], ['VS111', 'Banks and non-bank financial institutions'],
];

const professionalActivities = [['VS062', 'Professional services'], ['VS210', 'Brokerage services']];

export function legacyVatAtcs(quarterly: boolean) {
	return [...vatActivities, ...(quarterly ? quarterlyOnlyActivities : []), ...professionalActivities]
		.map(([value, label]) => ({ value, label: `${value} ${label}`, code: value, description: label }));
}

const priorInputLabels = ['Input tax carried over from the previous period', 'Input tax deferred on capital goods from the previous period',
	'Transitional input tax', 'Presumptive input tax', 'Other input tax'];
const purchaseLabels = [
	'Capital goods not exceeding ₱1 million', 'Capital goods exceeding ₱1 million',
	'Domestic purchases of goods other than capital goods', 'Importation of goods other than capital goods',
	'Domestic purchase of services', 'Services rendered by non-residents', 'Purchases not qualified for input tax',
	'Other purchases',
];

const countKey = (schedule: string) => `taxmate:vat:legacy:${schedule}:count`;
const payableActivity = (index: number) => String(index + 1);
const orderedLetters = 'ABCDEFGHIJKLMNOP';

export function legacyVatForm(code: '2550M' | '2550Q'): BusinessTaxDefinition {
	const quarterly = code === '2550Q';
	const activityOptions = legacyVatAtcs(quarterly);
	const p = quarterly ? 'frm2550q:' : 'frm2550m:';
	const amend = p + (quarterly ? 'AmendedRtn' : 'OptAmendedYN');
	const relief = p + (quarterly ? 'OptTreaty' : 'OptSpecialTax');
	const reliefType = p + (quarterly ? 'lstTaxTreaty' : 'lstSpecialTax');
	const sales = quarterly ? 15 : 12;
	const output = sales + 4;
	const prior = sales + 5;
	const purchase = sales + 6;
	const available = sales + 7;
	const deductions = sales + 8;
	const allowable = sales + 9;
	const net = sales + 10;
	const credits = sales + 11;
	const taxStill = sales + 12;
	const penalties = sales + 13;
	const total = sales + 14;
	const priorPaymentLetter = quarterly ? 'E' : 'D';
	const creditTotalLetter = quarterly ? 'H' : 'G';
	const item = (id: string | number) => p + 'txtTax' + id;
	const itemAmount = (id: string | number, label: string, computed = false) => amount(item(id), `${id} ${label}`, computed);
	const toItem = (id: string) => ({ label: `To Item ${id}`, fieldId: item(id) });
	const salesSchedule = 'Schedule 1 — VATable private sales';
	const smallCapitalSchedule = 'Schedule 2 — Capital goods not exceeding ₱1 million';
	const salesScheduleTotal = quarterly ? 'txtmodaltxtTotal15' : 'frm2550M:txtmodaltxtTotal12';
	const period = vatPeriod({
		year: p + 'txtYear',
		month: p + (quarterly ? 'RtnMonth' : 'RtnYear'),
		...(quarterly ? {
			calendar: p + 'optAmend', quarter: p + 'OptQuarter', short: p + 'OptShortPrd',
			from: p + 'RtnPeriodFrom', to: p + 'RtnPeriodTo',
		} : {}),
	}, quarterly ? {
		year: '2 Tax year ended', month: '2 Fiscal year-end month', calendar: '1 Accounting period', quarter: '3 Quarter',
		short: '5 Short period return?', from: '3 Return period from', to: '3 Return period to',
	} : { year: '1 Filing year', month: '1 Filing month' });

	// RMC 36-2021 deactivated Schedule 4 and items 20B/23B for periods ending from January 2021.
	const usesGovernmentExpense = (values: Values) => quarterly
		? Boolean(values[p + 'RtnPeriodTo'] && values[p + 'RtnPeriodTo'] < '2021-01-01')
		: Number(values[p + 'txtYear']) >= 2000 && Number(values[p + 'txtYear']) < 2021;

	const deductionSchedule = (government: boolean) => {
		const n = government ? '4' : '5';
		const a = government ? 'txtTaxableSaleSched4' : 'txtTotSaleSched5';
		const b = government ? 'txtInputTaxnotDirectSched4' : 'txtAmountInputnotDirectSched5';
		const c = government ? 'txtTotalInputTaxnotDirectSched4' : 'txtProductnotDirectSched5';
		const d = government ? 'txtTotalSaleSched4' : 'txtSumTotalSaleSched5';
		const section = pageSection(`Schedule ${n} — ${government ? 'Input tax on government sales' : 'Input tax attributable to exempt sales'}`, [
			amount('txtinputtaxSched' + n, 'Directly attributable input tax'),
			amount(a, government ? 'Taxable government sales' : 'Exempt sales', true),
			amount(b, 'Input tax not directly attributable'),
			amount(d, 'Total sales', true),
			amount(c, 'Ratable input tax', true),
			...(government ? [
				amount('txtTotalInputSaletoGovernmentSched4', 'Total attributable input tax', true),
				amount('txtlessStdTaxSched4', 'Standard input tax on government sales', true),
			] : []),
			amount(government ? 'txtTotal20BSched4' : 'txtTotal20CSched5', government ? 'Input tax closed to expense' : 'Total attributable input tax', true),
		], '3');
		return government ? { ...section, visible: usesGovernmentExpense } : section;
	};
	const governmentSchedule = deductionSchedule(true);

	const creditSchedule = (index: number, title: string) => {
		const suffix = index === 6 ? '' : `Sch${index}`;
		return schedule(`Schedule ${index} — ${title}`, '4', countKey(String(index)), (row) => {
			const id = (base: string) => base + suffix + (row - 1);
			return [
				field(id('txtPeriodCovered'), 'Period covered', 'date', { required: true }),
				...(index === 7 ? [
					field(id('txtNameMiller'), 'Name of miller'),
					field(id('txtNameTaxPayer'), 'Taxpayer name'),
					field(id('txtORNum'), 'Official receipt number'),
					amount(id('txtAmountPaid'), 'Amount paid'),
				] : [
					field(id('txtNameAgent'), 'Withholding agent'),
					amount(id('txtIncomePayment'), 'Income payment'),
					amount(id('txtTotalWithheld'), 'Total tax withheld'),
				]),
				...(quarterly ? [amount(id('txtPrevious2Mo'), 'Applied in previous two months')] : []),
				amount(id('txtAppliedCurr'), 'Applied in this return', false, { required: true }),
			];
		}, [amount(`txtmodalTotalSched${index}AppliedCurrent`, 'Total applied in this return', true)], {
			editorDrawer: { title: index === 7 ? 'Name of miller' : 'Withholding agent', amount: 'Applied in this return' }
		});
	};

	const capitalSchedule = (priorPurchase: boolean) => {
		const suffix = priorPurchase ? '3B' : '3A';
		const section = schedule(`Schedule ${suffix} — Capital goods exceeding ₱1 million acquired in ${priorPurchase ? 'prior periods' : 'this period'}`,
			'3', countKey(suffix), (row) => {
				const id = (base: string) => base + suffix + (row - 1);
				return [
					field(id('txtDatePurchased'), 'Purchase date', 'date'),
					field(id('txtDescription'), 'Description'),
					amount(id('txtAmt'), 'Purchase amount excluding VAT'),
					amount(priorPurchase ? 'txtBalInputTaxPrevious3B' + (row - 1) : id('txtInputTax'),
						priorPurchase ? 'Balance of input tax from prior period' : 'Input tax', !priorPurchase),
					field(id('txtEstLife'), 'Estimated useful life (months)', 'number'),
					field(id('txtRecogLife'), 'Recognized useful life (months)', 'number', { computed: !priorPurchase }),
					amount(id('txtAllowInputTax'), 'Allowable input tax for the period', true),
					amount(id('txtBalInputTax'), 'Deferred input tax balance', true),
				];
			});
		return { ...section, editorDrawer: { title: 'Description', amount: 'Purchase amount excluding VAT' }, editorTotals: [
			...(!priorPurchase ? [
				amount('txtmodalTotalAmountSched3', 'Total purchase amount', true),
				amount('txtmodalTotalInputTaxSched3', 'Total input tax on purchases', true),
			] : []),
			amount('txtmodalTotalBalanceSched' + suffix, 'Total deferred input tax', true),
		] };
	};

	const sections = [
		pageSection('Return details', [
			...period.fields,
			selection(amend, `${quarterly ? 4 : 2} Amended return?`, yesNo, { required: true, defaultValue: 'N' }),
			field(p + 'txtSheets', `${quarterly ? 8 : 3} Number of sheets attached`, 'number', { defaultValue: '0' }),
		]),
		pageSection('Part I — Background information', [
			...vatIdentity(p, quarterly ? {
				tin: '6', rdo: '7', branch: 'txtBranchCode', business: ['txtLineBus', '9 Line of business'],
				name: ['TaxPayer', '10 Taxpayer name'], address: ['txtAddress', '12 Registered address'],
				zip: ['txtZipCode', '13 ZIP code'], contact: ['txtTelNum', '11 Contact number'],
			} : {
				tin: '4', rdo: '5', branch: 'txtBranchCode', business: ['txtLineBus', '6 Line of business'],
				name: ['txtTaxPayerName', '7 Taxpayer name'], address: ['txtAddress', '9 Registered address'],
				zip: ['txtZipCode', '10 ZIP code'], contact: ['txtTelephoneNum', '8 Contact number'],
			}),
			field('txtEmail', 'Email address', 'text', { profileKey: 'email', required: true }),
			selection(relief, `${quarterly ? 14 : 11} Availing of special-law or treaty relief?`, yesNo,
				{ required: true, defaultValue: 'N' }),
			selection(reliefType, 'Specify tax relief', [
				{ value: '1', label: 'Special rate' }, { value: '2', label: 'International tax treaty' },
			], { required: true, visible: (values) => values[relief] === 'Y' }),
		]),
		amountSection('Part II — Sales and output tax', [
			itemAmount(sales + 'A', 'VATable private sales or receipts', true),
			itemAmount(sales + 'B', 'Output VAT on private sales', true),
			itemAmount(sales + 1 + 'A', 'Sales to government'),
			itemAmount(sales + 1 + 'B', 'Output VAT on government sales', true),
			itemAmount(sales + 2, 'Zero-rated sales or receipts'),
			itemAmount(sales + 3, 'Exempt sales or receipts'),
			itemAmount(output + 'A', 'Total sales or receipts', true),
			itemAmount(output + 'B', 'Total output VAT', true),
		], '1', {
			columns: ['Sales or receipts', 'Output VAT'],
			rows: [
				[item(sales + 'A'), item(sales + 'B')], [item(sales + 1 + 'A'), item(sales + 1 + 'B')],
				[item(sales + 2), null], [item(sales + 3), null], [item(output + 'A'), item(output + 'B')],
			],
		}),
		amountSection('Prior-period and other input tax', [
			...priorInputLabels.map((label, index) => itemAmount(prior + orderedLetters[index], label)),
			itemAmount(prior + 'F', 'Subtotal of previous and other input tax', true),
		], '2'),
		amountSection('Current purchases and available input tax', [
			...purchaseLabels.flatMap((label, index) => {
				if (index === 6) return [itemAmount(purchase + 'M', label)];
				const a = orderedLetters[index * 2 - Number(index > 6)];
				const b = orderedLetters[index * 2 + 1 - Number(index > 6)];
				return [itemAmount(purchase + a, label, index < 2), itemAmount(purchase + b, `Input tax — ${label}`, true)];
			}),
			itemAmount(purchase + 'P', 'Total current purchases', true),
			itemAmount(available, 'Total available input tax', true),
		], '2', {
			columns: ['Purchases', 'Input VAT'],
			rows: [
				...['AB', 'CD', 'EF', 'GH', 'IJ', 'KL', 'M', 'NO', 'P'].map(([base, tax]) => [item(purchase + base), tax ? item(purchase + tax) : null]),
				[null, item(available)],
			],
		}),
		amountSection('Deductions and net VAT', [
			itemAmount(deductions + 'A', 'Deferred capital goods input tax', true),
			amount(item(deductions + 'B'), `${deductions}B Input tax on government sales closed to expense`, true,
				{ visible: usesGovernmentExpense }),
			itemAmount(deductions + 'C', 'Input tax attributable to exempt sales', true),
			itemAmount(deductions + 'D', 'VAT refund or tax credit certificate claimed'),
			itemAmount(deductions + 'E', 'Other deductions from input tax'),
			itemAmount(deductions + 'F', 'Total deductions from input tax', true),
			itemAmount(allowable, 'Total allowable input tax', true),
			itemAmount(net, 'Net VAT payable', true),
		], '2'),
		amountSection('Tax credits, penalties and amount payable', [
			...(quarterly ? [itemAmount(credits + 'A', 'Monthly VAT paid in the previous two months')] : []),
			itemAmount(credits + (quarterly ? 'B' : 'A'), 'Creditable VAT withheld', true),
			itemAmount(credits + (quarterly ? 'C' : 'B'), 'Advance VAT payment', true),
			itemAmount(credits + (quarterly ? 'D' : 'C'), 'VAT withheld on government sales', true),
			amount(item(credits + priorPaymentLetter), `${credits}${priorPaymentLetter} VAT paid in the previously filed return`, false,
				{ visible: (values) => values[amend] === 'Y' }),
			itemAmount(credits + (quarterly ? 'F' : 'E'), 'Advance payments supported by BIR Form 0605'),
			itemAmount(credits + (quarterly ? 'G' : 'F'), 'Other credits or payments'),
			itemAmount(credits + creditTotalLetter, 'Total credits or payments', true),
			itemAmount(taxStill, 'Tax still payable or overpayment', true),
			itemAmount(penalties + 'A', 'Surcharge'),
			itemAmount(penalties + 'B', 'Interest'),
			itemAmount(penalties + 'C', 'Compromise'),
			itemAmount(penalties + 'D', 'Total penalties', true),
			itemAmount(total, 'Total amount payable or overpayment', true),
		], '2'),
		vatPaymentDetails(total + 1, '2'),
		{ ...schedule(salesSchedule, '3', countKey('1'), (row) => [
			selection(p + 'txtAtcCde' + row, 'Alphanumeric tax code', activityOptions),
			amount(p + 'txtAmountSales' + row, 'Sales or receipts exclusive of VAT'),
			amount(p + 'txtOutputTax' + row, 'Output tax', true),
		], [], { max: activityOptions.length }), editorTotals: [
			amount(salesScheduleTotal + 'A', 'Total sales or receipts exclusive of VAT', true),
			amount(salesScheduleTotal + 'B', 'Total output tax', true),
		] },
		{ ...schedule(smallCapitalSchedule, '3', countKey('2'), (row) => [
			field('txtDatePurchased' + (row - 1), 'Purchase date', 'date'),
			field('txtDescription' + (row - 1), 'Description'),
			amount('txtAmt' + (row - 1), 'Purchase amount excluding VAT'),
			amount('txtInputTax' + (row - 1), 'Input tax', true),
		], [], { editorDrawer: { title: 'Description', amount: 'Purchase amount excluding VAT' } }), editorTotals: [
			amount('txtmodalTotalAmt', 'Total purchase amount', true),
			amount('txtmodalTotalInputTax', 'Total input tax', true),
		] },
		capitalSchedule(false),
		capitalSchedule(true),
		governmentSchedule,
		deductionSchedule(false),
		creditSchedule(6, 'Creditable VAT withheld'),
		creditSchedule(7, 'Advance VAT payments'),
		creditSchedule(8, 'VAT withheld on government sales'),
	];

	function calculate(values: Values): Values {
		const { result, read, write, sum } = calculation(values);
		const get = (id: string | number) => read(item(id));
		const put = (id: string | number, value: number) => write(item(id), value);
		const byLetter = (id: number, letters: string) => sum([...letters].map((letter) => item(id + letter)));
		const rowSum = (n: string, fn: (index: number) => number, max?: number) =>
			rowIndices(result, countKey(n), max).reduce((totalValue, index) => totalValue + fn(index), 0);
		period.apply(result);

		let privateOutput = 0;
		const privateSales = rowSum('1', (index) => {
			const n = payableActivity(index);
			const base = read(p + 'txtAmountSales' + n);
			privateOutput += write(p + 'txtOutputTax' + n, base * 0.12);
			return base;
		}, activityOptions.length);
		put(sales + 'A', write(salesScheduleTotal + 'A', privateSales));
		put(sales + 'B', write(salesScheduleTotal + 'B', privateOutput));
		put(sales + 1 + 'B', get(sales + 1 + 'A') * 0.12);
		put(output + 'A', get(sales + 'A') + get(sales + 1 + 'A') + get(sales + 2) + get(sales + 3));
		put(output + 'B', get(sales + 'B') + get(sales + 1 + 'B'));

		let smallCapitalInput = 0;
		const smallCapitalPurchases = rowSum('2', (index) => {
			const base = read('txtAmt' + index);
			smallCapitalInput += write('txtInputTax' + index, base * 0.12);
			return base;
		});
		put(purchase + 'A', write('txtmodalTotalAmt', smallCapitalPurchases));
		put(purchase + 'B', write('txtmodalTotalInputTax', smallCapitalInput));
		let currentCapitalInput = 0;
		for (const suffix of ['3A', '3B']) {
			let deferred = 0;
			const purchases = rowSum(suffix, (index) => {
				const id = (base: string) => base + suffix + index;
				const priorPeriod = suffix === '3B';
				const base = read(id('txtAmt'));
				const date = result[id('txtDatePurchased')] ?? '';
				const isFrom2022 = date >= '2022-01-01';
				const estimatedLife = Math.trunc(read(id('txtEstLife')));
				const life = priorPeriod ? Math.trunc(read(id('txtRecogLife'))) : Math.min(60, estimatedLife);
				if (!priorPeriod) result[id('txtRecogLife')] = life > 0 ? String(life) : '';
				const input = priorPeriod ? read(id('txtBalInputTaxPrevious')) : write(id('txtInputTax'), base * 0.12);
				if (!priorPeriod) currentCapitalInput += input;
				const monthsUsed = quarterly
					? (priorPeriod ? 3 : Math.max(1, Math.min(3, monthDifference(date, result[p + 'RtnPeriodTo']) + 1)))
					: 1;
				const recognized = isFrom2022 && !priorPeriod ? input : (life > 0 ? input * Math.min(monthsUsed, life) / life : 0);
				const allowed = write(id('txtAllowInputTax'), recognized);
				deferred += write(id('txtBalInputTax'), input - allowed);
				return base;
			});
			write('txtmodalTotalBalanceSched' + suffix, deferred);
			if (suffix === '3A') put(purchase + 'C', write('txtmodalTotalAmountSched3', purchases));
		}
		put(purchase + 'D', write('txtmodalTotalInputTaxSched3', currentCapitalInput));
		put(prior + 'F', byLetter(prior, 'ABCDE'));
		for (const [base, tax] of [['E', 'F'], ['G', 'H'], ['I', 'J'], ['K', 'L'], ['N', 'O']]) {
			put(purchase + tax, get(purchase + base) * 0.12);
		}
		put(purchase + 'P', byLetter(purchase, 'ACEGIKMN'));
		put(available, get(prior + 'F') + byLetter(purchase, 'BDFHJLO'));
		put(deductions + 'A', write('txtmodalTotalInputTax20ASched3',
			read('txtmodalTotalBalanceSched3A') + read('txtmodalTotalBalanceSched3B')));

		const salesTotal = get(output + 'A');
		const expectedGovernment = get(sales + 1 + 'A');
		const exempt = get(sales + 3);
		write('txtTaxableSaleSched4', expectedGovernment);
		write('txtTotalSaleSched4', salesTotal);
		const governmentDirect = read('txtinputtaxSched4');
		const governmentIndirect = read('txtInputTaxnotDirectSched4');
		const governmentRatable = write('txtTotalInputTaxnotDirectSched4',
			salesTotal ? expectedGovernment / salesTotal * governmentIndirect : 0);
		const governmentTotal = write('txtTotalInputSaletoGovernmentSched4', governmentDirect + governmentRatable);
		const standard = write('txtlessStdTaxSched4', expectedGovernment * 0.07);
		put(deductions + 'B', write('txtTotal20BSched4', usesGovernmentExpense(result) && (governmentDirect || governmentIndirect)
			? governmentTotal - standard : 0));

		write('txtTotSaleSched5', exempt);
		write('txtSumTotalSaleSched5', salesTotal);
		const exemptRatable = write('txtProductnotDirectSched5', salesTotal ? exempt / salesTotal * read('txtAmountInputnotDirectSched5') : 0);
		put(deductions + 'C', write('txtTotal20CSched5', read('txtinputtaxSched5') + exemptRatable));
		put(deductions + 'F', byLetter(deductions, 'ABCDE'));
		put(allowable, get(available) - get(deductions + 'F'));
		put(net, get(output + 'B') - get(allowable));

		for (const n of [6, 7, 8]) {
			const suffix = n === 6 ? '' : 'Sch' + n;
			const applied = rowSum(String(n), (index) => read('txtAppliedCurr' + suffix + index));
			write('txtmodalTotal23' + orderedLetters[n - 6], rowSum(String(n), (index) =>
				read((n === 7 ? 'txtAmountPaid' : 'txtTotalWithheld') + suffix + index)));
			write('txtmodalTotalSched' + n + 'AppliedCurrent', applied);
			const letter = orderedLetters[n - 6 + Number(quarterly)];
			put(credits + letter, applied);
		}
		const creditLetters = (quarterly ? 'ABCDEFG' : 'ABCDEF').replace(priorPaymentLetter, result[amend] === 'Y' ? priorPaymentLetter : '');
		put(credits + creditTotalLetter, byLetter(credits, creditLetters));
		put(taxStill, get(net) - get(credits + creditTotalLetter));
		put(penalties + 'D', byLetter(penalties, 'ABC'));
		put(total, get(taxStill) + get(penalties + 'D'));
		return result;
	}

	function validate(values: Values): Values {
		const errors = period.validate(values);
		const [from, to] = period.bounds(values);
		const seen = new Set<string>();
		for (const index of rowIndices(values, countKey('1'), activityOptions.length)) {
			const n = payableActivity(index);
			const id = p + 'txtAtcCde' + n;
			const atc = values[id];
			if (!activityOptions.some(option => option.value === atc)) errors[id] = 'Select a tax code.';
			else if (seen.has(atc)) errors[id] = 'Select each activity code once.';
			seen.add(atc);
			if (!(Number(values[p + 'txtAmountSales' + n]?.replaceAll(',', '')) > 0)) {
				errors[p + 'txtAmountSales' + n] = 'Enter the amount of sales for the selected activity.';
			}
		}
		type PurchaseAggregate = { cents: number; amountIds: string[] };
		const schedule2ByMonth = new Map<string, PurchaseAggregate>();
		const schedule3AByMonth = new Map<string, PurchaseAggregate>();
		for (const [number, suffix] of [['2', ''], ['3A', '3A'], ['3B', '3B']]) {
			for (const index of rowIndices(values, countKey(number))) {
				const dateId = 'txtDatePurchased' + suffix + index;
				const descriptionId = 'txtDescription' + suffix + index;
				const amountId = 'txtAmt' + suffix + index;
				const date = values[dateId];
				if (!validDate(date)) errors[dateId] = 'Enter a valid purchase date.';
				else if (number !== '3B' && ((from && date < from) || (to && date > to))) {
					errors[dateId] = 'Enter a date within this return period.';
				} else if (number === '3B' && date >= '2022-01-01') {
					errors[dateId] = 'Only purchases before January 2022 can carry deferred input VAT.';
				} else if (number === '3B' && from && date >= from) {
					errors[dateId] = 'Enter a purchase date before this return period.';
				}
				if (!values[descriptionId]?.trim()) errors[descriptionId] = 'Enter a description.';
				const amount = moneyValue(values[amountId]);
				if (amount <= 0) errors[amountId] = 'Enter a positive purchase amount.';
				if (number !== '3B' && !errors[dateId] && amount > 0 && date < '2022-01-01') {
					const month = date.slice(0, 7);
					const purchases = number === '2' ? schedule2ByMonth : schedule3AByMonth;
					const aggregate = purchases.get(month) ?? { cents: 0, amountIds: [] };
					aggregate.cents += Math.round(amount * 100);
					aggregate.amountIds.push(amountId);
					purchases.set(month, aggregate);
				}
				if (number !== '2' && values[dateId] < '2022-01-01') {
					const estimatedId = 'txtEstLife' + suffix + index;
					const estimated = moneyValue(values[estimatedId]);
					if (!Number.isInteger(estimated) || estimated < 1 || estimated > 999) {
						errors[estimatedId] = 'Enter an estimated useful life from 1 to 999 months.';
					}
					if (number === '3B') {
						const recognizedId = 'txtRecogLife3B' + index;
						const recognized = moneyValue(values[recognizedId]);
						if (!Number.isInteger(recognized) || recognized < 1 || recognized > 60) {
							errors[recognizedId] = 'Enter a recognized useful life from 1 to 60 months.';
						}
					}
				}
			}
		}
		for (const { cents, amountIds } of schedule2ByMonth.values()) {
			if (cents > 100_000_000) {
				for (const id of amountIds) errors[id] = 'Schedule 2 purchases cannot exceed ₱1 million in a calendar month.';
			}
		}
		for (const { cents, amountIds } of schedule3AByMonth.values()) {
			if (cents <= 100_000_000) {
				for (const id of amountIds) errors[id] = 'Schedule 3A purchases must exceed ₱1 million in a calendar month.';
			}
		}
		for (const n of [6, 7, 8]) {
			const suffix = n === 6 ? '' : 'Sch' + n;
			for (const index of rowIndices(values, countKey(String(n)))) {
				const id = (base: string) => base + suffix + index;
				const totalCredit = moneyValue(values[id(n === 7 ? 'txtAmountPaid' : 'txtTotalWithheld')]);
				const previousCredit = quarterly ? moneyValue(values[id('txtPrevious2Mo')]) : 0;
				const appliedId = id('txtAppliedCurr');
				const periodId = id('txtPeriodCovered');
				const date = values[periodId];
				if (!validDate(date) || (from && date < from) || (to && date > to)) {
					errors[periodId] = 'Enter a date within this return period.';
				}
				const payorId = id(n === 7 ? 'txtNameMiller' : 'txtNameAgent');
				if (!values[payorId]?.trim()) errors[payorId] = 'Enter the payor name.';
				if (n === 7) {
					if (!values[id('txtNameTaxPayer')]?.trim()) errors[id('txtNameTaxPayer')] = 'Enter the taxpayer name.';
					if (!values[id('txtORNum')]?.trim()) errors[id('txtORNum')] = 'Enter the official receipt number.';
				} else if (moneyValue(values[id('txtIncomePayment')]) <= 0) {
					errors[id('txtIncomePayment')] = 'Enter the income payment.';
				}
				if (!(moneyValue(values[appliedId]) > 0) || moneyValue(values[appliedId]) + previousCredit > totalCredit + 0.0001) {
					errors[appliedId] = 'Enter a positive credit within the amount still available.';
				}
			}
		}
		return errors;
	}

	return {
		code, title: quarterly ? 'Quarterly Value-Added Tax Return' : 'Monthly Value-Added Tax Declaration',
		category, revision: 'February 2007 (ENCS)', sections, amount: item(total), period: period.label, calculate, validate,
		editorHeader: { subtitle: 'Sales, input tax, credits and payments' },
		editorPageTitles: { '1': 'Return details and sales', '2': 'Input VAT, credits, and tax payable', '3': 'Sales and input VAT schedules', '4': 'VAT credit schedules' },
		editorReferences: {
			[item(sales + 'A')]: { label: 'From Schedule 1, sales or receipts', fieldId: salesScheduleTotal + 'A' },
			[item(sales + 'B')]: { label: 'From Schedule 1, output tax', fieldId: salesScheduleTotal + 'B' },
			[item(purchase + 'A')]: { label: 'From Schedule 2, purchases', fieldId: 'txtmodalTotalAmt' },
			[item(purchase + 'B')]: { label: 'From Schedule 2, input tax', fieldId: 'txtmodalTotalInputTax' },
			[item(purchase + 'C')]: { label: 'From Schedule 3A, purchases', fieldId: 'txtmodalTotalAmountSched3' },
			[item(purchase + 'D')]: { label: 'From Schedule 3A, input tax', fieldId: 'txtmodalTotalInputTaxSched3' },
			[item(deductions + 'A')]: [
				{ label: 'From Schedule 3A', fieldId: 'txtmodalTotalBalanceSched3A' },
				{ label: 'From Schedule 3B', fieldId: 'txtmodalTotalBalanceSched3B' },
			],
			[item(deductions + 'B')]: { label: 'From Schedule 4', fieldId: 'txtTotal20BSched4' },
			[item(deductions + 'C')]: { label: 'From Schedule 5', fieldId: 'txtTotal20CSched5' },
			[salesScheduleTotal + 'A']: toItem(sales + 'A'),
			[salesScheduleTotal + 'B']: toItem(sales + 'B'),
			txtmodalTotalAmt: toItem(purchase + 'A'),
			txtmodalTotalInputTax: toItem(purchase + 'B'),
			txtmodalTotalAmountSched3: toItem(purchase + 'C'),
			txtmodalTotalInputTaxSched3: toItem(purchase + 'D'),
			txtmodalTotalBalanceSched3A: toItem(deductions + 'A'),
			txtmodalTotalBalanceSched3B: toItem(deductions + 'A'),
			txtTotal20BSched4: toItem(deductions + 'B'),
			txtTotal20CSched5: toItem(deductions + 'C'),
			...Object.fromEntries([6, 7, 8].flatMap((n, index) => {
				const itemNumber = credits + orderedLetters[index + Number(quarterly)];
				const scheduleTotal = `txtmodalTotalSched${n}AppliedCurrent`;
				return [
					[item(itemNumber), { label: `From Schedule ${n}`, fieldId: scheduleTotal }],
					[scheduleTotal, toItem(itemNumber)],
				];
			})),
		},
		amended: values => values[amend] === 'Y',
		output: (values) => ({
			...values,
			...(!usesGovernmentExpense(values) ? Object.fromEntries(governmentSchedule.fields.map(({ id }) => [id, '0.00'])) : {}),
			...(values[amend] !== 'Y' ? { [item(credits + priorPaymentLetter)]: '0.00' } : {}),
			...(values[relief] !== 'Y' ? { [reliefType]: '0' } : {}),
		}),
	};
}

function monthDifference(start: string, end: string | undefined): number {
	if (!start || !end) return 0;
	const monthsSinceEpoch = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
	return monthsSinceEpoch(end) - monthsSinceEpoch(start);
}

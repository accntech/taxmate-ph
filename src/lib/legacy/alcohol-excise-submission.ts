import { businessTaxRowCount, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';

const formCode = '2200A';
const prefix = `frm${formCode}:`;
const schedule = prefix + 'schedule1-2:';
const clock = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

// Fixed Schedule 1 slots and the April 2014 return's rates in 7.9.6.2 atcCodes.xml.
// XA056 has two classifications through 2016. Only the single 2017 slot is unambiguous.
const products = [
	['XA035', 1, 1, [0.15, 0.20, 0.20, 0.20]], ['XA036', 1, 2, [20, 20, 20.80, 21.63]],
	['XA061', 2, 1, [260, 270.40, 281.22, 292.47]], ['XA062', 2, 2, [728, 757.12, 787.40, 818.90]],
	['XA070', 2, 3, [31.20, 32.45, 33.75, 35.10]], ['XA080', 2, 4, [62.40, 64.90, 67.50, 70.20]],
	['XA055', 3, 1, [17, 19, 21, 23.50]], ['XA056', 3, 2, [undefined, undefined, undefined, 23.50]],
	['XA057', 3, 3, [29.12, 30.28, 31.50, 32.76]]
] as const;

const summary = [
	['exciseTaxDue', '18'], ['broughtForward', '19A'], ['creditableExcise', '19B'], ['totalCredits', '19C'],
	['netTaxDue', '20'], ['previousPayment', '21'], ['taxStillDue', '22'], ['surcharge', '23A'],
	['interest', '23B'], ['compromise', '23C'], ['totalPenalties', '23D'], ['amountPayable', '24'],
	['taxPayment', '25A'], ['penaltyPayment', '25B'], ['paymentMadeToday', '25C'], ['balanceToCarry', '26']
] as const;

function amountText(value: number) {
	if (Math.abs(value) >= 1_000_000_000_000 || Math.round(value * 100) / 100 !== value) {
		throw new Error('An amount on Form 2200-A exceeds the installer’s limits or uses more than two decimal places.');
	}
	const [whole, cents] = value.toFixed(2).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
}

function nativeRoundDown(value: number) {
	const [whole, fraction = ''] = String(Number(value.toPrecision(14))).split('.');
	return Number(whole + '.' + fraction.padEnd(2, '0').slice(0, 2));
}

function readSchedule(values: Values, rateYear: number) {
	const entries = new Map<string, { exempt: number; taxable: number; due: number; rawDue: number }>();
	const count = businessTaxRowCount(values, schedule + 'count', 0);
	for (let row = 1; row <= count; row++) {
		const field = (name: string) => values[`${schedule}${row}:${name}`] ?? '';
		const atc = field('atc');
		const slot = products.find(([code]) => code === atc);
		const rate = slot?.[3][rateYear];
		const percent = atc === 'XA035';
		if (rate === undefined || moneyValue(field('effectiveRate')) !== rate * (percent ? 100 : 1)
			|| ['bottles', 'bulk'].includes(field('calculationMethod')) || entries.has(atc)) {
			throw new Error(`Schedule 1 row ${row} needs a unique, compatible fixed installer rate and a directly entered base.`);
		}
		const exempt = moneyValue(field(percent ? 'exemptValue' : 'exemptQuantity'));
		const taxable = moneyValue(field(percent ? 'taxableValue' : 'taxableQuantity'));
		const rawDue = taxable * rate;
		const due = nativeRoundDown(rawDue);
		if (due !== moneyValue(field('due'))) throw new Error(`Schedule 1 row ${row} changes the tax amount in the Form 2200-A installer.`);
		entries.set(atc, { exempt, taxable, due, rawDue });
	}
	if (Boolean(entries.get('XA035')?.taxable) !== Boolean(entries.get('XA036')?.taxable)) {
		throw new Error('Supply taxable bases for both XA035 and XA036 when returning distilled spirits.');
	}
	const rows = [...entries.values()];
	const due = nativeRoundDown(products.reduce((total, [atc]) => total + (entries.get(atc)?.rawDue ?? 0), 0));
	if (!rows.some(row => row.taxable > 0 || row.exempt > 0) || due !== moneyValue(values[prefix + 'exciseTaxDue'])) {
		throw new Error('The Form 2200-A installer requires a populated Schedule 1 with the same tax total.');
	}
	return { entries, due };
}

export function serializeAlcoholExciseSubmission(values: Values, now = new Date()) {
	const field = (name: string) => values[prefix + name] ?? '';
	const date = field('returnDate');
	if (!validDate(date)) return undefined;
	if (date < '2014-01-01' || date >= '2018-01-01' || field('paymentManner') !== 'actual') {
		throw new Error('The April 2014 Form 2200-A encoder supports compatible actual removals from 2014 through 2017.');
	}
	if (moneyValue(field('balanceToCarry')) > 0) {
		throw new Error('For electronic filing on this Form 2200-A revision, payment must cover the amount payable.');
	}
	const email = field('email') || values.txtEmail || '';
	if (!field('lineOfBusiness').trim() || !/^\d{4,6}$/.test(field('psic')) || !email.trim()) {
		throw new Error('Form 2200-A requires a line of business, PSIC code, and email address for electronic filing.');
	}
	if (!/^\d{4}$/.test(field('zipCode')) || !field('contact').trim()) {
		throw new Error('Form 2200-A requires a four-digit ZIP code and contact number for electronic filing.');
	}
	const location = (type: string) => resolveExciseSubmissionLocation(field(type + 'Region'), field(type + 'Province'), field(type + 'City'));
	const production = location('production');
	const removal = location('removal');
	if (!production || !removal) throw new Error('Select Form 2200-A installer locations for production and removal.');
	const [year, month, day] = date.split('-');
	const { entries, due } = readSchedule(values, Number(year) - 2014);
	const rows: SubmissionRecord[] = [];
	const add = (id: string, value: string | boolean) => rows.push([prefix + id, value]);
	const amended = field('amended') === 'Y';
	add('txtMonth1', month);
	add('txtDate', day);
	add('txtForYr', year);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	add('txtSheets', field('sheets') || '0');
	for (const id of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) add(id, field(id));
	for (const [source, id] of [
		['rdoCode', 'txtRDOCode'], ['registeredName', 'txtTaxPayerName'], ['registeredAddress', 'txtAddress'],
		['zipCode', 'txtZipCode'], ['contact', 'txtContactNum'], ['lineOfBusiness', 'txtLineBus'], ['psic', 'txtPSIC']
	]) add(id, field(source));
	add('txtEmailAddress', email);
	for (const [item, suffix, codes] of [['12', '', production], ['13', '1', removal]] as const) {
		['Region', 'Province', 'City'].forEach((part, i) => add(`txt${item}opt${part}${suffix}`, codes[i]));
	}
	const relief = field('relief') === 'Y';
	const basis = field('reliefBasis');
	if (relief && !['law', 'treaty'].includes(basis)) throw new Error('Choose the Form 2200-A special law or treaty relief option.');
	add('optTreaty_1', relief);
	add('optTreaty_2', !relief);
	add('lstTaxTreaty', relief ? (basis === 'law' ? '1' : '2') : '0');
	add('chkPymntManner_1', true);
	add('chkPymntManner_2', false);
	add('chkPymntManner_3', false);
	add('txt17OthMannerofPymnt', '');
	for (const [source, id] of summary) {
		if (id === '25B') add('chkPenalties', field('payPenalties') === 'Y');
		add('txtTax' + id, amountText(source === 'previousPayment' && !amended ? 0 : moneyValue(field(source))));
	}
	for (const [atc, section, index] of [...products.slice(0, 6), ['XA090', 2, 5] as const, ...products.slice(6)]) {
		const row = entries.get(atc);
		add(`xa${section}_exempt${index}`, amountText(row?.exempt ?? 0));
		add(`xa${section}_taxable${index}`, amountText(row?.taxable ?? 0));
		if (section === 1) rows.push(['CalcSubTotal' + atc, '']);
		add(`xa${section}_exciseTaxDue${index}`, amountText(row?.due ?? 0));
		if (atc === 'XA056' && Number(year) < 2017) {
			for (const column of ['exempt', 'taxable', 'exciseTaxDue']) add(`xa3_${column}XA0562`, '0.00');
		}
	}
	add('sched1Chk0', false);
	add('sched1Atc0', 'XA');
	add('sched1Desc0', '');
	add('sched1TaxBracket0', '');
	for (const name of ['AppRate', 'Exempt', 'Taxable', 'ExciseTaxDue']) add('sched1' + name + '0', '0.00');
	add('totalTaxDue', amountText(due));
	const calculators = ['XA035Bottle', 'XA035Bulk', 'XA036Bottle', 'XA036Bulk', 'XA061', 'XA062', 'XA070',
		'XA080', 'XA055', 'XA0552', 'XA056', 'XA0562', 'XA057'];
	for (const atc of calculators) rows.push(['CalcCheck' + atc, false], ['CalcSubTotal' + atc, '0.00']);
	rows.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', ''], ['driveSelectTPExport', '0']);
	for (const atc of calculators) add(`txtCtrmodalCalculator${atc}`, '0');
	const tab = '    \n            ';
	const body = rows.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2014.0`, formCode,
		returnPeriod: month + day + year + clock.format(now).replaceAll(':', '')
	};
}

import { datedExciseRate } from '$lib/forms/business-tax/excise/excise-products';
import { businessTaxRowCount, moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';

const formCode = '2200T';
const prefix = 'frm2200T:';
const schedule = prefix + 'schedule1-2:';
const manilaDate = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
});
const filingClock = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const summary = [
	['exciseTaxDue', '16'], ['broughtForward', '17A'], ['creditableExcise', '17B'],
	['totalCredits', '17C'], ['netTaxDue', '18'], ['previousPayment', '19'],
	['taxStillDue', '20'], ['surcharge', '21A'], ['interest', '21B'], ['compromise', '21C'],
	['totalPenalties', '21D'], ['amountPayable', '22'], ['taxPayment', '23A'],
	['penaltyPayment', '23B'], ['paymentMadeToday', '23C'], ['balanceToCarry', '24']
] as const;
const calculators = ['35', '36', '40', '140', '150'];

// The installed atcCodes.xml lists these at the same indexes for 2013–2017.
// The generic XT010, XT155 and XT120 editor classifications lack the data
// required to choose a legacy product or inspection slot.
const productSlots: Record<string, number> = { XT020: 3, XT035: 4, XT036: 5, XT040: 6 };
const inspectionSlots: Record<string, number> = { XT080: 0, XT090: 1, XT100: 2, XT110: 3 };
const inspectionRates: Record<string, number> = { XT080: 0.5, XT090: 0.1, XT100: 0.02, XT110: 0.03 };
const annualRates: Record<string, readonly number[]> = {
	XT020: [1.50, 1.56, 1.62, 1.68, 1.75],
	XT036: [5.00, 5.20, 5.41, 5.62, 5.85]
};
const empty = () => ({ taxable: 0, exempt: 0, due: 0 });

function amount(raw: string, label: string) {
	const value = moneyValue(raw);
	if (Math.abs(value) >= 1_000_000_000_000 || Number(moneyString(value)) !== value) {
		throw new Error(`${label} exceeds Form 2200-T’s 12-digit, two-decimal amount limit.`);
	}
	return value;
}

// string-util2014.js roundDownComputation truncates the fractional text
// after stabilizing multiplication and addition to 14 significant digits.
function roundDown(value: number) {
	const [integer, decimal = ''] = Number(value.toPrecision(14)).toString().split('.');
	return Number(integer + '.' + decimal.slice(0, 2));
}

function currency(value: number) {
	const [integer, decimal] = moneyString(value).split('.');
	return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimal;
}

function readSchedule(values: Values, date: string, actual: boolean) {
	const count = businessTaxRowCount(values, schedule + 'count', 0);
	const products = Array.from({ length: 9 }, empty);
	const inspection = Array.from({ length: 6 }, empty);
	const rates = new Map<ReturnType<typeof empty>, { rate: number; atc: string }>();
	if (!actual && count > 0) {
		throw new Error('Clear Schedule 1 to file April 2014 Form 2200-T for an advance deposit or other scheme.');
	}
	for (let i = 1; i <= count; i++) {
		const field = (name: string) => values[`${schedule}${i}:${name}`] ?? '';
		const atc = field('atc');
		const slot = products[productSlots[atc]] ?? inspection[inspectionSlots[atc]];
		if (!slot) throw new Error(`${atc || 'This entry'} has no unambiguous April 2014 Form 2200-T schedule slot.`);
		const rate = annualRates[atc]?.[Number(date.slice(0, 4)) - 2013]
			?? datedExciseRate(formCode, atc, date) ?? inspectionRates[atc];
		if (rate !== moneyValue(field('effectiveRate'))) {
			throw new Error(`${atc} must use the installed Form 2200-T tariff rate for the entered date.`);
		}
		const valuation = atc === 'XT035';
		const taxable = amount(field(valuation ? 'taxableValue' : 'taxableQuantity'), atc + ' taxable base');
		const exempt = amount(field(valuation ? 'exemptValue' : 'exemptQuantity'), atc + ' exempt base');
		const due = amount(field('due'), atc + ' tax due');
		const multiplier = valuation ? rate / 100 : rate;
		if (taxable < 0 || exempt < 0 || roundDown(taxable * multiplier) !== due) {
			throw new Error(`${atc} differs from the Form 2200-T installer’s round-down calculation.`);
		}
		slot.taxable += taxable;
		slot.exempt += exempt;
		slot.due += due;
		rates.set(slot, { rate: multiplier, atc });
	}
	for (const [slot, { rate, atc }] of rates) {
		if (slot.exempt >= 1_000_000_000_000 || slot.taxable >= 1_000_000_000_000
			|| roundDown(slot.taxable * rate) !== roundDown(slot.due)) {
			throw new Error(`${atc} cannot be combined into its fixed Form 2200-T slot without changing the tax due.`);
		}
	}
	if (Boolean(products[4].taxable) !== Boolean(products[5].taxable)) {
		throw new Error('The installer requires both cigar tax bases, XT035 and XT036.');
	}
	const rows = [...products, ...inspection];
	if (actual && rows.every(row => !row.taxable && !row.exempt)) {
		throw new Error('Enter a taxable or exempt Schedule 1 entry for Form 2200-T actual removal.');
	}
	const due = roundDown(rows.reduce((sum, row) => sum + row.due, 0));
	if (due !== moneyValue(values[schedule + 'total']) || due !== moneyValue(values[prefix + 'exciseTaxDue'])) {
		throw new Error('The Form 2200-T installer cannot represent the entered Schedule 1 total.');
	}
	return { products, inspection, due };
}

export function serializeLegacyTobaccoExciseSubmission(values: Values, now = new Date()) {
	const field = (name: string) => values[prefix + name] ?? '';
	const date = field('returnDate');
	const manner = field('paymentManner');
	if (!validDate(date) || !['actual', 'deposit', 'other'].includes(manner)) return undefined;
	const actual = manner === 'actual';
	const other = manner === 'other';
	const [year, month, day] = date.split('-');
	if (actual && (year < '2013' || year > '2017')) {
		throw new Error('April 2014 Form 2200-T electronic filing supports the installed 2013 through 2017 removal rates.');
	}
	const penalties = moneyValue(field('totalPenalties'));
	const payPenalties = penalties > 0 && field('payPenalties') === 'Y';
	if (!actual) {
		if (date !== manilaDate.format(now)) throw new Error('The April 2014 Form 2200-T installer dates advance payments today.');
		if (moneyValue(field('taxPayment')) <= 0 || penalties !== 0) {
			throw new Error('Enter a positive advance payment without penalties for April 2014 Form 2200-T electronic filing.');
		}
	}
	const otherManner = other ? field('otherPaymentManner').trim() : '';
	if (other && (!otherManner || otherManner.length > 50)) {
		throw new Error('Enter an other payment scheme of at most 50 characters for April 2014 Form 2200-T electronic filing.');
	}
	const amended = field('amended') === 'Y';
	const relief = field('relief') === 'Y';
	const basis = field('reliefBasis').trim().toLowerCase();
	const treaty = !relief ? '0'
		: ['1', 'law', 'special law'].includes(basis) ? '1'
		: ['2', 'treaty', 'international tax treaty'].includes(basis) ? '2' : '';
	if (!treaty) throw new Error('Specify Special Law or International Tax Treaty for Form 2200-T tax relief.');
	const { products, inspection, due } = readSchedule(values, date, actual);
	if (moneyValue(field('balanceToCarry')) > 0) {
		throw new Error('The Form 2200-T installer requires payment to cover the remaining balance.');
	}

	const rows: SubmissionRecord[] = [];
	const add = (id: string, value: string | boolean) => rows.push([prefix + id, value]);
	add('txtMonth1', month);
	add('txtDate', day);
	add('txtForYr', year);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	add('txtSheets', field('sheets') || '0');
	for (const id of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) add(id, field(id));
	add('txtRDOCode', field('rdoCode'));
	for (const [source, destination, max, uppercase] of [
		['registeredName', 'taxpayerName', 70, true], ['registeredAddress', 'txtAddress', 70, true],
		['zipCode', 'txtZipCode', 4, false], ['contact', 'txtTelNum', 20, false],
		['lineOfBusiness', 'txtLineBus', 30, true], ['psic', 'txtPSIC', 6, false],
		['email', 'txtEmailAddress', 60, false]
	] as const) {
		const value = field(source).trim();
		if (!value || value.length > max) throw new Error(`Enter a Form 2200-T ${source} of at most ${max} characters.`);
		add(destination, uppercase ? value.toUpperCase() : value);
	}
	if (!/^\d{4}$/.test(field('zipCode').trim()) || !/^\d{4,6}$/.test(field('psic').trim())) {
		throw new Error('Enter a four-digit ZIP code and a four- to six-digit PSIC for Form 2200-T electronic filing.');
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field('email').trim())) {
		throw new Error('Enter a valid item 11 email address for Form 2200-T electronic filing.');
	}
	for (const [kind, suffix] of [['production', ''], ['removal', '1']] as const) {
		const codes = resolveExciseSubmissionLocation(field(kind + 'Region'), field(kind + 'Province'), field(kind + 'City'));
		if (!codes) throw new Error(`Select a ${kind} location from the Form 2200-T location list.`);
		['Region', 'Province', 'City'].forEach((part, i) => rows.push([`frm2200Topt${part}${suffix}`, codes[i]]));
	}
	add('optTreaty_1', relief);
	add('optTreaty_2', !relief);
	add('lstTaxTreaty', treaty);
	add('chkPymntManner_1', actual);
	add('chkPymntManner_2', !actual);
	add('chkPymntManner_3', other);
	add('txtOthMannerofPymnt', otherManner);
	for (const [source, destination] of summary) {
		if (source === 'penaltyPayment') add('PayPenalties', payPenalties);
		add('txtTax' + destination, currency(amount(source === 'previousPayment' && !amended ? '' : field(source), source)));
	}

	for (const [kind, slots] of [['Pro', products], ['Ins', inspection]] as const) {
		slots.forEach((row, index) => {
			add(`txt${kind}Exempt${index}`, currency(row.exempt));
			add(`txt${kind}Taxable${index}`, currency(row.taxable));
			add(`txt${kind}BasicTaxDue${index}`, currency(row.due));
		});
	}
	add('sched1Chk0', false);
	add('txtsched1Atc0', 'XT');
	add('txtsched1Desc0', '');
	add('txtsched1TaxBracket0', '');
	for (const name of ['AppTaxRate', 'Exempt', 'Taxable', 'BasicTaxDue']) add(`txtsched1${name}0`, '0.00');
	add('totalTaxDue', currency(due));
	for (const xt of calculators) add(`txtmodalCalculatorXT${xt}DateComputed`, '');
	for (const xt of calculators) add(`txtCtrmodalCalculatorXT${xt}`, '0');
	for (const xt of calculators) {
		add(`chkXT${xt}SelectAll`, false);
		add(`txtXT${xt}Total`, xt === '35' ? '0.00' : '0');
	}
	rows.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', ''],
		['driveSelectTPExport', '0']);

	const tab = '\t\n            ';
	const body = rows.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2014.0`,
		formCode,
		returnPeriod: month + day + year + filingClock.format(now).replaceAll(':', '')
	};
}

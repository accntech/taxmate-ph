import { legacyPetroleumRates } from '$lib/forms/business-tax/excise/excise-products';
import { businessTaxRowCount, moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';

const formCode = '2200P';
const prefix = 'frm2200P:';

const filingClock = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

const fields = [
	['exciseTaxDue', '16'], ['broughtForward', '17A'], ['creditableExcise', '17B'],
	['totalCredits', '17C'], ['netTaxDue', '18'], ['previousPayment', '19'], ['taxStillDue', '20'],
	['surcharge', '21A'], ['interest', '21B'], ['compromise', '21C'], ['totalPenalties', '21D'],
	['amountPayable', '22'], ['taxPayment', '23A'], ['penaltyPayment', '23B'],
	['paymentMadeToday', '23C'], ['balanceToCarry', '24']
] as const;

// Input blur validation and the installer wire currency limits.
function rawAmount(value: string, label: string) {
	const amount = moneyValue(value);
	if (Math.abs(amount) >= 1_000_000_000_000 || Number(moneyString(amount)) !== amount) {
		throw new Error(`${label} exceeds Form 2200-P’s 12-digit, two-decimal amount limit.`);
	}
	return amount;
}

function currency(amount: number) {
	const [whole, decimal] = moneyString(amount).split('.');
	if (whole.replace('-', '').length > 12) throw new Error('An amount exceeds the Form 2200-P limit.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimal;
}

// getStaticATC, BIR-Form2200P.hta. Preserve the installed slot order, including
// XP105, which has no dedicated choice in TaxMate’s legacy editor.
const fixedCodes = [
	'XP010', 'XP020', 'XP030', 'XP040', 'XP050', 'XP060', 'XP070', 'XP080', 'XP085',
	'XP090', 'XP100', 'XP105', 'XP110', 'XP120', 'XP130', 'XP131', 'XP140', 'XP150',
	'XP160', 'XP165', 'XP170', 'XP180', 'XP190', 'XP200', 'XP210', 'XP220'
];
const quantities = [
	['local', 'Locally'], ['imported', 'Imported'], ['taxable', 'TaxRem'],
	['taxPaid', 'TaxPaid'], ['underbond', 'Underbond'], ['exports', 'Exports'],
	['otherExempt', 'Others'], ['taxFree', 'Conditional'], ['due', 'BasicTaxDue']
] as const;
type Schedule = Record<(typeof quantities)[number][0], number>;
type Other = Schedule & { atc: string; description: string; unit: string; rate: number; place: string };

const empty = (): Schedule => ({
	local: 0, imported: 0, taxable: 0, taxPaid: 0, underbond: 0, exports: 0,
	otherExempt: 0, taxFree: 0, due: 0
});

function readSchedule(values: Values, removalAddress: string) {
	const count = businessTaxRowCount(values, prefix + 'schedule1:count', 0);
	const fixed = fixedCodes.map(empty);
	const other: Other[] = [];

	for (let i = 1; i <= count; i++) {
		const field = (name: string) => values[`${prefix}schedule1:${i}:${name}`] ?? '';
		const atc = field('atc');
		const rate = rawAmount(field('effectiveRate'), `Schedule 1 row ${i} rate`);
		const place = field('place').trim();
		const row = Object.fromEntries(quantities.map(([key]) => [key, rawAmount(field(key), `Schedule 1 row ${i} ${key}`)])) as Schedule;
		if (atc === 'other') {
			const code = field('otherAtc').trim().toUpperCase();
			const description = field('otherDescription').trim();
			const unit = field('otherUnit').trim();
			if (!/^XP\d{3}$/.test(code) || fixedCodes.includes(code) || !description || !unit || rate <= 0 || place.length > 25
				|| moneyString(row.taxable * rate) !== moneyString(row.due)) {
				throw new Error(`Schedule 1 row ${i} cannot be represented by the Form 2200-P Other schedule.`);
			}
			other.push({ ...row, atc: code, description, unit, rate, place });
			continue;
		}
		const slot = fixedCodes.indexOf(atc);
		if (slot < 0 || legacyPetroleumRates[atc] !== rate) {
			throw new Error(`The Form 2200-P installer cannot represent the selected ${atc || 'petroleum product'} rate.`);
		}
		if (atc === 'XP020' && Object.values(row).some(value => value !== 0)) {
			throw new Error('Form 2200-P draft greases use kilograms, but the fixed installer slot uses litres.');
		}
		if (place && (!row.local || place !== removalAddress)) {
			throw new Error(`The ${atc} installer row can only use the return’s removal address for locally produced goods.`);
		}
		for (const [key] of quantities) fixed[slot][key] += row[key];
	}

	fixed.forEach((row, i) => {
		const rate = legacyPetroleumRates[fixedCodes[i]] ?? 0;
		if (moneyString(row.taxable * rate) !== moneyString(row.due)) {
			throw new Error(`The Form 2200-P installer calculation would change the ${fixedCodes[i]} amount due.`);
		}
	});
	const due = [...fixed, ...other].reduce((total, row) => total + row.due, 0);
	if (moneyString(due) !== moneyString(moneyValue(values[prefix + 'schedule1:total']))) {
		throw new Error('The Form 2200-P installer cannot represent the entered Schedule 1 total.');
	}
	return { fixed, other, due };
}

export function serializePetroleumExciseSubmission(values: Values, now = new Date()) {
	const field = (name: string) => values[prefix + name] ?? '';
	const date = field('returnDate');
	if (!validDate(date)) return undefined;
	const [year, month, day] = date.split('-');
	// RA 9337's historical rates took effect November 1, 2005 (G.R. No.
	// 190872, note 25). TRAIN's petroleum rates apply from January 1, 2018.
	if (date < '2005-11-01' || date >= '2018-01-01') {
		throw new Error('Form 2200-P historical rates can be sent only for periods from November 2005 through December 2017.');
	}
	// The installer disables the month control in deposit mode after setting
	// its zero-based index to getMonth() + 1 on a January–December selector.
	if (field('paymentManner') !== 'actual') {
		throw new Error('Form 2200-P electronic filing supports actual removal only. The installer changes the entered return month when preparing an advance deposit.');
	}
	const amended = field('amended') === 'Y';
	const relief = field('relief') === 'Y';
	const place = (kind: 'production' | 'removal') => {
		const address = field(kind + 'Address').trim();
		if (!address || address.length > 60) {
			throw new Error(`Enter a ${kind} address of at most 60 characters for Form 2200-P electronic filing.`);
		}
		const codes = resolveExciseSubmissionLocation(field(kind + 'Region'), field(kind + 'Province'), field(kind + 'City'), '129800000');
		if (!codes) throw new Error(`Select a ${kind} location that appears in the eBIRForms Form 2200-P location list.`);
		return { codes, address };
	};
	const production = place('production');
	const removal = place('removal');
	const basis = field('reliefBasis').trim().toLowerCase();
	const treaty = !relief ? '0'
		: ['1', 'law', 'special law'].includes(basis) ? '1'
		: ['2', 'treaty', 'international tax treaty'].includes(basis) ? '2' : '';
	if (!treaty) throw new Error('Specify Special Law or International Tax Treaty for Form 2200-P tax relief.');
	const { fixed, other, due } = readSchedule(values, removal.address);
	if (moneyValue(field('balanceToCarry')) > 0) {
		throw new Error('The Form 2200-P installer requires the balance carried over to be zero or less.');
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
	for (const [source, destination] of [
		['lineOfBusiness', 'txtLineBus'], ['registeredName', 'taxpayerName'], ['contact', 'txtTelNum'],
		['registeredAddress', 'txtAddress'], ['zipCode', 'txtZipCode']
	]) add(destination, field(source));
	for (const [suffix, location, addressId] of [['', production, 'txtPlaceofProd'], ['1', removal, 'txtPlaceofRem']] as const) {
		['Region', 'Province', 'City'].forEach((part, i) => rows.push([`frm2200Popt${part}${suffix}`, location.codes[i]]));
		add(addressId, location.address);
	}
	add('optTreaty_1', relief);
	add('optTreaty_2', !relief);
	add('lstTaxTreaty', treaty);
	add('chkPymntManner_1', true);
	add('chkPymntManner_2', false);
	add('txtOthMannerofPymnt', '');

	for (const [source, destination] of fields) {
		if (source === 'penaltyPayment') add('PayPenalties', field('payPenalties') === 'Y' && moneyValue(field('totalPenalties')) > 0);
		const value = source === 'previousPayment' && !amended ? '' : field(source);
		add('txtTax' + destination, currency(rawAmount(value, source)));
	}

	fixed.forEach((row, i) => {
		add('txtPlaceOfRemoval' + i, row.local ? removal.address : '');
		for (const [source, destination] of quantities) add('txt' + destination + i, currency(row[source]));
	});
	const extras = other.length ? other : [{ ...empty(), atc: '', description: '', unit: '', rate: 0, place: '' }];
	extras.forEach((row, i) => {
		add('sched1Chk' + i, false);
		add('txtsched1Atc' + i, row.atc);
		add('txtsched1Desc' + i, row.description);
		add('txtsched1UnitOfMeasure' + i, row.unit);
		add('txtsched1AppRate' + i, currency(row.rate));
		add('txtsched1PlaceOfRemoval' + i, row.place);
		for (const [source, destination] of quantities) {
			add('txtsched1' + destination + i, !row.atc && source === 'taxable' ? '' : currency(row[source]));
		}
	});
	add('totalTaxDue', currency(due));
	rows.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', ''],
		['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const tab = '\t\n            ';
	const body = rows.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2012.0`,
		formCode,
		returnPeriod: month + day + year + filingClock.format(now).replaceAll(':', '')
	};
}

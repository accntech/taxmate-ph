import { automobiles, nonEssential } from '$lib/forms/business-tax/excise/excise-products';
import { businessTaxRowCount, moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';

const formCode = '2200AN';
const prefix = 'frm2200AN:';

// The 7.9.6.2 atcCodes.xml ordered rows for form 2200AN include four
// different hybrid brackets sharing one ATC. Their empty slots still serialize.
const automobileSlots = [
	'XG021', 'XG022', 'XG023', 'XG024', 'XG031', 'XG032', 'XG033', 'XG034',
	'XG041', 'XG042', 'XG043', 'XG044', 'XG051', 'XG052', 'XG053', 'XG054', 'XG055',
	'XG061', 'XG062', 'XG063', 'XG064', 'XG065', 'XG065', 'XG065', 'XG065', 'XG068'
];
const automobileProducts = automobiles(false);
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

const scheduleFields = ['exemptUnits', 'taxableUnits', 'exemptValue', 'taxableValue', 'due'] as const;
type Schedule = Record<(typeof scheduleFields)[number], number>;
type Other = Schedule & { atc: string; detail: string; rate: number };

const empty = (): Schedule => ({ exemptUnits: 0, taxableUnits: 0, exemptValue: 0, taxableValue: 0, due: 0 });

// Input blur validation and the installer wire currency limits.
function rawAmount(value: string, label: string) {
	const amount = moneyValue(value);
	if (Math.abs(amount) >= 1_000_000_000_000 || Number(moneyString(amount)) !== amount) {
		throw new Error(`${label} exceeds Form 2200-AN’s 12-digit, two-decimal amount limit.`);
	}
	return amount;
}

function currency(amount: number) {
	const [whole, decimal] = moneyString(amount).split('.');
	if (whole.replace('-', '').length > 12) throw new Error('An amount exceeds the Form 2200-AN limit.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimal;
}

function verifyAutomobileAmount(row: Schedule, slot: number, date: string) {
	const product = automobileProducts.find(({ code }) => code === automobileSlots[slot]);
	// RMC 60-2003 Q1 established October 4, 2003 as the RA 9224 bracket start.
	// The TRAIN brackets apply from January 1, 2018. The legacy editor models
	// only the RA 9224 automobile brackets.
	if (date < '2003-10-04' || date >= '2018-01-01' || !product) {
		throw new Error('Form 2200-AN historical automobile brackets can be used from October 4, 2003 through 2017.');
	}
	if ((row.taxableUnits === 0) !== (row.taxableValue === 0)) {
		throw new Error('Enter taxable units and value together on the Form 2200-AN automobile schedule.');
	}
	if (!row.taxableUnits) return;
	const min = product.minimum ?? 0;
	const rate = product.rate ?? 0;
	const price = row.taxableValue / row.taxableUnits;
	if (price <= min || price > (product.maximum ?? Infinity)) {
		throw new Error(`The taxable price is outside the ${product.code} bracket in the Form 2200-AN installer.`);
	}
	const tax = min === 0 ? row.taxableValue * rate / 100
		: Number(((product.base ?? 0) + (price - min) * rate / 100).toFixed(2)) * row.taxableUnits;
	if (moneyString(tax) !== moneyString(row.due)) {
		throw new Error(`The Form 2200-AN installer calculation would change the ${product.code} amount due.`);
	}
}

function readSchedule(values: Values, actual: boolean, date: string) {
	const count = actual ? businessTaxRowCount(values, prefix + 'schedule1:count', 0) : 0;
	const autos = automobileSlots.map(empty);
	const goods = nonEssential.map(empty);
	const other: Other[] = [];
	const usedSlots = new Set<string>();

	for (let i = 1; i <= count; i++) {
		const field = (name: string) => values[`${prefix}schedule1:${i}:${name}`] ?? '';
		const atc = field('atc');
		const rate = rawAmount(field('effectiveRate'), `Schedule 1 row ${i} tax rate`);
		const row = Object.fromEntries(scheduleFields.map(name => [name, rawAmount(field(name), `Schedule 1 row ${i} ${name}`)])) as Schedule;
		if (atc === 'other') {
			const code = field('otherAtc').trim().toUpperCase();
			const description = field('otherDescription').trim();
			const bracket = field('otherUnit').trim();
			if (!/^XG\d{3}$/.test(code) || automobileSlots.includes(code) || nonEssential.some(item => item.code === code)
				|| !description || !bracket || rate <= 0 || row.taxableValue <= 0
				|| moneyString(row.taxableValue * rate / 100) !== moneyString(row.due)) {
				throw new Error(`Schedule 1 row ${i} cannot be represented by the Form 2200-AN Other schedule.`);
			}
			other.push({ ...row, atc: code, detail: `${description} (${bracket})`, rate });
			continue;
		}
		// Each fixed slot has one unit-price bracket. Multiple saved rows can
		// only share it when the combined calculation yields the same amount.
		const car = automobileSlots.indexOf(atc);
		const good = nonEssential.findIndex(item => item.code === atc);
		const fixedRate = car < 0 ? nonEssential[good]?.rate : automobileProducts.find(item => item.code === atc)?.rate;
		if (fixedRate !== rate) {
			throw new Error(`The Form 2200-AN installer cannot represent the selected ${atc || 'product'} rate.`);
		}
		const slot = car >= 0 ? autos[car] : goods[good];
		for (const name of scheduleFields) slot[name] += row[name];
		usedSlots.add(atc);
	}
	autos.forEach((row, i) => {
		const atc = automobileSlots[i];
		if (!usedSlots.has(atc)) return;
		verifyAutomobileAmount(row, i, date);
	});
	goods.forEach((row, i) => {
		if (moneyString((nonEssential[i].rate ?? 0) / 100 * row.taxableValue) !== moneyString(row.due)) {
			throw new Error('The Form 2200-AN installer calculation would change the non-essential goods amount due.');
		}
	});
	const due = [...autos, ...goods, ...other].reduce((total, row) => total + row.due, 0);
	if (moneyString(due) !== moneyString(moneyValue(values[prefix + 'schedule1:total']))) {
		throw new Error('The Form 2200-AN installer cannot represent the entered Schedule 1 total.');
	}
	return { autos, goods, other, due };
}

export function serializeAutomobileExciseSubmission(values: Values, now = new Date()) {
	const field = (name: string) => values[prefix + name] ?? '';
	const date = field('returnDate');
	if (!validDate(date)) return undefined;
	const [year, month, day] = date.split('-');
	const manner = field('paymentManner');
	if (!['actual', 'deposit', 'other'].includes(manner)) return undefined;
	const actual = manner === 'actual';
	const amended = field('amended') === 'Y';
	const relief = field('relief') === 'Y';
	const place = (kind: 'production' | 'removal') => {
		const address = field(kind + 'Address').trim();
		if (!address || address.length > 60) {
			throw new Error(`Enter a ${kind} address of at most 60 characters for Form 2200-AN electronic filing.`);
		}
		const codes = resolveExciseSubmissionLocation(field(kind + 'Region'), field(kind + 'Province'), field(kind + 'City'), '129800000');
		if (!codes) throw new Error(`Select a ${kind} location that appears in the eBIRForms Form 2200-AN location list.`);
		return { codes, address };
	};
	const production = place('production');
	const removal = place('removal');
	const basis = field('reliefBasis').trim().toLowerCase();
	const treaty = !relief ? '0'
		: ['1', 'law', 'special law'].includes(basis) ? '1'
		: ['2', 'treaty', 'international tax treaty'].includes(basis) ? '2' : '';
	if (!treaty) throw new Error('Specify Special Law or International Tax Treaty for Form 2200-AN tax relief.');
	const { autos, goods, other, due } = readSchedule(values, actual, date);
	if (moneyValue(field('balanceToCarry')) > 0) {
		throw new Error('The Form 2200-AN installer requires the balance carried over to be zero or less.');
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
		['lineOfBusiness', 'txtLineBus'], ['registeredName', 'txtTaxpayerName'], ['contact', 'txtTelNum'],
		['registeredAddress', 'txtAddress'], ['zipCode', 'txtZipCode']
	]) add(destination, field(source));
	for (const [suffix, location, addressId] of [['', production, 'txtPlaceofProd'], ['1', removal, 'txtPlaceofRem']] as const) {
		['Region', 'Province', 'City'].forEach((part, i) => rows.push([`frm2200ANopt${part}${suffix}`, location.codes[i]]));
		add(addressId, location.address);
	}
	add('optTreaty_1', relief);
	add('optTreaty_2', !relief);
	add('lstTaxTreaty', treaty);
	add('chkPymntManner_1', actual);
	add('chkPymntManner_2', !actual);
	add('txtOthMannerofPymnt', manner === 'other' ? field('otherPaymentManner') : '');

	for (const [source, destination] of fields) {
		if (source === 'penaltyPayment') add('PayPenalties', field('payPenalties') === 'Y' && moneyValue(field('totalPenalties')) > 0);
		const value = source === 'previousPayment' && !amended ? '' : field(source);
		add('txtTax' + destination, currency(rawAmount(value, source)));
	}

	for (const [section, entries] of [[1, autos], [2, goods]] as const) {
		entries.forEach((row, i) => {
			const stem = 'listSched1x' + section;
			add(stem + 'B' + i, row.exemptUnits ? currency(row.exemptUnits) : '0');
			// The Category 2 taxable-unit input has this short ID in the shipped HTML.
			add(section === 1 ? stem + 'C' + i : String(i), row.taxableUnits ? currency(row.taxableUnits) : '0');
			add(stem + 'D' + i, currency(row.exemptValue));
			add(stem + 'E' + i, currency(row.taxableValue));
			add(stem + 'Due' + i, currency(row.due));
		});
	}
	const extras = other.length ? other : [{ ...empty(), atc: '', detail: '', rate: 0 }];
	extras.forEach((row, i) => {
		add('sched1Chk' + i, false);
		add('sched1Atc' + i, row.atc);
		add('sched1Other' + i, row.detail);
		add('sched1TaxRate' + i, currency(row.rate));
		add('sched1ExemptA' + i, row.exemptUnits ? currency(row.exemptUnits) : '');
		add('sched1TaxableA' + i, row.taxableUnits ? currency(row.taxableUnits) : '');
		add('sched1ExemptB' + i, currency(row.exemptValue));
		add('sched1TaxableB' + i, currency(row.taxableValue));
		add('sched1ExciseTaxDue' + i, currency(row.due));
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

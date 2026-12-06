import { businessTaxRowCount, moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';

const formCode = '2200M';
const prefix = 'frm2200M:';
const manilaDate = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
});
const filingClock = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

const summary = [
	['exciseTaxDue', '17'], ['broughtForward', '18A'], ['creditableExcise', '18B'],
	['totalCredits', '18C'], ['netTaxDue', '19'], ['previousPayment', '20'],
	['taxStillDue', '21'], ['surcharge', '22A'], ['interest', '22B'], ['compromise', '22C'],
	['totalPenalties', '22D'], ['amountPayable', '23'], ['taxPayment', '24A'],
	['penaltyPayment', '24B'], ['paymentMadeToday', '24C'], ['balanceToCarry', '25']
] as const;
const columns = [
	['taxableVolume', 'A'], ['exemptVolume', 'B'], ['localTaxableValue', 'C'],
	['localExemptValue', 'D'], ['effectiveRate', 'E'], ['localDue', 'F'],
	['importedTaxableValue', 'G'], ['importedExemptValue', 'H'], ['importedRate', 'I'],
	['importedDue', 'J'], ['adjustment', 'K'], ['due', 'L']
] as const;
type Schedule = Record<(typeof columns)[number][0], number>;
type Mineral = Schedule & { place: string };
type Other = Mineral & { atc: string; description: string };
const fixedCodes: readonly string[] = ['XM010', 'XM020', 'XM030', 'XM040', 'XM050', 'XM051'];
const provisionalRates = [10, 2, 2, 2, 3, 0];
const empty = (): Mineral => ({
	taxableVolume: 0, exemptVolume: 0, localTaxableValue: 0, localExemptValue: 0,
	effectiveRate: 0, localDue: 0, importedTaxableValue: 0, importedExemptValue: 0,
	importedRate: 0, importedDue: 0, adjustment: 0, due: 0, place: ''
});

function amount(value: string, label: string) {
	const result = moneyValue(value);
	if (Math.abs(result) >= 1_000_000_000_000 || Number(moneyString(result)) !== result) {
		throw new Error(`${label} exceeds Form 2200-M’s 12-digit, two-decimal amount limit.`);
	}
	return result;
}

// string-util.js formatCurrency rounds the magnitude before applying the sign.
function installerRound(value: number) {
	return Math.sign(value) * Math.floor(Math.abs(value) * 100 + 0.50000000001) / 100;
}

function currency(value: number) {
	const [whole, decimal] = moneyString(installerRound(value)).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimal;
}

function checkTax(row: Schedule, provisional: number, final: number, atc: string) {
	if (installerRound(row.localDue) !== installerRound(provisional)
		|| installerRound(row.importedDue) !== installerRound(final)
		|| installerRound(row.due) !== installerRound(row.localDue + row.importedDue + row.adjustment)) {
		throw new Error(`${atc} has a Schedule 1 amount that differs from the Form 2200-M installer calculation.`);
	}
}

function readSchedule(values: Values, actual: boolean, removalAddress: string) {
	const count = businessTaxRowCount(values, prefix + 'schedule1:count', 0);
	const fixed = fixedCodes.map(empty);
	const other: Other[] = [];
	if (!actual && count > 0) {
		throw new Error('Clear Schedule 1 to file Form 2200-M for an advance deposit or other payment scheme.');
	}

	for (let i = 1; i <= count; i++) {
		const field = (name: string) => values[`${prefix}schedule1:${i}:${name}`] ?? '';
		const atc = field('atc');
		const row = Object.fromEntries(columns.map(([key]) => [key, amount(field(key), `Schedule 1 row ${i} ${key}`)])) as Schedule;
		const place = field('place').trim();
		if (atc === 'other' || atc === 'XM060') {
			const code = (atc === 'other' ? field('otherAtc') : atc).trim().toUpperCase();
			const description = field(atc === 'other' ? 'otherDescription' : 'description').trim();
			const unit = field(atc === 'other' ? 'otherUnit' : 'unit').trim();
			if (!/^XM[A-Z0-9]{3}$/.test(code) || fixedCodes.includes(code) || !description || !unit
				|| row.effectiveRate < 0 || row.importedRate < 0) {
				throw new Error(`Schedule 1 row ${i} cannot be represented by the Form 2200-M Other schedule.`);
			}
			checkTax(row, row.localTaxableValue * row.effectiveRate / 100, row.importedTaxableValue * row.importedRate / 100, code);
			other.push({ ...row, atc: code, description: `${description} (${unit})`, place });
			continue;
		}
		const index = fixedCodes.indexOf(atc);
		if (index < 0 || row.effectiveRate !== provisionalRates[index]
			|| (field('importedRate').trim() && row.importedRate !== provisionalRates[index])) {
			throw new Error(`The Form 2200-M installer cannot represent the selected ${atc || 'mineral product'} rate.`);
		}
		const slot = fixed[index];
		const extractionPlace = place || (row.taxableVolume ? removalAddress : '');
		if (slot.place && extractionPlace && slot.place !== extractionPlace) {
			throw new Error(`The Form 2200-M installer has one extraction place for ${atc}.`);
		}
		slot.place ||= extractionPlace;
		for (const [key] of columns) slot[key] += row[key];
	}

	// The installed computeF/computeJ functions populate different columns
	// for different fixed ATCs. Require each column to agree with the draft.
	fixed.forEach((row, index) => {
		const provisional = index >= 2 && index <= 4 ? row.localTaxableValue * (provisionalRates[index] / 100) : 0;
		const final = index === 0 ? row.taxableVolume * 10 : index === 1 ? row.importedTaxableValue * 0.02 : 0;
		checkTax(row, provisional, final, fixedCodes[index]);
	});
	const due = installerRound([...fixed, ...other].reduce((sum, row) => sum + row.due, 0));
	if (due !== moneyValue(values[prefix + 'schedule1:total']) || due !== moneyValue(values[prefix + 'exciseTaxDue'])) {
		throw new Error('The Form 2200-M installer cannot represent the entered Schedule 1 total.');
	}
	return { fixed, other, due };
}

export function serializeMineralExciseSubmission(values: Values, now = new Date()) {
	const field = (name: string) => values[prefix + name] ?? '';
	const date = field('returnDate');
	const manner = field('paymentManner');
	if (!validDate(date) || !['actual', 'deposit', 'other'].includes(manner)) return undefined;
	const [year, month, day] = date.split('-');
	const actual = manner === 'actual';
	// RA 9337's mineral provisions took effect November 1, 2005. TRAIN
	// changed the applicable mineral rates from January 1, 2018.
	if (actual && (date < '2005-11-01' || date >= '2018-01-01')) {
		throw new Error('Form 2200-M historical rates can be sent only for periods from November 2005 through December 2017.');
	}
	if (!actual && date !== manilaDate.format(now)) {
		throw new Error('The Form 2200-M installer dates advance deposits and other payment schemes today.');
	}
	if (manner === 'deposit' && moneyValue(field('taxPayment')) <= 0) {
		throw new Error('Enter a positive advance deposit for Form 2200-M electronic filing.');
	}
	const otherManner = manner === 'other' ? field('otherPaymentManner').trim() : '';
	if (manner === 'other' && (!otherManner || otherManner.length > 50)) {
		throw new Error('Enter an other payment scheme of at most 50 characters for Form 2200-M electronic filing.');
	}
	const amended = field('amended') === 'Y';
	const quarterly = field('quarterly') === 'Y';
	const relief = field('relief') === 'Y';
	const place = (kind: 'production' | 'removal') => {
		const address = field(kind + 'Address').trim();
		if (!address || address.length > 60) {
			throw new Error(`Enter a ${kind} address of at most 60 characters for Form 2200-M electronic filing.`);
		}
		const codes = resolveExciseSubmissionLocation(field(kind + 'Region'), field(kind + 'Province'), field(kind + 'City'), '129800000');
		if (!codes) throw new Error(`Select a ${kind} location that appears in the eBIRForms Form 2200-M location list.`);
		return { codes, address };
	};
	const production = place('production');
	const removal = place('removal');
	const basis = field('reliefBasis').trim().toLowerCase();
	const treaty = !relief ? '0'
		: ['1', 'law', 'special law'].includes(basis) ? '1'
		: ['2', 'treaty', 'international tax treaty'].includes(basis) ? '2' : '';
	if (!treaty) throw new Error('Specify Special Law or International Tax Treaty for Form 2200-M tax relief.');
	const { fixed, other, due } = readSchedule(values, actual, removal.address);
	if (moneyValue(field('balanceToCarry')) > 0) {
		throw new Error('The Form 2200-M installer requires the balance carried over to be zero or less.');
	}

	const rows: SubmissionRecord[] = [];
	const add = (id: string, value: string | boolean) => rows.push([prefix + id, value]);
	add('txtMonth1', month);
	add('txtDate', day);
	add('txtForYr', year);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	add('quarterlyRtn_1', quarterly);
	add('quarterlyRtn_2', !quarterly);
	add('txtSheets', field('sheets') || '0');
	for (const id of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) add(id, field(id));
	add('txtRDOCode', field('rdoCode'));
	for (const [source, destination, max] of [
		['lineOfBusiness', 'txtLineBus', 30], ['registeredName', 'txtTaxpayerName', 70],
		['contact', 'txtTelNum', 20], ['registeredAddress', 'txtAddress', 70], ['zipCode', 'txtZipCode', 12]
	] as const) {
		const value = field(source);
		if (value.length > max) throw new Error(`The Form 2200-M ${source} field has a ${max}-character limit.`);
		add(destination, value.toUpperCase());
	}
	for (const [suffix, location, addressId] of [['', production, 'txtPlaceofProd'], ['1', removal, 'txtPlaceofRem']] as const) {
		['Region', 'Province', 'City'].forEach((part, i) => rows.push([`frm2200Mopt${part}${suffix}`, location.codes[i]]));
		add(addressId, location.address.toUpperCase());
	}
	add('optTreaty_1', relief);
	add('optTreaty_2', !relief);
	add('lstTaxTreaty', treaty);
	add('chkPymntManner_1', actual);
	add('chkPymntManner_2', !actual);
	add('txtOthMannerofPymnt', otherManner.toUpperCase());
	for (const [source, destination] of summary) {
		if (source === 'penaltyPayment') add('PayPenalties', field('payPenalties') === 'Y');
		add('txtTax' + destination, currency(amount(source === 'previousPayment' && !amended ? '' : field(source), source)));
	}
	fixed.forEach((row, index) => {
		const slot = index + 1;
		add('txtPlaceOfExtract' + slot, row.place.toUpperCase());
		for (const [key, column] of columns) {
			if (column !== 'E' && column !== 'I') add('txt' + column + slot, currency(row[key]));
		}
	});
	const extraRows = other.length ? other : [{ ...empty(), atc: '', description: '' }];
	extraRows.forEach((row, index) => {
		add('sched1Chk' + index, false);
		add('txtsched1Atc' + index, row.atc);
		add('txtsched1Desc' + index, row.description.toUpperCase());
		add('txtsched1PlaceOfExtract' + index, row.place.toUpperCase());
		for (const [key, column] of columns) add('txtsched1' + column + index, currency(row[key]));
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

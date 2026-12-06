import { beverages } from '$lib/forms/business-tax/excise/excise-products';
import { businessTaxRowCount, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';
import { formatInstallerDate } from './stock-submission';

const formCode = '2200S';
const prefix = 'frm2200S:';
const maxAmountCents = 99_999_999_999_999;
const filingClock = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
	hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

const summaryFields = [
	['exciseTaxDue', '16'], ['broughtForward', '17A'], ['creditableExcise', '17B'],
	['totalCredits', '17C'], ['netTaxDue', '18'], ['previousPayment', '19'], ['taxStillDue', '20'],
	['surcharge', '21A'], ['interest', '21B'], ['compromise', '21C'], ['totalPenalties', '21D'],
	['amountPayable', '22'], ['taxPayment', '23A'], ['penaltyPayment', '23B'],
	['paymentMadeToday', '23C'], ['balanceToCarry', '24']
] as const;

function cents(value: string | undefined, label: string) {
	const amount = moneyValue(value);
	const result = Math.round(amount * 100);
	if (Math.abs(result) > maxAmountCents) {
		throw new Error(`${label} exceeds the eBIRForms Form 2200-S amount limit.`);
	}
	if (result / 100 !== amount) {
		throw new Error(`${label} needs at most two decimal places on eBIRForms Form 2200-S.`);
	}
	return result;
}

function numberText(value: number) {
	if (Math.abs(value) > maxAmountCents) throw new Error('An amount exceeds the eBIRForms Form 2200-S limit.');
	const [whole, decimal] = (value / 100).toFixed(2).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimal;
}

type ScheduleRow = { sales: number; volume: number; due: number };
type OtherRow = ScheduleRow & { atc: string; description: string; bracket: string; rate: number };

function beverageSchedule(values: Values, actual: boolean) {
	const count = actual ? businessTaxRowCount(values, prefix + 'schedule1:count', 0) : 0;
	const standard = beverages.map((): ScheduleRow => ({ sales: 0, volume: 0, due: 0 }));
	const additional: OtherRow[] = [];

	for (let i = 1; i <= count; i++) {
		const field = (name: string) => values[`${prefix}schedule1:${i}:${name}`] ?? '';
		const atc = field('atc');
		const sales = cents(field('salesValue'), `Schedule 1 row ${i} sales value`);
		const volume = cents(field('volume'), `Schedule 1 row ${i} volume`);
		const due = cents(field('due'), `Schedule 1 row ${i} amount due`);
		const rate = cents(field('effectiveRate'), `Schedule 1 row ${i} rate`);
		if (atc === 'other') {
			const otherAtc = field('otherAtc').trim().toUpperCase();
			const description = field('otherDescription').trim();
			const bracket = field('otherUnit').trim();
			if (!/^XB\d{3}$/.test(otherAtc) || beverages.some(product => product.code === otherAtc)
				|| !description || !bracket || rate <= 0 || rate > 99999 || volume <= 0
				|| additional.some(row => row.atc === otherAtc && row.rate === rate)) {
				throw new Error(`Schedule 1 row ${i} needs a unique, complete Form 2200-S additional ATC entry.`);
			}
			// The installer truncates each additional row's product to centavos.
			if (BigInt(due) !== (BigInt(volume) * BigInt(rate)) / 100n) {
				throw new Error(`Schedule 1 row ${i} would change the tax amount when sent through the Form 2200-S installer.`);
			}
			additional.push({ atc: otherAtc, description, bracket, rate, sales, volume, due });
			continue;
		}
		const slot = beverages.findIndex(product => product.code === atc);
		if (slot < 0 || rate !== (beverages[slot].rate ?? 0) * 100) {
			throw new Error(`The selected ${atc || 'beverage'} rate cannot be represented by the Form 2200-S installer.`);
		}
		standard[slot].sales += sales;
		standard[slot].volume += volume;
		standard[slot].due += due;
	}

	const due = [...standard, ...additional].reduce((total, row) => total + row.due, 0);
	if (due !== cents(values[prefix + 'schedule1:total'], 'Schedule 1 total')
		|| standard.some((row, i) => row.due !== row.volume * (beverages[i].rate ?? 0))) {
		throw new Error('The Form 2200-S installer cannot represent the entered Schedule 1 total.');
	}
	return { standard, additional, due };
}

function reliefCode(relief: boolean, basis: string) {
	if (!relief) return '0';
	const selected = basis.trim().toLowerCase();
	if (['1', 'law', 'special law'].includes(selected)) return '1';
	if (['2', 'treaty', 'international tax treaty'].includes(selected)) return '2';
	throw new Error('For electronic filing on Form 2200-S, specify Special Law or International Tax Treaty as the tax relief.');
}

export function serializeBeverageExciseSubmission(values: Values, now = new Date()) {
	const field = (name: string) => values[prefix + name] ?? '';
	const date = field('returnDate');
	if (!validDate(date) || date < '2018-01-01') return undefined;
	const [year, month, day] = date.split('-');
	const filingDate = Object.fromEntries(filingClock.formatToParts(now).map(({ type, value }) => [type, value]));
	const manner = field('paymentManner');
	if (!['actual', 'deposit', 'other'].includes(manner)) return undefined;
	const actual = manner === 'actual';
	if (!actual && date !== `${filingDate.year}-${filingDate.month}-${filingDate.day}`) {
		throw new Error('The Form 2200-S installer uses today’s Manila date for prepayment and similar schemes.');
	}
	if ((!actual && moneyValue(field('taxPayment')) <= 0) || (actual && moneyValue(field('totalPenalties')) !== 0)) {
		throw new Error('The Form 2200-S installer requires a positive advance deposit and only permits penalties for prepayments.');
	}

	const production = resolveExciseSubmissionLocation(field('productionRegion'), field('productionProvince'), field('productionCity'), '129800000');
	const removal = resolveExciseSubmissionLocation(field('removalRegion'), field('removalProvince'), field('removalCity'), '129800000');
	if (!production || !removal) throw new Error('Choose places of production and removal that appear in the eBIRForms Form 2200-S location list.');

	const relief = field('relief') === 'Y';
	const treaty = reliefCode(relief, field('reliefBasis'));
	const { standard, additional, due } = beverageSchedule(values, actual);
	const rows: SubmissionRecord[] = [];
	const add = (id: string, value: string | boolean) => rows.push([prefix + id, value]);
	const amount = (value: string, label: string) => numberText(cents(value, label));
	const amended = field('amended') === 'Y';
	add('txtMonth1', month);
	add('txtDate', day);
	add('txtForYr', year);
	add('amendedRtn_1', amended);
	add('amendedRtn_2', !amended);
	add('txtSheets', field('sheets') || '0');
	for (const name of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) add(name, field(name));
	add('txtRDOCode', field('rdoCode'));
	add('taxpayerName', field('registeredName'));
	for (const [source, destination] of [
		['registeredAddress', 'txtAddress'], ['zipCode', 'txtZipCode'], ['contact', 'txtTelNum'],
		['lineOfBusiness', 'txtLineBus'], ['psic', 'txtPSIC']
	]) add(destination, field(source));
	rows.push(['txtEmail', field('email') || values.txtEmail || '']);
	for (const [suffix, codes] of [['', production], ['1', removal]] as const) {
		['Region', 'Province', 'City'].forEach((part, index) => rows.push([`frm2200Sopt${part}${suffix}`, codes[index]]));
	}
	add('optTreaty_1', relief);
	add('optTreaty_2', !relief);
	add('lstTaxTreaty', treaty);
	add('chkPymntManner_1', actual);
	add('chkPymntManner_2', !actual);
	add('chkPymntManner_3', manner === 'other');
	add('txtOthMannerofPymnt', manner === 'other' ? field('otherPaymentManner') : '');

	for (const [source, destination] of summaryFields) {
		if (source === 'penaltyPayment') add('PayPenalties', !actual && field('payPenalties') === 'Y' && moneyValue(field('totalPenalties')) > 0);
		add('txtTax' + destination, amount(source === 'previousPayment' && !amended ? '' : field(source), source));
	}
	for (const id of ['txtTaxAgentNo', 'txtDateIssue', 'txtDateExpiry']) rows.push([id, '']);
	for (const [appItem, wireRow] of [[27, 33], [28, 34], [29, 35], [30, 36]]) {
		const payment = (part: string) => values[`taxmate:vat-payment:${appItem}:${part}`] ?? '';
		if (wireRow === 36) add('txtParticular36', payment('description'));
		add('txtAgency' + wireRow, payment('bank'));
		add('txtNumber' + wireRow, payment('number'));
		add('txtDate' + wireRow, formatInstallerDate(payment('date')));
		add('txtAmount' + wireRow, payment('amount') ? amount(payment('amount'), `Payment item ${appItem}`) : '');
	}
	for (const name of ['TIN1', 'TIN2', 'TIN3', 'BranchCode']) add('txtSched1' + name, field('txt' + name));
	add('txtSched1TaxpayerName', field('registeredName'));
	standard.forEach((row, i) => {
		add('txtSalesValue' + i, numberText(row.sales));
		add('txtVolumeRemovals' + i, numberText(row.volume));
		add('txtBasicTaxDue' + i, numberText(row.due));
	});
	const extras = additional.length ? additional : [{ atc: 'XB', description: '', bracket: '', rate: 0, sales: 0, volume: 0, due: 0 }];
	extras.forEach((row, i) => {
		add('sched1Chk' + i, false);
		add('txtsched1Atc' + i, row.atc);
		add('txtsched1Desc' + i, row.description);
		add('txtsched1TaxBracket' + i, row.bracket);
		add('txtsched1AppTaxRate' + i, numberText(row.rate));
		add('txtsched1SalesValue' + i, numberText(row.sales));
		add('txtsched1VolumeRemovals' + i, numberText(row.volume));
		add('txtsched1BasicTaxDue' + i, numberText(row.due));
	});
	add('totalTaxDue', numberText(due));
	rows.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', ''], ['driveSelectTPExport', '0']);

	const tab = '\t\n            ';
	const body = rows.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	const returnPeriod = month + day + year + filingDate.hour + filingDate.minute + filingDate.second;
	return { xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2014.0`, formCode, returnPeriod };
}

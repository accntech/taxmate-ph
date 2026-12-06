import fieldsByForm from '$lib/forms/business-tax/packaged-data/packaged-excise-fields.json';
import { businessTaxRowCount, moneyValue, type Values } from '$lib/forms/business-tax/types';
import { validDate } from '$lib/forms/business-tax/vat/vat-fields';
import { formatFiveDigitBranchCode } from '$lib/profiles/profile';
import { isPackagedRdoCode } from '$lib/profiles/rdo-codes';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { resolveExciseSubmissionLocation } from './excise-submission-location';
import { formatInstallerDate } from './stock-submission';

const formCode = '2200Tv2020';
const prefix = 'frm2200Tv2020:';
const fields = fieldsByForm[formCode];
const header = [
	'txtDateMonth txtDateDay txtDateYear amendedRtn_1 amendedRtn_2 txtSheets tinA tinB tinC branchCode rdoCode',
	'registeredName registeredAddress zipCode phoneNumber txtEmail prodRegion prodProvince prodCity remRegion',
	'remProvince remCity optTreaty_1 optTreaty_2 treatyY optPayment_1 optPayment_2 optPayment_3 paymentOther',
	'txtExciseDue txtLess_Balance txtLess_Excise txtLess_Tot txtNetTaxDue txtPrevReturn txtStillDue txtPen_Surcharge',
	'txtPen_Interest txtPen_Compromise txtPen_Tot txtAmtPayable txtPay_TaxPayment txtPay_Penalties txtPay_Tot txtBalance',
	'cashBank cashNum cashDate cashAmt checkBank checkNum checkDate checkAmt taxNum taxDate taxAmt',
	'othersDetails othersBank othersNum othersDate othersAmt'
].join(' ').split(' ');
const mapped = new Map<string, string>();
for (const [valueId, targetIds] of Object.entries(fields)) {
	for (const target of Array.isArray(targetIds) ? targetIds : [targetIds]) {
		if (target.startsWith(prefix)) mapped.set(target.slice(prefix.length), valueId);
	}
}

const years = ['2020', '2021', '2022', '2023'];
const yearSlots = (families: string[]) => families.flatMap(family => years.map(year => family + '_' + year));
const pageTwo = [
	...yearSlots(['1A', '1B', '1C', '2', '3A', '3B', '4A', '4B']),
	'5_2020', '5_1.23.2020', '5_2021', '5_2022', '5_2023',
	...['10ml', '20ml', '30ml', '40ml', '50ml', 'above_50ml'].map(band => '6_' + band)
];
const pageThree = [
	...yearSlots(['7A', '7B']), 'xt080', 'xt090', 'xt100', 'xt110', 'xt120_leaf', 'xt120_scraps',
	'xt190', 'xt200'
];

// Rates in the installed Schedule 1, listed in its 2020–2023 order.
const datedRows: Record<string, [family: string, rates: readonly number[]]> = {
	XT020: ['2', [1.97, 2.05, 2.13, 2.22]],
	XT035: ['3A', [20, 20, 20, 20]],
	XT036: ['3B', [6.57, 6.83, 7.10, 7.38]],
	XT040: ['4A', [45, 50, 55, 60]],
	XT155: ['4B', [45, 50, 55, 60]],
	XT160: ['5', [10, 27.5, 30, 32.5]],
	XT170: ['7A', [37, 42, 47, 52]],
	XT180: ['7B', [45, 50, 55, 60]]
};
const inspectionRates: Record<string, number> = {
	XT080: 0.5, XT090: 0.1, XT100: 0.02, XT110: 0.03, XT190: 0.1, XT200: 0.01
};
const summary = [
	'exciseTaxDue', 'broughtForward', 'creditableExcise', 'totalCredits', 'netTaxDue',
	'previousPayment', 'taxStillDue', 'surcharge', 'interest', 'compromise', 'totalPenalties',
	'amountPayable', 'taxPayment', 'penaltyPayment', 'paymentMadeToday', 'balanceToCarry'
];
type Removal = { exempt: number; taxable: number; due: number };
const zero: Removal = { exempt: 0, taxable: 0, due: 0 };

function centavos(value: string | undefined, label: string) {
	const amount = moneyValue(value);
	const cents = Math.round(amount * 100);
	if (Math.abs(cents) >= 100_000_000_000_000 || cents / 100 !== amount) {
		throw new Error(`${label} exceeds Form 2200-T’s two-decimal amount limit.`);
	}
	return cents;
}

function currency(cents: number) {
	const [whole, fraction] = (cents / 100).toFixed(2).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction;
}

function tobaccoLocation(region: string, province: string, city: string) {
	const location = resolveExciseSubmissionLocation(region, province, city);
	if (location?.[2] !== '0060400000') return location;
	// The 2200-T inline list uses a different Madalag code from the shared XML list.
	return [location[0], location[1], '060400000'] as const;
}

function slotFor(atc: string, date: string): [string, number] {
	if (atc in inspectionRates) return [atc.toLowerCase(), inspectionRates[atc]];
	if (atc === 'XT010') throw new Error('Form 2200-T splits XT010 into three tobacco subcategories. The draft has no subcategory to assign to the installer.');
	if (atc === 'XT120') throw new Error('Form 2200-T splits XT120 into leaf and scrap inspection fees. The draft has no subcategory to assign to the installer.');
	if (atc === 'XT165') throw new Error('Form 2200-T splits XT165 into six vapor bottle-size bands. The draft has no bottle-size band to assign to the installer.');
	if (atc === 'other') throw new Error('Form 2200-T additional ATC entries are unavailable for BIR submission.');
	const year = date.slice(0, 4);
	const rate = datedRows[atc];
	if (!rate || !years.includes(year) || (atc === 'XT170' && date < '2020-01-23')) {
		throw new Error(`The Form 2200-T installer has no verified ${atc || 'product'} rate for the return date.`);
	}
	if (atc === 'XT160' && year === '2020' && date >= '2020-01-23') return ['5_1.23.2020', 25];
	return [rate[0] + '_' + year, rate[1][years.indexOf(year)]];
}

function removalSchedules(values: Values, date: string) {
	const removals = new Map<string, Removal>();
	const rateBySlot = new Map<string, number>();
	let due = 0;
	for (const page of ['2', '3']) {
		const section = `schedule1-${page}`;
		const count = businessTaxRowCount(values, prefix + section + ':count', 0);
		for (let row = 1; row <= count; row++) {
			const field = (name: string) => values[`${prefix}${section}:${row}:${name}`];
			const atc = field('atc') || '';
			const [slot, rate] = slotFor(atc, date);
			const percentage = atc === 'XT035';
			const effective = moneyValue(field('effectiveRate'));
			if (effective !== rate) throw new Error(`The selected ${atc} rate does not match the installed Form 2200-T rate for the return date.`);
			const suffix = percentage ? 'Value' : 'Quantity';
			const exempt = centavos(field('exempt' + suffix), `${atc} export or exempt basis`);
			const taxable = centavos(field('taxable' + suffix), `${atc} taxable basis`);
			const rowDue = centavos(field('due'), `${atc} amount due`);
			if (exempt < 0 || taxable < 0 || rowDue < 0) return undefined;
			const current = removals.get(slot) ?? zero;
			removals.set(slot, { exempt: current.exempt + exempt, taxable: current.taxable + taxable, due: current.due + rowDue });
			rateBySlot.set(slot, rate / (percentage ? 100 : 1));
			due += rowDue;
		}
	}
	for (const [slot, row] of removals) {
		const rate = rateBySlot.get(slot) ?? 0;
		if (Math.round(row.taxable * rate + 0.0000001) !== row.due) {
			throw new Error('Combining entries into a fixed Form 2200-T row changes its amount due. Review the taxable basis and rounding.');
		}
	}
	if (due !== centavos(values[prefix + 'exciseTaxDue'], 'Excise tax due')) {
		throw new Error('The Schedule 1 total differs from the Form 2200-T amount due.');
	}
	return { removals, due };
}

function verifySettlement(values: Values, due: number, amended: boolean) {
	const amount = (key: string) => centavos(values[prefix + key], key);
	const credits = amount('broughtForward') + amount('creditableExcise');
	const net = due - credits;
	const balance = net - (amended ? amount('previousPayment') : 0);
	const penalties = amount('surcharge') + amount('interest') + amount('compromise');
	const payable = balance + penalties;
	const payment = amount('taxPayment') + penalties;
	const expected = {
		totalCredits: credits, netTaxDue: net, taxStillDue: balance, totalPenalties: penalties,
		amountPayable: payable, penaltyPayment: penalties, paymentMadeToday: payment, balanceToCarry: payable - payment
	};
	if (Object.entries(expected).some(([key, cents]) => amount(key) !== cents)) {
		throw new Error('The entered settlement totals differ from the Form 2200-T installer calculation.');
	}
}

export function serializeTobaccoExciseSubmission(values: Values) {
	const field = (id: string) => values[prefix + id] ?? '';
	const date = field('returnDate');
	if (!validDate(date) || date < '2020-01-01') return undefined;
	const [year, month, day] = date.split('-');
	const amended = field('amended') === 'Y';
	const relief = field('relief') === 'Y';
	const manner = field('paymentManner');
	if (!['actual', 'deposit', 'other'].includes(manner)) return undefined;
	if (manner === 'deposit' && moneyValue(field('taxPayment')) <= 0) return undefined;
	if ((relief && !field('reliefBasis').trim()) || (manner === 'other' && !field('otherPaymentManner').trim())) return undefined;
	const branch = formatFiveDigitBranchCode(field('txtBranchCode'));
	if (!['txtTIN1', 'txtTIN2', 'txtTIN3'].every(key => /^\d{3}$/.test(field(key))) || !/^\d{5}$/.test(branch)
		|| !isPackagedRdoCode(field('rdoCode')) || !['registeredName', 'registeredAddress', 'zipCode', 'contact'].every(key => field(key).trim())) return undefined;

	const locations = ['production', 'removal'].map(part =>
		tobaccoLocation(field(part + 'Region'), field(part + 'Province'), field(part + 'City')));
	const [production, removal] = locations;
	if (!production || !removal) throw new Error('Choose places of production and removal from the installed Form 2200-T location list.');
	const schedule = removalSchedules(values, date);
	if (!schedule || (manner === 'actual' && schedule.removals.size === 0)) return undefined;
	const { removals, due } = schedule;
	verifySettlement(values, due, amended);

	const base: Record<string, string | boolean> = {
		txtDateMonth: month, txtDateDay: day, txtDateYear: year,
		amendedRtn_1: amended, amendedRtn_2: !amended, txtSheets: field('sheets') || '0',
		branchCode: branch, rdoCode: field('rdoCode'),
		txtEmail: field('email') || values.txtEmail || '',
		prodRegion: production[0], prodProvince: production[1], prodCity: production[2],
		remRegion: removal[0], remProvince: removal[1], remCity: removal[2],
		optTreaty_1: relief, optTreaty_2: !relief, treatyY: relief ? field('reliefBasis') : '',
		optPayment_1: manner === 'actual', optPayment_2: manner === 'deposit', optPayment_3: manner === 'other',
		paymentOther: manner === 'other' ? field('otherPaymentManner') : '',
		txtPrevReturn: amended ? currency(centavos(field('previousPayment'), 'Previous payment')) : '0.00'
	};
	const records: SubmissionRecord[] = header.map(id => {
		const source = mapped.get(id) ?? '';
		const value = values[source] ?? '';
		const isPayment = source.startsWith('taxmate:vat-payment:');
		const wire = base[id] ?? (summary.includes(source.slice(prefix.length)) || (isPayment && source.endsWith(':amount') && value)
			? currency(centavos(value, source.slice(prefix.length)))
			: isPayment && source.endsWith(':date') ? formatInstallerDate(value) : value);
		return [prefix + id, wire];
	});
	const add = (id: string, value: string) => records.push([prefix + id, value]);
	const identity = (page: number) => {
		for (const [id, value] of [
			['tinA', field('txtTIN1')], ['tinB', field('txtTIN2')], ['tinC', field('txtTIN3')],
			['branchCode', branch], ['registeredName', field('registeredName')]
		]) add(id + '_' + page, value);
	};
	const addRemoval = (slot: string, row: Removal) => {
		for (const [key, amount] of [['Export', row.exempt], ['Taxable', row.taxable], ['Due', row.due]] as const) {
			add(`txtSched1_${slot}_${key}`, currency(amount));
		}
	};
	identity(2);
	for (const slot of pageTwo) addRemoval(slot, removals.get(slot) ?? zero);
	identity(3);
	for (const slot of pageThree) addRemoval(slot, removals.get(slot) ?? zero);
	for (let row = 1; row <= 3; row++) {
		const slot = 'xt_others' + row;
		for (const name of ['Atc', 'Desc', 'Bracket', 'Rate']) add(`txtSched1_${slot}_${name}`, '');
		addRemoval(slot, zero);
	}
	add('txtSched1_TotalDue', currency(due));
	add('txtCurrentPage', '1');
	add('txtMaxPage', '3');
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N'],
		['ebirOnlineConfirmUsername', ''], ['ebirOnlineUsername', ''], ['ebirOnlineSecret', ''], ['driveSelectTPExport', '0']);

	const tab = '\n\t\t\t';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		formCode,
		returnPeriod: month + day + year + (amended ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2012.0`
	};
}

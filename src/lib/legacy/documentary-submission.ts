import { businessTaxRowCount, counterpartyTinDigits, moneyString, moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';
import { formatInstallerDate } from './stock-submission';

const prefix = 'frm2000:';
const revision = '2000v2018';
const minimumScheduleRows = 3;
const charterLabel = 'Is the duration of the charter/contract is 6 months or less?';

// 7.9.6.2 BIR-Form2000v2018.hta computeSched1TaxDue, and the 2000 entries of xml/atcCodes.xml.
// Compare against the editor's computed amount because the official package sometimes
// uses proportional rates where TaxMate applies the statutory rate to each fraction.
const unitRates: Readonly<Record<string, readonly [label: string, divisor: number, amount: number]>> = {
	DS101: ['P2.00/P200', 200, 2],
	DS102: ['P1.50/P200', 200, 1.5],
	DS104: ['P1.00/P200', 200, 1],
	DS105: ['P3.00/PIECE OF CHECK', 1, 3],
	DS107: ['P0.60/P200', 200, 0.6],
	DS108: ['P0.60/P200', 200, 0.6],
	DS110: ['P0.50/P4', 4, 0.5],
	DS111: ['P0.50/P4', 4, 0.5],
	DS113: ['P0.30/P4.00', 4, 0.3],
	DS114: ['P30.0 PER CERTIFICATE ISSUED', 1, 30],
	DS116: ['P0.20/P1.00', 1, 0.2],
	DS118: ['P30.0 PER ISSUED OF PROXY VOTING', 1, 30],
	DS119: ['P10.0 PER ISSUED OF POWER OF ATTORNEY', 1, 10],
	DS126: ['P0.60/P200', 200, 0.6]
};

function currency(input: string | undefined): string {
	const [whole, cents] = moneyString(moneyValue(input)).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
}

function unrepresentable(atc: string): Error {
	return new Error(`The installer cannot represent the selected ${atc} rate and amount for electronic filing on Form 2000.`);
}

function scheduleRate(atc: string, base: number, due: number, days: number, plan: string, period: string): string {
	if (period >= '2025-07' && ['DS101', 'DS106'].includes(atc)) throw unrepresentable(atc);
	if (atc === 'DS010') return ''; // Package's GENERAL option has a manually editable tax due.
	let unit = unitRates[atc];
	if (atc === 'DS106') {
		const label = days ? `P1.5/200 * ${days}/365 days` : 'P1.50/P200';
		unit = [label, 200, days ? 1.5 * days / 365 : 1.5];
	} else if (atc === 'DS112') {
		unit = plan === 'preneed' ? ['P0.40/P200', 200, 0.4] : ['P1.00/P200', 200, 1];
	}
	if (unit) {
		const [label, divisor, amount] = unit;
		if (moneyString(base / divisor * amount) !== moneyString(due)) throw unrepresentable(atc);
		return label;
	}
	if (atc === 'DS109') return 'Exempt, P20, P50, P100, P150, P200'; // Both use the same official threshold table.
	if (atc === 'DS115') return 'P30.0 W/ VALUE ABOVE 200.01';
	if (atc === 'DS117') return 'P100 TO P1000 = P2.0 ABOVE P1000 = P20.0';
	const threshold = atc === 'DS120' ? [2000, 6, 1000, 2, '1ST P2000.0 = P6.0 IN EXCESS P2.0/P1000.0'] as const
		: atc === 'DS121' ? [5000, 40, 5000, 20, '1ST P5000.0 = P40.0 IN EXCESS P20.0/P5000.0'] as const : undefined;
	if (threshold) {
		const [ceiling, fixed, divisor, amount, label] = threshold;
		const expected = base < 1 ? 0 : fixed + Math.max(base - ceiling, 0) / divisor * amount;
		if (moneyString(expected) !== moneyString(due)) throw unrepresentable(atc);
		return label;
	}
	throw unrepresentable(atc);
}

export function supportsDocumentarySubmission(code: string): boolean {
	return code === revision;
}

export function serializeDocumentarySubmission(code: string, values: Values) {
	if (!supportsDocumentarySubmission(code)) return undefined;
	const field = (name: string) => values[prefix + name] ?? '';
	const month = field('txtMonth');
	const year = field('txtYear');
	if (!/^(0[1-9]|1[0-2])$/.test(month) || !/^\d{4}$/.test(year) || Number(year) < 2018) return undefined;

	// RMC 48-2024, II and Annex C authorize the eBIRForms workflow for
	// constructive affixture. Mandated eDST filing uses eFPS.
	if (field('optMode') !== 'Mode2') {
		throw new Error('TaxMate can send Form 2000 through eBIRForms for constructive affixture only.');
	}

	const records: SubmissionRecord[] = [];
	const add = (name: string, value: string | boolean) => records.push([prefix + name, value]);
	const text = (...names: string[]) => names.forEach(name => add(name, field(name)));
	const money = (...names: string[]) => names.forEach(name => add(name, currency(field(name))));
	const amendment = field('AmendedRtn') === 'Y';
	const party = field('optParty') || '3';
	text('txtMonth', 'txtYear');
	add('AmendedRtn_1', amendment);
	add('AmendedRtn_2', !amendment);
	add('txtSheets', field('txtSheets') || '0');
	text('txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode', 'txtRDOCode', 'txtTaxpayerName',
		'txtAddress', 'txtAddress2', 'txtZipCode', 'txtTelNum');
	records.push(['txtEmail', values.txtEmail ?? '']);
	for (const option of ['1', '2', '3']) add('optParty_' + option, party === option);
	add('txtOtherName', party === '3' ? '' : field('txtOtherName'));
	add('txtOtherName2', party === '3' ? '' : field('txtOtherName2'));
	add('txtOtherTIN', party === '3' ? '' : counterpartyTinDigits(field('txtOtherTIN')));
	add('optMode_1', false);
	add('optMode_2', true);
	add('optMode_3', false);
	money('txtTax14', 'txtTax15A', 'txtTax15B', 'txtTax15C', 'txtTax15D', 'txtTax16', 'txtTax17A',
		'txtTax17B', 'txtTax17C', 'txtTax17D', 'txtTax18', 'txtTax19');

	for (const id of ['txtTaxAgentNo', 'txtDateIssue', 'txtDateExpiry']) {
		records.push([id, values[id] ?? '']);
	}
	for (const item of [20, 21, 22, 23]) {
		if (item === 23) add('txtParticular36', field('txtParticular36'));
		text('txtAgency' + item, 'txtNumber' + item);
		add('txtDate' + item, formatInstallerDate(field('txtDate' + item)));
		add('txtAmount' + item, field('txtAmount' + item) ? currency(field('txtAmount' + item)) : '');
	}
	for (const name of ['TIN1', 'TIN2', 'TIN3', 'BranchCode', 'TaxpayerName']) {
		add('txtPg2' + name, field('txt' + name));
	}

	const period = `${year}-${month}`;
	const stampRows = businessTaxRowCount(values, 'dstStampRows', 0);
	let debtTerm: number | undefined;
	for (let index = 0; index < Math.max(stampRows, minimumScheduleRows); index++) {
		const atc = index < stampRows ? values['drpATCCode' + index] || '-' : '-';
		const base = 'sched1:txtTaxBase' + index;
		const rate = 'sched1:txtTaxRate' + index;
		const due = 'sched1:txtTaxDue' + index;
		const days = atc === 'DS106' ? Number(field(rate + ':days')) : 0;
		if (atc === 'DS106') {
			if (!Number.isInteger(days) || days < 0 || days > 365 || (debtTerm !== undefined && debtTerm !== days)) {
				throw unrepresentable(atc);
			}
			debtTerm = days;
		}
		records.push(['chkSchedule1Delete' + index, false], ['drpATCCode' + index, atc]);
		add(base, atc === '-' ? '0.00' : currency(field(base)));
		add(rate, atc === '-' ? '' : scheduleRate(atc, moneyValue(field(base)), moneyValue(field(due)), days, field(rate + ':plan'), period));
		add(due, atc === '-' ? '0.00' : currency(field(due)));
	}
	money('sched1:txtTotalDue1');

	const paymentRows = businessTaxRowCount(values, 'dstSchedule2Rows', 0);
	for (let index = 0; index < Math.max(paymentRows, minimumScheduleRows); index++) {
		const active = index < paymentRows;
		const date = 'sched2:txtPaymentDate' + index;
		const receipt = 'sched2:txtReceipt' + index;
		const amount = 'sched2:txtAmountPaid' + index;
		records.push(['chkSchedule2Delete' + index, false]);
		add(date, active ? formatInstallerDate(field(date)) : '');
		add(receipt, active ? field(receipt) : '');
		add(amount, active ? currency(field(amount)) : '0.00');
	}
	money('sched2:txtTotalPayment1');

	// Constructive private filings use Schedule 2. The TaxMate editor exposes
	// Schedule 4 only for loose stamps, so it has no entries for this workflow.
	for (let index = 0; index < minimumScheduleRows; index++) {
		records.push(['chkSchedule3Delete' + index, false]);
		add('sched3:txtPaymentDate' + index, '');
		add('sched3:txtReceipt' + index, '');
		add('sched3:txtAmountPaid' + index, '0.00');
	}
	add('sched3:txtTotalPayment1', '0.00');
	for (let index = 0; index < minimumScheduleRows; index++) {
		records.push(['chkSchedule4Delete' + index, false]);
		for (const name of ['RCOCode', 'RemittanceDate', 'Bank', 'AmountRemitted', 'NumberFrom', 'NumberTo']) {
			add('sched4:txt' + name + index, name === 'AmountRemitted' ? '0.00' : '');
		}
	}
	add('sched4:txtTotalRemittance1', '0.00');
	add('txtCurrentPage', '1');
	add('txtMaxPage', '2');
	add('modLabel', 'Is the term of Debt Instrument less than a year?');
	records.push(['ds106modYes', !!debtTerm], ['ds106modNo', debtTerm === 0]);
	add('numOfDays', String(debtTerm ?? 0));
	for (const [atc, months] of [
		['ds130', 'numOfMonths'], ['ds131', 'numOfMonths131'], ['ds132', 'numOfMonths132']
	]) {
		add('modLabel', atc === 'ds132' ? charterLabel + ' '.repeat(12) : charterLabel);
		records.push([atc + 'modYes', false], [atc + 'modNo', false]);
		add(months, '0');
	}
	text('txtLineBus');

	// The revised HTA ends frmMain before the enrollment and final-flag controls.
	const tab = '    \n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${tab}`).join('');
	return {
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2012.0`,
		formCode: code,
		returnPeriod: month + year
	};
}

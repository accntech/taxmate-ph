import { legacyDocumentaryMonthly } from '$lib/forms/business-tax/documentary-stamp/documentary-stamp-monthly';
import { counterpartyTinDigits, moneyValue, type Values } from '$lib/forms/business-tax/types';
import type { SubmissionRecord } from './business-tax-submission-rows';

const prefix = 'frm2000:';
const timestamp = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Asia/Manila', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'
});

function currency(value: number): string {
	const cents = Math.floor(Math.abs(value) * 100 + 0.50000000001);
	const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return `${value < 0 ? '-' : ''}${whole}.${String(cents % 100).padStart(2, '0')}`;
}

/** Clear-text RDO copy for constructive affixture from June 2006 BIR-Form2000.hta. */
export function serializeLegacyDocumentarySubmission(values: Values, now = new Date()) {
	const date = legacyDocumentaryMonthly.period(values);
	if (!date || date < '1900-01-01' || date >= '2018-01-01') return undefined;

	const read = (key: string) => values[prefix + key] ?? '';
	const amount = (key: string) => moneyValue(read(key));
	const mode = read('optSection');
	if (mode && mode !== 'A') {
		throw new Error('Electronic submission for the June 2006 Form 2000 supports Section A constructive affixture. Choose the applicable filing channel for this return.');
	}
	const atc = read('txtATC');
	if (!atc) return undefined;
	if (atc !== 'DS125') {
		throw new Error(`The installed June 2006 Form 2000 does not have a verified electronic submission mapping for ${atc}. Choose the applicable filing channel.`);
	}
	for (const item of [20, 21, 22, 23]) {
		if (['txtAgency', 'txtNumber', 'txtDate'].some(key => read(key + item).trim()) || amount('txtAmount' + item)) {
			throw new Error('The June 2006 Form 2000 electronic package does not include payment details. Review the payment details before choosing a filing method.');
		}
	}

	const taxable = currency(amount('txt12B'));
	const base = moneyValue(taxable);
	const nativeTax = currency(Number((base * 0.5).toFixed(2)));
	const amended = read('AmendedRtn') === 'Y';
	const previous = currency(amended ? amount('txtTax16') : 0);
	const penalties = ['txtTax18A', 'txtTax18B', 'txtTax18C'].map(key => currency(amount(key)));
	const totalPenalties = currency(penalties.reduce((sum, entry) => sum + moneyValue(entry), 0));
	const balance = currency(moneyValue(nativeTax) - moneyValue(previous));
	const total = currency(moneyValue(balance) + moneyValue(totalPenalties));
	if (base < 0 || nativeTax !== currency(amount('txt12D')) || nativeTax !== currency(amount('txtTax15'))
		|| balance !== currency(amount('txtTax17')) || totalPenalties !== currency(amount('txtTax18D'))
		|| total !== currency(amount('txtTax19'))) {
		throw new Error(`The installer would compute a different taxable base or tax for ${atc} on June 2006 Form 2000. Choose the applicable filing channel.`);
	}

	const parties = ['txt12G', 'txt12H'].map(key => counterpartyTinDigits(read(key)));
	if (parties.some(tin => tin.length !== 9 && tin.length !== 12)) {
		throw new Error('Enter both counterparty TINs with 9 or 12 digits for the June 2006 Form 2000 electronic package.');
	}
	const records: SubmissionRecord[] = [];
	const add = (key: string, value: string | boolean) => records.push([prefix + key, value]);
	const [year, month, day] = date.split('-');
	add('txtMonth1', month);
	add('txtDate', day);
	add('txtForYr', year);
	add('AmendedRtn_1', amended);
	add('AmendedRtn_2', !amended);
	add('txtSheets', read('txtSheets') || '0');
	add('txtATC', atc);
	for (const key of ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode']) add(key, read(key));
	add('txtRDOCode', read('txtRDOCode') || '000');
	for (const key of ['txtLineBus', 'txtTaxpayerName', 'txtTelNum', 'txtAddress', 'txtZipCode']) add(key, read(key));
	add('optSection:_1', true);
	add('txt12A', 'IN CASE OF STOCK WITHOUT PAR VALUE ');
	add('txt12B', taxable);
	add('txt12C', ' 50% OF DST PAID ON ORIGINAL ISSUE OF SUCH STOCK ');
	add('txt12D', nativeTax);
	add('txt12E', read('txt12E'));
	add('txt12F', read('txt12F'));
	add('txt12G', parties[0]);
	add('txt12H', parties[1]);

	add('optSection:_2', false);
	add('txt13A', '');
	for (const suffix of ['B', 'C', 'D', 'E']) add('txt13' + suffix, '0.00');
	for (const suffix of ['F', 'G', 'H', 'I']) add('txt13' + suffix, '');
	add('optSection:_2', false);
	for (const suffix of ['A', 'B', 'C', 'D', 'E']) add('txt14' + suffix, '');
	add('txtTax15', nativeTax);
	add('txtTax16', previous);
	add('txtTax17', balance);
	add('txtTax18A', penalties[0]);
	add('txtTax18B', penalties[1]);
	add('txtTax18C', penalties[2]);
	add('txtTax18D', totalPenalties);
	add('txtTax19', total);
	add('txtSumTaxDue', '0.00');

	// ATCList creates 28 choices in each modal. DS125 is the 24th entry.
	for (let index = 1; index <= 28; index++) records.push([`AtcCode${index}`, index === 24]);
	for (let index = 1; index <= 28; index++) records.push([`Sched1AtcCode${index}`, false]);
	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const key of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([key, '']);
	records.push(['txtEmail', values.txtEmail ?? ''], ['driveSelectTPExport', '0']);

	const separator = '\t\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>${separator}`).join('');
	const time = timestamp.formatToParts(now).filter(part => part.type !== 'literal').map(part => part.value).join('');
	return {
		formCode: '2000',
		returnPeriod: month + day + year + time,
		xml: `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR 2012.0`
	};
}

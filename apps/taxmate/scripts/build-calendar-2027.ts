// Build the 2027 GitHub asset separately from TaxMate. Never roll it forward
// by changing the year or use it to overwrite a subsequent BIR calendar.
import { mkdirSync, writeFileSync } from 'node:fs';
import { DEADLINE_NOTE, DEADLINE_RULE_URL, parseCalendar, type TaxDeadline } from '../src/lib/tax-calendar/index.ts';

const sources = {
	'Proclamation 1427': 'https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/7/102791',
	'DOLE Labor Advisory 17-26': 'https://dole.gov.ph/php_assets/uploads/2026/10/LA-17-26-Payment-of-Wages-for-the-Regular-Holidays-Special-Non-Working-Days-Special-Working-Day-for-2027.pdf',
	'Weekend and holiday rule': DEADLINE_RULE_URL,
	'Income, withholding, VAT and percentage taxes': 'https://bir-cdn.bir.gov.ph/BIR/pdf/TAXPAYERS%20GUIDE%20FOR%20ONLINE%20SELLERS.pdf#page=10',
	'Individual and corporate returns': 'https://efps.bir.gov.ph/eFPSFAQ.html',
	'1701-MS and installment option': 'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2034-2025%20Annex%20A.pdf',
	'1707-A': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%20119-2021%20Annex%20B%20-%201707A.pdf',
	'eFPS filing groups': 'https://bir-cdn.bir.gov.ph/BIR/pdf/1710rr26_02.pdf',
	'eFPS remittance': 'https://bir-cdn.bir.gov.ph/BIR/pdf/14572rmc04_72.pdf',
	'1600-PT, 1600-VT, 1602Q, 1603Q, 2551Q': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2079-2023%20%281%29.pdf',
	'1621': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2092-2023.pdf',
	'0620, 1604-C, 1604-F, 1604-E': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2062-2023%20%281%29.pdf',
	'1606': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%209-2023%20Annex%20A%20Attachment.pdf',
	'Withholding certificates': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No%2050-2018.pdf#page=16',
	'2316': 'https://bir-cdn.bir.gov.ph/BIR/pdf/71821RR%2011-2013.pdf',
	'2000': 'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2018-2024%20%281%29.pdf',
	'2000-OT': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2033-2021%20%281%29.pdf',
	'2200-C': 'https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%20132-2020.pdf',
	'2550-DS': 'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2078-2025.pdf',
	'eSales': 'https://www.bir.gov.ph/esales',
	'Books of accounts': 'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2091-2024.pdf#page=5',
	'ORUS': 'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%204-2026.pdf'
};

const holidays = [
	['01-01', "New Year's Day", 'Regular holiday'],
	['02-06', 'Chinese New Year', 'Special non-working day'],
	['02-25', 'EDSA People Power Revolution Anniversary', 'Special working day'],
	['03-25', 'Maundy Thursday', 'Regular holiday'],
	['03-26', 'Good Friday', 'Regular holiday'],
	['03-27', 'Black Saturday', 'Special non-working day'],
	['04-09', 'Araw ng Kagitingan', 'Regular holiday'],
	['05-01', 'Labor Day', 'Regular holiday'],
	['06-12', 'Independence Day', 'Regular holiday'],
	['08-21', 'Ninoy Aquino Day', 'Special non-working day'],
	['08-30', 'National Heroes Day', 'Regular holiday'],
	['11-01', "All Saints’ Day", 'Special non-working day'],
	['11-02', "All Souls’ Day", 'Special non-working day'],
	['11-30', 'Bonifacio Day', 'Regular holiday'],
	['12-08', 'Feast of the Immaculate Conception of Mary', 'Special non-working day'],
	['12-24', 'Christmas Eve', 'Special non-working day'],
	['12-25', 'Christmas Day', 'Regular holiday'],
	['12-30', 'Rizal Day', 'Regular holiday'],
	['12-31', 'Last Day of the Year', 'Special non-working day']
].map(([date, name, category]) => ({
	date: '2027-' + date, name, category, isSpecialWorkingDay: category === 'Special working day'
}));

const iso = (date: Date) => date.toISOString().slice(0, 10);
// One-based months. Day zero gives the previous month-end, including December 2026.
const date = (month: number, day: number) => new Date(Date.UTC(2027, month - 1, day));
const monthName = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const entries = new Map<string, TaxDeadline[]>();

function add(due: Date, action: TaxDeadline['action'], formNumbers: string[], description: string) {
	const key = iso(due);
	const items = entries.get(key) ?? [];
	items.push({ action, formNumbers, description });
	entries.set(key, items);
}

const file = 'e-FILING & PAYMENT';
for (let month = 1; month <= 12; month++) {
	const period = monthName.format(date(month, 0));
	const end = iso(date(month, 0));
	const quarterEnd = month % 3 === 1;
	const monthly = quarterEnd ? ['1601-C'] : ['1601-C', '0619-E', '0619-F'];
	const tax = quarterEnd ? 'Compensation withholding' : 'Compensation, expanded or final withholding';

	add(date(month, 5), file, ['2000'], 'Monthly documentary stamp tax · ' + period);
	add(date(month, 5), file, ['2000-OT'], 'Documentary stamp tax on one-time transactions · ' + period);
	add(date(month, 8), 'e-SUBMISSION', [], 'CRM/POS eSales report for an even ninth TIN digit · ' + period);
	add(date(month, 10), 'e-SUBMISSION', [], 'CRM/POS eSales report for an odd ninth TIN digit · ' + period);
	add(date(month, 10), file, ['1600-VT', '1600-PT'], 'VAT or other percentage taxes withheld · ' + period);
	add(date(month, 10), file, ['1606'], 'Withholding on ordinary-asset real property transfers · ' + period);
	if (!quarterEnd) add(date(month, 10), file, ['0620'], 'Bank withholding on withdrawals from decedents’ accounts · ' + period);
	add(date(month, 10), file, ['2200-C'], 'Excise tax on taxable cosmetic procedures · ' + period);

	add(date(month, month === 1 ? 15 : 10), file, monthly, tax + ' · Non-eFPS · ' + period);
	for (const [index, group] of ['E', 'D', 'C', 'B', 'A'].entries()) {
		add(date(month, 11 + index), 'e-FILING', monthly, tax + ' · eFPS Group ' + group + ' · ' + period);
	}
	add(date(month, month === 1 ? 20 : 15), 'e-PAYMENT', monthly, tax + ' · eFPS Groups A–E · ' + period);

	// A fiscal quarter can end in any month. Only include the quarter that applies to a filer.
	const quarter = ' · Taxable quarter ending ' + end;
	add(date(month, 25), file, ['2550Q'], 'Quarterly VAT return' + quarter);
	add(date(month, 25), file, ['2551Q'], 'Quarterly percentage tax return' + quarter);
	add(date(month, 25), file, ['2550-DS'], 'VAT for nonresident digital service providers' + quarter);
	if (quarterEnd) {
		const last = date(month + 1, 0);
		add(last, file, ['1601-EQ'], 'Expanded withholding and quarterly alphalist' + quarter);
		add(last, file, ['1601-FQ'], 'Final withholding and quarterly alphalist' + quarter);
		add(last, file, ['1621'], 'Bank withholding on withdrawals from decedents’ accounts' + quarter);
		add(last, file, ['1602Q'], 'Final withholding on deposits and similar arrangements' + quarter);
		add(last, file, ['1603Q'], 'Final withholding on fringe benefits' + quarter);
		add(date(month, 20), 'DISTRIBUTION', ['2306', '2307'], 'Issue applicable withholding certificates to payees unless requested earlier' + quarter);
	}

	// Count 60 calendar days from each quarter-end, November 2026 through October 2027.
	add(date(month - 1, 60), file, ['1702Q'], 'Corporate income tax · First, second or third quarter ending ' + iso(date(month - 1, 0)));
	const annualEnd = iso(date(month - 3, 0));
	add(date(month, 15), file, ['1702-RT', '1702-EX', '1702-MX'], 'Annual corporate income tax · Year ending ' + annualEnd);
	add(date(month, 15), file, ['1707-A'], 'Annual capital gains on applicable share transfers · ' +
		(month === 4 ? 'Individuals and corporations' : 'Corporations') + ' · Year ending ' + annualEnd);
	add(date(month, 15), 'ONLINE REGISTRATION', [], 'Register bound loose-leaf books in ORUS · Year ending ' + end);
	add(date(month, 30), 'ONLINE REGISTRATION', [], 'Register computerized books in ORUS · Year ending ' + end);
}

add(date(1, 31), 'DISTRIBUTION', ['2316'], 'Give employees their 2026 compensation certificates unless due earlier on termination');
add(date(1, 31), 'e-FILING', ['1604-C'], 'Annual compensation withholding return and employee alphalist · 2026');
add(date(1, 31), 'e-FILING', ['1604-F'], 'Annual final withholding information return and alphalist · 2026');
add(date(2, 28), 'SUBMISSION', ['2316'], 'Submit signed certificates and list of employees covered by substituted filing · 2026');
add(date(3, 1), 'e-FILING', ['1604-E'], 'Annual expanded withholding and exempt income information return and alphalist · 2026');
const individual = ['1700', '1701', '1701A', '1701-MS'];
add(date(4, 15), file, individual, 'Annual individual income tax · Calendar year 2026');
add(date(10, 15), 'e-PAYMENT', individual, 'Second installment of 2026 individual income tax for eligible taxpayers who elected installments');
for (const month of [5, 8, 11]) {
	add(date(month, 15), file, ['1701Q'], 'Quarterly individual income tax · Quarter ending ' + iso(date(month - 1, 0)));
}

export const calendar2027 = {
	year: 2027,
	sourceNote: 'Selected deadlines calculated by TaxMate from BIR rules',
	asOf: '2026-12-13',
	coverage: 'Nationwide Philippine holidays under Proclamation 1427. Eid dates await separate proclamations. Check BIR advisories for extensions and special cases.',
	datePolicy: DEADLINE_NOTE,
	sources,
	holidays,
	days: [...entries].sort(([a], [b]) => a.localeCompare(b)).map(([date, deadlines]) => ({ date, deadlines }))
};

if (import.meta.main) {
	const json = JSON.stringify(calendar2027, null, 2) + '\n';
	const calendar = parseCalendar(json, 2027);
	mkdirSync('output', { recursive: true });
	writeFileSync('output/calendar-2027.json', json);
	console.log(calendar.deadlines.size, 'dates,', [...calendar.deadlines.values()].flat().length, 'deadlines,', calendar.holidays.size, 'holidays');
}

import { businessTaxSubmissionControls, type BusinessTaxControl } from './business-tax-submission-controls';
import { businessTaxReplacedControls, businessTaxSubmissionRows, type SubmissionRecord } from './business-tax-submission-rows';
import { formatInstallerDate, formatRevisedStockValue, prepareStockSubmission } from './stock-submission';

type Values = Record<string, string>;
type PeriodControls = { month: string; year: string; quarter?: string };

const periodControls: Readonly<Partial<Record<string, PeriodControls>>> = {
	'2550M': { month: 'frm2550m:RtnYear', year: 'frm2550m:txtYear' },
	'2550Q': { month: 'frm2550q:RtnMonth', year: 'frm2550q:txtYear', quarter: 'frm2550q:OptQuarter' },
	'2550Qv2024': { month: 'frm2550qv2024:selectedMonthNo2', year: 'frm2550qv2024:txtYearNo2', quarter: 'frm2550qv2024:OptQuarter' },
	'2551': { month: 'frm2551:rtnMonth', year: 'frm2551:txtYear', quarter: 'frm2551:qtr' },
	'2551Qv2018': { month: 'frm2551Qv2018:rtnMonth', year: 'frm2551Qv2018:txtYear', quarter: 'frm2551Qv2018:qtr' },
	'2551M': { month: 'frm2551m:ReturnMonth', year: 'frm2551m:txtNo3Year' },
	'2553': { month: 'frm2553:itemYearEndMonth', year: 'frm2553:txtYearEnded', quarter: 'frm2553:optQtr' }
};

export function supportsBusinessTaxSubmission(code: string): boolean {
	return Object.hasOwn(businessTaxSubmissionControls, code);
}

function checkLegacyInsuranceRates(code: string, values: Values): void {
	if (code !== '2551' && code !== '2551M') return;
	const monthly = code === '2551M';
	const fieldPattern = monthly ? /^atcCode(\d+)$/ : /^frm2551:txtTax(1[4-8])B$/;
	for (const [id, value] of Object.entries(values)) {
		const row = id.match(fieldPattern)?.[1];
		const atc = value.replace(/-prior$/, '');
		if (!row || (atc !== 'PT120' && atc !== 'PT130')) continue;
		const rateId = monthly ? 'txtTaxRate' + row : `frm2551:txtTax${row}D`;
		// The legacy HTAs select these fixed rates from the bundled atcCodes.xml.
		const installerRate = atc === 'PT120' ? 2 : monthly ? 10 : 4;
		if (values[rateId] && Number(values[rateId]) !== installerRate) {
			throw new Error(`The installer cannot represent the selected ${atc} rate for electronic filing on Form ${code}.`);
		}
	}
}

function installerYearMonth(code: string, month: string): string {
	// These two options were shipped without the leading zero in the original quarterly VAT return.
	return code === '2550Q' && /^(08|09)$/.test(month) ? month.slice(1) : month;
}

function installerDate(id: string, value: string): string {
	if (!/(date|rtnperiod|periodcovered)/i.test(id)) return value;
	return formatInstallerDate(value);
}

const internalControls = new Set([
	'ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret', 'driveSelectTPExport'
]);

function readControl(control: BusinessTaxControl, code: string, values: Values): SubmissionRecord {
	const [id, initial, group, option] = typeof control === 'string' ? [control] : control;
	if (typeof initial === 'boolean') {
		const selection = values[group];
		return [id, selection === undefined ? initial : selection === option || (option === 'Y' && selection === 'true')];
	}
	if (internalControls.has(id)) return [id, ''];
	if (id === 'txtEnroll') return [id, 'N'];
	if (id === 'txtFinalFlag') return [id, values[id] === '2' ? '2' : '0'];

	let value = values[id];
	if (id === 'frm2550qv2024:taxpayerEmailAddress') {
		value ||= values.txtEmail;
	}
	if (id.endsWith(':txtCurrentPage')) value ||= '1';
	value ||= initial ?? '';
	value = installerDate(id, value);
	if ((code === '2551' || code === '2553') && /^frm255[13]:txt(?:Tax)?1[4-8]B$/.test(id)) {
		if (value === 'PT010-1') value = 'PT010';
		if (value === 'OT011-zone') value = 'OT011';
	}
	return [id, value];
}

function preparePeriodicSubmission(code: string, draft: Values) {
	const period = periodControls[code];
	if (!period) return undefined;
	const month = (draft[period.month] ?? '').padStart(2, '0');
	const year = draft[period.year] ?? '';
	const quarter = period.quarter ? (draft[period.quarter] ?? '').replace(/^Q/, '') : '';
	if (!/^(0[1-9]|1[0-2])$/.test(month) || !/^\d{4}$/.test(year)
		|| (period.quarter && !/^[1-4]$/.test(quarter))) return undefined;
	checkLegacyInsuranceRates(code, draft);

	const monthValue = installerYearMonth(code, month);
	const values = { ...draft, [period.month]: monthValue };
	if (period.quarter) values[period.quarter] = quarter;
	return {
		values,
		schedules: businessTaxSubmissionRows(code, values),
		returnPeriod: monthValue + year + (quarter ? `Q${quarter}` : '')
	};
}

/** Encodes the clear-text RDO copy consumed by the existing native encryption/SFTP boundary. */
export function serializeBusinessTaxSubmission(code: string, draft: Values, now = new Date()) {
	if (!supportsBusinessTaxSubmission(code)) return undefined;
	const stock = code === '2552' || code === '2552v2018';
	const prepared = stock ? prepareStockSubmission(code, draft) : preparePeriodicSubmission(code, draft);
	const layout = businessTaxSubmissionControls[code];
	if (!prepared || !layout) return undefined;
	const { values, schedules, returnPeriod } = prepared;
	const replaced = businessTaxReplacedControls(code, schedules);
	const records = layout.flatMap(control => {
		if (typeof control === 'string' && control.startsWith('@')) {
			return (schedules[control.slice(1)] ?? []).map(([id, value]): SubmissionRecord => {
				if (typeof value !== 'string') return [id, value];
				return [id, installerDate(id, value)];
			});
		}
		if (replaced.has(typeof control === 'string' ? control : control[0])) return [];
		return [readControl(control, code, values)];
	});
	const tab = code === '2550Qv2024' ? '\n        ' : code === '2551Qv2018' ? '\n\t\t'
		: code === '2552v2018' ? '    \n            ' : '\t\n            ';
	const lineEnd = code === '2550Qv2024' ? '\n' : tab;
	const footer = code === '2552v2018' ? 'All Rights Reserved BIR 2014.0' : 'All Rights Reserved BIR 2012.0';
	const filed = code === '2550Qv2024' ? `<dateFiled>${filedDate(now)}</dateFiled>\n` : '';
	const body = records.map(([id, value]) => {
		const output = code === '2552v2018' && typeof value === 'string' ? formatRevisedStockValue(id, value) : value;
		return `<div>${id}=${output}${id}=</div>${lineEnd}`;
	}).join('');
	return {
		xml: `<?xml version='1.0'?>${tab}${body}${tab}${footer}${filed}`,
		returnPeriod,
		formCode: code
	};
}

function filedDate(now: Date): string {
	const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
	const { year, month, day } = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
	return `${year}/${month}/${day}`;
}

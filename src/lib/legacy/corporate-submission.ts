import { corporateFields, getCorporateIncomeForm } from '$lib/forms/corporate-income';
import { quarterlyCreditRowCount } from '$lib/forms/corporate-income/quarterly/extra-credits';
import controls from './corporate-submission-controls.json';

type SubmissionValues = Record<string, string>;
type SubmissionRecord = [id: string, value: string | boolean];

const prefix = 'frm1702q:';
const originalQuarterlyForms = new Set(['1702Q', '1702Qv2008C', '1702Qv2018C']);
const annualLayouts: Record<string, (string | boolean)[][]> = {
	'1702EX': controls['1702EX'],
	'1702EXv2018': controls['1702EXv2018'],
	'1702EXv2018C': controls['1702EXv2018'],
	'1702RT': controls['1702RT'],
	'1702RTv2018': controls['1702RTv2018'],
	'1702RTv2018C': controls['1702RTv2018']
};

export function supportsCorporateSubmission(code: string): boolean {
	return originalQuarterlyForms.has(code) || Object.hasOwn(annualLayouts, code);
}

function formatAmount(value: string): string {
	const amount = Number(value.replaceAll(',', ''));
	if (!Number.isFinite(amount)) throw new Error('Invalid amount in corporate submission payload.');
	const [whole, fraction] = amount.toFixed(2).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction;
}

/**
 * The v7.9.6.0 saveEncryptedProfile writers for the three quarterly HTAs walk
 * frmMain.elements in document order. The control table retains that order and
 * excludes controls that their writer skips. Its anchors are populated by the
 * HTAs' getRdo, ATCList and addColSched4 functions.
 */
export function serializeCorporateSubmission(code: string, values: SubmissionValues):
	{ xml: string; returnPeriod: string; formCode: string } | undefined {
	if (Object.hasOwn(annualLayouts, code)) {
		return serializeAnnualCorporate(code, values);
	}

	const form = getCorporateIncomeForm(code);
	if (!form?.quarter || !originalQuarterlyForms.has(code)) return undefined;

	const revised = code === '1702Qv2018C';
	const year = values[form.year] ?? '';
	const quarter = values[form.quarter]?.replace(/^Q/, '') ?? '';
	if (!/^\d{4}$/.test(year) || (revised && !/^20\d{2}$/.test(year)) || !/^[1-3]$/.test(quarter)) return undefined;

	const fields = new Map(corporateFields(form).map(field => [field.id, field]));
	const rows = controls[revised ? '1702Qv2018C' : '1702Q'];
	const extraCredits = revised ? quarterlyCreditRowCount(values) : 0;
	const records: SubmissionRecord[] = [];
	const current = { ...values, [form.quarter]: quarter };

	if (revised) {
		current[form.year] = year.slice(-2);
		current[prefix + 'txtCurrentPage'] = '1';
		current[prefix + 'rbATC_2'] = current[prefix + 'cbATC_2'] ? 'ATC_2' : '';
		if (extraCredits > 1) current[prefix + 'Sched4:txtOthrTxCrdts1'] = 'VARIOUS';
		if (extraCredits) current.resultOtherSpecify = formatAmount(current[prefix + 'Sched4:txtOthrTxCrdtAmnt1'] ?? '0');
		for (const field of ['TIN1', 'TIN2', 'TIN3', 'BranchCode']) {
			current[prefix + 'txtPg2' + field] = current[prefix + 'txt' + field] ?? '';
		}
		current[prefix + 'txtPg2TaxpayerName'] = current[prefix + 'txtTaxpayerName1'] ?? '';
	} else {
		current.txtTaxRate = code === '1702Q' ? '2%' : formatAmount(current.txtTaxRate ?? '2');
		if (current[prefix + 'optTreaty'] === 'N') current[prefix + 'lstTaxTreaty'] = '0';
	}

	for (const [id, fallback, source, option] of rows) {
		if (id === '@atc') {
			const atc = current[prefix + 'txtAtc'];
			const choices = controls.legacyAtcs;
			const rate = Number(current[prefix + 'txt25B']);
			const exact = choices.findIndex(([candidate, percent]) => candidate === atc && percent === rate);
			const selectedIndex = exact >= 0 ? exact : choices.findIndex(([candidate]) => candidate === atc);
			for (const [index] of choices.entries()) records.push([`Codename${index + 1}`, index === selectedIndex]);
			continue;
		}
		if (id === '@credits') {
			for (let index = 0; index < extraCredits; index++) {
				const key = prefix + 'sched4:';
				records.push(
					[key + 'Description' + index, current[key + 'Description' + index] ?? ''],
					[key + 'Amount' + index, formatAmount(current[key + 'Amount' + index] ?? '0')]
				);
			}
			continue;
		}
		if (typeof id !== 'string') continue;
		if (typeof fallback === 'boolean' && typeof source === 'string') {
			const choice = current[source];
			records.push([id, choice === undefined ? fallback : choice === option]);
			continue;
		}
		const value = source === 'empty' || id.startsWith('ebirOnline') || id === 'driveSelectTPExport'
			? ''
			: current[id] ?? (typeof fallback === 'string' ? fallback : '');
		const kind = fields.get(id)?.kind;
		records.push([id, kind === 'money' && value !== '' ? formatAmount(value) : value]);
	}

	// IE innerHTML normalizes the HTA's unrendered leading tab for the 2008
	// templates. The 2018 quarterly template uses eight-space indentation.
	const separator = revised ? '\n        ' : '\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>`).join(separator);
	return {
		xml: `<?xml version='1.0'?>${separator}${body}${separator}${separator}All Rights Reserved BIR 2012.0`,
		returnPeriod: `${year}Q${quarter}`,
		formCode: code
	};
}

function serializeAnnualCorporate(code: string, values: SubmissionValues):
	{ xml: string; returnPeriod: string; formCode: string } | undefined {
	const form = getCorporateIncomeForm(code);
	if (!form?.month) return undefined;
	const year = values[form.year] ?? '';
	const month = values[form.month]?.padStart(2, '0') ?? '';
	const legacy = code === '1702EX' || code === '1702RT';
	if (!/^\d{4}$/.test(year) || (!legacy && !/^20\d{2}$/.test(year)) || !/^(0[1-9]|1[0-2])$/.test(month)) return undefined;

	const fields = new Map(corporateFields(form).map(field => [field.id, field]));
	const exempt = code.startsWith('1702EX');
	const current: SubmissionValues = {
		...values,
		[form.year]: legacy ? year : year.slice(-2),
		[form.month]: month,
		'frm1702EX:txtCurrentPage': '1',
		'frm1702EX:rdoPg1Pt1I7RDO': values['frm1702EX:hdnPg1Pt1I7RDO'] || '000',
		'frm1702EX:txtPg1Pt1I12Email': values.txtEmail ?? values['frm1702EX:txtPg1Pt1I12Email'] ?? '',
		'frm1702RT:drpPg1Pt1I7RDOCode': values['frm1702RT:txtRDO'] || '000',
		'frm1702RT:txtPg1Pt1I12Email': values.txtEmail ?? values['frm1702RT:txtPg1Pt1I12Email'] ?? ''
	};
	const regularValue = legacy ? trimLegacyRegularValue : formatRegularAmount;
	const records: SubmissionRecord[] = [];
	const rows = annualLayouts[code];
	for (const [id, fallback, source, option] of rows) {
		if (id === '@supplemental' && typeof fallback === 'string') {
			const counter = exempt ? fallback + 'PopLength' : 'frm1702RT:txtCtrmodal' + fallback;
			const count = Number(values[counter] ?? '0');
			if (!Number.isInteger(count) || count < 0 || count > 99) return undefined;
			// The first and second generated pairs were replayed with a stub
			// DOM. EX advances column suffixes by two; RT uses one-based rows.
			const group = supplementalControls[fallback];
			if (!group) return undefined;
			for (let index = 0; index < count; index++) {
				for (const [firstId, initial, transform] of group) {
					const key = exempt
						? firstId.replace(/[34]$/, column => String(Number(column) + 2 * index))
						: firstId.replace(/1$/, () => String(index + 1));
					const input = current[key] ?? initial;
					const value = /Date/.test(key) ? originalDate(input) : input;
					records.push([key, exempt ? formatExemptValue(key, value, transform === 'amount') : regularValue(value)]);
				}
			}
			continue;
		}
		if (id === '@regularRow' && typeof fallback === 'string') {
			// addXMLRowModalTable uses the schedule base, a one-based row,
			// then C1/C2 and C3 for the special allowable deductions group.
			const count = Number(values[fallback + 'CtrModal'] ?? '0');
			if (!Number.isInteger(count) || count < 0 || count > 99) return undefined;
			const stem = fallback.slice('frm1702RT:'.length);
			const columns = regularRepeatableColumns[stem] ?? 2;
			const textColumns = stem === 'txtPg3Sc2I4' || stem === 'txtPg5Sc5I4' ? 2 : 1;
			for (let row = 1; row <= count; row++) {
				for (let column = 1; column <= columns; column++) {
					const key = `${fallback}.${row}C${column}`;
					const value = current[key] ?? '';
					records.push([key, column > textColumns ? regularValue(value || '0') : value.replace('(', '-').replace(')', '')]);
				}
			}
			continue;
		}
		if (id === '@exemptRow' && typeof fallback === 'string') {
			// The original modal counters are text controls, and these row IDs
			// are generated by AddRow_<schedule>PopTable in both revisions.
			const count = Number(values[fallback + 'PopLength'] ?? '0');
			if (!Number.isInteger(count) || count < 0 || count > 99) return undefined;
			const columns = exemptRepeatableColumns[fallback] ?? 2;
			const textColumns = columns === 3 ? 2 : 1;
			for (let row = 1; row <= count; row++) {
				for (let column = 1; column <= columns; column++) {
					const key = `frm1702EX:txt${fallback}_${row}Col${column}`;
					const value = current[key] ?? '';
					records.push([key, column > textColumns && value && !legacy ? formatRegularAmount(value) : formatExemptValue(key, value, column > textColumns)]);
				}
			}
			continue;
		}
		if (typeof id !== 'string') continue;
		if (typeof fallback === 'boolean' && typeof source === 'string') {
			const deduction = id === 'frm1702RT:rdoPg1Pt1I13OptionalStandard' ? 'frm1702RT:rdoPg1Pt1I13ItemizedDeduction' : source;
			const sourceId = fields.get(id)?.kind === 'checkbox' ? id : deduction;
			const choice = current[sourceId];
			const checked = choice === option || choice === id || (fields.get(sourceId)?.kind === 'checkbox' && choice === 'Y');
			records.push([id, choice === undefined ? fallback : checked]);
			continue;
		}
		const field = fields.get(id);
		let value = typeof fallback === 'string' ? fallback : '';
		if (id === 'frm1702EX:txtPg2Pt4I40TaxRate' && code === '1702EXv2018C') value = '0';
		if (id === 'frm1702RT:Pg2Pt4I40IncomeTaxRate' && code === '1702RTv2018C') value = '30';
		if (id.startsWith('ebirOnline') || id === 'driveSelectTPExport') {
			value = '';
		} else {
			value = current[id] ?? value;
		}
		if (field?.kind === 'date') value = originalDate(value);
		if (exempt) value = formatExemptValue(id, value, source === 'amount');
		else if (legacy || field?.kind === 'money') value = regularValue(value);
		else value = value.replace('(', '-').replace(')', '');
		records.push([id, value]);
	}

	// The 2014 annual writers use the filename from createXMLFileName,
	// which expands the two-digit form-year control.
	const separator = '\n            ';
	const body = records.map(([id, value]) => `<div>${id}=${value}${id}=</div>`).join(separator);
	return {
		xml: `<?xml version='1.0'?>${separator}${body}${separator}${separator}All Rights Reserved BIR 2014.0`,
		returnPeriod: month + year,
		formCode: code
	};
}

function formatRegularAmount(value: string): string {
	return value.replace('(', '-').replace(')', '').replace(/(^-?\d+)(\.\d+)?$/, (_, whole: string, cents?: string) =>
		whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (cents ?? ''));
}

const regularRepeatableColumns: Record<string, number> = {
	txtPg3Sc2I4: 3,
	txtPg5Sc5I4: 3,
	txtPg5Sc6AI7: 6,
	txtPg8Sc12I4: 4
};
const exemptRepeatableColumns: Record<string, number> = { Pg3Pt6S2I4: 3, Pg5S5I4: 3, Pg7S9Pt1: 4 };
const supplementalControls: Record<string, string[][]> = {
	Pg7S9Pt2: controls.Pg7S9Pt2,
	Pg7S9Pt3: controls.Pg7S9Pt3,
	Pg7S9Pt4: controls.Pg7S9Pt4,
	Pg7S9Pt5: controls.Pg7S9Pt5,
	Pg7S9Pt6: controls.Pg7S9Pt6,
	Pg8Sc12II: controls.Pg8Sc12II,
	Pg8Sc12III: controls.Pg8Sc12III,
	Pg8Sc12IV: controls.Pg8Sc12IV,
	Pg8Sc13I: controls.Pg8Sc13I,
	Pg8Sc13II: controls.Pg8Sc13II
};

function originalDate(value: string): string {
	return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
}

function formatExemptValue(id: string, value: string, amount: boolean): string {
	if (id === 'frm1702EX:txtPg1Pt1I12Email') return escape(value);
	if (amount) return value.replaceAll(',', '').replace(/^\((.*)\)$/, '-$1');
	return value.toUpperCase();
}

function trimLegacyRegularValue(value: string): string {
	const unwrapped = value.replace('(', '-').replace(')', '');
	const numeric = Number(unwrapped.replaceAll(',', ''));
	return !Number.isFinite(numeric) || numeric === 0 || unwrapped.startsWith('0') ? unwrapped : String(numeric);
}

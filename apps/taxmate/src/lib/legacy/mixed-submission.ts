import { formatSubmissionRecord } from './submission-envelope';
import { mixedHasActivities } from '#lib/forms/corporate-income/mixed/attachments.ts';
import definitions from './mixed-submission-controls.json';

type Values = Record<string, string>;
type MixedCode = keyof typeof definitions;
type Control = [id: string, fallback?: string | boolean, modeOrGroup?: string, sourceOrChoice?: string];
type Detail = ['@rows', counter: string, controls: Control[], editableColumns: number, subtotalIds?: string[]];
type Spec = {
	separator: string;
	records: (Control | Detail)[];
	clonedControls: (Control | Detail)[];
};

const prefix = 'frm1702MX:';
const data = definitions as unknown as Record<MixedCode, Spec>;
const emailField = prefix + 'txtPg1Pt1I12Email';
const yearField = prefix + 'txtPg1I2YearEnd';
const monthField = prefix + 'ddlPg1I2Date';
const amendedField = prefix + 'rdoPg1I3Amended';
const dialogControls = /^(?:ebirOnline|driveSelectTPExport)/;

export function supportsMixedSubmission(code: string): code is MixedCode {
	return Object.hasOwn(definitions, code);
}

function normalizedNumber(value: string): string {
	const digits = value.replaceAll(',', '');
	return digits.includes('(') && digits.includes(')') ? digits.replace('(', '-').replace(')', '') : digits;
}

function renderValue(id: string, value: string, mode: string): string {
	if (id === emailField) return escape(value);
	if (mode === 'number') return normalizedNumber(value);
	if (mode === 'date') return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
	return value.toUpperCase();
}

function checked(value: string): boolean {
	return value !== '' && !/^(?:N|false|0|off)$/i.test(value);
}

function count(value: string | undefined): number | undefined {
	const parsed = Number(value ?? '0');
	return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 99 ? parsed : undefined;
}

export function serializeMixedSubmission(code: string, values: Values):
	{ xml: string; returnPeriod: string; formCode: string } | undefined {
	if (!supportsMixedSubmission(code)) return;
	const year = (values[yearField] ?? '').replace(/^20(?=\d{2}$)/, '');
	const month = (values[monthField] ?? '').padStart(2, '0');
	if (!/^\d{2}$/.test(year) || !/^(0[1-9]|1[0-2])$/.test(month)) return;
	const amended = values[amendedField] === 'Y';
	const active = mixedHasActivities(code, values);
	const exempt = active ? count(values[prefix + 'totalEXAttach']) : 0;
	const special = active ? count(values[prefix + 'totalSPAttach']) : 0;
	if (exempt === undefined || special === undefined) return;

	const template = data[code];
	const current: Values = {
		...values,
		[yearField]: year,
		[monthField]: month,
		[emailField]: values.txtEmail ?? values[emailField] ?? '',
		[prefix + 'totalEXAttach']: String(exempt),
		[prefix + 'totalSPAttach']: String(special)
	};
	const records: [string, string | boolean][] = [];
	const add = (id: string, value: string | boolean) => records.push([id, value]);
	const subtotals = new Map<string, number>();

	const emit = (controls: readonly (Control | Detail)[], suffix?: string): boolean => {
		const expand = (id: string) => suffix ? id.replaceAll('AttM', suffix) : id;
		for (const entry of controls) {
			if (entry[0] === '@EX' || entry[0] === '@SP') {
				const group = entry[0].slice(1);
				const groups = entry[0] === '@EX' ? exempt : special;
				for (let index = 1; index <= groups; index++) {
					if (!emit(template.clonedControls, group + index)) return false;
				}
				continue;
			}
			if (entry[0] === '@rows' && Array.isArray(entry[2])) {
				const [, counter, details, columns, subtotalIds = []] = entry as Detail;
				const rows = count(current[expand(counter)]);
				if (rows === undefined) return false;
				for (let row = 1; row <= rows; row++) {
					const ids = details.map(([id]) => expand(id).replace('{row}', String(row)));
					// Supplemental rows arrive from legacy imports. An orphaned
					// counter cannot stand in for the imported row data.
					if (columns === 0 && !ids.some(id => current[id]?.trim())) return false;
					const amounts: number[] = [];
					for (const [index, [, fallback = '', mode = '']] of details.entries()) {
						const id = ids[index];
						let value = current[id] ?? String(fallback);
						if (mode === 'number' && index < columns) amounts.push(Number(normalizedNumber(value)) || 0);
						if (index === columns && details.length === columns + 1) {
							const total = amounts.reduce((sum, amount) => sum + amount, 0);
							amounts.push(total);
							value = String(Math.trunc(total));
						}
						add(id, renderValue(id, value, mode));
					}
					for (const [index, subtotal] of subtotalIds.entries()) {
						const id = expand(subtotal);
						subtotals.set(id, (subtotals.get(id) ?? 0) + (amounts[index] ?? 0));
					}
				}
				continue;
			}

			const [control, fallback = '', modeOrGroup = '', sourceOrChoice = ''] = entry as Control;
			const id = expand(control);
			if (typeof fallback === 'boolean') {
				const value = current[id];
				if (suffix && /:rdoPg1AttM(?:Exempt|SpecialRate)$/.test(control)) {
					add(id, suffix.startsWith('EX') ? sourceOrChoice === 'Exempt' : sourceOrChoice === 'SpecialRate');
				} else if (value !== undefined) {
					add(id, checked(value));
				} else {
					const group = current[expand(modeOrGroup)];
					add(id, group === undefined ? fallback : group === sourceOrChoice || group === id);
				}
				continue;
			}
			const value = dialogControls.test(id) ? '' : current[expand(sourceOrChoice || control)] ?? fallback;
			add(id, renderValue(id, value, modeOrGroup));
		}
		return true;
	};

	if (!emit(template.records)) return;
	const separator = template.separator;
	const body = records.map(([id, value]) => {
		const subtotal = subtotals.get(id);
		return formatSubmissionRecord(id, subtotal === undefined ? value : Math.trunc(subtotal));
	}).join(separator);
	return {
		formCode: code,
		returnPeriod: month + year + (amended && code !== '1702MX' ? 'V1' : ''),
		xml: "<?xml version='1.0'?>" + separator + body + separator + separator + 'All Rights Reserved BIR 2014.0'
	};
}

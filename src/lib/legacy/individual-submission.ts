import individualControls from './individual-submission-controls.json';

type Values = Record<string, string>;
type Control = readonly [
	id: string,
	mode?: string | Control[],
	fallback?: string,
	source?: string,
	choice?: string
];
type Spec = { separator: string; footer: string; controls: Control[] };
type IndividualSubmission = { xml: string; returnPeriod: string; formCode: string };

const specs = individualControls as unknown as Record<string, Spec>;
const legacyDialogText = new Set([
	'ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret', 'driveSelectTPExport'
]);
const filingYear = {
	'1700': 'frm1700:txtYear',
	'1700v2018': 'frm1700:txtPg1I1Year',
	'1701': 'frm1701:txtPg1I1Year',
	'1701v2018': 'frm1701:txtPg1I1Year',
	'1701A': 'frm1701A:txtYear',
	'1701MS': 'frm1701MS:txtYearNo1',
	'1701Q': 'frm1701q:txtYear',
	'1701Qv2018': 'frm1701q:txtYear'
} as const;

type IndividualCode = keyof typeof filingYear;

export function supportsIndividualSubmission(code: string): code is IndividualCode {
	return Object.hasOwn(specs, code);
}

function shortYear(year: string): string {
	return /^20\d{2}$/.test(year) ? year.slice(2) : year;
}

function quarter(values: Values): string {
	const selection = (values['frm1701q:DateQuarter'] ?? '').replace(/^Q/, '');
	return /^[123]$/.test(selection) ? selection : '';
}

function installerPeriod(code: IndividualCode, values: Values): string {
	const year = values[filingYear[code]] ?? '';
	switch (code) {
		case '1700':
			return shortYear(year);
		case '1700v2018':
			return year;
		case '1701':
			return (values['frm1701:ddlPg1I1Month'] ?? '12') + shortYear(year) +
				(values['frm1701:rdoPg1I2Ammend'] === 'Yes' ? 'V1' : '');
		case '1701v2018':
			return '12' + year;
		case '1701A':
			return (values['frm1701A:txtMonth'] ?? '12') + year +
				(values['frm1701A:optAmendedReturn'] === 'Y' ? 'V1' : '');
		case '1701MS':
			return (values['frm1701MS:txtMonthNo1'] ?? '12') + year;
		case '1701Q':
		case '1701Qv2018': {
			const selected = quarter(values);
			return year + (selected ? 'Q' + selected : '');
		}
	}
}

function unformat(value: string): string {
	const digits = value.replaceAll(',', '');
	return digits.includes('(') && digits.includes(')') ? digits.replace('(', '-').replace(')', '') : digits;
}

function formatAmount(value: string, decimals: number): string {
	const amount = unformat(value);
	if (!/^-?\d+(?:\.\d+)?$/.test(amount)) return value;
	const [whole, fraction] = amount.split('.');
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return decimals ? grouped + '.' + (fraction ?? '').padEnd(decimals, '0') : grouped;
}

function checked(value: string): boolean {
	return !['', 'false', '0', 'N', 'off'].includes(value);
}

/** RDO copy serialization for the individual returns in the 7.9.6.0 installer.
 * The ordered control lists come from each BIR-Form*.hta frmMain, including RDO
 * selectors inserted by the load functions. EX/SP template controls and 1701A
 * repository rows are expanded at their original DOM locations.
 * Source functions: saveEncryptedProfile and createXMLFileName in each form.
 */
export function serializeIndividualSubmission(code: string, values: Values): IndividualSubmission | undefined {
	if (!supportsIndividualSubmission(code)) return;
	const spec = specs[code];
	const records: string[] = [];
	const add = (id: string, value: string | boolean) => records.push(`<div>${id}=${value}${id}=</div>`);
	const attachments = /^EX(\d+),SP(\d+)$/.exec(values['frm1701:txtAttachmentTypes'] ?? '');
	const nativeAttachmentIds = Object.keys(values).flatMap(id => {
		const suffix = /(?:EX|SP)[1-9]\d*$/.exec(id)?.[0];
		return suffix ? [suffix] : [];
	});
	const suffixes = [...new Set(nativeAttachmentIds)].sort((left, right) => Number(left.slice(2)) - Number(right.slice(2)));

	const emit = (controls: readonly Control[], suffix?: string) => {
		for (const [template, mode, fallback = '', source = template, choice = ''] of controls) {
			if ((template === 'EX' || template === 'SP') && Array.isArray(mode)) {
				const count = Number(attachments?.[template === 'EX' ? 1 : 2] ?? 0);
				for (const attachment of suffixes) {
					if (attachment.startsWith(template) && Number(attachment.slice(2)) <= count) emit(mode, attachment);
				}
				continue;
			}
			if (template === 'rows' && (mode === 'A' || mode === 'B')) {
				const prefix = `frm1701A:txtmodalPartIV${mode}`;
				const count = Number(values[`frm1701A:txtCtrmodalPartIV${mode}`] ?? 0);
				const nativeRows = Object.keys(values).flatMap(id => {
					const match = id.startsWith(prefix) && /^(?:Desc)?_([1-9]\d*)C[123]$/.exec(id.slice(prefix.length));
					return match && Number(match[1]) <= count ? [Number(match[1])] : [];
				});
				for (const index of [...new Set(nativeRows)].sort((left, right) => left - right)) {
					add(`${prefix}Desc_${index}C1`, values[`${prefix}Desc_${index}C1`] ?? '');
					for (const column of [2, 3]) {
						const id = `${prefix}_${index}C${column}`;
						add(id, formatAmount(values[id] ?? '0.00', 2));
					}
				}
				continue;
			}

			const id = suffix ? template.replaceAll('TYPE', suffix) : template;
			const key = suffix ? source.replaceAll('TYPE', suffix) : source;
			if (legacyDialogText.has(id)) {
				add(id, '');
				continue;
			}
			if (mode === 'radio') {
				const direct = values[id];
				const selected = source === 'frm1701q:DateQuarter' ? quarter(values) || undefined : values[key];
				const active = direct !== undefined ? checked(direct) :
					selected !== undefined ? selected === choice || selected === id : fallback === '1';
				add(id, active);
				continue;
			}
			if (mode === 'check') {
				add(id, checked(values[key] ?? fallback));
				continue;
			}

			let value = values[key] ?? fallback;
			if (key === 'txtEmail') value = values.txtEmail ?? values[id] ?? fallback;
			if ((code === '1700' || code === '1701') && id === filingYear[code]) value = shortYear(value);
			if (values[key] !== undefined && mode === 'money') value = formatAmount(value, fallback === '0' ? 0 : 2);
			if (values[key] !== undefined && mode === 'peso') value = formatAmount(value, 0);
			if (mode === 'unformat' || mode === 'unformat-peso') value = unformat(value);
			if (mode === 'unformat-peso') value = value.replace(/^(\-?\d+)\.00$/, '$1');
			if (mode === 'escape') value = escape(value);
			add(id, value);
		}
	};
	emit(spec.controls);

	const separator = spec.separator;
	return {
		formCode: code,
		returnPeriod: installerPeriod(code, values),
		xml: "<?xml version='1.0'?>" + separator + records.join(separator) + separator + separator + spec.footer
	};
}

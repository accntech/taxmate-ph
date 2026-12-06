import { getWithholdingAtcs, getWithholdingDefinition, normalizeWithholdingTreatyScheduleCode, withholdingFields, withholdingSchedules, withoutInactiveWithholdingScheduleValues } from '$lib/forms/withholding/withholding-definitions';
import { taxTypeOptions } from '$lib/forms/form-0605/tax-types';
import { monthlyRemittanceDueDate } from '$lib/forms/withholding/withholding-rules';
import { joinRegisteredLines } from '$lib/profiles/profile';
import { withholdingSubmissionAtcs } from './withholding-submission-atcs';
import { withholdingControlLayouts } from './withholding-submission-controls';

type Values = Record<string, string>;
type WireValue = string | boolean;
type Payload = { xml: string; returnPeriod: string; formCode: string };

const form0605Atcs = [
	'FP010 FP020 FP030 FP040 FP042 FP050 FP051 FP060 FP070 FP071 FP090 FP100 FP110 FP120 FP130 FP140 FP141 FP150 FP160 FP170 FP180 FP190 FP930',
	'II011 II012 II013 MC010 MC020 MC030 MC031 MC040 MC050 MC060 MC090 MC180 MC190 MC200 MC210 MC220 MC230 MC240 VM160',
	'XA010 XA020 XA031 XA032 XA033 XA040 XA051 XA052 XA053 XA061 XA062 XA070 XA080 XA090',
	'XB010 XB020 XB030 XB040 XB050 XB060 XB070 XB080 XB090 XB100 XC010',
	'XG020 XG030 XG040 XG050 XG060 XG070 XG080 XG090 XG100 XG110 XG120',
	'XM010 XM020 XM030 XM040 XM050 XM051 XP010 XP020 XP030 XP040 XP060 XP070 XP080 XP090 XP100 XP110 XP120 XP130 XP131 XP140 XP150 XP160 XP170 XP180 XP190',
	'XT010 XT020 XT030 XT040 XT050 XT060 XT070 XT080 XT090 XT100 XT110 XT120 XT130 DS010 IC080',
	'PT010 PT040 PT041 PT060 PT070 PT090 PT140 PT150 PT160 PT170 PT180 PT105 PT101 PT102 PT103 PT104 PT113 PT114 PT115 PT120 PT130 PT132 EXB10 WV110'
].join(' ').split(' ');

const interestAndCompensationRadios: Readonly<Record<string, string>> = {
	AmendedRtn: 'optAmend', j_id217: 'optAmend', TaxWithheld: 'optWithheld',
	OptTaxWithheld: 'optWithheld', AnyTaxHeld: 'optWithheld', AmendedReturn: 'optAmend', j_id252: 'optWithheld', CategoryAgent: 'optCategory',
	CatAgent: 'optCategory', OptCategoryAgent: 'optCategory', j_id392: 'optCategory',
	SpecialTax: 'optRelief', OptSpecialTax: 'optRelief', SpecialLaw: 'optRelief', j_id398: 'optRelief', rdTreaty: 'optRelief'
};

const reliefOptions: Readonly<Record<string, string>> = {
	'special rate': '1', 'special law': '1', 'international tax treaty': '2', both: '3'
};

const annualIdentity: Readonly<Record<string, string>> = {
	tinA: 'txtTIN1', tinB: 'txtTIN2', tinC: 'txtTIN3', branchCode: 'txtBranchCode',
	registeredName: 'txtTaxpayerName', telephoneNumber: 'txtTelNum', zipCode: 'txtZipCode',
	rdoCode: 'txtRDOCode', description: 'txtLineBus'
};

const secondaryIdentity: Readonly<Record<string, string>> = {
	txtPg2TIN1: 'txtTIN1', txtPg2TIN2: 'txtTIN2', txtPg2TIN3: 'txtTIN3',
	txtPg2BranchCode: 'txtBranchCode', txtPg2TaxpayerName: 'txtTaxpayerName'
};

const annualRadios: Readonly<Record<string, string>> = {
	amendedRtn: 'optAmend', AmendedRtn: 'optAmend', j_id217: 'optAmend',
	categoryAgent: 'optCategory', WthldngAgntCtgry: 'optCategory', j_id392: 'optCategory',
	topAgent: 'topAgent', TpWthldngAgnt: 'topAgent', privateAgent: 'topAgent',
	releasedOfFunds: 'releasedOfFunds', taxRelief: 'optRelief'
};

const paymentManners: Readonly<Record<string, string>> = {
	'Self-assessment': '1', 'Penalties': '5', 'Tax deposit / advance payment': '2',
	'Income tax second installment': '3', 'Others': '4',
	'Preliminary/final assessment / deficiency': '6',
	'Accounts receivable / delinquent account': '7'
};

const paymentModes: Readonly<Record<string, string>> = {
	'Installment': '1', 'Partial payment': '2', 'Full payment': '3'
};

function splitDate(value: string): { year: string; month: string; day: string } {
	const [year = '', month = '', day = ''] = value.split('-');
	return { year, month, day };
}

function money(value: string): string {
	if (!value) return value;
	const amount = Number(value.replaceAll(',', ''));
	if (!Number.isFinite(amount)) throw new Error('Invalid amount in withholding submission payload.');
	const [whole, cents] = amount.toFixed(2).split('.');
	return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

function dateControl(value: string): string {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
	const { year, month, day } = splitDate(value);
	return `${month}/${day}/${year}`;
}

function timestamp(now: Date): string {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Asia/Manila', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'
	}).formatToParts(now).filter(part => part.type !== 'literal').map(part => part.value).join('');
}

function reliefSelection(choice: string, description: string, options: Readonly<Record<string, string>>, supportedCodes: string, blank = '0'): string {
	if (choice !== 'Y') return blank;
	const value = description.trim().toLowerCase();
	const code = Object.hasOwn(options, value) ? options[value] : value;
	if (!supportedCodes.includes(code) || code.length !== 1)
		throw new Error('Choose a tax relief option supported by the installer form.');
	return code;
}

function radioValue(selected: string | undefined, option: string | undefined, initial: boolean): boolean {
	return selected === undefined ? initial : selected === option;
}

export function supportsWithholdingSubmission(code: string): boolean {
	return Object.hasOwn(withholdingControlLayouts, code);
}

/** Reconstructs the form's pre-encryption RDO copy from its original ordered form controls. */
export function serializeWithholdingSubmission(
	code: string,
	draft: Values,
	now = new Date()
): Payload | undefined {
	const layout = supportsWithholdingSubmission(code) ? withholdingControlLayouts[code] : undefined;
	const definition = getWithholdingDefinition(code);
	if (!layout || !definition) return undefined;

	const values = withoutInactiveWithholdingScheduleValues(definition, draft);
	const prefix = definition.prefix;
	const field = (name: string) => values[prefix + name] ?? '';
	const monthValue = /^\d$/.test(field('txtMonth')) ? field('txtMonth').padStart(2, '0') : field('txtMonth');
	const quarterValue = /^[1-4]$/.test(field('optQuarter')) ? `Q${field('optQuarter')}` : field('optQuarter');
	const fields = new Map(withholdingFields(definition, values).map(field => [field.id, field]));
	const sourceText = (id: string, fallback: string): string => {
		const value = values[id];
		if (value === undefined) return fallback;
		const type = fields.get(id)?.type;
		if (type === 'money') return money(value || fallback);
		if (type === 'date') return dateControl(value);
		return value;
	};
	const sourceRecords: Record<string, WireValue> = {
		txtEmail: values.txtEmail ?? '',
		txtFinalFlag: values.txtFinalFlag ?? '0',
		txtEnroll: 'N',
		adminUser: '',
		ebirOnlineConfirmUsername: '',
		ebirOnlineUsername: '',
		ebirOnlineSecret: '',
		driveSelectTPExport: ''
	};
	const assign = (name: string, value: WireValue) => { sourceRecords[prefix + name] = value; };
	let returnPeriod = field('txtYear');
	let radioSource: (name: string) => string | undefined = () => undefined;
	const generated: Record<string, [string, WireValue][]> = {};

	if (code === '0619E' || code === '0619F') {
		const month = monthValue;
		assign('txtMonth', month);
		const year = field('txtYear');
		const due = splitDate(field('dueDate') || monthlyRemittanceDueDate(year, month));
		assign('txtDueMonth', due.month);
		assign('txtDueDay', due.day || '10');
		assign('txtDueYear', due.year);
		if (code === '0619E') assign('txtTaxTypeCode', 'WE');
		returnPeriod = month + year + (code === '0619F' ? field('txtTaxTypeCode') : '');
		radioSource = name => values[prefix + name.split(':')[0]];
	} else if (code === '0605') {
		const date = splitDate(field('date'));
		const due = splitDate(field('dueDate'));
		assign('txtDueDateMonth', due.month);
		assign('txtDueDateDay', due.day);
		assign('txtDueDateYear', due.year);
		assign('txtReturnPeriodMonth', date.month);
		assign('txtReturnPeriodDay', date.day);
		assign('txtReturnPeriodYear', date.year);
		assign('txtTaxPayerName', field('txtTaxpayerName'));
		assign('txtAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
		sourceRecords.txtATCCode = field('txtATCCode');
		sourceRecords.txtTaxTypeCode = field('txtTaxTypeCode');
		const taxTypes = taxTypeOptions.slice(0, 37); // Original taxTypeCodeCount.
		if (field('txtTaxTypeCode') && !taxTypes.some(({ value }) => value === field('txtTaxTypeCode'))) {
			throw new Error('Choose a 0605 tax type present in the installer selector.');
		}
		if (field('txtATCCode') && !form0605Atcs.includes(field('txtATCCode'))) {
			throw new Error('Choose a 0605 ATC present in the installer selector.');
		}
		generated['@tbllistAtcCode'] = form0605Atcs.map((atc, index) =>
			[`AtcCode${index + 1}`, atc === field('txtATCCode')]);
		generated['@tbllistTaxTypeCode'] = taxTypes.map(({ value }, index) =>
			[`TaxTypeCode${index + 1}`, value === field('txtTaxTypeCode')]);
		returnPeriod = date.month + date.day + date.year + timestamp(now);
		radioSource = name => {
			const group = name.replace(/(?::_|_)\d$/, '');
			if (group === 'itemFiscalStartMonth') return { Calendar: 'C', Fiscal: 'F' }[field(group)];
			if (group === 'itemMannerOfPayment' || group === 'itemMannerOfPaymentB') return paymentManners[field('itemMannerOfPayment')];
			if (group === 'itemModeOfPayment') return paymentModes[field(group)];
			return values[prefix + group];
		};
	} else if (code === '1601C' || code === '1601Cv2018') {
		returnPeriod = monthValue + field('txtYear');
		assign('selTreaty', reliefSelection(field('optRelief'), field('reliefDescription'), reliefOptions,
			code === '1601C' ? '12' : '123'));
		if (code === '1601C') {
			assign('j_id201', monthValue);
			assign('txtPayerName', field('txtTaxpayerName'));
			assign('txtAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
			const adjustments = withholdingSchedules(definition, values).find(schedule => schedule.id === 'adjustments');
			const adjustmentFields = [
				['TxtMonthYear', 'txtMonthYear'], ['TxtDatePaid', 'txtDatePaid'],
				['TxtRORNo', 'txtNumber'], ['TxtBankCode', 'txtBankCode'],
				['TxtTaxPaid', 'txtTaxPaid'], ['TxtShouldTaxDue', 'txtShouldTaxDue'],
				['TxtCurrentYear', 'txtAdjustments'], ['TxtFromYearEnd', 'txtAdjustments']
			] as const;
			let modalTotal = 0;
			generated['@tbllistSectionA'] = [];
			for (const [index] of (adjustments?.rows ?? []).entries()) {
				const period = field(`sched1:periodType${index}`);
				const fixed = index < 3;
				const row = fixed ? index + 1 : index - 3;
				const targetBase = prefix + 'SectionA:';
				const rowRecords: [string, WireValue][] = adjustmentFields.map(([target, source]) => {
					const dormantAmount = (target === 'TxtCurrentYear' && period !== 'M') ||
						(target === 'TxtFromYearEnd' && period === 'M');
					const isMoney = ['TxtTaxPaid', 'TxtShouldTaxDue', 'TxtCurrentYear', 'TxtFromYearEnd'].includes(target);
					return [`${targetBase}${target}${fixed ? 'Radio' : ''}${row}`,
						dormantAmount ? '0.00' : sourceText(`${prefix}sched1:${source}${index}`, isMoney ? '0.00' : '')];
				});
				if (fixed) {
					sourceRecords[`${targetBase}SelMonthYear${row}_1`] = period === 'M';
					sourceRecords[`${targetBase}SelMonthYear${row}_2`] = period === 'Y';
					Object.assign(sourceRecords, Object.fromEntries(rowRecords));
				} else {
					generated['@tbllistSectionA'].push(
						[`checkSectionADelete${row}`, false],
						[`${targetBase}SelMonthYear${row}`, period || 'Y'],
						...rowRecords
					);
					modalTotal += Number(field(`sched1:txtAdjustments${index}`).replaceAll(',', ''));
				}
			}
			assign('txtTax26', money(field('txtTax19') || '0'));
			sourceRecords.txtDvTotalAmount7a7b = money(String(modalTotal));
		} else {
			assign('txtMonth', monthValue);
			for (const [target, source] of Object.entries(secondaryIdentity)) assign(target, field(source));
			assign('txtCurrentPage', '1');
			assign('sched1:txtTotal1', money(field('txtTax26') || '0'));
		}
		radioSource = name => values[prefix + interestAndCompensationRadios[name.replace(/(?::_|_)[\dPG]$/, '')]];
	} else if (Object.hasOwn(withholdingSubmissionAtcs, code)) {
		const quarter = quarterValue;
		const realProperty = code === '1600WP';
		const monthly = code !== '1601FQ' && !realProperty;
		const reliefEnabled = field('optRelief') === 'Y';
		const category = field('optCategory');
		const schedules = withholdingSchedules(definition, values);
		const sourceAtcs = (withholdingSubmissionAtcs[code][category] ?? '').split(' ').filter(Boolean);
		if (reliefEnabled && !realProperty) sourceAtcs.push('N/A:0');
		const options = sourceAtcs.map(value => value.split(':'));
		const regularRows = schedules.find(schedule => schedule.id === 'atc')?.rows ?? [];
		const selections = new Map<number, number>();
		for (const [index] of regularRows.entries()) {
			const row = index + 1;
			const atc = field(`txtAtcCode${row}`);
			if (!atc) continue;
			const rate = field(`txtTaxRate${row}`);
			const exact = options.findIndex(([id, expected]) => id === atc && Number(expected) === Number(rate));
			const option = exact >= 0 ? exact : options.findIndex(([id]) => id === atc);
			if (option < 0 || selections.has(option)) throw new Error(`Unsupported or duplicate ATC for ${code}: ${atc}.`);
			selections.set(option, row);
		}
		const ordered = [...selections.entries()].sort(([left], [right]) => left - right);
		const minimum = code === '1601FQ' ? 6 : 0;
		const rowCount = Math.max(minimum, ordered.length);
		const atcControl = code === '1600' || code === '1601E' ? 'txtAtcCd' : 'txtAtcCode';
		const mainRows: [string, WireValue][] = [];
		const overflow: [string, WireValue][] = [];
		let overflowTax = 0;
		for (let index = 0; index < rowCount; index++) {
			const row = ordered[index]?.[1];
			const wire = index + 1;
			const records = minimum && wire > minimum ? overflow : mainRows;
			const codeValue = row ? field(`txtAtcCode${row}`) : '';
			const baseValue = row ? sourceText(`${prefix}txtTaxBase${row}`, '0.00') : '';
			const rateValue = row ? field(`txtTaxRate${row}`) : '';
			const taxValue = row ? sourceText(`${prefix}txtTaxbeWithHeld${row}`, '0.00') : '0.00';
			records.push(
				[`${prefix}${atcControl}${wire}`, codeValue],
				[`${prefix}txtTaxBase${wire}`, baseValue],
				[`${prefix}txtTaxRate${wire}`, rateValue],
				[`${prefix}txtTaxbeWithHeld${wire}`, taxValue]
			);
			if (minimum && wire > minimum) overflowTax += Number(taxValue.replaceAll(',', ''));
		}
		generated['@tbodyComputeTax'] = mainRows;
		generated['@tbodyOtherTax'] = overflow;
		const selector = ['1600WP', '1601F', '1601FQ'].includes(code) ? 'AtcCd' : 'AtcCode';
		generated['@tbllistAtcCode'] = options.map((_, index) => [`${selector}${index + 1}`, selections.has(index)]);
		sourceRecords.hPartIITableSize = String(rowCount);
		if (monthly) {
			returnPeriod = monthValue + field('txtYear');
			assign('j_id201', monthValue);
		} else if (realProperty) {
			const { month, day, year } = splitDate(field('date'));
			returnPeriod = month + day + year;
			for (const [part, value] of Object.entries({ Month: month, Day: day, Year: year })) {
				assign(`DateWithholding${part}`, value);
				assign(`DateWithholdingTo${part}`, value);
			}
		} else {
			returnPeriod += quarter;
			for (const [target, source] of Object.entries(secondaryIdentity)) assign(target, field(source));
			assign('txtCurrentPage', '1');
			assign('txtTotalOtherTax', money(String(overflowTax)));
		}
		if (minimum === 0) assign('txtAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
		if (code === '1600') {
			assign('txtPayerName', field('txtTaxpayerName'));
			assign('selTreaty', reliefEnabled ? '1' : '0');
		}
		if (code === '1601E') assign('j_id402', reliefEnabled ? '1' : '');
		if (code === '1601F' || code === '1601FQ') {
			assign('drpSpecialTax', reliefSelection(field('optRelief'), field('reliefDescription'), reliefOptions, '123'));
			const treatyRows = schedules.find(schedule => schedule.id === 'treaty')?.rows ?? [];
			const modal: [string, WireValue][] = [];
			const reserved = minimum ? 5 : 0;
			let overflowIndex = reserved;
			for (const [index] of treatyRows.entries()) {
				const at = `treaty:${index + 1}:`;
				const treatyCode = normalizeWithholdingTreatyScheduleCode(field(at + 'code'));
				const atc = normalizeWithholdingTreatyScheduleCode(field(at + 'atc'));
				const recordExists = reliefEnabled && (treatyCode || atc || field(at + 'income'));
				if (!recordExists && index >= reserved) continue;
				const wire = index < reserved ? index : overflowIndex++;
				const rowRecords: [string, WireValue][] = [
					[`drpTreatyCode${wire}`, recordExists ? treatyCode || '-' : '-'],
					[`drpATCCode${wire}`, recordExists ? atc || '-' : '-'],
					[`txtAmtIncomePay${wire}`, recordExists ? sourceText(prefix + at + 'income', '0.00') : '0.00'],
					[`txtRate${wire}`, recordExists ? money(field(at + 'rate') || '0') : '0.00'],
					[`txtReqWithheld${wire}`, recordExists ? sourceText(prefix + at + 'tax', '0.00') : '0.00']
				];
				if (index < reserved) Object.assign(sourceRecords, Object.fromEntries(rowRecords));
				else modal.push([`chxSchedI${wire}`, false], ...rowRecords);
			}
			generated['@tbodyllistSchedI'] = modal;
			sourceRecords.txtDvTotalSchedI = money(field(minimum ? 'txtTax21' : 'txtTax15') || '0');
		}
		if (code === '1600' || realProperty) {
			const payees = schedules.find(schedule => schedule.id === 'payees')?.rows ?? [];
			if (payees.slice(10).some(row => row.fields.some(item => !item.readonly && values[item.id])))
				throw new Error(`The installer form ${code} supports ten payee rows.`);
			let lastSelected = -1;
			for (const [index] of payees.slice(0, 10).entries()) {
				const row = index + 1;
				const atc = field(`dtSched:drpAtcCode${row}`);
				if (!atc) continue;
				const rate = field(`dtSched:txtRatePercent${row}`);
				const sameRate = options.findIndex(([id, expected]) => id === atc && Number(expected) === Number(rate));
				const position = sameRate >= 0 ? sameRate : options.findIndex(([id]) => id === atc);
				if (position < 0) throw new Error(`Unsupported payee ATC for ${code}: ${atc}.`);
				lastSelected = position;
				const descriptions = getWithholdingAtcs(code, category);
				const detail = descriptions.find(item => item.code === atc && Number(item.rate) === Number(rate))
					?? descriptions.find(item => item.code === atc);
				assign(`dtSched:naturePayment${row}`, detail?.description ?? '');
				assign(`dtSched:drpAtcCode${realProperty ? '' : ':'}${row}`, atc);
			}
			generated['@tbllistSchedIIAtcCode'] = options.map((_, index) => [`SchedIIAtcCde${index + 1}`, index === lastSelected]);
		}
		radioSource = name => {
			const group = name.replace(/(?::_|_)?[\dPG]$/, '');
			if (group === 'OptQuarter') return quarter.slice(1);
			return values[prefix + interestAndCompensationRadios[group]];
		};
	} else if (code === '1602') {
		returnPeriod = monthValue + field('txtYear');
		assign('MonthEnd', monthValue);
		assign('txtAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
		const relief = reliefSelection(field('optRelief'), field('reliefDescription'), reliefOptions, '123');
		assign('lstSpecialTax', relief);
		for (const [section, items] of [['B', [27, 28]], ['C', [30, 31]]] as const) {
			const records: [string, WireValue][] = [];
			const active = relief === '3' || relief === (section === 'B' ? '2' : '1');
			let row = 0;
			for (const item of items) {
				const root = `txt${item}`;
				if (active && (field(root) || field(root + 'A') || field(root + 'B'))) {
					records.push(
						[`chxSec${section}${row}`, false],
						[`drpTreatyCodeSec${section}${row}`, field(root) || '-'],
						[`drpATCCodeSec${section}${row}`, field(root + 'A') || '-'],
						[`txtAmtIncomePaySec${section}${row}`, sourceText(prefix + root + 'B', '0.00')],
						[`txtRateSec${section}${row}`, money(field(root + 'C') || '0')],
						[`txtReqWithheldSec${section}${row}`, sourceText(prefix + root + 'D', '0.00')]
					);
					row++;
				}
				// The disabled page-one summary controls remain blank. The modal holds the individual rows.
				for (const suffix of ['', 'A', 'B', 'C', 'D']) assign(root + suffix, '');
			}
			generated[`@tbodyllistSec${section}`] = records;
		}
		radioSource = name => values[prefix + interestAndCompensationRadios[name.replace(/\d$/, '')]];
	} else if (code === '1602Qv2018' || code === '1603' || code === '1603Qv2018') {
		const quarter = quarterValue;
		returnPeriod += quarter;
		assign('txtCurrentPage', '1');
		const relief = reliefSelection(field('optRelief'), field('reliefDescription'), reliefOptions, '123');
		const address = joinRegisteredLines([field('txtAddress'), field('txtAddress2')]);
		if (code === '1602Qv2018') {
			assign('lstSpecialTax', relief);
			assign('txtAddress', address);
			const tin = ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode'].map(field).join('-');
			for (const page of [2, 3]) {
				assign(`txtPage${page}TIN`, tin);
				assign(`txtPage${page}Agent`, field('txtTaxpayerName'));
			}
			for (const [index, choice] of ['Refund', 'Tax credit certificate', 'Carry forward'].entries())
				assign(`OverRemittance${index + 1}`, field('overpaymentOption') === choice);
			if (Number(field('txtYear')) > 2018) {
				assign('txtSched1Amount15', '0.00');
				assign('txtSched1Tax15', '0.00');
			}
		} else if (code === '1603') {
			assign('lstTaxTreaty', relief);
			for (const [target, source] of Object.entries(annualIdentity)) assign(target, field(source));
			for (const entry of [1, 2, 3]) assign(`tinPart${entry}`, field(`txtTIN${entry}`));
			assign('registeredAddress', address);
			const start = (Number(quarter.slice(1)) - 1) * 3;
			const names = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
			const covered = field('monthsCovered').split(',');
			for (const [index, month] of ['chk1st', 'chk2nd', 'chk3rd'].entries()) {
				assign(month, covered.includes(String(index + 1)));
				assign(`txtMonth${index + 1}`, names[start + index] ?? '');
			}
		} else {
			assign('rdoCode', field('txtRDOCode'));
			assign('selTreaty', relief);
			assign('Sched1:txtTotalTax', money(field('txtTax14') || '0'));
			for (const [target, source] of Object.entries(secondaryIdentity)) assign(target, field(source));
		}
		radioSource = name => {
			const group = name.replace(/(?::_|_)?[\dPG]$/, '');
			if (['qtr', 'optQrtr', 'optQuarter'].includes(group)) return quarter.slice(1);
			return values[prefix + interestAndCompensationRadios[group]];
		};
	} else if (code === '1606') {
		const date = splitDate(field('date'));
		returnPeriod = date.month + date.day + date.year + '_' + field('txtTCT').replaceAll('-', '');
		assign('txtDateMonth', date.month);
		assign('txtDateDay', date.day);
		assign('txtDateYear', date.year);
		assign('txtBuyerName', field('txtTaxpayerName'));
		assign('txtBuyerAddress', field('txtAddress'));
		assign('txtSellerAddress', field('sellerAddress'));
		assign('txtRDOCodeS', field('sellerRdo'));
		assign('txtRDOCode16A', field('propertyRdo'));
		const seller = field('sellerTin').replace(/[- ]/g, '');
		for (const index of [0, 1, 2]) assign(`txtTINS${index + 1}`, seller.slice(index * 3, (index + 1) * 3));
		assign('txtBranchCodeS', seller.slice(9).padStart(5, '0'));
		assign('selTreaty', reliefSelection(field('optRelief'), field('reliefDescription'), {
			'international tax treaty': '0', 'special law': '1'
		}, '01', ''));
		const property: Record<string, string> = {
			Residential: 'R', Agricultural: 'A', Commercial: 'C', Industrial: 'I',
			'Residential condominium': 'CR', 'Commercial condominium': 'CC'
		};
		const transactions: Record<string, string> = {
			'Cash sale': 'CS', 'Foreclosure sale': 'FS', 'Installment sale': 'IS', Exempt: 'E', Others: 'O'
		};
		assign('j_id393_8', field('propertyType') === 'Others');
		for (const [option, name] of Object.entries({ A: 'txtFMVLand', B: 'txtFMVImprovements', C: 'txtFMVZonal', D: 'txtFMVBIR' }))
			assign(`opt27${option}`, field(name) !== '');
		radioSource = name => {
			const group = name.replace(/(?::_|_)\d$/, '');
			if (group === 'optATC13') return field('atc');
			if (group === 'j_id393') return property[field('propertyType')];
			if (group === 'j_id395') return transactions[field('transactionType')];
			if (group === 'opt37') return { Refund: 'R', 'Tax credit certificate': 'I' }[field('overpaymentOption')];
			return values[prefix + (interestAndCompensationRadios[group] ?? group)];
		};
	} else if (code.startsWith('1604')) {
		for (const [target, source] of Object.entries(annualIdentity)) assign(target, field(source));
		for (const [target, source] of Object.entries(secondaryIdentity)) assign(target, field(source));
		assign('txtAgentname', field('txtTaxpayerName'));
		assign('txtWthhldngAgntsNme', field('txtTaxpayerName'));
		assign('txtAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
		if (code === '1604Ev2018') assign('txtAddress', field('txtAddress'));
		assign('registeredAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
		assign('RegisteredAddress', joinRegisteredLines([field('txtAddress'), field('txtAddress2')]));
		assign('email', values.txtEmail ?? '');
		assign('availedTaxRelief', field('reliefDescription'));
		assign('txtCurrentPage', '1');
		const released = field('releasedOfFunds') === 'Y';
		const refund = splitDate(released ? field('refundDate') : '');
		assign('txtRefMonth', refund.month || '00');
		assign('txtRefDate', refund.day);
		assign('txtRefYear', refund.year);
		if (!released) {
			assign('txt12', '0.00');
			assign('select13', '00');
		}
		radioSource = name => {
			const group = name.replace(/(?::_|_)\d$/, '');
			return values[prefix + annualRadios[group]];
		};
	}

	const records = layout.controls.flatMap(([id, initial = '', option]) => {
		if (id in generated) return generated[id];
		const value = sourceRecords[id] ?? (
			typeof initial === 'boolean'
				? radioValue(radioSource(id.startsWith(prefix) ? id.slice(prefix.length) : id), option, initial)
				: sourceText(id, initial)
		);
		return [[id, value]];
	});
	const { separator, footer } = layout;
	const xml = "<?xml version='1.0'?>" + separator + records.map(([id, value]) =>
		`<div>${id}=${value}${id}=</div>${separator}`
	).join('') + separator + footer;
	return { xml, returnPeriod, formCode: code };
}

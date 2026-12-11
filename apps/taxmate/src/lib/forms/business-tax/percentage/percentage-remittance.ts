import { philippineCalendarDate } from '../../shared/filing-calendar';
import { monthlyAtcs, quarterlyAtcs, specialAtcs, type PercentageAtc } from './percentage-atcs';
import {
	amount,
	choice,
	count,
	disposition,
	exportVisible,
	grid,
	months,
	option,
	profile,
	quarterEnd,
	range,
	reliefFields,
	repeating,
	rowCount,
	section,
	settle,
	sum,
	textField,
	tinFields,
	total,
	yesNo,
	type Field,
	type Section,
	type Settlement,
	type Values
} from './percentage-fields';
import { businessTaxQuarterOptions, moneyString, moneyValue, type BusinessTaxDefinition } from '../types';
import { todayInManila } from '../vat/vat-fields';

type Code = '2551' | '2551Qv2018' | '2551M' | '2553';

// RMC 65-2021 (Section 116). Fiscal quarters may contain receipts on both sides of a change.
function validSection116Rate(rate: number, end: Date | undefined) {
	if (!end) return true;
	const first = Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 2, 1);
	const lower = Date.UTC(2020, 6, 1),
		upper = Date.UTC(2023, 6, 1);
	return rate === 1 ? end.getTime() >= lower && first < upper : first < lower || end.getTime() >= upper;
}

function remittance(code: Code): BusinessTaxDefinition {
	const monthly = code === '2551M',
		revised = code === '2551Qv2018',
		special = code === '2553';
	const firstYear = revised ? 2018 : 1900;
	const p = monthly ? 'frm2551m:' : 'frm' + code + ':';
	const id = (name: string) => p + name;
	const year = id(special ? 'txtYearEnded' : 'txtYear');
	const endMonth = id(monthly ? 'YearEndedMonth' : special ? 'itemYearEndMonth' : 'rtnMonth');
	const kind = monthly ? 'frm2551M:optYrType' : id(special ? 'itemFiscalStartMonth' : 'forThe');
	const qtr = id(special ? 'optQtr' : 'qtr');
	const amended = id(monthly ? 'ctypeCode' : special ? 'optAmended' : 'amendedRtn');
	const relief = id(monthly ? 'j_id217' : special ? 'optTreaty' : 'taxTreaty');
	const detail = id(monthly ? 'txtTaxRelief25' : special ? 'lstTaxTreaty' : 'txtTaxReliefSpecify');
	const election = id('taxRate');
	const overpayment = monthly
		? id('overPayment')
		: special
			? 'frm2552:ifoverpay'
			: revised
				? id('overPayment')
				: '2551:opt23';
	const calendar = special ? 'C' : 'Y';
	const fiscal = special ? 'F' : 'N';
	const electionApplies = (v: Values) => revised && v.percentageTaxpayerClassification !== 'N';
	const active = (v: Values) => !(electionApplies(v) && v[election] === '2');
	const calendarFields = [
		choice(kind, '1 Accounting period', [option(calendar, 'Calendar'), option(fiscal, 'Fiscal')], {
			defaultValue: calendar,
			required: true
		}),
		choice(endMonth, '2 Year-end month', months, { defaultValue: '12', required: true, editorPlaceholder: 'Select month' }),
		count(year, '2 Year ended', {
			required: true, maxLength: 4,
			editorMonthYear: { monthId: endMonth, label: 'Year ended', minYear: firstYear, calendar: { id: kind, value: calendar, storeMonth: true } }
		}),
		...(monthly
			? [
					choice(id('ReturnMonth'), '3 Return month', months, { required: true, editorPlaceholder: 'Select month' }),
					count(id('txtNo3Year'), '3 Return year', {
						required: true, maxLength: 4,
						editorMonthYear: { monthId: id('ReturnMonth'), label: 'Return period' }
					})
				]
			: [choice(qtr, '3 Quarter', businessTaxQuarterOptions, { required: true, editorPlaceholder: 'Choose quarter' })]),
		choice(amended, '4 Amended return?', yesNo, { defaultValue: 'N', required: true }),
		count(id('txtSheets'), '5 Sheets attached', { defaultValue: '0' })
	];
	const identity = [
		...tinFields(p, '6'),
		profile(id('txtRDOCode'), '7 RDO code', 'rdoCode'),
		...(!revised
			? [
					{
						...profile(
							id(monthly ? 'txtLineOfBusiness' : special ? 'txtDescription' : 'txtLineofBus'),
							'8 Line of business',
							'lineOfBusiness'
						),
						required: true
					}
				]
			: []),
		profile(
			id(monthly ? 'txtTaxPayerName' : special ? 'txtTPName' : 'registeredName'),
			(revised ? '8' : '9') + ' Registered name',
			'taxpayerName'
		),
		profile(id(monthly || special ? 'txtTelNum' : 'telNo'), '10 Contact number', 'contactNumber'),
		profile(
			id(monthly || special ? 'txtAddress' : 'registeredAddress'),
			(revised ? '9' : '11') + ' Registered address',
			'address'
		),
		profile(id(monthly || special ? 'txtZipCode' : 'zipCode'), (revised ? '9A' : '12') + ' ZIP code', 'zipCode'),
		profile('txtEmail', revised ? '11 Email address' : 'Email address', 'email'),
		...reliefFields(relief, detail, revised ? '12' : '13').map(field => ({
			...field,
			label: revised && field.id === detail ? '12A Basis for relief' : field.label,
			editorWide: revised
		})),
		...(revised
			? [
					textField('percentageTaxpayerClassification', 'Tax classification', {
						profileKey: 'taxpayerClassification',
						visible: () => false
					}),
					choice(
						election,
						'13 Income tax rate election (initial quarterly return for an individual under Section 116)',
						[option('1', 'Graduated income tax rate'), option('2', '8% income tax rate')],
						{ visible: electionApplies, editorWide: true, editorPlaceholder: 'Select income tax rate' }
					)
				]
			: [])
	];
	const field = (suffix: string) => id(revised || monthly || special ? 'txt' + suffix : 'txtTax' + suffix);
	const previous = monthly ? id('txt20B') : revised ? field('16') : field(special ? '20A' : '20B');
	const withheld = monthly ? id('txt20A') : revised ? field('15') : field(special ? '20B' : '20A');
	const extra = field('17');
	const settleIds: Settlement = {
		amended,
		previous,
		credits: revised ? [withheld, extra] : [withheld],
		due: monthly ? id('txtTotalTaxDue') : field(revised ? '14' : '19'),
		totalCredits: monthly ? id('txt21') : field(revised ? '18' : '20C'),
		balance: monthly ? id('txt22') : field(revised ? '19' : '21'),
		penalties: monthly
			? ['txtSurcharge', 'txtInterest', 'txtCompromise'].map(id)
			: (revised ? ['20', '21', '22'] : ['22A', '22B', '22C']).map(field),
		totalPenalties: monthly ? id('txt23D') : field(revised ? '23' : '22D'),
		payable: monthly ? id('txtTotalAmountPayable_24') : field(revised ? '24' : '23'),
		overpayment
	};
	const insurance = (code: string) => code === 'PT120' || code === 'PT130';
	// RA 10001 sections 1, 2 and 8, published March 17, 2010; RMO 36-2019.
	const rateChange = Date.UTC(2010, 3, 1);
	const priorInsuranceRate = (code: string) => (code === 'PT120' ? 5 : 10);
	const catalog = monthly
		? monthlyAtcs
		: special
			? specialAtcs
			: revised
				? quarterlyAtcs
				: [
						...quarterlyAtcs,
						...quarterlyAtcs
							.filter((entry) => insurance(entry.code))
							.map((entry) => ({ ...entry, rate: priorInsuranceRate(entry.code) }))
					];
	const oldInsurancePeriod = (v: Values) => {
		if (monthly) return (v[id('txtNo3Year')] || '9999') + (v[id('ReturnMonth')] || '12') < '201004';
		const end = quarterEnd(v, year, endMonth, qtr);
		return end && end.getTime() < rateChange;
	};
	// OT011 has separate Clark and economic-zone entries. PT010 can have two rates in a fiscal quarter.
	const wireOption = (atc: PercentageAtc, index: number) => {
		if (revised) return String(index + 1);
		if (code === '2551' && index >= quarterlyAtcs.length) return atc.code + '-prior';
		if (special && atc.code === 'OT011' && index === 3) return 'OT011-zone';
		return atc.code === 'PT010' && atc.rate === 1 ? 'PT010-1' : atc.code;
	};
	const options = catalog.map((atc, index) => {
		const description = atc.label + (atc.code === 'OT012'
			? ''
			: !revised && insurance(atc.code)
				? index >= quarterlyAtcs.length
					? ' · pre-April 2010 receipts in a transition quarter'
					: ' · rate for the filing period'
				: ' · ' + atc.rate + '%');
		return { value: wireOption(atc, index), label: atc.code + ' · ' + description, code: atc.code, description };
	});
	const atcIndex = (key: string) => options.findIndex((entry) => entry.value === key);
	const key = (i: number, col: 'atc' | 'base' | 'rate' | 'tax' | 'label') => {
		if (revised)
			return { atc: 'drpATC', base: 'txtATCAmt', rate: 'txtATCRate', tax: 'txtATCDue', label: 'atcNature' }[col] + i;
		if (monthly)
			return (
				{
					atc: 'atcCode',
					base: 'txtTaxableAmount',
					rate: 'txtTaxRate',
					tax: 'txtTaxDue',
					label: 'atcSelectedNaturePayment'
				}[col] + i
			);
		return field(13 + i + { label: 'A', atc: 'B', base: 'C', rate: 'D', tax: 'E' }[col]);
	};
	const taxRow = (i: number): Field[] => {
		const ownRate = (v: Values) => special && v[key(i, 'atc')] === 'OT012';
		const displayWhenEmpty = (v: Values) => atcIndex(v[key(i, 'atc')]) < 0 ? '—' : undefined;
		const rowLabel = revised ? 'Schedule 1, row ' + i : monthly ? 'Row ' + i : 'Item ' + (13 + i);
		return [
			choice(key(i, 'atc'), rowLabel + ' ATC', options, { visible: active }),
			amount(key(i, 'base'), rowLabel + ' taxable amount', { visible: active }),
			...(special
				? [
						amount(key(i, 'rate') + 'Override', rowLabel + ' special-law rate (%)', {
							type: 'decimal',
							required: true,
							visible: ownRate
						})
					]
				: []),
			amount(key(i, 'rate'), rowLabel + ' tax rate (%)', {
				type: 'decimal', computed: true, editorValue: displayWhenEmpty
			}),
			{ ...total(key(i, 'tax'), rowLabel + ' tax due'), editorValue: displayWhenEmpty }
		];
	};
	const atcRowsKey = 'percentageAtcRows';
	const taxRows = (v: Values) => (monthly ? rowCount(v, atcRowsKey, 1, catalog.length) : revised ? 6 : 5);
	const creditRowsKey = 'percentageCreditRows';
	const creditRow = (i: number) => [
		textField(id('txtPeriodCovered' + i), 'Period covered', { type: 'date' }),
		textField(id('txtNameOfWithAgent' + i), 'Withholding agent', { maxLength: 55 }),
		amount(id('txtIncomePayments' + i), 'Income payments'),
		amount(id('txtTaxWithheld' + i), 'Tax withheld'),
		amount(id('txtApplied' + i), 'Applied to current period')
	];
	const number = (old: string, monthlyItem: string, newItem: string) =>
		revised ? newItem : monthly ? monthlyItem : old;
	const credits = [
		total(settleIds.due, number('19', '19', '14') + ' Total tax due'),
		...(special
			? []
			: [
					monthly
						? total(withheld, '20A Creditable tax withheld')
						: amount(withheld, number('20A', '20A', '15') + ' Creditable percentage tax withheld', { visible: active })
				]),
		amount(previous, (special ? '20A' : number('20B', '20B', '16')) + ' Tax paid in previously filed return', {
			visible: (v) => v[amended] === 'Y' && active(v)
		}),
		...(special ? [amount(withheld, '20B Creditable tax withheld per Form 2307')] : []),
		...(revised
			? [
					textField(id('txt17Specify'), '17 Specify credit or payment', { visible: active, editorInlineDescription: true }),
					amount(extra, '17 Other tax credit or payment', { visible: active })
				]
			: []),
		total(settleIds.totalCredits, number('20C', '21', '18') + ' Total tax credits and payments'),
		total(settleIds.balance, number('21', '22', '19') + ' Tax payable or overpayment'),
		...settleIds.penalties.map((id, i) =>
			amount(
				id,
				number('22' + 'ABC'[i], '23' + 'ABC'[i], String(20 + i)) + ' ' + ['Surcharge', 'Interest', 'Compromise'][i],
				{ visible: active }
			)
		),
		total(settleIds.totalPenalties, number('22D', '23D', '23') + ' Total penalties'),
		total(settleIds.payable, number('23', '24', '24') + ' Total amount payable or overpayment'),
		disposition(overpayment, settleIds.payable, special ? ['R', 'I'] : revised ? ['1', '2'] : ['I', 'C'])
	];
	const columns = ['ATC', 'Taxable amount', 'Rate (%)', 'Tax due'];
	const transactions = monthly
		? repeating('Part II · Taxable transactions', columns, {
				countKey: atcRowsKey,
				initial: 1,
				max: catalog.length,
				printRows: 4,
				row: taxRow
			})
		: grid(
				revised ? 'Schedule 1 · Computation of tax' : 'Part II · Taxable transactions',
				special ? ['ATC', 'Taxable amount', 'Special rate', 'Rate (%)', 'Tax due'] : columns,
				range(revised ? 6 : 5).map(taxRow),
				revised ? '2' : '1'
			);
	if (special) {
		transactions.editorTable = {
			columns,
			row: ([atc, base, override, rate, tax], values) => [atc, base, override.visible?.(values) ? override : rate, tax]
		};
	}
	if (revised) {
		transactions.fields.push(total('txtTotalSched1', '7 Total tax due'));
		transactions.editorContentsVisible = active;
		transactions.editorInactiveMessage = () => 'This schedule does not apply when you elect the 8% income tax rate.';
	}
	const sections: Section[] = [
		section('Return period', calendarFields),
		section('Part I · Background information', identity)
	];
	if (!revised) sections.push(transactions);
	sections.push({
		...section(revised ? 'Part II · Total tax payable' : 'Part II · Computation of tax', credits),
		editorAmounts: {
			columns: ['Amount'],
			descriptionFields: revised ? { [extra]: id('txt17Specify') } : undefined
		}
	});
	if (monthly) {
		const schedule = repeating(
			'Schedule 1 · Tax withheld claimed as tax credit',
			['Period', 'Withholding agent', 'Income payments', 'Tax withheld', 'Applied'],
			{ countKey: creditRowsKey, initial: 1, printRows: 4, row: creditRow }
		);
		schedule.editorDrawer = { title: 'Withholding agent', amount: 'Applied to current period' };
		schedule.fields.push(total(id('txtTotalAmount'), 'Total applied to the current period'));
		sections.push(schedule);
	}
	if (revised) {
		sections.push(
			{ ...section('Tax agent accreditation', [
				textField('txtTaxAgentNo', 'Accreditation or attorney’s roll number'),
				textField('txtDateIssue', 'Date of issue', { type: 'date' }),
				textField('txtDateExpiry', 'Date of expiry', { type: 'date' })
			]), editorHidden: true }
		);
		sections.push(
			{ ...section('Part III · Details of payment', [
				...range(4).flatMap((i) => {
					const item = 24 + i;
					const method = ['Cash or bank debit memo', 'Check', 'Tax debit memo', 'Other'][i - 1];
					return [
						...(i === 4 ? [textField(id('txtParticular28'), '28 Other payment type')] : []),
						textField(id('txtAgency' + item), item + ' ' + method + ' · bank or agency'),
						textField(id('txtNumber' + item), item + ' ' + method + ' · number'),
						textField(id('txtDate' + item), item + ' ' + method + ' · date', { type: 'date' }),
						amount(id('txtAmount' + item), item + ' ' + method + ' · amount')
					];
				})
			]), editorHidden: true },
			transactions
		);
	}
	function calculate(v: Values) {
		const out = { ...v };
		let due = 0;
		for (const i of range(taxRows(v))) {
			const atc = catalog[atcIndex(v[key(i, 'atc')])];
			let rate = atc?.rate ?? 0;
			if (atc?.code === 'OT012') rate = moneyValue(v[key(i, 'rate') + 'Override']);
			if (atc && !revised && insurance(atc.code)) {
				rate =
					oldInsurancePeriod(v) || v[key(i, 'atc')]?.endsWith('-prior')
						? priorInsuranceRate(atc.code)
						: atc.code === 'PT120'
							? 2
							: 4;
			}
			out[key(i, 'label')] = atc?.label ?? '';
			out[key(i, 'rate')] = moneyString(active(v) ? rate : 0);
			out[key(i, 'tax')] = moneyString(active(v) ? (moneyValue(v[key(i, 'base')]) * rate) / 100 : 0);
			due += moneyValue(out[key(i, 'tax')]);
		}
		if (monthly) {
			out[withheld] = moneyString(
				sum(
					v,
					range(rowCount(v, creditRowsKey, 1)).map((i) => id('txtApplied' + i))
				)
			);
			out[id('txtTotalAmount')] = out[withheld];
		}
		if (revised) {
			out.txtTotalSched1 = moneyString(due);
			for (const suffix of ['TIN1', 'TIN2', 'TIN3', 'BranchCode'])
				out[id('txtPg2' + suffix)] = v[id('txt' + suffix)] ?? '';
			out[id('txtPg2TaxpayerName')] = v[id('registeredName')] ?? '';
		}
		out[settleIds.due] = moneyString(due);
		settle(out, settleIds, !active(v));
		return out;
	}
	function validate(v: Values) {
		const errors: Values = {};
		if (v[year] && !/^\d{4}$/.test(v[year])) errors[year] = 'Enter a four-digit year.';
		else if (v[year] && Number(v[year]) < firstYear) errors[year] = `Enter a year from ${firstYear} onward.`;
		else if (monthly && Number(v[year]) > philippineCalendarDate().year + 1) {
			errors[year] = 'Enter a year no later than next year.';
		}
		if (v[kind] === calendar && v[endMonth] && v[endMonth] !== '12')
			errors[endMonth] = 'A calendar year ends in December.';
		if (v[kind] === fiscal && v[endMonth] === '12')
			errors[endMonth] = 'Choose the month in which the fiscal year ends.';
		const end = quarterEnd(v, year, endMonth, qtr);
		if (revised && end && end.getUTCFullYear() < 2018) errors[year] = 'The January 2018 revision applies from 2018.';
		if (!monthly && end && end.toISOString().slice(0, 10) > todayInManila())
			errors[qtr] = 'Choose a quarter that has already ended.';
		if (monthly && v[id('txtNo3Year')]) {
			if (Number(v[id('txtNo3Year')]) >= 2018)
				errors[id('txtNo3Year')] =
					'Use the quarterly percentage tax return for periods starting January 2018 (RMC 55-2021).';
			if (!/^\d{4}$/.test(v[id('txtNo3Year')])) errors[id('txtNo3Year')] = 'Enter a four-digit return year.';
			const yearEnd = Number(v[year]) * 12 + Number(v[endMonth]),
				filingMonth = Number(v[id('txtNo3Year')]) * 12 + Number(v[id('ReturnMonth')]);
			if (v[year] && v[endMonth] && (filingMonth > yearEnd || filingMonth <= yearEnd - 12))
				errors[id('ReturnMonth')] = 'Choose a month within the selected taxable year.';
		}
		const selected = new Set<string>();
		if (active(v)) {
			for (const i of range(taxRows(v))) {
				const atcId = key(i, 'atc');
				const baseId = key(i, 'base');
				const selection = v[atcId];
				const atc = catalog[atcIndex(selection)];
				const base = moneyValue(v[baseId]);
				if (!atc) {
					if (base !== 0 || (i === 1 && (revised || monthly))) {
						errors[atcId] = 'Select an ATC.';
					}
					continue;
				}
				if (!revised && !monthly && base === 0) errors[baseId] = 'Enter a taxable amount greater than zero.';
				if (
					selection.endsWith('-prior') &&
					end &&
					!(end.getTime() >= rateChange && Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 2, 1) < rateChange)
				)
					errors[atcId] = 'Use this additional rate only in a fiscal quarter spanning April 1, 2010.';
				if (selected.has(selection)) errors[atcId] = 'The ATC and rate already appear on another row.';
				selected.add(selection);
				if (!monthly && atc.code === 'PT010' && !validSection116Rate(atc.rate, end))
					errors[atcId] = 'Select the Section 116 rate applicable to this quarter.';
				if (
					atc.code === 'OT012' &&
					!(moneyValue(v[key(i, 'rate') + 'Override']) > 0 && moneyValue(v[key(i, 'rate') + 'Override']) <= 100)
				)
					errors[key(i, 'rate') + 'Override'] = 'Enter the rate prescribed by the special law.';
			}
			if (revised && moneyValue(v[extra]) && !v[id('txt17Specify')]?.trim())
				errors[id('txt17Specify')] = 'Describe the other tax credit or payment.';
		}
		if (monthly)
			for (const i of range(rowCount(v, creditRowsKey, 1))) {
				const fields = creditRow(i);
				if (!fields.some((f) => (f.type === 'money' ? moneyValue(v[f.id]) !== 0 : !!v[f.id]))) continue;
				for (const f of fields) if (!v[f.id]?.trim()) errors[f.id] = 'Complete this withholding credit row.';
				if (moneyValue(v[id('txtApplied' + i)]) > moneyValue(v[id('txtTaxWithheld' + i)]))
					errors[id('txtApplied' + i)] = 'The amount applied exceeds tax withheld.';
			}
		return errors;
	}
	function output(v: Values) {
		const result = exportVisible(v, sections);
		if (revised && !active(v)) for (const i of range(6)) result[key(i, 'atc')] = '0';
		return result;
	}
	return {
		code,
		title: special
			? 'Return of Percentage Tax Payable Under Special Laws'
			: monthly
				? 'Monthly Percentage Tax Return'
				: 'Quarterly Percentage Tax Return',
		revision: revised ? 'January 2018' : monthly ? 'September 2005' : special ? 'July 1999' : 'February 2002',
		category: 'Percentage Tax',
		sections,
		editorHeader: special ? { title: 'Percentage Tax Return', subtitle: 'For tax payable under special laws' }
			: { subtitle: 'Taxable transactions, credits and payments' },
		editorPageTitles: revised ? { '1': 'Return details and tax payable', '2': 'Schedule 1 · Computation of tax' } : undefined,
		editorReferences: revised ? {
			[settleIds.due]: { label: 'From Schedule 1, Item 7', fieldId: 'txtTotalSched1' },
			txtTotalSched1: { label: 'To Part II, Item 14', fieldId: settleIds.due },
		} : monthly ? {
			[withheld]: { label: 'From Schedule 1', fieldId: id('txtTotalAmount') },
			[id('txtTotalAmount')]: { label: 'To Part II, Item 20A', fieldId: withheld },
		} : undefined,
		editorBackReferences: revised ? {
			[transactions.title]: [{
				fieldId: election, label: 'To Item 13 · Income tax rate election', visible: v => !active(v)
			}]
		} : undefined,
		amount: settleIds.payable,
		amended: (v) => v[amended] === 'Y',
		calculate,
		validate,
		output,
		period: (v) =>
			monthly
				? (v[id('txtNo3Year')] ?? '') + (v[id('ReturnMonth')] ?? '')
				: v[year] && v[qtr]
					? v[year] + 'Q' + v[qtr] + (v[kind] === fiscal ? ' (FY ' + (v[endMonth] ?? '') + '-' + v[year] + ')' : '')
					: ''
	};
}
export const remittanceForms = (['2551', '2551Qv2018', '2551M', '2553'] as const).map(remittance);

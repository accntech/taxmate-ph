import {
	amount,
	calendarDate,
	choice,
	count,
	disposition,
	exportVisible,
	months,
	option,
	profile,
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
	when,
	yesNo,
	type Field,
	type Section,
	type Settlement,
	type Values
} from './percentage-fields';
import { businessTaxContinuationRows, moneyString, moneyValue, type BusinessTaxDefinition } from '../types';

const id = (suffix: string) => 'frm2552:' + suffix;
const labels = ['LSE', 'Primary', 'Secondary'] as const;
type Transaction = (typeof labels)[number];
export const currentStockTaxFrom = '2025-07-01';
const exchangeField = 'taxmate:stockExchange';

function stockPeriodFields(revised: boolean) {
	return {
		month: id(revised ? 'txtPg1I1Month' : 'txtMonth1'),
		day: id(revised ? 'txtPg1I1Day' : 'txtDate'),
		year: id(revised ? 'txtPg1I1Year' : 'txtForYr')
	};
}

function stockPeriodDate(revised: boolean, values: Values) {
	const { month, day, year } = stockPeriodFields(revised);
	return calendarDate(values[year] ?? '', values[month] ?? '', values[day] ?? '');
}

export function isManualStockReturn(code: string, values: Values): boolean {
	const revised = code === '2552v2018';
	if (code !== '2552' && !revised) return false;
	if (stockPeriodDate(revised, values) >= currentStockTaxFrom) return true;
	const schedule = labels.indexOf(values[id('rdoPg1I11Transaction')] as Transaction) + 1;
	return revised && schedule > 0 && range(rowCount(values, 'stockTradeRows' + schedule, 5)).some(row =>
		(values[id(`txtPg2Pt5Sch${schedule}Date${row}`)] ?? '') >= currentStockTaxFrom);
}

export function stockExchangeDetails(code: string, values: Values) {
	const foreign = values[exchangeField] === 'FSE' && isManualStockReturn(code, values);
	return {
		foreign,
		atc: foreign ? 'PT203' : 'PT200',
		description: foreign
			? 'Securities of a domestic corporation traded through a foreign stock exchange'
			: 'Shares and other securities traded through a local stock exchange'
	};
}

// RA 10963, section 39 (2018); RR 20-2025, sections 2–3 (CMEPA).
export function stockRate(date: string) {
	if (!date) return 0;
	if (date < '2018-01-01') return 0.5;
	return date < currentStockTaxFrom ? 0.6 : 0.1;
}
// Former NIRC 127(B): the outstanding-share fraction determines the rate for the whole offering.
function offeringRate(sold: number, outstanding: number) {
	if (sold <= 0 || outstanding <= 0 || sold > outstanding) return 0;
	if (4 * sold <= outstanding) return 4;
	return 3 * sold <= outstanding ? 2 : 1;
}
const recordColumns = ['Date', 'Seller', 'Buyer', 'Issuing corporation', 'Number of shares'];
const taxColumns = [...recordColumns, 'Taxable base', 'Rate (%)', 'Tax due'];
function stockForm(revised: boolean): BusinessTaxDefinition {
	const code = revised ? '2552v2018' : '2552';
	const { month, day, year } = stockPeriodFields(revised);
	const periodDate = (v: Values) => stockPeriodDate(revised, v);
	const amended = revised ? id('rdoPg1I2Amended') : 'frm2552AmendedRtn';
	const group = id(revised ? 'rdoPg1I11Transaction' : 'OptTransaction'),
		lse = id('PayPenalties');
	const traded = (v: Values) => (revised ? v[group] === 'LSE' : v[lse] === 'Y' || v[lse] === 'true');
	const primary = (v: Values) => v[group] === (revised ? 'Primary' : 'Y');
	const secondary = (v: Values) => v[group] === (revised ? 'Secondary' : 'N');
	const selected = (v: Values, kind: Transaction) =>
		kind === 'LSE' ? traded(v) : kind === 'Primary' ? primary(v) : secondary(v);
	const sold = id(revised ? 'txtPg1Pt1I12NumOfShare' : 'txt11A'),
		outstanding = id(revised ? 'txtPg1Pt1I12TotShare' : 'txt11B');
	const offering = (v: Values) => primary(v) || secondary(v);
	const previous = id(revised ? 'txtPg1P2I17TaxPaidInPrevRtrn' : 'txt16A'),
		withheld = id(revised ? 'txtPg1P2I18CredTaxWthhld' : 'txt16B');
	const overpayment = id(revised ? 'rdoPg1Overpayment' : 'txt19ifoverpay');
	const balance = id(revised ? 'txtPg1P2I20TotTaxStllDueOvrPmnt' : 'txt17');
	const payable = id(revised ? 'txtPg1P2I25TotAmntPyable' : 'txt19');
	const overpaymentBasis = revised ? balance : payable;
	const settlement: Settlement = {
		due: id(revised ? 'txtPg1P2I16TotTaxDue' : 'txt15'),
		previous,
		amended,
		credits: [withheld],
		totalCredits: id(revised ? 'txtPg1P2I19TotTaxCredPmnt' : 'txt16C'),
		balance,
		penalties: (revised
			? ['txtPg1P2I21Surcharge', 'txtPg1P2I22Interest', 'txtPg1P2I23Compromise']
			: ['txt18A', 'txt18B', 'txt18C']
		).map(id),
		totalPenalties: id(revised ? 'txtPg1P2I24TotPenalties' : 'txt18D'),
		payable,
		overpayment,
		overpaymentBasis,
		whole: revised
	};
	const summaryCount = 'stockSummaryRows',
		exemptCount = 'stockExemptRows';
	const tradeCount = (n: number) => 'stockTradeRows' + n;
	const recordId = (schedule: number, column: number, i: number) => {
		if (revised) {
			const prefix = schedule ? 'txtPg2Pt5Sch' + schedule : 'txtPg2Pt6';
			return id(prefix + ['Date', 'Seller', 'Buyer', 'Corp', 'NumShares', 'TaxBase', 'TaxRate', 'TaxDue'][column] + i);
		}
		const name = [
			'txtDate',
			'txtSeller',
			'txtBuyer',
			'txtIssuingCorp',
			'txtNumberShares',
			'txtTaxableBase',
			'selTaxRate',
			'txtTaxDue'
		][column];
		return name + (schedule ? '' : 'NoTax') + i;
	};
	const initialRows = revised ? 5 : 1;
	const tradePrintRows = revised ? 5 : businessTaxContinuationRows;
	const tradeRows = (v: Values, n: number) => rowCount(v, tradeCount(n), initialRows);
	const scheduleRecordColumns = revised ? ['Date (MM/DD/YYYY)', ...recordColumns.slice(1)] : recordColumns;
	const scheduleTaxColumns = [...scheduleRecordColumns, 'Tax base', 'Tax rate', 'Tax due'];
	const legacyMixed = (v: Values) => !revised && traded(v) && secondary(v);
	const rateFor = (v: Values, n: number, i: number, foreign: boolean) => {
		const date = (revised ? v[recordId(n, 0, i)] : '') || periodDate(v);
		const rowType = revised
			? labels[n - 1]
			: legacyMixed(v)
				? v['stockTradeKind' + i]
				: traded(v)
					? 'LSE'
					: primary(v)
						? 'Primary'
						: 'Secondary';
		if (!rowType) return 0;
		if (rowType === 'LSE') {
			return date < currentStockTaxFrom && foreign ? 0 : stockRate(date);
		}
		// RA 11494, section 6; RR 23-2020. IPO tax ceased on 15 September 2020.
		return date && date < '2020-09-15' ? offeringRate(moneyValue(v[sold]), moneyValue(v[outstanding])) : 0;
	};
	const tradeFields = (n: number, i: number): Field[] => {
		const visible = (v: Values) => n === 0 || !revised || selected(v, labels[n - 1]);
		const displayWhenEmpty = (v: Values) => v[recordId(n, 5, i)]?.trim() ? undefined : '—';
		const fields = scheduleRecordColumns.map((label, column) =>
			textField(recordId(n, column, i), label, {
				type: column === 0 ? 'date' : column === 4 ? 'number' : 'text',
				visible
			})
		);
		if (n !== 0) {
			fields.push(
				amount(recordId(n, 5, i), revised ? 'Tax base' : 'Taxable base', {
					visible
				}),
				amount(recordId(n, 6, i), 'Tax rate (%)', {
					type: 'decimal',
					computed: true,
					visible,
					editorValue: displayWhenEmpty
				}),
				{ ...total(recordId(n, 7, i), 'Tax due'), editorValue: displayWhenEmpty }
			);
			if (!revised)
				fields.unshift(
					choice(
						'stockTradeKind' + i,
						'Type of taxable transaction',
						[option('LSE', 'Local stock exchange'), option('Secondary', 'Secondary offering')],
						{ visible: legacyMixed, required: true }
					)
				);
		}
		return fields;
	};
	const relief = reliefFields(
		revised ? id('rdoPg1I10TaxRelief') : 'frm2552OptSpecialTax',
		id(revised ? 'txtPg1Pt1I10TaxReliefSpec' : 'lstTaxTreaty'),
		'10',
		revised
	);
	if (revised) {
		relief[1].label = '10A Specify the special law or international tax treaty';
		relief[1].editorWide = true;
	}
	const partOne: Field[] = [
		...tinFields('frm2552:', '4', revised ? ['txtPg1TIN1', 'txtPg1TIN2', 'txtPg1TIN3', 'txtPg1TIN4'] : undefined),
		profile(id(revised ? 'txtPg1I5RDO' : 'txtRDOCode'), '5 RDO code', 'rdoCode'),
		profile(
			id(revised ? 'txtPg1Pt1I6Name' : 'txtNameStockBrocker'),
			(revised ? '6' : '7') + ' Name of stockbroker or issuing corporation',
			'taxpayerName'
		),
		profile(
			id(revised ? 'txtPg1Pt1I7RegisteredAddress' : 'txtAddress'),
			(revised ? '7' : '8') + ' Registered address',
			'address'
		),
		...(revised ? [profile(id('txtPg1Pt1I7RegisteredAddress2'), '7 Additional address line', 'address2')] : []),
		profile(id(revised ? 'txPg1I7ZipCode' : 'txtZipCode'), (revised ? '7A' : '9') + ' ZIP code', 'zipCode'),
		profile(
			id(revised ? 'txtPg1Pt1I8ContactNumber' : 'txtTelNum'),
			(revised ? '8' : '6') + ' Contact number',
			'contactNumber'
		),
		profile(revised ? id('txtPg1Pt1I9Email') : 'txtEmail', revised ? '9 Email address' : 'Email address', 'email'),
		...relief,
		...(revised
			? [
					choice(
						group,
						'11 Kinds of transaction',
						[
							option('LSE', '11A Shares or securities listed and traded through a stock exchange'),
							option('Primary', '11B Initial public offering · Primary'),
							option('Secondary', '11B Initial public offering · Secondary')
						],
						{ required: true, editorWide: true, editorPlaceholder: 'Select transaction type' }
					)
				]
			: [
					textField(lse, '10A Sale through a stock exchange', {
						type: 'checkbox'
					}),
					choice(group, '10B Public offering', [option('Y', 'Primary'), option('N', 'Secondary')])
				]),
		choice(exchangeField, 'Stock exchange', [
			option('LSE', 'Local stock exchange (PT200)'),
			option('FSE', 'Foreign stock exchange · Philippine domestic corporation securities (PT203)')
		], { defaultValue: 'LSE', visible: v => traded(v) && isManualStockReturn(code, v), editorWide: true }),
		count(sold, (revised ? '12A' : '11A') + ' Number of shares sold, bartered or exchanged', {
			visible: offering,
			required: true
		}),
		count(
			outstanding,
			revised
				? '12B Total outstanding shares after listing in the local stock exchange'
				: '11B Outstanding shares after listing',
			{
				visible: offering,
				required: true
			}
		)
	];
	const fields: Field[] = [];
	const descriptionFields: Record<string, string> = {};
	for (const i of range(3)) {
		const line = (revised ? 12 : 11) + i;
		const kind = labels[i - 1];
		const label = kind === 'LSE' ? 'Stock exchange' : kind + ' offering';
		const codeField = id(revised ? 'txtPg1P2I' + line + 'TaxATC' : 'txtATC' + line + 'A');
		const mainAmount = id(revised ? 'txtPg1P2I' + line + 'TaxDue' : 'txtTaxBase' + line + 'B');
		descriptionFields[mainAmount] = codeField;
		fields.push(
			textField(codeField, line + ' ' + label + ' ATC', {
				computed: true
			})
		);
		if (revised)
			fields.push({
				...total(mainAmount, line + ' ' + label + ' tax due'),
				editorValue: v => selected(v, kind) ? undefined : '—'
			});
		else
			for (const [base, due, band] of i === 1
				? [['B', 'D', '']]
				: [
						['B', 'D', ' · up to 25%'],
						['E', 'G', ' · over 25% through one-third'],
						['H', 'J', ' · over one-third']
					]) {
				fields.push(
					total(id('txtTaxBase' + line + base), line + base + ' ' + label + ' taxable base' + band),
					total(id('txtTaxDue' + line + due), line + due + ' ' + label + ' tax due' + band)
				);
			}
	}
	fields.push(
		total(settlement.due, (revised ? '16' : '15') + ' Total tax due'),
		amount(previous, (revised ? '17' : '16A') + ' Tax paid on previously filed return', {
			visible: when(amended, 'Y')
		}),
		amount(withheld, (revised ? '18' : '16B') + ' Creditable tax withheld per Form 2307'),
		total(settlement.totalCredits, (revised ? '19' : '16C') + ' Total tax credits and payments'),
		total(settlement.balance, (revised ? '20' : '17') + ' Tax still due or overpayment'),
		...settlement.penalties.map((id, i) =>
			amount(id, (revised ? String(21 + i) : '18' + 'ABC'[i]) + ' ' + ['Surcharge', 'Interest', 'Compromise'][i])
		),
		total(settlement.totalPenalties, (revised ? '24' : '18D') + ' Total penalties'),
		total(settlement.payable, (revised ? '25' : '19') + ' Total payable or overpayment'),
		disposition(overpayment, overpaymentBasis, revised ? ['Y', 'N'] : ['R', 'I'], revised ? undefined : 'C')
	);
	const sections: Section[] = [
		section(revised ? '1 Date of transaction or listing of shares on the stock exchange' : 'Return period', [
			choice(month, revised ? 'Month' : '1 Transaction month', months, {
				required: true, editorDateSegments: { month, day, year }
			}),
			count(day, revised ? 'Day' : '1 Transaction day', {
				required: true,
				maxLength: 2
			}),
			count(year, revised ? 'Year' : '1 Transaction year', {
				required: true,
				maxLength: 4
			}),
			choice(amended, '2 Amended return?', yesNo, {
				defaultValue: 'N',
				required: true
			}),
			count(id(revised ? 'txtPg1I3NoOfSheets' : 'txtSheets'), '3 Sheets attached', { defaultValue: '0' })
		]),
		section('Part I · Background information', partOne),
		{ ...section('Part II · Computation of tax', fields), editorAmounts: { columns: ['Amount'], descriptionFields } }
	];
	if (revised) {
		sections.push(
			{ ...section('Declaration and tax agent details', [
				textField(id('txtPg1Pt4Indiv'), 'Individual signatory name, designation and TIN'),
				textField(id('txtPg1Pt4NonIndiv'), 'Non-individual signatory name, designation and TIN'),
				textField(id('txtPg1Pt4TaxAcredNo'), 'Accreditation or attorney’s roll number'),
				textField(id('txtPg1Pt4DateOfIssue'), 'Date of issue', {
					type: 'date'
				}),
				textField(id('txtPg1Pt4DateOfExpiry'), 'Date of expiry', {
					type: 'date'
				})
			]), editorHidden: true }
		);
		const payments: Field[] = [];
		for (const i of range(4)) {
			const base = 'txtPg1Pt3I' + (27 + i) + ['Cash', 'Check', 'TaxDebit', 'Others'][i - 1],
				item = 25 + i;
			const label = item + ' ' + ['Cash/bank debit memo', 'Check', 'Tax debit memo', 'Others'][i - 1] + ' · ';
			if (i === 4) payments.push(textField(id(base + 'C1'), label + 'specify particulars'));
			if (i !== 3)
				payments.push(textField(id(base + (i === 4 ? 'C2' : 'C1')), label + 'drawee bank, bank code or agency'));
			payments.push(
				textField(id(base + (i === 4 ? 'C3' : 'C2')), label + 'number'),
				textField(id('txtPg1Pt3I' + (27 + i) + 'Date'), label + 'date (MM/DD/YYYY)', { type: 'date' }),
				amount(id(base + (i === 4 ? 'C4' : 'C3')), label + 'amount')
			);
		}
		sections.push({ ...section('Part III · Details of payment', payments), editorHidden: true });
	}
	const page = revised ? '2' : '1';
	const summaryRow = (i: number) => [
		textField(revised ? id('txtPg2P4I' + i + 'TransClass') : 'txtTranClassPartIII' + i, 'Transaction classification'),
		amount(revised ? id('txtPg2P4I' + i + 'Amount') : 'txtAmountInvolvePartIII' + i, 'Amount involved')
	];
	const editorBackReferences: NonNullable<BusinessTaxDefinition['editorBackReferences']> = {};
	sections.push(
		{ ...repeating(
			revised
				? 'Part IV · Summary of transactions not subject to tax'
				: 'Part III · Summary of transactions exempt from tax',
			['Transaction classification', 'Amount involved'],
			{ countKey: summaryCount, initial: initialRows, printRows: 5, row: summaryRow },
			page
		), editorDrawer: { title: 'Transaction classification', amount: 'Amount involved' } }
	);
	for (const n of range(revised ? 3 : 1)) {
		const title = revised
			? 'Part V · Details of taxable transactions · Schedule ' +
				n +
				' · ' +
				(n === 1
					? 'Sale, barter or exchange of securities listed and traded through a stock exchange'
					: 'Sale or exchange of stock through ' + labels[n - 1].toLowerCase() + ' public offering')
			: 'Taxable stock transactions';
		const s = repeating(
			title,
			revised ? scheduleTaxColumns : ['Type', ...taxColumns],
			{
				countKey: tradeCount(n),
				initial: initialRows,
				printRows: tradePrintRows,
				row: (i) => tradeFields(n, i)
			},
			page
		);
		s.editorDrawer = { title: 'Seller', amount: 'Tax due' };
		if (revised) {
			s.editorContentsVisible = values => selected(values, labels[n - 1]);
			s.editorInactiveMessage = values => values[group]
				? 'This schedule does not apply to the current transaction selection.'
				: 'No transaction type selected.';
			if (n === 1) editorBackReferences[title] = [{
				label: 'To Item 11 · Kinds of transaction',
				fieldId: group,
				visible: values => !values[group]
			}];
		}
		s.fields.push(
			total(
				revised ? id('txtPg2Pt5Sch' + n + 'TaxDueTot') : 'TaxabletxtTotal',
				revised ? '6 Total tax due (to Part II, item ' + (12 + n) + ')' : 'Total tax due on these transactions'
			)
		);
		sections.push(s);
	}
	sections.push(
		{ ...repeating(
			revised
				? 'Part VI · Details of transactions not subject to percentage tax'
				: 'Transactions exempt from percentage tax',
			scheduleRecordColumns,
			{ countKey: exemptCount, initial: initialRows, printRows: tradePrintRows, row: (i) => tradeFields(0, i) },
			page
		), editorDrawer: { title: 'Seller', amount: 'Number of shares' } }
	);
	function calculate(v: Values) {
		const out = { ...v };
		for (const f of fields) if (f.computed) out[f.id] = f.type === 'money' ? '0.00' : '';
		const { foreign, atc } = stockExchangeDetails(code, v);
		const manual = isManualStockReturn(code, v);
		for (const n of range(3)) {
			const line = (revised ? 12 : 11) + n;
			const taxCode = n === 1 ? atc : manual ? '' : 'PT' + (199 + n);
			out[id(revised ? 'txtPg1P2I' + line + 'TaxATC' : 'txtATC' + line + 'A')] =
				revised && !manual ? taxCode.replace('PT', 'PT ') : taxCode;
		}
		const amounts: Values = {};
		for (const n of range(revised ? 3 : 1)) {
			const enabled = !revised || selected(v, labels[n - 1]);
			let scheduleTotal = 0;
			for (const i of range(tradeRows(v, n))) {
				const base = enabled ? moneyValue(v[recordId(n, 5, i)]) : 0;
				const rate = enabled ? rateFor(v, n, i, foreign) : 0;
				const tax = moneyString(revised ? Math.round((base * rate) / 100) : (base * rate) / 100);
				out[recordId(n, 6, i)] = String(rate);
				out[recordId(n, 7, i)] = tax;
				scheduleTotal += moneyValue(tax);
				if (!revised && rate > 0) {
					const line = rate < 1 ? 12 : primary(v) ? 13 : 14,
						band = rate === 2 ? 1 : rate === 1 ? 2 : 0;
					const baseId = id('txtTaxBase' + line + 'BEH'[band]),
						dueId = id('txtTaxDue' + line + 'DGJ'[band]);
					out[baseId] = moneyString(moneyValue(out[baseId]) + base);
					out[dueId] = moneyString(moneyValue(out[dueId]) + moneyValue(tax));
				}
			}
			const due = moneyString(scheduleTotal);
			out[revised ? id('txtPg2Pt5Sch' + n + 'TaxDueTot') : 'TaxabletxtTotal'] = due;
			if (revised) out[id('txtPg1P2I' + (12 + n) + 'TaxDue')] = due;
			amounts[n] = due;
		}
		out[settlement.due] = moneyString(sum(amounts, Object.keys(amounts)));
		settle(out, settlement);
		return out;
	}
	function validate(v: Values) {
		const errors: Values = {};
		const date = periodDate(v);
		const { foreign } = stockExchangeDetails(code, v);
		const today = new Intl.DateTimeFormat('en-CA', {
			timeZone: 'Asia/Manila',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).format(new Date());
		if (date > today) errors[year] = 'Transaction date cannot be in the future.';
		if (!date && v[day] && v[month] && v[year]) errors[day] = 'Enter a valid transaction date.';
		if (date && revised && date < '2018-01-01') errors[year] = 'This revision applies from January 2018.';
		if (date && !revised && date < '1900-01-01') errors[year] = 'Enter a transaction year from 1900 onward.';
		if (!traded(v) && !offering(v)) errors[group] = 'Choose the kind of transaction.';
		if (!revised && traded(v) && primary(v)) errors[group] = 'Choose an LSE transaction or a primary offering.';
		if (offering(v)) {
			if (date >= '2020-09-15')
				errors[group] = 'The IPO percentage tax was repealed effective September 15, 2020 (RR 23-2020).';
			if (v[sold] && v[outstanding] && !offeringRate(moneyValue(v[sold]), moneyValue(v[outstanding])))
				errors[outstanding] = 'Outstanding shares must be positive and at least equal to shares sold.';
		}
		const checkRecord = (n: number, i: number) => {
			const row = tradeFields(n, i),
				entered = row.some(
					(f) =>
						!f.computed && (f.type === 'money' || f.type === 'number' ? moneyValue(v[f.id]) !== 0 : !!v[f.id]?.trim())
				);
			if (!entered) return;
			for (const field of row.filter((f) => !f.computed && f.visible?.(v) !== false))
				if (!v[field.id]?.trim()) errors[field.id] = 'Complete this stock transaction.';
			const td = recordId(n, 0, i);
			if (
				v[td] &&
				(!/^\d{4}-\d{2}-\d{2}$/.test(v[td]) ||
					calendarDate(v[td].slice(0, 4), v[td].slice(5, 7), v[td].slice(8)) !== v[td] ||
					v[td] > today)
			)
				errors[td] = 'Enter a valid transaction date on or before today.';
			if (!revised && v[td] && date && v[td] !== date) errors[td] = 'Enter the transaction date from item 1.';
			if (n && moneyValue(v[recordId(n, 5, i)]) <= 0)
				errors[recordId(n, 5, i)] = 'Enter the gross selling price or value.';
			if (foreign && n === 1 && (v[td] || date) < currentStockTaxFrom)
				errors[td] = 'PT203 applies to foreign stock exchange transactions from July 1, 2025.';
			if (revised && n > 1 && v[td] >= '2020-09-15')
				errors[td] = 'The IPO percentage tax was repealed effective September 15, 2020.';
			if (moneyValue(v[recordId(n, 4, i)]) <= 0) errors[recordId(n, 4, i)] = 'Enter the number of shares.';
		};
		for (const n of range(revised ? 3 : 1)) {
			if (!revised || selected(v, labels[n - 1])) for (const i of range(tradeRows(v, n))) checkRecord(n, i);
		}
		for (const i of range(rowCount(v, exemptCount, initialRows))) checkRecord(0, i);
		for (const i of range(rowCount(v, summaryCount, initialRows))) {
			const [kind, base] = summaryRow(i);
			if (!!v[kind.id]?.trim() !== !!moneyValue(v[base.id]))
				errors[v[kind.id]?.trim() ? base.id : kind.id] = 'Complete the transaction classification and amount.';
		}
		return errors;
	}
	return {
		code,
		category: 'Percentage Tax',
		title: 'Percentage Tax Return for Transactions Involving Shares of Stock',
		revision: revised ? 'January 2018 (ENCS)' : 'July 1999',
		sections,
		editorHeader: { title: 'Percentage Tax Return', subtitle: 'For transactions involving shares of stock' },
		editorPageTitles: revised ? { '1': 'Return details and tax payable', '2': 'Stock transaction schedules' } : undefined,
		editorBackReferences: revised ? editorBackReferences : undefined,
		editorReferences: revised ? Object.fromEntries(range(3).flatMap((n) => {
			const item = 12 + n;
			const mainTotal = id('txtPg1P2I' + item + 'TaxDue');
			const scheduleTotal = id('txtPg2Pt5Sch' + n + 'TaxDueTot');
			return [
				[mainTotal, { label: `From Part V, Schedule ${n}, Item 6`, fieldId: scheduleTotal }],
				[scheduleTotal, { label: `To Part II, Item ${item}`, fieldId: mainTotal }],
			];
		})) : undefined,
		amount: settlement.payable,
		amended: (v) => v[amended] === 'Y',
		period: (v) => periodDate(v).replaceAll('-', ''),
		calculate,
		validate,
		output: (v) => exportVisible(v, sections)
	};
}
export const stockForms = [stockForm(false), stockForm(true)];

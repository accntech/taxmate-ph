import {
	addDateError, addPastDateError, dateField, endOfMonth, fieldIds, finishTax, graduatedShareTax, overpaymentField, paymentDetails,
	penaltyFields, previousTax, refundApplication, schedule, sellerFields, signatorySections, stockAtcs, taxRelief,
	validIsoDate, yearEndFields
} from './capital-fields';
import { amount, calendarDate, choice, count, exportVisible, range, rowCount, section, textField, total, type Values } from '../percentage/percentage-fields';
import { moneyString, moneyValue, type BusinessTaxDefinition } from '../types';

const annualCodes = ['1707A', '1707Av2021'] as const;
type AnnualCode = typeof annualCodes[number];

// April 2021 ENCS, items 13–21 and Part IV; June 2001 ENCS, items 12–19 and schedules.
// https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%20119-2021%20Annex%20B%20-%201707A.pdf
function annualShares(code: AnnualCode): BusinessTaxDefinition {
	const id = fieldIds(code);
	const legacy = code === '1707A';
	const gainsTitle = 'Schedule 1 · Transactions resulting in gains';
	const lossesTitle = 'Schedule 2 · Transactions resulting in losses';
	const gainsTotal = legacy ? '20' : '5';
	const lossesTotal = legacy ? '21' : '5';
	const yearEndHelp = legacy ? 'For year-ends through March 2021. A calendar year ends on December 31.'
		: 'For year-ends on or after April 1, 2021. A calendar year ends on December 31.';
	const isCalendar = (values: Values) => {
		const yearEnd = values[id('yearEnded')] ?? '';
		return (values[id('periodKind')] ?? 'C') === 'C'
			&& (!yearEnd || /^\d{1,4}$/.test(yearEnd) || yearEnd.endsWith('-12-31'));
	};
	const filingPeriodFields = yearEndFields(id, legacy ? 1 : 2, legacy ? 2 : 3).map(field => {
		if (field.id === id('yearEnded')) return { ...field, editorHelp: yearEndHelp, editorCalendarYear: isCalendar };
		if (field.id !== id('periodKind')) return field;
		return {
			...field, editorHelp: 'Individual filers use a calendar year.',
			editorOptions: (value: string, values: Values) => {
				const periods = field.options ?? [];
				if (values[id('atc')] !== 'II030') return periods;
				if (value === 'F') return periods.map(period => period.value === 'F' ? { ...period, label: 'Fiscal (saved choice)' } : period);
				return periods.filter(period => period.value === 'C');
			}
		};
	});
	const emptySchedules = (v: Values) => !rowCount(v, id('gainsRows'), 0) && !rowCount(v, id('lossesRows'), 0);
	const transaction = (kind: 'gains' | 'losses', i: number) => [
		dateField(id(`${kind}Date${i}`), 'Transaction date', {
			required: true, editorHelp: v => annualTransactionDateHelp(v[id('yearEnded')])
		}),
		textField(id(`${kind}Stock${i}`), 'Name of corporate stock', { required: true }),
		amount(id(`${kind}Price${i}`), 'Selling price', {
			required: true, editorLabel: legacy ? 'Selling price or fair market value' : 'Selling price', editorGroup: 'Transaction amounts'
		}),
		amount(id(`${kind}Cost${i}`), 'Cost', {
			required: true, editorGroup: 'Transaction amounts', editorHelp: kind === 'gains'
				? 'If cost exceeds the sale amount, use Schedule 2 · Capital losses.'
				: 'If the sale amount exceeds cost, use Schedule 1 · Capital gains.'
		}),
		{ ...total(id(`${kind}Result${i}`), kind === 'gains' ? 'Capital gain' : 'Capital loss'), editorGroup: 'Transaction amounts',
			editorPending: (v: Values) => !v[id(`${kind}Price${i}`)]?.trim() || !v[id(`${kind}Cost${i}`)]?.trim() },
		...(kind === 'gains' ? [amount(id(`gainsPaid${i}`), 'Tax paid', { editorLabel: 'Tax paid (optional)' })] : [])
	];
	const firstItem = legacy ? 12 : 13;
	const taxItem = legacy ? 15 : 17;
	const sections = [
		section('Return details', [
			...filingPeriodFields,
			count(id('sheets'), `${legacy ? 3 : 4} Number of sheets attached`, { maxLength: 2 }),
			choice(id('atc'), `${legacy ? 4 : 5} Alphanumeric tax code (ATC)`, stockAtcs, { required: true })
		]),
		section('Part I · Background information', [
			...sellerFields(id, { tin: legacy ? 5 : 6, rdo: legacy ? 6 : 7, name: 8, address: 9,
				zip: legacy ? '10' : '9A', contact: legacy ? 7 : 10, email: legacy ? undefined : 11 }),
			...taxRelief(id, legacy ? 11 : 12, true)
		]),
		{ ...section('Part II · Computation of tax', [
			{ ...total(id('capitalGains'), `${firstItem} Total capital gains`), editorPending: emptySchedules },
			{ ...total(id('capitalLosses'), `${firstItem + 1} Total capital losses`), editorPending: emptySchedules },
			{ ...total(id('netGain'), `${firstItem + 2} Net capital gain or loss`), editorPending: emptySchedules },
			...(!legacy ? [textField(id('rate'), '16 Applicable tax rate (%)', {
				type: 'decimal', computed: true, defaultValue: '15', editorValue: () => '15%'
			})] : []),
			{ ...total(id('taxDue'), `${taxItem} Tax due`), editorPending: emptySchedules },
			total(id('scheduleTaxPaid'), `${taxItem + 1}A Tax paid on gains`),
			previousTax(id, `${taxItem + 1}B`),
			total(id('paymentCredits'), `${taxItem + 1}C Total payments and credits`),
			{ ...total(id('balance'), `${taxItem + 2} Net tax payable or overpayment`), editorPending: emptySchedules },
			...penaltyFields(id, taxItem + 3),
			{ ...total(id('payable'), `${taxItem + 4} Total amount payable or overpayment`), editorPending: emptySchedules },
			legacy ? overpaymentField(id, 'balance') : refundApplication(id)
		]), editorAmounts: { columns: ['Amount'] } },
		{ ...schedule(gainsTitle, ['Transaction date', 'Name of corporate stock', 'Selling price', 'Cost', 'Capital gain', 'Tax paid'],
			id, 'gainsRows', i => transaction('gains', i), '2', {
				title: 'Name of corporate stock', amount: 'Capital gain', itemLabel: 'gain transaction',
				summaryFields: ['Transaction date', 'Tax paid'], emptyMessage: 'Add stock sales that resulted in a capital gain.'
			}, [
				total(id('gainsPriceTotal'), `${gainsTotal}C Total selling price`),
				total(id('gainsCostTotal'), `${gainsTotal}D Total cost`)
			], legacy ? 7 : 4), editorAmounts: { columns: ['Amount'] }, editorTotals: [
				total(id('gainsNetTotal'), `${gainsTotal}E Total capital gains`),
				total(id('gainsPaidTotal'), `${gainsTotal}F Total tax paid`)
			] },
		{ ...schedule(lossesTitle, ['Transaction date', 'Name of corporate stock', 'Selling price', 'Cost', 'Capital loss'],
			id, 'lossesRows', i => transaction('losses', i), '3', {
				title: 'Name of corporate stock', amount: 'Capital loss', itemLabel: 'loss transaction',
				summaryFields: ['Transaction date'], emptyMessage: 'Add stock sales that resulted in a capital loss.'
			}, [
				total(id('lossesPriceTotal'), `${lossesTotal}C Total selling price`),
				total(id('lossesCostTotal'), `${lossesTotal}D Total cost`)
			], 4), editorAmounts: { columns: ['Amount'] }, editorTotals: [
				total(id('lossesNetTotal'), `${lossesTotal}E Total capital losses`)
			] },
		...(!legacy ? [...signatorySections(id, '4'), paymentDetails(id, 22, '4')] : [])
	];
	return {
		code, formNumber: '1707-A', title: 'Annual Capital Gains Tax Return for Shares Not Traded Through the Local Stock Exchange',
		category: 'Capital Gains Tax', revision: legacy ? 'June 2001 (ENCS)' : 'April 2021 (ENCS)', submission: 'local-only',
		editorHeader: { title: 'Annual Capital Gains Tax Return', subtitle: 'Onerous transfer of shares not traded through the local stock exchange' },
		editorPageTitles: { '1': 'Return and computation', '2': 'Capital gains', '3': 'Capital losses', '4': 'Declaration' },
		editorReferences: {
			[id('capitalGains')]: { label: 'Enter gain transactions', sectionTitle: gainsTitle },
			[id('capitalLosses')]: { label: 'Enter loss transactions', sectionTitle: lossesTitle },
			[id('scheduleTaxPaid')]: { label: 'Schedule 1 · Tax paid', fieldId: id('gainsPaidTotal') },
			[id('gainsNetTotal')]: { label: `Return to Item ${firstItem}`, fieldId: id('capitalGains') },
			[id('gainsPaidTotal')]: { label: `Return to Item ${taxItem + 1}A`, fieldId: id('scheduleTaxPaid') },
			[id('lossesNetTotal')]: { label: `Return to Item ${firstItem + 1}`, fieldId: id('capitalLosses') }
		},
		amount: id('payable'),
		period: (v) => v[id('yearEnded')] ?? '',
		amended: (v) => v[id('amended')] === 'Y',
		sections,
		calculate(values) {
			const next = { ...values };
			const get = (key: string) => moneyValue(next[id(key)]);
			const put = (key: string, value: number) => { next[id(key)] = moneyString(value); };
			const totals = (kind: 'gains' | 'losses') => {
				let priceTotal = 0, costTotal = 0, resultTotal = 0, taxPaid = 0;
				for (const row of range(rowCount(next, id(`${kind}Rows`), 0))) {
					const price = get(`${kind}Price${row}`);
					const cost = get(`${kind}Cost${row}`);
					const difference = kind === 'gains' ? price - cost : cost - price;
					const result = Math.max(0, difference);
					put(`${kind}Result${row}`, result);
					priceTotal += price;
					costTotal += cost;
					resultTotal += get(`${kind}Result${row}`);
					if (kind === 'gains') taxPaid += get(`gainsPaid${row}`);
				}
				put(`${kind}PriceTotal`, priceTotal);
				put(`${kind}CostTotal`, costTotal);
				put(`${kind}NetTotal`, resultTotal);
				if (kind === 'gains') put('gainsPaidTotal', taxPaid);
				return { resultTotal, taxPaid };
			};
			const gains = totals('gains');
			const losses = totals('losses');
			const gain = gains.resultTotal - losses.resultTotal;
			put('capitalGains', gains.resultTotal);
			put('capitalLosses', losses.resultTotal);
			put('netGain', gain);
			if (!legacy) next[id('rate')] = '15';
			put('taxDue', legacy ? graduatedShareTax(gain) : Math.max(0, gain) * 0.15);
			put('scheduleTaxPaid', gains.taxPaid);
			const { net, credits } = finishTax(id, next, get('taxDue'), gains.taxPaid, true);
			put('paymentCredits', credits);
			if (legacy && net >= 0) next[id('overpayment')] = '';
			return next;
		},
		validate(values) {
			const errors: Values = {};
			const yearEnded = values[id('yearEnded')]?.trim();
			addPastDateError(errors, values, id('yearEnded'));
			if (values[id('atc')] === 'II030' && values[id('periodKind')] === 'F')
				errors[id('periodKind')] = 'Individuals must use a calendar year.';
			if (yearEnded && !errors[id('yearEnded')] && legacy && yearEnded > '2021-03-31')
				errors[id('yearEnded')] = 'Select the April 2021 revision for later year-ends.';
			else if (yearEnded && !errors[id('yearEnded')] && !legacy && yearEnded < '2021-04-01')
				errors[id('yearEnded')] = 'Select the earlier revision for year-ends before April 2021.';
			else if (yearEnded && !errors[id('yearEnded')] && values[id('periodKind')] === 'C' && !yearEnded.endsWith('-12-31'))
				errors[id('yearEnded')] = 'A calendar year ends on December 31.';
			else if (yearEnded && !errors[id('yearEnded')] && values[id('periodKind')] === 'F' && yearEnded.slice(5, 7) === '12')
				errors[id('yearEnded')] = 'Use a calendar year for a December year-end.';
			if (!rowCount(values, id('gainsRows'), 0) && !rowCount(values, id('lossesRows'), 0))
				errors[id('capitalGains')] = 'Add at least one transaction in Schedule 1 or Schedule 2.';
			const previousYearEnd = previousAnnualEnd(yearEnded);
			for (const kind of ['gains', 'losses'] as const) {
				for (const row of range(rowCount(values, id(`${kind}Rows`), 0))) {
					const dateId = id(`${kind}Date${row}`);
					const transactionDate = values[dateId] ?? '';
					addDateError(errors, values, dateId);
					if (previousYearEnd && validIsoDate(transactionDate) && (transactionDate <= previousYearEnd || transactionDate > yearEnded))
						errors[dateId] = 'Enter a transaction date within the return year.';
					const selling = id(`${kind}Price${row}`);
					const cost = id(`${kind}Cost${row}`);
					if (!values[selling]?.trim() || !values[cost]?.trim()) continue;
					const delta = moneyValue(values[selling]) - moneyValue(values[cost]);
					if (kind === 'gains' && delta <= 0) errors[selling] = 'Enter a sale that resulted in a gain.';
					if (kind === 'losses' && delta >= 0) errors[selling] = 'Enter a sale that resulted in a loss.';
				}
			}
			return errors;
		},
		output: (values) => exportVisible(values, sections)
	};
}

function previousAnnualEnd(yearEnd: string | undefined) {
	if (!yearEnd || !validIsoDate(yearEnd)) return '';
	const [year, month, day] = yearEnd.split('-');
	const priorYear = String(Number(year) - 1);
	return calendarDate(priorYear, month, day) || endOfMonth(priorYear, month);
}

const dateRangeFormat = new Intl.DateTimeFormat('en-PH', {
	year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
});

function annualTransactionDateHelp(yearEnd: string | undefined) {
	const previous = previousAnnualEnd(yearEnd);
	if (!previous || !yearEnd) return 'Enter the year ended on the return to see the eligible transaction dates.';
	const firstDate = new Date(previous + 'T00:00:00Z');
	firstDate.setUTCDate(firstDate.getUTCDate() + 1);
	return `Enter a date from ${dateRangeFormat.format(firstDate)} through ${dateRangeFormat.format(new Date(yearEnd + 'T00:00:00Z'))}.`;
}

export const annualStockForms = annualCodes.map(annualShares);

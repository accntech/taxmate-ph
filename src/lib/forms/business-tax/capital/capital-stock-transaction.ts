import {
	addPastDateError, buyerFields, dateField, fieldIds, finishTax, graduatedShareTax, paymentDetails,
	penaltyFields, previousTax, refundApplication, saleKinds, schedule, sellerFields, signatorySections, stockAtcs, taxRelief,
	transactionHeader, validIsoDate
} from './capital-fields';
import { amount, choice, count, exportVisible, option, range, rowCount, section, sum, textField, total, type Values } from '../percentage/percentage-fields';
import { moneyString, moneyValue, type BusinessTaxDefinition } from '../types';

const transactionCodes = ['1707', '1707v2018', '1707v2021'] as const;
type StockCode = typeof transactionCodes[number];

function maskedCounterpartyTin(value: string | undefined) {
	const digits = value?.replace(/[^\d]/g, '') ?? '';
	return digits.length >= 9 ? `•••–•••–${digits.slice(6, 9)}` : '•••–•••–•••';
}

// 1999 ENCS form items 17–26, January 2018 ENCS tax-rate table and April 2021 ENCS form.
// https://lawphil.net/administ/bir/frms/income/1707.pdf
// https://www.bir.gov.ph/2019-Revenue-Memorandum-Circulars (RMC 19-2019, Annex D)
// https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%20119-2021%20Annex%20A%20-%201707.pdf
function stockTransaction(code: StockCode): BusinessTaxDefinition {
	const id = fieldIds(code);
	const legacy = code === '1707';
	const wholePeso = code === '1707v2018';
	const latest = code === '1707v2021';
	const revision = legacy ? 'July 1999 (ENCS)' : wholePeso ? 'January 2018 (ENCS)' : 'April 2021 (ENCS)';
	const installment = (v: Values) => v[id('transactionKind')] === 'installment';
	const other = (v: Values) => v[id('transactionKind')] === 'other';
	const regular = (v: Values) => Boolean(v[id('transactionKind')]) && !installment(v);
	const shareSchedule = `Schedule ${legacy ? '1' : '2'} · Description of shares of stock`;
	const costSchedule = `Schedule ${legacy ? '2' : '3'} · Cost and allowable expenses`;
	const installmentTitle = legacy ? '17 · Installment sale details' : 'Schedule 1 · Installment sale';
	const installmentCollections = 'Installment collections and computation';
	const taxItem = legacy ? 21 : wholePeso ? 13 : 14;
	const taxPart = 'Part II · Computation of tax';
	const noTransaction = (v: Values) => !v[id('transactionKind')];
	const usualBasisPending = (v: Values) => !rowCount(v, id('stockRows'), 0);
	const installmentBasisPending = (v: Values) => !v[id('periodInstallment')]?.trim() || (wholePeso && !v[id('installmentRate')]?.trim());
	const taxPending = (v: Values) => {
		if (noTransaction(v)) return true;
		if (installment(v)) return legacy ? !v[id('installmentTax')]?.trim() : installmentBasisPending(v);
		return usualBasisPending(v) || (legacy && !v[id('transactionTax')]?.trim());
	};
	const dateHelp = wholePeso ? 'For transactions from January 2018 through March 2021.'
		: latest ? 'For transactions on or after April 1, 2021.' : undefined;
	const stockRow = (i: number) => [
		textField(id(`stockName${i}`), 'Name of corporate stock', { required: true }),
		count(id(`stockQuantity${i}`), 'Number of shares', { required: true, editorGroup: 'Share details' }),
		textField(id(`stockCertificate${i}`), 'Stock certificate number', { required: !legacy, editorGroup: 'Share details' }),
		amount(id(`stockValue${i}`), 'Taxable base', {
			required: true, editorLabel: legacy ? 'Selling price or fair market value' : 'Taxable base',
			editorHelp: legacy ? 'Enter the higher of the selling price and fair market value.' : undefined
		})
	];
	const costRow = (i: number) => [
		textField(id(`costParticulars${i}`), 'Particulars', { required: true }),
		amount(id(`costAmount${i}`), 'Amount', { required: true })
	];
	const partyRow = (role: 'seller' | 'buyer', i: number) => [
		textField(id(`${role}Name${i}`), 'Name', { required: true }),
		textField(id(`${role}Address${i}`), 'Registered address', { required: true, editorWide: true, editorMultiline: true }),
		textField(id(`${role}Tin${i}`), 'Taxpayer identification number', {
			required: true, maxLength: 18, editorHelp: 'Enter nine TIN digits and the branch code if applicable.',
			editorLabel: 'TIN', editorTin: true,
			editorSummaryValue: v => maskedCounterpartyTin(v[id(`${role}Tin${i}`)])
		})
	];
	const partySections = legacy ? [] : (['seller', 'buyer'] as const).map((party, index) =>
		schedule(`${6 + index} · ${index === 0 ? 'Sellers' : 'Buyers'}`, ['Name', 'Registered address', 'TIN'],
			id, `${party}Rows`, (i) => partyRow(party, i), '1', {
				title: 'Name', itemLabel: party, summaryFields: ['Registered address', 'Taxpayer identification number'], emptyMessage: `Add at least one ${party}.`
			}));
	const calcFields = [
		{ ...total(id('taxBase'), `${legacy ? '18' : '10'} Taxable base for cash or foreclosure sale`), visible: regular, editorPending: usualBasisPending },
		{ ...total(id('allowedCosts'), `${legacy ? '19' : '11'} Cost and allowable expenses`), visible: regular },
		{ ...total(id('netGain'), `${legacy ? '20' : '12'} Net capital gain or loss`), visible: regular, editorPending: usualBasisPending },
		...(latest ? [textField(id('transactionRate'), '13 Applicable tax rate (%)', { type: 'decimal', computed: true, visible: regular })] : []),
		legacy
			? amount(id('transactionTax'), '21 Tax due on the transaction', {
				required: true, visible: regular, editorLabel: 'Tax due on the transaction (enter amount)',
				editorHelp: 'This revision applies 5% to the first ₱100,000 of gain and 10% to the excess.'
			})
			: { ...total(id('transactionTax'), `${taxItem} Tax due on the transaction`), visible: regular, editorPending: taxPending },
		legacy
			? amount(id('installmentTax'), '22 Tax due for this payment period', { required: true, visible: installment })
			: { ...total(id('installmentTax'), `${taxItem + 1} Tax due for this payment period`), visible: installment, editorPending: installmentBasisPending },
		previousTax(id, String(taxItem + 2)),
		{ ...total(id('balance'), `${taxItem + 3} Tax payable or overpayment`), editorPending: taxPending },
		...penaltyFields(id, taxItem + 4),
		{ ...total(id('payable'), `${taxItem + 5} Total amount payable or overpayment`), editorPending: taxPending },
		...(!legacy ? [refundApplication(id)] : [])
	];
	const installmentFields = [
		amount(id('instPrice'), legacy ? '17A Selling price or fair market value' : '1 Selling price', { required: true }),
		amount(id('instCosts'), legacy ? '17B Cost and expenses' : '2 Cost and expenses'),
		amount(id('mortgage'), legacy ? '17C Mortgage assumed' : '3 Mortgage assumed'),
		count(id('installments'), legacy ? '17D Number of installments' : '4 Number of installments', { required: true }),
		amount(id('periodInstallment'), legacy ? '17E Installment amount' : '5 Installment amount for this payment period', { required: true }),
		...(!legacy ? [
			textField(id('installmentRate'), '6 Applicable tax rate (%)', {
				type: 'decimal', computed: latest, required: !latest,
				editorHelp: wholePeso ? 'Enter the applicable rate for this installment as a percentage from 0 to 100.' : undefined
			}),
			{ ...total(id('scheduleTax'), '7 Tax due for this payment period'), editorPending: installmentBasisPending }
		] : []),
		dateField(id('collectionDate'), legacy ? '17F Date of collection' : '8 Date of collection', { required: true }),
		amount(id('firstYearCollection'), legacy ? '17G Total collected in the year of sale' : '9 Total collected in the year of sale')
	];
	const header = transactionHeader(id, stockAtcs, !legacy, dateHelp);
	if (!legacy) header.fields.push(choice(id('corporationType'), '3 Corporation type',
		[option('domestic', 'Domestic'), option('foreign', 'Foreign')],
		{ required: true, visible: v => v[id('atc')] === 'IC110' }));
	const sections = [
		header,
		{ ...section(legacy ? 'Part I · Seller' : '5 · Filing taxpayer', legacy
			? sellerFields(id, { tin: 5, rdo: 6, name: 9, address: 11, zip: '13' })
			: sellerFields(id, { tin: 5, rdo: 5, name: 5, address: 5, zip: '5', contact: 5, email: 5 })
				.map(field => field.profileKey === 'rdoCode' ? field : { ...field, label: field.label.replace(/^5 /, '') })),
			editorIdentityHeading: true },
		...(legacy ? [section('Part I · Buyer', buyerFields(id, true))] : []),
		...partySections,
		section('Part I · Transaction details', [
			...taxRelief(id, legacy ? 15 : 8, !legacy),
			choice(id('transactionKind'), `${legacy ? '16' : '9'} Type of transaction`, saleKinds, { required: true }),
			textField(id('otherTransaction'), `${legacy ? '16' : '9'} Describe the other transaction`, { required: true, visible: other, editorWide: true })
		]),
		{ ...section(taxPart, calcFields, '2'), editorAmounts: { columns: ['Amount'] } },
		...signatorySections(id, '2', legacy ? [28, 29] : undefined),
		paymentDetails(id, legacy ? 30 : taxItem + 6, '2', latest),
		{ ...section(installmentTitle, installmentFields.slice(0, 4), '3'), visible: installment },
		{ ...section(installmentCollections, installmentFields.slice(4), '3'), visible: installment },
		{ ...schedule(shareSchedule, ['Name of corporate stock', 'Number of shares', 'Stock certificate number', 'Taxable base'],
			id, 'stockRows', stockRow, '3', {
				title: 'Name of corporate stock', amount: 'Taxable base', itemLabel: 'share holding',
				summaryFields: ['Number of shares', 'Stock certificate number'], emptyMessage: 'Add the shares included in this transfer.'
			}, [total(id('stockTotal'), legacy ? '27 Total taxable base' : 'Total taxable base')], legacy ? undefined : 4), visible: regular },
		{ ...schedule(costSchedule, ['Particulars', 'Amount'], id, 'costRows', costRow, '3',
			{ title: 'Particulars', amount: 'Amount', itemLabel: 'expense', emptyMessage: 'Add any costs or allowable expenses for this transfer.' },
			[total(id('costTotal'), legacy ? '34 Total allowable costs' : 'Total allowable costs')], legacy ? undefined : 4), visible: regular }
	];
	const title = 'Capital Gains Tax Return for Shares Not Traded Through the Local Stock Exchange';
	return {
		code, title, category: 'Capital Gains Tax', revision, submission: 'local-only',
		editorHeader: { title: 'Capital Gains Tax Return', subtitle: 'Onerous transfer of shares not traded through the local stock exchange' },
		editorPageTitles: { '1': 'Transaction and parties', '2': 'Computation and declaration', '3': 'Transaction schedules' },
		editorReferences: {
			[id('transactionKind')]: [
				{ label: 'Enter share holdings', sectionTitle: shareSchedule, visible: regular },
				{ label: 'Enter allowable expenses', sectionTitle: costSchedule, visible: regular },
				{ label: 'Enter installment details', sectionTitle: installmentTitle, visible: installment }
			],
			[id('taxBase')]: { label: 'Description of shares', sectionTitle: shareSchedule },
			[id('allowedCosts')]: { label: 'Allowable expenses', sectionTitle: costSchedule },
			[id('balance')]: { label: 'Choose the type of transaction', fieldId: id('transactionKind'), visible: noTransaction },
			[id('installmentTax')]: legacy ? { label: 'Installment details', sectionTitle: installmentCollections }
				: { label: 'Schedule 1 · Item 7', fieldId: id('scheduleTax') },
			[id('scheduleTax')]: { label: `Return to Item ${taxItem + 1}`, fieldId: id('installmentTax') },
			[id('stockTotal')]: { label: `Return to Item ${legacy ? 18 : 10}`, fieldId: id('taxBase') },
			[id('costTotal')]: { label: `Return to Item ${legacy ? 19 : 11}`, fieldId: id('allowedCosts') }
		},
		sections,
		amount: id('payable'),
		period: (v) => v[id('transactionDate')] ?? '',
		amended: (v) => v[id('amended')] === 'Y',
		calculate(values) {
			const next = { ...values };
			const get = (key: string) => moneyValue(next[id(key)]);
			const put = (key: string, value: number) => { next[id(key)] = moneyString(wholePeso ? Math.round(value) : value); };
			const stock = sum(next, range(rowCount(next, id('stockRows'), 0)).map(i => id(`stockValue${i}`)));
			const costs = sum(next, range(rowCount(next, id('costRows'), 0)).map(i => id(`costAmount${i}`)));
			put('stockTotal', stock);
			put('costTotal', costs);
			put('taxBase', regular(next) ? stock : 0);
			put('allowedCosts', regular(next) ? costs : 0);
			put('netGain', get('taxBase') - get('allowedCosts'));
			if (latest) {
				next[id('transactionRate')] = regular(next) ? '15' : '';
				next[id('installmentRate')] = installment(next) ? '15' : '';
			}
			if (!legacy) {
				// Annex D applies 10% only to the portion above ₱100,000 for a foreign corporation.
				const foreign = wholePeso && next[id('atc')] === 'IC110' && next[id('corporationType')] === 'foreign';
				const gain = Math.max(get('netGain'), 0);
				const tax = foreign ? graduatedShareTax(gain) : gain * 0.15;
				put('transactionTax', regular(next) && (!wholePeso || !other(next)) ? tax : 0);
				put('scheduleTax', installment(next) ? get('periodInstallment') * get('installmentRate') / 100 : 0);
				put('installmentTax', get('scheduleTax'));
			}
			const tax = installment(next) ? get('installmentTax') : regular(next) ? get('transactionTax') : 0;
			if (wholePeso) {
				const paid = next[id('amended')] === 'Y' ? get('previousTax') : 0;
				const penalty = Math.round(get('surcharge') + get('interest') + get('compromise'));
				const balance = Math.round(tax - paid);
				put('balance', balance);
				put('totalPenalties', penalty);
				put('payable', balance < 0 && penalty > 0 ? penalty : balance + penalty);
			} else {
				finishTax(id, next, tax, 0, !legacy);
			}
			return next;
		},
		validate(values) {
			const errors: Values = {};
			addPastDateError(errors, values, id('transactionDate'), legacy ? '1904-01-01' : undefined);
			const date = values[id('transactionDate')]?.trim() ?? '';
			if (validIsoDate(date) && !errors[id('transactionDate')]) {
				if (wholePeso && (date < '2018-01-01' || date > '2021-03-31'))
					errors[id('transactionDate')] = 'Select the revision for transactions outside January 2018 through March 2021.';
				else if (latest && date < '2021-04-01')
					errors[id('transactionDate')] = 'Select the earlier revision for transactions before April 2021.';
			}
			if (installment(values)) {
				addPastDateError(errors, values, id('collectionDate'));
				if (moneyValue(values[id('installments')]) < 1) errors[id('installments')] = 'Enter at least one installment.';
				if (wholePeso && moneyValue(values[id('installmentRate')]) > 100) errors[id('installmentRate')] = 'Enter a rate from 0 to 100.';
			}
			if (regular(values)) {
				const count = rowCount(values, id('stockRows'), 0);
				if (!other(values) && !count) errors[id('stockRows')] = 'Add at least one share holding.';
				for (const i of range(count)) {
					const quantity = id(`stockQuantity${i}`);
					const basis = id(`stockValue${i}`);
					if (moneyValue(values[quantity]) <= 0) errors[quantity] = 'Enter a positive number of shares.';
					if (moneyValue(values[basis]) <= 0) errors[basis] = 'Enter a positive taxable base.';
				}
			}
			if (!legacy) {
				for (const role of ['seller', 'buyer'] as const) {
					const count = rowCount(values, id(`${role}Rows`), 0);
					if (!count) errors[id(`${role}Rows`)] = `Add at least one ${role}.`;
					for (const i of range(count)) {
						const tinId = id(`${role}Tin${i}`);
						const tin = values[tinId]?.trim().replace(/[ -]/g, '');
						if (tin && !/^\d{9}(?:\d{3}|\d{5})?$/.test(tin)) errors[tinId] = 'Enter 9 TIN digits and the branch code if applicable.';
					}
				}
			}
			return errors;
		},
		output: (values) => exportVisible(values, sections.filter(current => current.visible?.(values) !== false))
	};
}

export const stockTransactionForms = transactionCodes.map(stockTransaction);

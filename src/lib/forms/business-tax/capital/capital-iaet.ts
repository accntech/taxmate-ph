import { fieldIds, addDateError, dateField, endOfMonth, finishTax, penaltyFields, previousTax, yearEndFields } from './capital-fields';
import { amount, count, exportVisible, profile, range, section, sum, textField, tinFields, total, type Values } from '../percentage/percentage-fields';
import { moneyString, moneyValue, type BusinessTaxDefinition, type BusinessTaxSection } from '../types';

// BIR package Form 1704, June 2003 (ENCS), items 13–28 and Schedule 1.
// RA 11534 section 8 repealed NIRC section 29. RR 5-2021 section 6 defines the last applicable year-end.
// https://bir-cdn.bir.gov.ph/local/pdf/RR%20NO.%205%20-%202021.pdf
const id = fieldIds('1704');
const scheduleTitle = 'Schedule 1 · Reasonable needs of the business';
const reserveCategories = 'Schedule 1 · Qualifying reserve categories';
const additionSlots = 10;
const scheduleInputs = [
	['capitalPaidUp', '1 Paid-up capital at balance sheet date'],
	['priorRetainedEarnings', '2 Accumulated retained earnings at the prior year-end'],
	['corporateExpansion', '4 Reserve for definite expansion projects or programs'],
	['assetAcquisition', '5 Reserve for facilities, plant, or equipment acquisition'],
	['preExistingObligations', '6 Reserve to comply with a loan covenant or existing obligation'],
	['legalProhibition', '7 Earnings prohibited by law from being distributed'],
	['philippineInvestment', '8 Foreign subsidiary earnings reserved for investment in the Philippines']
] as const;
const otherAdditions = [
	['14', 'taxExemptIncome', 'Tax-exempt income', 'tax-exempt income'],
	['15', 'excludedIncome', 'Income excluded from gross income', 'excluded income'],
	['16', 'finalTaxIncome', 'Income subjected to final tax', 'income subject to final tax']
] as const;
const additions: BusinessTaxSection[] = otherAdditions.map(([item, key, title, itemLabel]) => ({
	...section(`${item} · ${title}`, [], '2'),
	editorDrawer: { title: 'Particulars', amount: 'Amount', itemLabel, fixedSlots: true },
	repeat: {
		// The package prints ten fixed description and amount pairs. Materialize all ten so sparse drafts keep their original item numbers.
		countKey: id(`${key}Rows`), initial: additionSlots, max: additionSlots, printRows: additionSlots,
		row: (index) => [
			textField(id(`${key}${index}Description`), `${item}${String.fromCharCode(63 + index * 2)} Particulars`),
			amount(id(`${key}${index}Amount`), `${item}${String.fromCharCode(64 + index * 2)} Amount`)
		]
	}
}));
const sections = [
	{ ...section('Return details', [
		...yearEndFields(id, 2, 3, true),
		count(id('sheets'), '4 Number of sheets attached', { maxLength: 1 }),
		textField(id('atc'), '5 Alphanumeric tax code (ATC)', { computed: true, defaultValue: 'IC370' })
	]), editorDescription: 'For taxable years ending on or before April 11, 2021.' },
	section('Part I · Background information', [
		...tinFields('', '6', ['tin1', 'tin2', 'tin3', 'branch'].map(id)),
		profile(id('rdo'), '7 RDO code', 'rdoCode'),
		{ ...profile(id('business'), '8 Line of business', 'lineOfBusiness'), required: true },
		profile(id('name'), '9 Taxpayer name', 'taxpayerName'),
		profile(id('address'), '10 Registered address', 'address'),
		profile(id('zip'), '11 ZIP code', 'zipCode'),
		dateField(id('incorporation'), '12A Date of incorporation', { required: true, editorIdentityItem: '12' }),
		dateField(id('registeredWithBir'), '12B Date of registration with the BIR', { required: true, editorIdentityItem: '12' })
	]),
	...additions,
	{ ...section('Part II · Computation of tax', [
		amount(id('taxableIncome'), '13 Taxable income', { allowNegative: true, required: true }),
		amount(id('nolco'), '17A Net operating loss carry-over deducted'),
		total(id('totalAdditions'), '17B Total additions'),
		total(id('adjustedIncome'), '18 Total taxable income plus additions'),
		amount(id('incomeTaxPaid'), '19 Income tax paid or payable'),
		amount(id('dividends'), '20 Dividends paid or issued'),
		total(id('reservedNeeds'), '21A Total reserves for reasonable business needs'),
		total(id('deductions'), '21B Total deductions'),
		total(id('iaetBase'), '22 Improperly accumulated taxable income'),
		textField(id('rate'), '23 Tax rate (%)', { computed: true, defaultValue: '10', type: 'decimal' }),
		total(id('taxDue'), '24 Improperly accumulated earnings tax'),
		previousTax(id, '25'),
		total(id('balance'), '26 Tax payable or overpayment'),
		...penaltyFields(id, 27),
		total(id('payable'), '28 Total amount payable')
	]), editorAmounts: { columns: ['Amount'] } },
	section('Signatories', [
		textField(id('president'), '29 President, vice-president, or authorized representative', { editorWide: true }),
		textField(id('treasurer'), '30 Treasurer, assistant treasurer, or authorized representative'),
	], '3'),
	section('Tax agent, if applicable', [
		textField(id('taxAgent'), 'Tax agent'),
		textField(id('taxAgentAccreditation'), 'Tax agent accreditation number')
	], '3'),
	section('Community tax certificate', [
		textField(id('ctcNumber'), '31 Community tax certificate number', { required: true, editorRowGroup: 'certificate-identity' }),
		textField(id('ctcPlace'), '32 Place of issue', { required: true, editorRowGroup: 'certificate-identity' }),
		dateField(id('ctcDate'), '33 Date of issue', { required: true, editorRowGroup: 'certificate-issue' }),
		amount(id('ctcTax'), '34 Community tax due', { required: true, editorRowGroup: 'certificate-issue' })
	], '3'),
	section(scheduleTitle, [
		...scheduleInputs.slice(0, 2).map(([key, label]) => amount(id(key), label)),
		total(id('allowableIncrease'), '3 Allowable increase in retained earnings')
	], '4'),
	{
		...section(reserveCategories, scheduleInputs.slice(2).map(([key, label]) => amount(id(key), label)), '4'),
		editorAmounts: { columns: ['Amount'] },
		editorTotals: [total(id('reserveTotal'), '9 Total reserves for reasonable business needs')]
	}
];

export const iaetForm: BusinessTaxDefinition = {
	code: '1704',
	title: 'Improperly Accumulated Earnings Tax Return',
	category: 'Income Tax',
	revision: 'June 2003 (ENCS)',
	submission: 'local-only',
	editorHeader: { subtitle: 'Historical return for corporate earnings' },
	editorPageTitles: { '1': 'Return and computation', '2': 'Additions to taxable income', '3': 'Certificate', '4': 'Business reserves' },
	editorReferences: {
		[id('totalAdditions')]: additions.map(section => ({ label: section.title, sectionTitle: section.title })),
		[id('reservedNeeds')]: { label: 'Schedule 1', sectionTitle: scheduleTitle },
		[id('reserveTotal')]: { label: 'Return to Item 21A', fieldId: id('reservedNeeds') }
	},
	editorBackReferences: {
		[additions[2].title]: [{ label: 'Return to Item 17B · Total additions', fieldId: id('totalAdditions') }]
	},
	amount: id('payable'),
	period: (v) => v[id('yearEnded')] ? `${v[id('yearEnded')]}-${v[id('periodKind')] === 'F' ? (v[id('endMonth')] ?? '') : '12'}` : '',
	amended: (v) => v[id('amended')] === 'Y',
	sections,
	calculate(values) {
		const next = { ...values };
		const get = (key: string) => moneyValue(next[id(key)]);
		const put = (key: string, value: number) => { next[id(key)] = moneyString(value); };
		const allowable = get('capitalPaidUp') - get('priorRetainedEarnings');
		const reserves = allowable + sum(next, scheduleInputs.slice(2).map(([key]) => id(key)));
		put('allowableIncrease', allowable);
		put('reserveTotal', reserves);
		put('reservedNeeds', reserves);
		const extra = sum(next, otherAdditions.flatMap(([, key]) => range(additionSlots).map(i => id(`${key}${i}Amount`)))) + get('nolco');
		const adjusted = get('taxableIncome') + extra;
		const deductions = reserves + get('incomeTaxPaid') + get('dividends');
		const taxable = adjusted - deductions;
		const tax = Math.max(taxable, 0) * 0.10;
		put('totalAdditions', extra);
		put('adjustedIncome', adjusted);
		put('deductions', deductions);
		put('iaetBase', taxable);
		put('taxDue', tax);
		next[id('atc')] = 'IC370';
		next[id('rate')] = '10';
		finishTax(id, next, get('taxDue'));
		return next;
	},
	validate(values) {
		const errors: Values = {};
		const ended = endOfMonth(values[id('yearEnded')] ?? '', values[id('periodKind')] === 'F' ? (values[id('endMonth')] ?? '') : '12');
		if (!ended || Number(values[id('yearEnded')]) < 1900) errors[id('yearEnded')] = 'Enter a valid year ended.';
		else if (ended > '2021-04-11') errors[id('yearEnded')] = 'Form 1704 applies to taxable years ending on or before April 11, 2021.';
		for (const key of ['incorporation', 'registeredWithBir', 'ctcDate']) addDateError(errors, values, id(key));
		for (const [, key] of otherAdditions) for (const i of range(additionSlots)) {
			const description = id(`${key}${i}Description`);
			if (moneyValue(values[id(`${key}${i}Amount`)]) && !values[description]?.trim()) errors[description] = 'Describe this amount.';
		}
		return errors;
	},
	output: (values) => exportVisible(values, sections)
};

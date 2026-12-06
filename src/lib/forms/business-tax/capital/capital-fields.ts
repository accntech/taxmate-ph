import {
	amount, calendarDate, choice, count, disposition, grid, months, option, profile, repeating,
	section, textField, tinFields, total, yesNo, type Field, type Section, type Values
} from '../percentage/percentage-fields';
import { maxBusinessTaxRows, moneyString, moneyValue, type BusinessTaxSection } from '../types';
import { todayInManila } from '../vat/vat-fields';

export type FieldId = (name: string) => string;
export const fieldIds = (code: string): FieldId => (name) => `frm${code}:${name}`;
export const dateField = (id: string, label: string, props: Partial<Field> = {}) =>
	textField(id, label, { type: 'date', ...props });
export const answer = (id: string, label: string, props: Partial<Field> = {}) =>
	choice(id, label, yesNo, { defaultValue: 'N', required: true, ...props });
export const stockAtcs = [option('II030', 'II030 · Individual'), option('IC110', 'IC110 · Corporation')];
export const saleKinds = [option('cash', 'Cash sale'), option('installment', 'Installment sale'),
	option('foreclosure', 'Foreclosure sale'), option('other', 'Others')];

export function transactionHeader(id: FieldId, atcs: NonNullable<Field['options']>, revised = false, dateHelp?: string) {
	return section('Return details', [
		dateField(id('transactionDate'), '1 Date of transaction', { required: true, editorHelp: dateHelp }),
		answer(id('amended'), '2 Amended return?'),
		choice(id('atc'), `${revised ? '3' : '4'} Alphanumeric tax code (ATC)`, atcs, { required: true }),
		count(id('sheets'), `${revised ? '4' : '3'} Number of sheets attached`, { maxLength: 2 })
	]);
}

export function sellerFields(id: FieldId, items: { tin: number; rdo?: number; name: number; address: number; zip?: string; contact?: number; email?: number }) {
	return [
		...tinFields('', String(items.tin), ['tin1', 'tin2', 'tin3', 'branch'].map(id)),
		...(items.rdo == null ? [] : [profile(id('rdo'), `${items.rdo} RDO code`, 'rdoCode')]),
		profile(id('sellerName'), `${items.name} Seller’s name`, 'taxpayerName'),
		profile(id('address'), `${items.address} Registered address`, 'address'),
		...(items.zip ? [profile(id('zip'), `${items.zip} ZIP code`, 'zipCode')] : []),
		...(items.contact == null ? [] : [profile(id('phone'), `${items.contact} Contact number`, 'contactNumber')]),
		...(items.email == null ? [] : [profile(id('email'), `${items.email} Email address`, 'email')])
	];
}

export function buyerFields(id: FieldId, zip = false) {
	return [
		textField(id('buyerTin'), '7 Buyer’s TIN', { required: true, maxLength: 18, editorTin: true }),
		textField(id('buyerRdo'), '8 Buyer’s RDO code', { required: true, maxLength: 3 }),
		textField(id('buyerName'), '10 Buyer’s name', { required: true }),
		textField(id('buyerAddress'), '12 Buyer’s registered address', { required: true, editorWide: true }),
		...(zip ? [textField(id('buyerZip'), '14 Buyer’s ZIP code', { required: true, maxLength: 4 })] : [])
	];
}

export function yearEndFields(id: FieldId, yearItem: number, amendedItem: number, monthOnly = false) {
	return [
		choice(id('periodKind'), '1 Taxable year', [option('C', 'Calendar'), option('F', 'Fiscal')], { defaultValue: 'C', required: true }),
		...(monthOnly
			? [
					count(id('yearEnded'), `${yearItem} Year ended`, {
						required: true, maxLength: 4,
						editorMonthYear: { monthId: id('endMonth'), label: 'Year ended', minYear: 1900,
							calendar: { id: id('periodKind'), value: 'C', storeMonth: true } }
					}),
					choice(id('endMonth'), `${yearItem} Ending month`, months, { defaultValue: '12', required: true })
				]
			: [dateField(id('yearEnded'), `${yearItem} Year ended`, { required: true })]),
		answer(id('amended'), `${amendedItem} Amended return?`)
	];
}

export function taxRelief(id: FieldId, item: number, freeText: boolean) {
	const visible = (v: Values) => v[id('relief')] === 'Y';
	const props = { required: true, visible, editorWide: true };
	return [
		answer(id('relief'), `${item} Tax relief under a special law or international tax treaty?`),
		freeText
			? textField(id('reliefDetails'), `${item}A Specify the law or treaty`, props)
			: choice(id('reliefDetails'), `${item} Specify tax relief`,
					[option('1', 'International tax treaty'), option('2', 'Special law')], props)
	];
}

export function previousTax(id: FieldId, item: string) {
	return amount(id('previousTax'), `${item} Tax paid in return previously filed`, { visible: (v) => v[id('amended')] === 'Y' });
}

export function penaltyFields(id: FieldId, item: number) {
	return [
		amount(id('surcharge'), `${item}A Surcharge`),
		amount(id('interest'), `${item}B Interest`),
		amount(id('compromise'), `${item}C Compromise`),
		total(id('totalPenalties'), `${item}D Total penalties`)
	];
}

export function finishTax(id: FieldId, v: Values, tax: number, credits = 0, isolatePenalties = false) {
	const previous = v[id('amended')] === 'Y' ? moneyValue(v[id('previousTax')]) : 0;
	const net = tax - credits - previous;
	const penalties = ['surcharge', 'interest', 'compromise'].reduce((n, key) => n + moneyValue(v[id(key)]), 0);
	v[id('balance')] = moneyString(net);
	v[id('totalPenalties')] = moneyString(penalties);
	v[id('payable')] = moneyString(isolatePenalties && net < 0 && penalties > 0 ? penalties : net + penalties);
	return { net, credits: credits + previous };
}

export function overpaymentField(id: FieldId, basis = 'payable') {
	return disposition(id('overpayment'), id(basis), ['R', 'T']);
}

export function refundApplication(id: FieldId) {
	return textField(id('refundApplication'), 'Refund application', {
		computed: true,
		defaultValue: 'BIR Form 1914',
		visible: (values) => moneyValue(values[id('balance')]) < 0
	});
}

export function paymentDetails(id: FieldId, item: number, page: string, tdmBank = true, taxDebitLabel = 'Tax debit memo'): Section {
	const labels = ['Cash or bank debit memo', 'Check', taxDebitLabel, 'Other payment'];
	const details = grid('Part III · Details of payment', ['Particulars', 'Bank or agency', 'Number', 'Payment date', 'Amount'],
		labels.map((label, index) => [
			index === 3
				? textField(id('paymentOtherType'), `${item + index} Other payment, specify`)
				: textField(id(`paymentType${index}`), `${item + index} Particulars`, { computed: true, defaultValue: label }),
			textField(id(`paymentBank${index}`), 'Bank or agency', { visible: () => tdmBank || index !== 2 }),
			textField(id(`paymentNumber${index}`), 'Number'),
			dateField(id(`paymentDate${index}`), 'Payment date'),
			amount(id(`paymentAmount${index}`), 'Amount')
		]), page);
	return { ...details, editorHidden: true };
}

export function signatorySections(id: FieldId, page: string, legacyItems?: [number, number]): Section[] {
	if (legacyItems) return [section('Declaration and representative', [
		textField(id('signatory'), `${legacyItems[0]} Taxpayer or authorized representative`, { editorWide: true }),
		textField(id('designation'), `${legacyItems[1]} Signatory title or position`)
	], page)];

	return [
		section('Declaration and representative', [
			textField(id('signatory'), 'Taxpayer or authorized representative', { editorWide: true }),
			textField(id('designation'), 'Title or designation')
		], page),
		section('Tax agent, if applicable', [
			textField(id('accreditation'), 'Tax agent accreditation or attorney’s roll number', { editorWide: true }),
			dateField(id('accreditationIssued'), 'Date of issue'),
			dateField(id('accreditationExpires'), 'Date of expiry')
		], page)
	];
}

export function addDateError(errors: Values, values: Values, id: string) {
	const value = values[id]?.trim();
	if (value && !validIsoDate(value)) errors[id] = 'Enter a valid date.';
}

export function addPastDateError(errors: Values, values: Values, id: string, firstDate?: string) {
	addDateError(errors, values, id);
	const date = values[id]?.trim();
	if (!date || errors[id]) return;
	if (date > todayInManila()) errors[id] = 'Enter a date on or before today.';
	else if (firstDate && date < firstDate) errors[id] = `Enter a date on or after ${firstDate}.`;
}

export function validIsoDate(value: string) {
	const [year, month, day, ...extra] = value.split('-');
	return !extra.length && !!month && !!day && calendarDate(year, month, day) === value;
}

export function endOfMonth(year: string, month: string) {
	const firstDay = calendarDate(year, month, '01');
	return firstDay ? new Date(Date.UTC(Number(year), Number(month), 0)).toISOString().slice(0, 10) : '';
}

export function graduatedShareTax(gain: number) {
	return Math.min(Math.max(0, gain), 100000) * 0.05 + Math.max(0, gain - 100000) * 0.10;
}

export function schedule(
	title: string, columns: string[], id: FieldId, rowKey: string, row: (index: number) => Field[],
	page: string, drawer: NonNullable<BusinessTaxSection['editorDrawer']>, totals: Field[] = [], baseRows?: number
): Section {
	return {
		...repeating(title, columns, {
			countKey: id(rowKey), initial: 0, printRows: baseRows ?? maxBusinessTaxRows, editorContinuation: true, row
		}, page),
		editorDrawer: drawer,
		fields: totals
	};
}

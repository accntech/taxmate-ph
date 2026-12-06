import type { BusinessTaxDefinition, BusinessTaxField, BusinessTaxSection, Values } from '../types';
import { moneyString, moneyValue } from '../types';
import { amount, calendarDate, choice, count, months, profile, section, textField, tinFields, total, when, yesNo } from '../percentage/percentage-fields';

export const amendment = (id: string) => choice(id, '2 Amended return?', yesNo, { required: true, defaultValue: 'N' });
export const dateField = (id: string, label: string, props: Partial<BusinessTaxField> = {}): BusinessTaxField =>
	textField(id, label, { ...props, type: 'date' });

export function transactionDate(ids: { month: string; day: string; year: string }, label: string): BusinessTaxField[] {
	return [
		choice(ids.month, '1 ' + label, months, { required: true, editorDateSegments: ids, editorDateLabel: label }),
		count(ids.day, '1 Day', { required: true, maxLength: 2 }),
		count(ids.year, '1 Year', { required: true, maxLength: 4 })
	];
}

export function datePeriod(id: { month: string; day: string; year: string }, values: Values) {
	return calendarDate(values[id.year] ?? '', values[id.month] ?? '', values[id.day] ?? '');
}

export function documentaryIdentity(prefix: string, number: { tin: string; rdo: string; name: string; address: string; tel: string; zip: string; email?: string; line?: string },
	revised: boolean, locationRdo = false): BusinessTaxSection {
	return section('Taxpayer information', [
		...tinFields(prefix, number.tin),
		locationRdo ? textField(prefix + 'txtRDOCode', number.rdo + ' RDO of property location', { required: true, maxLength: 3 })
			: profile(prefix + 'txtRDOCode', number.rdo + ' RDO code', 'rdoCode'),
		...(number.line ? [profile(prefix + 'txtLineBus', number.line + ' Line of business or occupation', 'lineOfBusiness')] : []),
		profile(prefix + 'txtTaxpayerName', number.name + ' Registered name', 'taxpayerName'),
		profile(prefix + 'txtAddress', number.address + ' Registered address', 'address'),
		...(revised ? [profile(prefix + 'txtAddress2', number.address + ' Registered address line 2', 'address2')] : []),
		profile(prefix + 'txtZipCode', number.zip + ' ZIP code', 'zipCode'),
		profile(prefix + 'txtTelNum', number.tel + ' Contact number', 'contactNumber'),
		...(number.email ? [profile('txtEmail', number.email + ' Email address', 'email')] : [])
	]);
}

export function penalties(prefix: string, item: string) {
	return [
		amount(prefix + 'A', item + 'A Surcharge'),
		amount(prefix + 'B', item + 'B Interest'),
		amount(prefix + 'C', item + 'C Compromise'),
		total(prefix + 'D', item + 'D Total penalties')
	];
}

export function sumPenalties(values: Values, prefix: string) {
	const total = ['A', 'B', 'C'].reduce((sum, letter) => sum + moneyValue(values[prefix + letter]), 0);
	values[prefix + 'D'] = moneyString(total);
	return total;
}

export function paymentDetails(prefix: string, items: number[], page: string, revised: boolean) {
	const names = ['Cash or bank debit memo', 'Check', revised ? 'Tax debit memo or PERA credit certificate' : 'Tax debit memo', 'Other payment'];
	return {
		title: 'Details of payment', page, editorHidden: true,
		columns: ['Mode', 'Bank or agency', 'Number', 'Date', 'Amount'],
		rows: items.map((item, index) => [
			textField(prefix + 'paymentMode' + item, names[index], { computed: true, defaultValue: names[index] }),
			textField(prefix + 'txtAgency' + item, item + ' Bank or agency'),
			textField(prefix + 'txtNumber' + item, item + ' Number'),
			dateField(prefix + 'txtDate' + item, item + ' Date'),
			amount(prefix + 'txtAmount' + item, item + ' Amount')
		]),
		fields: []
	} satisfies BusinessTaxSection;
}

export function previousPayment(id: string, item: string, amendmentId: string) {
	return amount(id, item + ' Tax paid in the previously filed return', { visible: when(amendmentId, 'Y') });
}

export const documentaryCategory = 'Documentary Stamp Tax' satisfies BusinessTaxDefinition['category'];

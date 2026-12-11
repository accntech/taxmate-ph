import {
	amount, choice, count, option, profile, section, textField, tinFields, total, when, yesNo
} from '../percentage/percentage-fields';
import { exciseLocationFields } from './excise-locations';
import { makeExciseSchedules, type ExciseScheduleKind } from './excise-schedules';
import { moneyValue, type BusinessTaxDefinition, type BusinessTaxField, type Values } from '../types';
import { calculation, todayInManila, validDate, vatPaymentDetails } from '../vat/vat-fields';

type ExciseRevision = {
	code: string;
	formNumber: string;
	revision: string;
	product: string;
	schedule: ExciseScheduleKind;
	firstTaxItem: 16 | 17 | 18;
	identity: 'legacy' | 'legacy-business' | 'revised' | 'cosmetic';
	quarterly?: boolean;
	payPenaltiesChoice?: boolean;
	paymentDetails?: boolean;
};

const revisions: ExciseRevision[] = [
	{ code: '2200A', formNumber: '2200-A', revision: 'April 2014 (ENCS)', product: 'Alcohol Products', schedule: 'alcohol', firstTaxItem: 18, identity: 'legacy-business', payPenaltiesChoice: true },
	{ code: '2200Av2020', formNumber: '2200-A', revision: 'January 2020 (ENCS)', product: 'Alcohol Products', schedule: 'alcohol', firstTaxItem: 16, identity: 'revised', paymentDetails: true },
	{ code: '2200AN', formNumber: '2200-AN', revision: 'October 2002 (ENCS)', product: 'Automobiles and Non-Essential Goods', schedule: 'automobiles-legacy', firstTaxItem: 16, identity: 'legacy', payPenaltiesChoice: true },
	{ code: '2200ANv2018', formNumber: '2200-AN', revision: 'January 2018 (ENCS)', product: 'Automobiles and Non-Essential Goods', schedule: 'automobiles-revised', firstTaxItem: 16, identity: 'revised', paymentDetails: true },
	{ code: '2200Cv2018', formNumber: '2200-C', revision: 'January 2018', product: 'Cosmetic Procedures', schedule: 'cosmetic', firstTaxItem: 16, identity: 'cosmetic', paymentDetails: true },
	{ code: '2200M', formNumber: '2200-M', revision: 'October 2002 (ENCS)', product: 'Mineral Products', schedule: 'minerals-legacy', firstTaxItem: 17, identity: 'legacy', quarterly: true, payPenaltiesChoice: true },
	{ code: '2200Mv2018', formNumber: '2200-M', revision: 'January 2018 (ENCS)', product: 'Mineral Products', schedule: 'minerals-revised', firstTaxItem: 16, identity: 'revised', paymentDetails: true },
	{ code: '2200P', formNumber: '2200-P', revision: 'September 2005 (ENCS)', product: 'Petroleum Products', schedule: 'petroleum', firstTaxItem: 16, identity: 'legacy', payPenaltiesChoice: true },
	{ code: '2200Pv2020', formNumber: '2200-P', revision: 'January 2020 (ENCS)', product: 'Petroleum Products', schedule: 'petroleum', firstTaxItem: 16, identity: 'revised', paymentDetails: true },
	{ code: '2200S', formNumber: '2200-S', revision: 'January 2018', product: 'Sweetened Beverages', schedule: 'beverages', firstTaxItem: 18, identity: 'legacy-business', payPenaltiesChoice: true, paymentDetails: true },
	{ code: '2200T', formNumber: '2200-T', revision: 'April 2014 (ENCS)', product: 'Tobacco Products', schedule: 'tobacco', firstTaxItem: 18, identity: 'legacy-business', payPenaltiesChoice: true },
	{ code: '2200Tv2020', formNumber: '2200-T', revision: 'January 2020 (ENCS)', product: 'Tobacco, Heated Tobacco and Vapor Products', schedule: 'tobacco', firstTaxItem: 16, identity: 'revised', paymentDetails: true },
];

const earliestReturnDates: Record<string, string> = {
	'2200Av2020': '2020-01-01',
	'2200ANv2018': '2018-01-01',
	'2200Cv2018': '2018-01-01',
	'2200Mv2018': '2018-01-01',
	'2200Pv2020': '2020-01-01',
	'2200Tv2020': '1904-01-01'
};

type FieldId = (name: string) => string;

function background(id: FieldId, revision: ExciseRevision): BusinessTaxField[] {
	const { identity, quarterly } = revision;
	const legacy = identity === 'legacy' || identity === 'legacy-business';
	const oldBusiness = identity === 'legacy-business';
	const cosmetic = identity === 'cosmetic';
	const tinItem = quarterly || cosmetic ? 5 : 4;
	const branchItem = quarterly || cosmetic ? 6 : 5;
	const nameItem = quarterly ? 8 : cosmetic || identity === 'legacy' ? 7 : 6;
	const addressItem = oldBusiness || !legacy ? nameItem + 1 : nameItem + 2;
	const zipItem = oldBusiness || !legacy ? `${addressItem}A` : String(addressItem + 1);
	const contactItem = identity === 'legacy' ? nameItem + 1 : addressItem + 1;
	const businessItem = oldBusiness ? 9 : nameItem - 1;
	const placeItem = identity === 'legacy' ? (quarterly ? 12 : 11) : oldBusiness ? 12 : cosmetic ? 11 : 10;
	const reliefItem = legacy ? placeItem + 2 : 12;
	const separatePlaceAddresses = ['2200AN', '2200M', '2200P'].includes(revision.code);
	return [
		...tinFields(id(''), String(tinItem)),
		profile(id('rdoCode'), `${branchItem} RDO code`, 'rdoCode'),
		...(legacy && !oldBusiness ? [profile(id('lineOfBusiness'), `${businessItem} Line of business or occupation`, 'lineOfBusiness')] : []),
		profile(id('registeredName'), `${nameItem} Registered name`, 'taxpayerName'),
		profile(id('registeredAddress'), `${addressItem} Registered address`, 'address'),
		profile(id('zipCode'), `${zipItem} ZIP code`, 'zipCode'),
		profile(id('contact'), `${contactItem} Contact number`, 'contactNumber'),
		...(oldBusiness ? [
			profile(id('lineOfBusiness'), `${businessItem} Line of business`, 'lineOfBusiness'),
			profile(id('psic'), '10 PSIC code', 'psicCode'),
		] : []),
		...(identity !== 'legacy' ? [
			{ ...profile(id('email'), `${oldBusiness ? 11 : contactItem + 1} Email address`, 'email'), required: false },
		] : []),
		...exciseLocationFields(id, 'production', placeItem, cosmetic ? 'Place of business' : 'Place of production'),
		...(separatePlaceAddresses ? [textField(id('productionAddress'), `${placeItem} Production address`, {
			editorGroup: 'Place of production', editorWide: true, maxLength: 60
		})] : []),
		...(cosmetic ? [] : exciseLocationFields(id, 'removal', placeItem + 1, 'Place of removal for this return')),
		...(separatePlaceAddresses ? [textField(id('removalAddress'), `${placeItem + 1} Removal address`, {
			editorGroup: 'Place of removal for this return', editorWide: true, maxLength: 60
		})] : []),
		choice(id('relief'), `${reliefItem} Claiming relief under a special law or treaty?`, yesNo, { required: true, defaultValue: 'N' }),
		legacy
			? choice(id('reliefBasis'), `${identity === 'legacy' ? reliefItem + 1 : `${reliefItem}A`} Basis for relief`, [option('law', 'Special law'), option('treaty', 'International tax treaty')], {
				required: true, visible: when(id('relief'), 'Y'),
			})
			: textField(id('reliefBasis'), `${reliefItem}A Specify the special law or treaty`, {
				required: true, visible: when(id('relief'), 'Y'), editorWide: true,
			}),
	];
}

function exciseForm(revision: ExciseRevision): BusinessTaxDefinition {
	const { code, formNumber, product, firstTaxItem, identity } = revision;
	const id = (field: string) => `frm${code}:${field}`;
	const filingDate = id('returnDate');
	const amended = id('amended');
	const manner = id('paymentManner');
	const summary = {
		due: id('exciseTaxDue'), broughtForward: id('broughtForward'), credit: id('creditableExcise'),
		credits: id('totalCredits'), net: id('netTaxDue'), previous: id('previousPayment'), balance: id('taxStillDue'),
		surcharge: id('surcharge'), interest: id('interest'), compromise: id('compromise'),
		penalties: id('totalPenalties'), payable: id('amountPayable'), deposit: id('taxPayment'),
		penaltyPayment: id('penaltyPayment'), payment: id('paymentMadeToday'), carry: id('balanceToCarry'),
	};
	const amountField = (key: string, offset: number, label: string, suffix = '', computed = false, options: Partial<BusinessTaxField> = {}) => {
		const numberedLabel = `${firstTaxItem + offset}${suffix} ${label}`;
		return computed ? total(key, numberedLabel) : amount(key, numberedLabel, options);
	};
	const schedules = makeExciseSchedules({ code, product, kind: revision.schedule, id, filingDate, paymentManner: manner });
	const currentPayment = (values: Values) => values[manner] === 'actual';
	const singlePaymentItem = identity === 'legacy';
	const paymentItem = singlePaymentItem ? String(firstTaxItem - 1) : `${firstTaxItem - 3}–${firstTaxItem - 1}`;
	const paymentOptionLabel = (item: number, label: string) => singlePaymentItem ? label : `${item} ${label}`;
	const scheduleReferences = schedules.sections.flatMap(schedule => {
		if (!schedule.repeat || !schedule.editorDrawer?.itemLabel) return [];
		const label = revision.schedule === 'beverages' ? 'Enter beverage removals' : schedule.title;
		return [{ sectionTitle: schedule.title, label }];
	});
	const scheduleSource = schedules.sections.find(section => !section.repeat);
	const sheetItem = identity === 'cosmetic' || revision.quarterly ? 4 : 3;
	const mainSections = [
		section('Filing details', [
			textField(filingDate, '1 Return date', { type: 'date', required: true }),
			choice(amended, '2 Amended return?', yesNo, { defaultValue: 'N', required: true }),
			count(id('sheets'), `${sheetItem} Number of sheets attached`),
			...(revision.quarterly ? [choice(id('quarterly'), '3 Quarterly return?', yesNo, { defaultValue: 'N', required: true })] : []),
			...(identity === 'cosmetic' ? [textField(id('atc'), '3 Alphanumeric tax code', { computed: true, defaultValue: 'XC010' })] : []),
		]),
		section('Part I — Background information', background(id, revision)),
		section('Part II — Manner of payment', [
			choice(manner, `${paymentItem} Manner of payment`, [
				option('actual', paymentOptionLabel(firstTaxItem - 3, identity === 'cosmetic' ? 'Payment on actual performance of services' : 'Payment on actual removal')),
				option('deposit', paymentOptionLabel(firstTaxItem - 2, 'Prepayment or advance deposit')),
				option('other', paymentOptionLabel(firstTaxItem - 1, 'Other scheme')),
			], { required: true, editorHelp: 'For a prepayment or advance deposit, enter the payment amount below. Schedule entries are only needed when applicable.' }),
			textField(id('otherPaymentManner'), `${firstTaxItem - 1} Specify the other scheme`, { required: true, visible: when(manner, 'other') }),
		]),
		{ ...section('Part III — Payments and application', [
			{
				...amountField(summary.due, 0, 'Excise tax due', '', true),
				editorPending: (values: Values) => values[manner] !== 'deposit' && (!values[manner] || (currentPayment(values) && !schedules.hasEntries(values))),
			},
			amountField(summary.broughtForward, 1, 'Balance carried over from previous return', 'A'),
			amountField(summary.credit, 1, 'Creditable excise tax', 'B'),
			amountField(summary.credits, 1, 'Total credits', 'C', true),
			amountField(summary.net, 2, 'Net tax due or overpayment', '', true),
			amountField(summary.previous, 3, 'Payment on a previously filed return', '', false, { visible: when(amended, 'Y') }),
			amountField(summary.balance, 4, 'Tax still due or overpayment', '', true),
			amountField(summary.surcharge, 5, 'Surcharge', 'A'),
			amountField(summary.interest, 5, 'Interest', 'B'),
			amountField(summary.compromise, 5, 'Compromise', 'C'),
			amountField(summary.penalties, 5, 'Total penalties', 'D', true),
			amountField(summary.payable, 6, 'Amount payable or overpayment', '', true),
			amountField(summary.deposit, 7, 'Tax payment or deposit', 'A'),
			...(revision.payPenaltiesChoice ? [
				choice(id('payPenalties'), `${firstTaxItem + 7}B Pay penalties today?`, yesNo,
					{ defaultValue: 'N', visible: values => moneyValue(values[summary.penalties]) > 0 }),
			] : []),
			amountField(summary.penaltyPayment, 7, 'Penalty payment', 'B', true),
			amountField(summary.payment, 7, 'Total payment made today', 'C', true),
			amountField(summary.carry, 8, 'Balance to be carried over to the next return', '', true),
		]), printKeepTogetherFrom: summary.deposit },
		...(revision.paymentDetails ? [{
			...vatPaymentDetails(firstTaxItem + 9),
			title: 'Part IV — Details of payment',
		}] : []),
	];
	const sections = [...mainSections, ...schedules.sections];

	function calculate(input: Values) {
		const { result, read, write, sum } = calculation(input);
		if (identity === 'cosmetic') result[id('atc')] = 'XC010';
		const excise = schedules.calculate(result);
		write(summary.due, excise);
		write(summary.credits, sum([summary.broughtForward, summary.credit]));
		write(summary.net, read(summary.due) - read(summary.credits));
		const previous = result[amended] === 'Y' ? read(summary.previous) : 0;
		write(summary.balance, read(summary.net) - previous);
		write(summary.penalties, sum([summary.surcharge, summary.interest, summary.compromise]));
		write(summary.payable, sum([summary.balance, summary.penalties]));
		const payingPenalties = !revision.payPenaltiesChoice || result[id('payPenalties')] === 'Y';
		write(summary.penaltyPayment, payingPenalties ? read(summary.penalties) : 0);
		write(summary.payment, sum([summary.deposit, summary.penaltyPayment]));
		write(summary.carry, read(summary.payable) - read(summary.payment));
		return result;
	}

	function validate(values: Values): Values {
		const errors = schedules.validate(values);
		const date = values[filingDate] ?? '';
		const firstDate = earliestReturnDates[code] ?? '1900-01-01';
		if (!validDate(date)) errors[filingDate] = 'Enter a valid return date.';
		else if (date < firstDate) errors[filingDate] = `Enter a return date on or after ${firstDate}.`;
		else if (date > todayInManila()) errors[filingDate] = 'Enter a return date on or before today.';
		if (currentPayment(values) && !schedules.hasEntries(values)) {
			errors[manner] = 'Add the applicable entries in Schedule 1 for payment on actual removal or service.';
		}
		if (values[manner] === 'deposit' && moneyValue(values[summary.deposit]) <= 0) {
			errors[summary.deposit] = 'Enter a positive advance deposit.';
		} else if (code === '2200Av2020' && values[manner] && moneyValue(values[summary.carry]) > 0) {
			errors[summary.deposit] = 'Enter a payment or deposit that covers the amount still payable.';
		}
		return errors;
	}

	return {
		code,
		formNumber,
		title: `Excise Tax Return for ${product}`,
		category: 'Excise Tax',
		revision: revision.revision,
		...(['2200Av2020', '2200ANv2018', '2200Mv2018', '2200Pv2020'].includes(code) && { submission: 'local-only' as const }),
		printLayout: 'workpaper',
		sections,
		editorHeader: { title: 'Excise Tax Return', subtitle: `for ${product}` },
		editorPageTitles: {
			1: 'Excise tax return',
			2: code === '2200Av2020' ? 'Alcohol product removals' : code === '2200Tv2020' ? 'Tobacco and heated products' : 'Supporting schedules',
			3: code === '2200Av2020' ? 'Additional fermented liquor categories' : 'Vapor products and inspection fees',
		},
		editorReferences: {
			[manner]: [
				...scheduleReferences,
				{ fieldId: summary.deposit, label: 'Enter tax payment or deposit', visible: when(manner, 'deposit') },
			],
			[summary.due]: scheduleSource
				? [...scheduleReferences, { sectionTitle: scheduleSource.title, label: 'View consolidated result (Schedule 1C)' }]
				: scheduleReferences,
		},
		editorBackReferences: Object.fromEntries((scheduleSource ? [scheduleSource] : schedules.sections).map(schedule => [
			schedule.title, [
				...((code === '2200Av2020' || code === '2200Tv2020')
					? scheduleReferences.filter(reference => reference.sectionTitle !== schedule.title)
					: []),
				{ label: `Item ${firstTaxItem} Excise tax due`, fieldId: summary.due },
			],
		])),
		amount: summary.payable,
		period: values => validDate(values[filingDate]) ? values[filingDate] : '',
		amended: values => values[amended] === 'Y',
		calculate,
		validate,
		output: values => ({
			...values,
			[summary.previous]: values[amended] === 'Y' ? values[summary.previous] : '',
			[id('reliefBasis')]: values[id('relief')] === 'Y' ? values[id('reliefBasis')] : '',
			[id('otherPaymentManner')]: values[manner] === 'other' ? values[id('otherPaymentManner')] : '',
		}),
	};
}

export const exciseTaxForms = revisions.map(exciseForm);

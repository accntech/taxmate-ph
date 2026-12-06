import { amount, choice, disposition, grid, option, profile, range, reliefFields, section, sum, textField, tinFields, total, when, type Section, type Values } from '../percentage/percentage-fields';
import {
	amountWriter, conditionalCredit, eventDate, graduatedTax, groupedEditorTin, scheduleAmounts, scheduleCount,
	scheduleField, transferAmendmentOutput, transferPeriod, transferSchedule, transferSlots, validateTransferDate, validateTransferRows, yesNoField,
	type FieldId
} from './transfer-fields';
import { businessTaxRowCount, counterpartyTinDigits, moneyValue, type BusinessTaxDefinition } from '../types';

// RA 8424, Section 99 rates for pre-TRAIN donations.
const deedBands = [
	[10_000_000, 1_004_000, .15], [5_000_000, 404_000, .12], [3_000_000, 204_000, .10],
	[1_000_000, 44_000, .08], [500_000, 14_000, .06], [200_000, 2_000, .04], [100_000, 0, .02]
] as const;
const id = (suffix: string) => 'frm1800:' + suffix;
const revisedId = (suffix: string) => 'frm1800v2018:' + suffix;
const revisedRate = .06;
// RR 12-2018, Section 11.1. Apply this once to net gifts in the same calendar year.
const annualExemption = 250_000;

function donorIdentity(revised: boolean) {
	const key = revised ? revisedId : id;
	const contact = revised ? 'txtContact' : 'txtTelNum';
	return section('Part I – Donor information', [
		...tinFields(key(''), '5', revised ? undefined : ['txtDonorTIN1', 'txtDonorTIN2', 'txtDonorTIN3', 'txtDonorBranchCode']),
		profile(key('txtRDOCode'), '6 RDO code', 'rdoCode'),
		profile(key('txtDonorName'), revised ? '7 Donor name' : '8 Donor name', 'taxpayerName'),
		profile(key(revised ? 'txtRegAddress' : 'txtAddress1'), revised ? '8 Registered address' : '9 Registered address', 'address'),
		...(revised ? [profile(key('txtRegAddress2'), '8 Registered address, line 2', 'address2')] : []),
		profile(key(revised ? 'txtZipCode' : 'txtZipCode1'), revised ? '8A ZIP code' : '9 ZIP code', 'zipCode'),
		profile(key(contact), revised ? '10 Contact number' : '7 Telephone number', 'contactNumber'),
		...(revised ? [profile(key('txtEmail'), '11 Email address', 'email')] : [])
	]);
}

// One-time payment references accompany the workpaper. They do not reduce the amount payable.
function donorPaymentDetails(key: FieldId): Section {
	const methods = ['21 Cash or bank debit memo', '22 Check', '23 Tax debit memo or 5% PERA tax credit certificate', '24 Other payment'];
	return { ...grid('Part III – Details of payment', ['Payment method', 'Bank or agency', 'Reference number', 'Date', 'Amount'],
		methods.map((method, index) => {
			const line = 20 + index;
			return [
				index === 3
					? textField(key('txtParticular36'), '24 Specify other payment')
					: textField(key(`paymentMethod${line}`), method, { computed: true, defaultValue: method }),
				textField(key(`txtAgency${line}`), 'Bank or agency'),
				textField(key(`txtNumber${line}`), 'Reference number'),
				textField(key(`txtDate${line}`), 'Payment date', { type: 'date' }),
				amount(key(`txtAmount${line}`), 'Amount paid')
			];
		}), '4'), editorHidden: true };
}

const legacyTinParts = ['TIN1', 'TIN2', 'TIN3', 'BranchCode'];

function validateLegacyDonees(values: Values): Values {
	const errors: Values = {};
	const donorTin = legacyTinParts.slice(0, 3).map(part => values[id('txtDonor' + part)]?.trim() ?? '').join('');
	let hasDonee = false;
	for (const index of [1, 2]) {
		const name = id(`txtDonee${index}Name`);
		const relationship = id(`txtRelationshipDonee${index}`);
		const parts = legacyTinParts.map(part => id(`txtDonee${index}${part}`));
		if (![...parts, name, relationship].some(key => values[key]?.trim())) continue;
		hasDonee = true;
		for (const [i, part] of parts.entries()) {
			const pattern = i < 3 ? /^\d{3}$/ : /^\d{3,5}$/;
			if (!pattern.test(values[part]?.trim() ?? '')) errors[part] = 'Enter a valid donee TIN segment.';
		}
		const doneeTin = parts.slice(0, 3).map(part => values[part]?.trim() ?? '').join('');
		if (doneeTin.length === 9 && donorTin === doneeTin) errors[parts[0]] = 'The donee TIN must differ from the donor TIN.';
		if (!values[name]?.trim()) errors[name] = 'Enter the donee’s name.';
		if (!values[relationship]?.trim()) errors[relationship] = 'Enter the donee’s relationship to the donor.';
	}
	if (!hasDonee) errors[id('txtDonee1TIN1')] = 'Enter at least one donee.';
	return errors;
}

function legacyDonor(): BusinessTaxDefinition {
	const date = { month: id('txtDateMonth'), day: id('txtDateDay'), year: id('txtDateYear') };
	const amended = id('amendedRtn');
	const previous = id('txt26C');
	const final = id('txt29');
	const relief = id('rdTreaty');
	const reliefDetail = id('selTreaty');
	const overpayment = id('opt37');
	const schedules: Section[] = [
		transferSchedule(id, 'scheduleA', 'Schedule A – Personal properties', [
			['particulars', 'Particulars', 'text', true],
			['stranger', 'Stranger', 'money', false, { editorGroup: 'Gift value by relationship' }],
			['relative', 'Relative', 'money', false, { editorGroup: 'Gift value by relationship' }]
		], 'Particulars', 'relative', '3'),
		transferSchedule(id, 'scheduleB', 'Schedule B – Real properties', [
			['classification', 'Classification', 'text', true, { editorGroup: 'Property characteristics', editorPair: true }],
			['area', 'Area (sq. m.)', 'decimal', true, { editorGroup: 'Property characteristics' }],
			['location', 'Location', 'text', true], ['taxDeclaration', 'Tax declaration number', 'text', true],
			['stranger', 'Stranger', 'money', false, { editorGroup: 'Gift value by relationship' }],
			['relative', 'Relative', 'money', false, { editorGroup: 'Gift value by relationship' }]
		], 'Location', 'relative', '3')
	];
	const deductionItems = ['A', 'D', 'G'];
	schedules[0].editorDrawer = { title: 'Particulars', itemLabel: 'personal property', summaryFields: ['Stranger', 'Relative'],
		emptyMessage: 'Add personal gifts here or add real property in Schedule B.' };
	schedules[1].editorDrawer = { title: 'Location', itemLabel: 'real property', summaryFields: ['Stranger', 'Relative'],
		emptyMessage: 'Add gifts of real property here or add personal property in Schedule A.' };
	schedules[0].editorDescription = 'Enter the value under the donee’s applicable relationship.';
	schedules[0].fields = [total(id('totalStranger'), 'Stranger gifts'), total(id('totalRelative'), 'Relative gifts')];
	schedules[1].fields = [total(id('totalStrangerB'), 'Stranger gifts'), total(id('totalRelativeB'), 'Relative gifts')];
	const [grossGifts, netGifts] = [
		{
			title: 'Part II – Computation of tax',
			items: [
				['18 Personal properties', 'txt18A', 'txt18B'],
				['19 Real properties', 'txt19A', 'txt19B'],
				['20 Total gifts in this return', 'txt20A', 'txt20B']
			]
		},
		{
			title: 'Net gifts and tax due',
			items: [
				['21J Total deductions', 'txt21K', 'txt21L'],
				['22 Total net gifts in this return', 'txt22A', 'txt22B'],
				['23 Prior net gifts during the calendar year', 'txt23A', 'txt23B'],
				['24 Total net gifts subject to tax', 'txt24A', 'txt24B'],
				['25 Tax due', 'txt25A', 'txt25B']
			]
		}
	].map(({ title, items }) => {
		const rows = items.map(([label, ...keys]) => keys.map(key =>
			key.startsWith('txt23') ? amount(id(key), label) : total(id(key), label)));
		return {
			...section(title, rows.flat(), '2'),
			editorAmounts: { columns: ['Stranger', 'Relative'], rows: rows.map(row => row.map(field => field.id)) }
		};
	});
	const donees = transferSlots('Donees', '1', id('taxmateDoneeRows'), 2, index => {
		const tinItem = index === 1 ? '11' : '14';
		return [
			textField(id('txtDonee' + index + 'Name'), (index === 1 ? '13' : '16') + ' Donee name', { editorRequired: true }),
			textField(id('txtRelationshipDonee' + index), (index === 1 ? '12' : '15') + ' Relationship to donor', { editorRequired: true }),
			...groupedEditorTin(`${tinItem} Donee TIN and branch code`, legacyTinParts.map((suffix, i) => textField(id('txtDonee' + index + suffix),
				`${tinItem} ${['TIN first segment', 'TIN second segment', 'TIN third segment', 'Branch code'][i]}`,
				{ maxLength: i < 3 ? 3 : 5, editorRequired: true })))
		];
	}, { title: 'Donee name', itemLabel: 'donee', summaryFields: ['Relationship to donor'], emptyMessage: 'Add at least one donee.' });
	const deductions = transferSlots('21 Allowable deductions', '2', id('taxmateDeductionRows'), 3, row => [
		textField(id('txt21' + deductionItems[row - 1]), 'Deduction description', { editorRequired: true }),
		amount(id('txt21' + ['B', 'E', 'H'][row - 1]), 'Stranger deduction', { editorGroup: 'Amount by relationship' }),
		amount(id('txt21' + ['C', 'F', 'I'][row - 1]), 'Relative deduction', { editorGroup: 'Amount by relationship' })
	], { title: 'Deduction description', itemLabel: 'deduction', summaryFields: ['Stranger deduction', 'Relative deduction'],
		emptyMessage: 'Add an allowable deduction if applicable.' });
	return {
		code: '1800', title: 'Donor’s Tax Return', revision: 'July 1999 (ENCS)', category: 'Transfer Tax',
		submission: 'local-only', printLayout: 'workpaper', editorHeader: { subtitle: '' }, amount: final,
		editorPageTitles: { '1': 'Donor and donees', '2': 'Tax computation', '3': 'Property schedules' },
		editorReferences: {
			[id('txt18A')]: { label: 'Schedule A', sectionTitle: schedules[0].title },
			[id('txt19A')]: { label: 'Schedule B', sectionTitle: schedules[1].title }
		},
		editorBackReferences: {
			[schedules[0].title]: [{ label: 'Return to Item 18', fieldId: id('txt18A') }],
			[schedules[1].title]: [{ label: 'Return to Item 19', fieldId: id('txt19A') }]
		},
		sections: [
			transferPeriod(date, 'Date of donation', amended, id('txtSheets'), id('txt4'), 'DN010'),
			donorIdentity(false),
			section('Donor residence', [textField(id('txtAddress2'), '10 Residence address', { editorWide: true }),
				textField(id('txtZipCode2'), '10 Residence ZIP code', { maxLength: 4 })]),
			donees,
			section('Tax relief', [
				yesNoField(relief, '17 Are you claiming tax relief?'),
				choice(reliefDetail, '17A Basis for relief', [option('1', 'International tax treaty'), option('2', 'Special law')], { visible: when(relief, 'Y'), required: true })
			]),
			grossGifts,
			deductions,
			netGifts,
			section('Payments, credits and penalties', [
				total(id('txt25C'), '25C Aggregate tax due'),
				amount(id('txt26A'), '26A Tax paid for prior gifts in the calendar year'),
				amount(id('txt26B'), '26B Allowable foreign donor’s tax credit'),
				conditionalCredit(previous, '26C Tax paid in the previous return', amended),
				total(id('txt26D'), '26D Total credits and payments'),
				total(id('txt27'), '27 Tax payable or overpayment'),
				amount(id('txtSurcharge'), '28A Surcharge'), amount(id('txtInterest'), '28B Interest'),
				amount(id('txtCompromise'), '28C Compromise penalty'),
				total(id('txtTotalPenalties'), '28D Total penalties'), total(final, '29 Total amount payable or overpayment'),
				disposition(overpayment, final, ['R', 'I'])
			], '2'),
			...schedules
		],
		period: values => eventDate(values, date), amended: when(amended, 'Y'),
		calculate(values) {
			const result = { ...values };
			const write = amountWriter(result);
			for (const [column, key, deductions] of [
				['A', 'stranger', ['B', 'E', 'H']],
				['B', 'relative', ['C', 'F', 'I']]
			] as const) {
				const suffix = column === 'A' ? 'Stranger' : 'Relative';
				const personal = write(id('total' + suffix), scheduleAmounts(values, id, 'scheduleA', key));
				const real = write(id('total' + suffix + 'B'), scheduleAmounts(values, id, 'scheduleB', key));
				write(id('txt18' + column), personal);
				write(id('txt19' + column), real);
				const gifts = write(id('txt20' + column), personal + real);
				const deductionsTotal = write(id(column === 'A' ? 'txt21K' : 'txt21L'), sum(values, deductions.map(n => id('txt21' + n))));
				const net = write(id('txt22' + column), gifts - deductionsTotal);
				const taxable = write(id('txt24' + column), net + moneyValue(values[id('txt23' + column)]));
				write(id('txt25' + column), column === 'A' ? Math.max(0, taxable) * .30 : graduatedTax(taxable, deedBands));
			}
			const due = write(id('txt25C'), sum(result, [id('txt25A'), id('txt25B')]));
			const credits = write(id('txt26D'), sum(values, [id('txt26A'), id('txt26B'), ...(values[amended] === 'Y' ? [previous] : [])]));
			const balance = write(id('txt27'), due - credits);
			const penalties = write(id('txtTotalPenalties'), sum(values, ['txtSurcharge', 'txtInterest', 'txtCompromise'].map(id)));
			if (write(final, balance + penalties) >= 0) result[overpayment] = '';
			return result;
		},
		validate(values) {
			const errors = {
				...validateTransferDate(values, date, false, 'donation'),
				...validateLegacyDonees(values), ...validateTransferRows(values, ...schedules)
			};
			if (sum(values, [id('txt20A'), id('txt20B')]) <= 0) {
				errors[scheduleField(id, 'scheduleA', 1, 'particulars')] = 'Enter at least one donation in Schedule A or Schedule B.';
			}
			for (const [index, key] of deductionItems.entries()) {
				const description = id('txt21' + key);
				const amount = id('txt21' + ['B', 'E', 'H'][index]);
				const hasValue = sum(values, [amount, id('txt21' + ['C', 'F', 'I'][index])]) > 0;
				if (hasValue && !values[description]?.trim()) errors[description] = 'Enter the deduction description.';
				if (!hasValue && values[description]?.trim()) errors[amount] = 'Enter an amount under stranger or relative.';
			}
			return errors;
		},
		output(values) {
			const result = transferAmendmentOutput(values, amended, previous);
			if (values[relief] !== 'Y') result[reliefDetail] = '';
			return result;
		}
	};
}

// BIR Form 1800 (January 2018 ENCS), Items 14–38 and Schedules A and B.
function revisedDonor(): BusinessTaxDefinition {
	const key = revisedId;
	const date = { month: key('txtMonth'), day: key('txtDate'), year: key('txtYear') };
	const amended = key('AmendedRtn');
	const previous = key('TaxCredit17C');
	const final = key('TotalAmountPayable');
	const relief = key('TaxTreatyYN');
	const reliefDetail = key('TaxTreaty');
	const deductions = range(5).map(i => i + 27);
	const doneeRows = key('taxmateDoneeRows');
	const doneeIndex = (row: number) => row <= 5 ? String.fromCharCode(64 + row) : 'Continuation' + (row - 5);
	const donees = transferSlots('12 Donees', '1', doneeRows, 5, row => {
		const index = doneeIndex(row);
		return [
			textField(key('txtDoneeName' + index), 'Donee name', { editorRequired: true }),
			textField(key('txtDoneeTIN' + index), 'Donee TIN', { maxLength: 20, editorTin: true })
		];
	}, { title: 'Donee name', itemLabel: 'donee', emptyMessage: 'Add at least one donee.' }, true);
	donees.editorDescription = 'The main form has five donee positions. Additional donees continue in the workpaper.';
	const deductionSection = transferSlots('Allowable deductions', '2', key('taxmateDeductionRows'), deductions.length, row => {
		const item = deductions[row - 1];
		return [
			textField(key('txtDeductionTitle' + item), item + ' Deduction description', { editorRequired: true }),
			amount(key('txtDeductionAmount' + item), 'Deduction amount', { editorRequired: true })
		];
	}, { title: 'Deduction description', amount: 'Deduction amount', itemLabel: 'deduction', emptyMessage: 'Add an allowable deduction if applicable.' });
	const real = 'scheduleB';
	const personalSection = transferSchedule(key, 'scheduleA', 'Part V – Schedule A. Personal properties', [
		['particulars', 'Particulars', 'text', true], ['fmv', 'Fair market value', 'money', true]
	], 'Particulars', 'fmv', '3', 10);
	const realSection = transferSchedule(key, real, 'Part V – Schedule B. Real properties', [
		['title', 'OCT, TCT or CCT number'], ['taxDeclaration', 'Tax declaration number'], ['location', 'Location', 'text', true],
		['lot', 'Lot or improvement'], ['classification', 'Classification'], ['area', 'Area (sq. m.)', 'decimal'],
		['declaredValue', 'Value per tax declaration', 'money'], ['zonalValue', 'BIR zonal value', 'money'], ['fmv', 'Fair market value', 'money']
	], 'Location', 'fmv', '3', 10, ['fmv']);
	personalSection.fields = [total(key('schedA:txtTotalPayment1'), '25 Total personal properties')];
	realSection.fields = [total(key('schedB2:txtTotal'), '26 Total real properties')];
	personalSection.editorDrawer = { title: 'Particulars', amount: 'Fair market value', itemLabel: 'personal property', emptyMessage: 'Add a personal gift to Schedule A.' };
	realSection.editorDrawer = { title: 'Location', amount: 'Fair market value', itemLabel: 'real property', emptyMessage: 'Add a real property gift to Schedule B.' };
	for (const schedule of [personalSection, realSection]) {
		if (schedule.repeat) schedule.repeat.editorContinuation = true;
		schedule.editorDescription = 'Additional property records continue in the workpaper.';
	}
	return {
		code: '1800v2018', title: 'Donor’s Tax Return', revision: 'January 2018 (ENCS)', category: 'Transfer Tax',
		submission: 'local-only', printLayout: 'workpaper', editorHeader: { subtitle: '' }, amount: final,
		editorPageTitles: { '1': 'Donor, donees, and tax payable', '2': 'Computation of tax', '3': 'Property schedules' },
		editorReferences: {
			[key('TotalNetGifts')]: { label: 'Item 38', fieldId: key('TotalNetGiftsSubjectToTax') },
			[key('PersonalProperties')]: { label: 'Schedule A', sectionTitle: personalSection.title },
			[key('RealProperties')]: { label: 'Schedule B', sectionTitle: realSection.title }
		},
		editorBackReferences: {
			[personalSection.title]: [{ label: 'Return to Item 25', fieldId: key('PersonalProperties') }],
			[realSection.title]: [{ label: 'Return to Item 26', fieldId: key('RealProperties') }]
		},
		sections: [
			transferPeriod(date, 'Date of donation', amended, key('txtSheets'), key('txtATC'), 'DN010'),
			donorIdentity(true),
			section('Donor residence', [
				textField(key('txtResAddress'), '9 Residence address', { editorWide: true }),
				textField(key('txtResAddress2'), '9 Residence address, line 2', { editorWide: true }),
				textField(key('txtZipCode2'), '9A Residence ZIP code', { maxLength: 4 })
			]),
			donees,
			section('Tax relief', reliefFields(relief, reliefDetail, '13', true)),
			{
				...section('Part II – Total tax payable', [
					total(key('TotalNetGifts'), '14 Total net gifts subject to tax'),
					textField(key('DonorTaxRate'), '15 Donor’s tax rate', { computed: true, defaultValue: '6%' }),
					total(key('DonorTaxDue'), '16 Total donor’s tax due'),
					amount(key('TaxCredit17A'), '17A Tax paid for prior gifts in the calendar year'),
					amount(key('TaxCredit17B'), '17B Allowable foreign donor’s tax credit'),
					conditionalCredit(previous, '17C Tax paid in the previous return', amended),
					total(key('TaxCredit17D'), '17D Total credits and payments'),
					total(key('txtTaxPayable'), '18 Tax payable or overpayment'),
					amount(key('Surcharge'), '19A Surcharge'), amount(key('Interest'), '19B Interest'),
					amount(key('Compromise'), '19C Compromise penalty'),
					total(key('TotalPenalties'), '19D Total penalties'), total(final, '20 Total amount payable or overpayment')
				]), editorAmounts: { columns: ['Amount'] }
			},
			{ ...section('Tax agent details (optional)', [
				textField(key('taxAgentNumber'), 'Tax agent accreditation or attorney roll number'),
				textField(key('taxAgentIssue'), 'Date of issue', { type: 'date' }),
				textField(key('taxAgentExpiry'), 'Date of expiry', { type: 'date' })
			]), editorDisclosure: true },
			section('Part IV – Property totals', [
				total(key('PersonalProperties'), '25 Personal properties'), total(key('RealProperties'), '26 Real properties'),
				total(key('TotalGifts'), '27 Total gifts in this return')
			], '2'),
			deductionSection,
			section('Part IV – Computation of tax', [
				total(key('TotalDeductionsAllowed'), '33 Total deductions allowed'),
				total(key('TotalReturnNetGifts'), '34 Total net gifts in this return'),
				amount(key('TotalPriorNetGifts'), '35 Prior net gifts during the calendar year'),
				total(key('TotalNetGifts36'), '36 Total net gifts'),
				total(key('ExemptGift'), '37 Annual exempt gift'),
				total(key('TotalNetGiftsSubjectToTax'), '38 Total net gifts subject to tax')
			], '2'),
			personalSection, realSection, donorPaymentDetails(key)
		],
		period: values => eventDate(values, date), amended: when(amended, 'Y'),
		calculate(values) {
			const result = { ...values, [key('DonorTaxRate')]: '6%' };
			const write = amountWriter(result);
			for (const row of scheduleCount(values, key, real)) {
				const propertyValue = scheduleField(key, real, row, 'fmv');
				const candidates = ['declaredValue', 'zonalValue'].map(column => values[scheduleField(key, real, row, column)]);
				if (candidates.some(value => value?.trim())) write(propertyValue, Math.max(...candidates.map(moneyValue)));
				else result[propertyValue] = '';
			}
			const personal = write(key('schedA:txtTotalPayment1'), scheduleAmounts(values, key, 'scheduleA', 'fmv'));
			const properties = write(key('schedB2:txtTotal'), scheduleAmounts(result, key, real, 'fmv'));
			write(key('PersonalProperties'), personal);
			write(key('RealProperties'), properties);
			const gifts = write(key('TotalGifts'), personal + properties);
			const deducted = write(key('TotalDeductionsAllowed'), sum(values, deductions.map(n => key('txtDeductionAmount' + n))));
			const net = write(key('TotalReturnNetGifts'), gifts - deducted);
			const combined = write(key('TotalNetGifts36'), net + moneyValue(values[key('TotalPriorNetGifts')]));
			write(key('ExemptGift'), annualExemption);
			const taxable = write(key('TotalNetGiftsSubjectToTax'), Math.max(0, combined - annualExemption));
			write(key('TotalNetGifts'), taxable);
			const due = write(key('DonorTaxDue'), taxable * revisedRate);
			const credits = write(key('TaxCredit17D'), sum(values, [key('TaxCredit17A'), key('TaxCredit17B'), ...(values[amended] === 'Y' ? [previous] : [])]));
			const balance = write(key('txtTaxPayable'), due - credits);
			const penalties = write(key('TotalPenalties'), sum(values, ['Surcharge', 'Interest', 'Compromise'].map(key)));
			write(final, balance + penalties);
			return result;
		},
		validate(values) {
			const errors = {
				...validateTransferDate(values, date, true, 'donation'),
				...validateTransferRows(values, personalSection, realSection)
			};
			let namedDonee = false;
			const donorTin = ['txtTIN1', 'txtTIN2', 'txtTIN3'].map(part => values[key(part)]?.trim() ?? '').join('');
			for (const row of range(businessTaxRowCount(values, doneeRows, 5))) {
				const index = doneeIndex(row);
				const name = key('txtDoneeName' + index);
				const tinId = key('txtDoneeTIN' + index);
				namedDonee ||= Boolean(values[name]?.trim());
				if (!values[tinId]?.trim()) continue;
				if (!values[name]?.trim()) errors[name] = 'Enter the donee’s name.';
				const tin = counterpartyTinDigits(values[tinId]);
				if (!tin) errors[tinId] = 'Enter 9 TIN digits and the branch code if applicable.';
				else if (tin.slice(0, 9) === donorTin) errors[tinId] = 'The donee TIN must differ from the donor TIN.';
			}
			if (!namedDonee) errors[key('txtDoneeNameA')] ??= 'Enter at least one donee.';
			for (const item of deductions) {
				const description = key('txtDeductionTitle' + item);
				const amount = key('txtDeductionAmount' + item);
				if (moneyValue(values[amount]) && !values[description]?.trim()) errors[description] = 'Enter the deduction description.';
				if (values[description]?.trim() && !values[amount]?.trim()) errors[amount] = 'Enter the deduction amount.';
			}
			for (const row of scheduleCount(values, key, real)) {
				const field = (column: string) => scheduleField(key, real, row, column);
				if (!values[field('location')]?.trim() || ['declaredValue', 'zonalValue'].some(column => values[field(column)]?.trim())) continue;
				errors[field('declaredValue')] = 'Enter a property valuation.';
			}
			return errors;
		},
		output(values) {
			const result = transferAmendmentOutput(values, amended, previous);
			if (values[relief] !== 'Y') result[reliefDetail] = '';
			return result;
		}
	};
}

export const donorTaxForms = [legacyDonor(), revisedDonor()];

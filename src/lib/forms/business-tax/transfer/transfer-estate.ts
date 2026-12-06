import { packagedRdoCodes } from '$lib/profiles/rdo-codes';
import {
	amount, choice, grid, option, profile, range, reliefFields, section, sum, textField, tinFields, total,
	when, yesNo, type Section, type Values
} from '../percentage/percentage-fields';
import {
	amountWriter, conditionalCredit, eventDate, graduatedTax, groupedEditorTin, required, scheduleAmounts, scheduleCount, scheduleField,
	transferAmendmentOutput, transferOptions, transferPeriod, transferSchedule, validateTransferDate,
	validateTransferRows, yesNoField, type FieldId
} from './transfer-fields';
import { moneyValue, type BusinessTaxDefinition, type BusinessTaxField } from '../types';

const legacyId = (suffix: string) => 'frm1801:' + suffix;
const revisedId = (suffix: string) => 'frm1801v2018:' + suffix;
// RA 8424, Section 84 rates for pre-TRAIN dates of death.
const legacyBands = [
	[10_000_000, 1_215_000, .20], [5_000_000, 465_000, .15], [2_000_000, 135_000, .11],
	[500_000, 15_000, .08], [200_000, 0, .05]
] as const;
const revisedRate = .06;
const estateColumns = ['Exclusive', 'Conjugal or communal', 'Total'];
const legacyScheduleTotals = [
	['schedule1', 'totalSch1AmountExc', 'totalSch1AmountConj'],
	['familyHome', 'totalSch1XAmountExc', 'totalSch1XAmountConj'],
	['schedule2', 'totalSch2AmountExc', 'totalSch2AmountConj'],
	['otherPersonal', 'totalSch3AmountExc', 'totalSch3AmountConj'],
	['taxableTransfers', 'totalSch4AmountExc', 'totalSch4AmountConj']
];
const revisedScheduleTotals = [
	['schedule1', 'sched1Exc_Total', 'sched1Conj_Total'],
	['familyHome', 'sched1AExc_Total', 'sched1AConj_Total'],
	['schedule2', 'sched2Exc_Total', 'sched2Conj_Total'],
	['otherPersonal', 'sched2AExc_Total', 'sched2AConj_Total'],
	['taxableTransfers', 'sched3Exc_Total', 'sched3Conj_Total'],
	['businessInterest', 'sched4Exc_Total', 'sched4Conj_Total']
];
const allocations = [
	['exclusive', 'Exclusive', 'money', false, { editorGroup: 'Ownership allocation' }],
	['conjugal', 'Conjugal or communal', 'money', false, { editorGroup: 'Ownership allocation' }]
] as const;
const estateClassifications = [
	option('RR', 'Residential Regular'), option('CR', 'Commercial Regular'), option('CL', 'Cemetery Lot'),
	option('GL', 'Government Land'), option('A', 'Agricultural'), option('X', 'Institutional'),
	option('RC', 'Residential Condominium'), option('CC', 'Commercial Condominium'), option('PS', 'Parking Slot'),
	option('GP', 'General Purpose'), option('I', 'Industrial'), option('APD', 'Area for Priority Development')
];
const rdoOptions = packagedRdoCodes.map(code => option(code, code));

function preserveSavedOption(options: NonNullable<BusinessTaxField['options']>) {
	return (current: string) => current && !options.some(option => option.value === current)
		? [...options, option(current, current)] : options;
}

function estateIdentity(revised: boolean) {
	const id = revised ? revisedId : legacyId;
	return section('Part I – Estate information', [
		...tinFields(id(''), '5', revised ? ['tinA_1', 'tinB_1', 'tinC_1', 'branchCode_1'] : undefined),
		profile(id('txtRdoCode'), '6 RDO code', 'rdoCode'),
		profile(id(revised ? 'registeredName_1' : 'txtTaxpayer'), revised ? '7 Estate of' : '8 Estate of', 'taxpayerName'),
		...(revised ? [
			profile(id('telephoneNumber'), '12 Contact number', 'contactNumber'),
			profile(id('txtEmail'), '13 Email address', 'email')
		] : [])
	]);
}

function executorSection(revised: boolean) {
	const id = revised ? revisedId : legacyId;
	const tinItem = revised ? '11' : '7';
	const name = textField(id(revised ? 'adminName' : 'txtExecutor'), revised ? '10 Name of executor or administrator' : '9 Name of executor or administrator', { ...required, editorWide: true });
	const tin = groupedEditorTin('Executor TIN and branch code', ['txtTINE1', 'txtTINE2', 'txtTINE3', 'txtBranchCodeE'].map((key, i) =>
		textField(id(key), `${tinItem} ${['TIN first segment', 'TIN second segment', 'TIN third segment', 'Branch code'][i]}`,
			{ required: true, maxLength: i < 3 ? 3 : 5 })));
	return section('Executor or administrator', [
		...(revised ? [name, ...tin] : [...tin, name]),
		...(!revised ? [
			textField(id('txtAddress'), '11 Registered address of executor or administrator', { editorWide: true }),
			textField(id('txtZip'), '12 ZIP code'),
			textField(id('txtTelephone'), '13 Telephone number'),
			textField(id('txtRAddress'), '14 Residence address of executor or administrator', { ...required, editorWide: true })
		] : [])
	]);
}

function validateExecutor(values: Values, id: FieldId, revised: boolean): Values {
	const errors: Values = {};
	for (const field of ['txtTINE1', 'txtTINE2', 'txtTINE3', 'txtBranchCodeE']) {
		const pattern = field === 'txtBranchCodeE' ? /^\d{3,5}$/ : /^\d{3}$/;
		const value = values[id(field)];
		if (value && !pattern.test(value)) errors[id(field)] = 'Enter a valid TIN segment.';
	}
	if (!revised) {
		const firstNine = (parts: string[]) => parts.map(part => values[id(part)]?.trim() ?? '').join('');
		const estate = firstNine(['txtTIN1', 'txtTIN2', 'txtTIN3']);
		const executor = firstNine(['txtTINE1', 'txtTINE2', 'txtTINE3']);
		if (estate.length === 9 && estate === executor) errors[id('txtTINE1')] = 'The executor TIN must differ from the estate TIN.';
	}
	return errors;
}

function estateSchedules(revised: boolean) {
	const id = revised ? revisedId : legacyId;
	const realDetails = [
		['location', 'Location', 'text', true],
		['title', 'OCT, TCT or CCT number'], ['taxDeclaration', 'Tax declaration number']
	] as const;
	const realValues = [
		['area', 'Area (sq. m.)', 'decimal', false, { editorGroup: 'Property characteristics' }],
		['classification', 'Classification', 'text', false, { editorGroup: 'Property characteristics', editorPair: true,
			...(revised ? { editorOptions: preserveSavedOption(estateClassifications) } : {}) }],
		['assessor', revised ? 'Value per tax declaration' : 'Fair market value', 'money', false, { editorGroup: 'Source values' }],
		['zonal', 'BIR zonal value', 'money', false, { editorGroup: 'Source values' }]
	] as const;
	const real = transferSchedule(id, 'schedule1', 'Schedule 1 – Real properties excluding the family home', [
		...realDetails, ...(revised ? [['lot', 'Lot or improvement']] as const : []), ...realValues, ...allocations
	], 'Location', 'exclusive', '3');
	const family = transferSchedule(id, 'familyHome', revised ? 'Schedule 1A – Family home' : 'Schedule 1 – Family home', [
		...realDetails, ...realValues, ...allocations
	], 'Location', 'exclusive', '3');
	const stocks = transferSchedule(id, 'schedule2', 'Schedule 2 – Shares of stock', [
		['corporation', 'Name of corporation', 'text', true], ['classification', 'Listed or unlisted'],
		['certificate', 'Stock certificate number'], ['shares', 'Number of shares', 'number'],
		['valuePerShare', 'Fair market or book value per share', 'money'], ...allocations
	], 'Name of corporation', 'exclusive', '4');
	const other = transferSchedule(id, 'otherPersonal', revised ? 'Schedule 2A – Other personal properties' : 'Schedule 3 – Other personal properties', [
		['particulars', 'Particulars', 'text', true], ...allocations
	], 'Particulars', 'exclusive', '4');
	const transfers = transferSchedule(id, 'taxableTransfers', revised ? 'Schedule 3 – Taxable transfers' : 'Schedule 4 – Taxable transfers', [
		['particulars', 'Particulars', 'text', true], ...allocations
	], 'Particulars', 'exclusive', '4');
	const business = revised ? [transferSchedule(id, 'businessInterest', 'Schedule 4 – Business interests', [
		['name', 'Trade or business name', 'text', true], ['address', 'Registered address'],
		['rdo', 'RDO code', 'text', false, { editorOptions: preserveSavedOption(rdoOptions) }], ...allocations
	], 'Trade or business name', 'exclusive', '4')] : [];
	const schedules = [real, family, stocks, other, transfers, ...business];
	const labels = ['real property', 'family-home entry', 'stock holding', 'personal property', 'taxable transfer', 'business interest'];
	for (const [index, schedule] of schedules.entries()) {
		const itemLabel = labels[index];
		const title = schedule.editorDrawer?.title;
		if (title) schedule.editorDrawer = {
			title, itemLabel, summaryFields: ['Exclusive', 'Conjugal or communal'],
			emptyMessage: 'Add a ' + itemLabel + ' if applicable.'
		};
		if (revised && schedule.repeat) {
			schedule.repeat.editorContinuation = true;
			schedule.editorDescription = 'Additional records continue in the workpaper.';
		}
	}
	for (const [idx, [, exclusive, conjugal]] of (revised ? revisedScheduleTotals : legacyScheduleTotals).entries()) {
		schedules[idx].fields = [total(id(exclusive), 'Exclusive total'), total(id(conjugal), 'Conjugal or communal total')];
	}
	return schedules;
}

function validateEstateAssets(values: Values, id: FieldId, revised: boolean) {
	const errors: Values = {};
	const schedules = ['schedule1', 'familyHome', 'schedule2', 'otherPersonal', 'taxableTransfers'];
	if (revised) schedules.push('businessInterest');
	for (const schedule of schedules) {
		for (const row of scheduleCount(values, id, schedule)) {
			const field = (key: string) => scheduleField(id, schedule, row, key);
			const value = (key: string) => moneyValue(values[field(key)]);
			const hasAsset = ['location', 'corporation', 'particulars', 'name'].some(key => values[field(key)]?.trim());
			const hasAllocation = allocations.some(([key]) => values[field(key)]?.trim());
			const realProperty = schedule === 'schedule1' || schedule === 'familyHome';
			const propertyValuation = realProperty && ['assessor', 'zonal'].some(key => values[field(key)]?.trim());
			const stockValuation = schedule === 'schedule2' && ['shares', 'valuePerShare'].every(key => values[field(key)]?.trim());
			const combined = value('exclusive') + value('conjugal');
			if ((hasAsset || propertyValuation || stockValuation) && !hasAllocation) {
				errors[field('exclusive')] = 'Enter the value under exclusive or conjugal and communal property.';
			} else if (propertyValuation && Math.abs(combined - Math.max(value('assessor'), value('zonal'))) >= .01) {
				errors[field('exclusive')] = 'The allocated amounts must add up to the higher property valuation.';
			} else if (stockValuation && Math.abs(combined - value('shares') * value('valuePerShare')) >= .01) {
				errors[field('exclusive')] = 'The allocated amounts must add up to the shares multiplied by their per-share value.';
			}
		}
	}
	return errors;
}

const ordinaryLegacy = [
	'Funeral expenses', 'Judicial and administration expenses', 'Claims against the estate',
	'Claims against insolvent persons', 'Unpaid mortgages', 'Property previously taxed',
	'Transfers for public use', 'Other allowable deductions'
];
const ordinaryRevised = [
	['Estate', 'Claims against the estate'], ['Insolvent', 'Claims against insolvent persons'],
	['Unpaid', 'Unpaid mortgages, taxes and casualty losses'], ['Losses', 'Losses during settlement of the estate'],
	['Vanishing', 'Property previously taxed'], ['Transfer', 'Transfers for public use'], ['Others', 'Other allowable deductions']
];
function deductionIds(revised: boolean) {
	// The July 2003 source’s field suffixes are reversed relative to the printed headers.
	return revised ? ordinaryRevised.map(([key, label]) => [label, revisedId('sched5' + key + 'Exc'), revisedId('sched5' + key + 'Conj')]) :
		ordinaryLegacy.map((label, index) => [label, legacyId(`txtSc5Conjugal${index + 1}`), legacyId(`txtSc5Exclusive${index + 1}`)]);
}
function ordinaryDeductions(revised: boolean): Section {
	const id = revised ? revisedId : legacyId;
	const entries = deductionIds(revised);
	const otherDescription = id(revised ? 'sched5Others_Specify' : 'txtSc5Desc8');
	const fields = entries.flatMap(([label, exclusive, conjugal]) => [amount(exclusive, label), amount(conjugal, label)]);
	const last = entries.at(-1)!;
	return {
		...section('Schedule 5 – Ordinary deductions', [...fields, textField(otherDescription, 'Specify other deductions')], '5'),
		editorAmounts: { columns: estateColumns.slice(0, 2), rows: entries.map(([, ...keys]) => keys),
			descriptionFields: { [last[1]]: otherDescription } }
	};
}

function taxComputation(id: FieldId, entries: string[][], title: string, page: string): Section {
	return {
		...section(title, entries.flatMap(([label, ...fields]) => fields.map(field => total(id(field), label))), page),
		editorAmounts: { columns: estateColumns, rows: entries.map(([, ...fields]) => fields.map(id)) }
	};
}

function estateComputation(values: Values, id: FieldId, entries: string[][], revised: boolean) {
	const result = { ...values };
	const set = amountWriter(result);
	for (const [schedule, exclusive, conjugal] of revised ? revisedScheduleTotals : legacyScheduleTotals) {
		set(id(exclusive), scheduleAmounts(values, id, schedule, 'exclusive'));
		set(id(conjugal), scheduleAmounts(values, id, schedule, 'conjugal'));
	}
	const assets = ['schedule1', 'familyHome', 'personal', 'taxableTransfers', ...(revised ? ['businessInterest'] : [])];
	for (const [index, key] of assets.entries()) {
		const amountFor = (type: string) => key === 'personal'
			? scheduleAmounts(values, id, 'schedule2', type) + scheduleAmounts(values, id, 'otherPersonal', type)
			: scheduleAmounts(values, id, key, type);
		const [, exclusive, conjugal, total] = entries[index];
		const exclusiveValue = set(id(exclusive), amountFor('exclusive'));
		const conjugalValue = set(id(conjugal), amountFor('conjugal'));
		set(id(total), exclusiveValue + conjugalValue);
	}
	const deductions = deductionIds(revised);
	const [, grossExclusive, grossConjugal, grossTotal] = entries[assets.length];
	const [, deductExclusive, deductConjugal, deductTotal] = entries[assets.length + 1];
	const [, netExclusive, netConjugal, netTotal] = entries[assets.length + 2];
	const exclusive = set(id(grossExclusive), sum(result, entries.slice(0, assets.length).map(row => id(row[1]))));
	const conjugal = set(id(grossConjugal), sum(result, entries.slice(0, assets.length).map(row => id(row[2]))));
	set(id(grossTotal), exclusive + conjugal);
	const deductE = set(id(deductExclusive), sum(values, deductions.map(row => row[1])));
	const deductC = set(id(deductConjugal), sum(values, deductions.map(row => row[2])));
	set(id(deductTotal), deductE + deductC);
	const netE = set(id(netExclusive), exclusive - deductE);
	const netC = set(id(netConjugal), conjugal - deductC);
	set(id(netTotal), netE + netC);
	return { result, set, netE, netC };
}

function legacyEstate(): BusinessTaxDefinition {
	const id = legacyId;
	const period = { month: id('txtDateMonth'), day: id('txtDateDay'), year: id('txtDateYear') };
	const amended = id('amendedRtn');
	const previous = id('txt32B');
	const final = id('txt35');
	const relief = id('optTreaty');
	const reliefDetail = id('lstTaxTreaty');
	const entries = [
		['17 Real properties excluding the family home', 'txt17A', 'txt17B', 'txt17C'],
		['19 Family home', 'txt19A', 'txt19B', 'txt19C'],
		['18 Personal properties', 'txt18A', 'txt18B', 'txt18C'],
		['20 Taxable transfers', 'txt20A', 'txt20B', 'txt20C'],
		['21 Gross estate', 'txt21A', 'txt21B', 'txt21C'],
		['22 Ordinary deductions', 'txt22A', 'txt22B', 'txt22C'],
		['23 Estate after ordinary deductions', 'txt23A', 'txt23B', 'txt23C']
	];
	const [real, family, stocks, other, transfers] = estateSchedules(false);
	const ordered = [entries[0], entries[2], entries[1], ...entries.slice(3)];
	return {
		code: '1801', title: 'Estate Tax Return', revision: 'July 2003 (ENCS)', category: 'Transfer Tax',
		submission: 'local-only', printLayout: 'workpaper', editorHeader: { subtitle: '' }, amount: final,
		editorPageTitles: { '1': 'Estate and executor', '2': 'Tax computation', '3': 'Real property', '4': 'Personal property and transfers', '5': 'Ordinary deductions' },
		editorReferences: {
			[id('txt17A')]: { label: 'Schedule 1', sectionTitle: real.title },
			[id('txt18A')]: [{ label: 'Schedule 2', sectionTitle: stocks.title }, { label: 'Schedule 3', sectionTitle: other.title }],
			[id('txt19A')]: { label: 'Family home', sectionTitle: family.title },
			[id('txt20A')]: { label: 'Schedule 4', sectionTitle: transfers.title },
			[id('txt22A')]: { label: 'Schedule 5', sectionTitle: 'Schedule 5 – Ordinary deductions' }
		},
		editorBackReferences: {
			[real.title]: [{ label: 'Return to Item 17', fieldId: id('txt17A') }],
			[family.title]: [{ label: 'Return to Item 19', fieldId: id('txt19A') }],
			[stocks.title]: [{ label: 'Return to Item 18', fieldId: id('txt18A') }],
			[other.title]: [{ label: 'Return to Item 18', fieldId: id('txt18A') }],
			[transfers.title]: [{ label: 'Return to Item 20', fieldId: id('txt20A') }],
			'Schedule 5 – Ordinary deductions': [{ label: 'Return to Item 22', fieldId: id('txt22A') }]
		},
		sections: [
			transferPeriod(period, 'Date of death', amended, id('txtSheets'), id('txt4'), 'ES010'),
			estateIdentity(false),
			section('Decedent residence', [textField(id('txtResidence'), '10 Residence at time of death', { editorWide: true })]),
			executorSection(false),
			section('Tax relief and estate settlement', [
				...reliefFields(relief, reliefDetail, '15'),
				{ ...yesNoField(id('Notice'), '16 Has a notice of death been filed?'), editorRowColumns: 2 },
				yesNoField(id('Judicially'), '16 Has the estate been settled judicially?'),
				yesNoField(id('Return'), '16 Has an extension to file been granted?'),
				yesNoField(id('PayTax'), '16 Has an extension to pay been granted?')
			]),
			taxComputation(id, ordered, 'Part II – Computation of tax', '2'),
			{
				...section('Special deductions and net taxable estate', [
					amount(id('txt24'), '24 Family home deduction'), amount(id('txt25'), '25 Standard deduction'),
					amount(id('txt26'), '26 Medical expenses'),
					textField(id('txtOthers27a'), '27A Description of other deduction'),
					amount(id('txt27A'), '27A Other deduction'),
					textField(id('txtOthers27b'), '27B Description of other deduction'),
					amount(id('txt27B'), '27B Other deduction'),
					total(id('txt28'), '28 Net estate'),
					total(id('txt29'), '29 Share of surviving spouse'),
					total(id('txt30'), '30 Net taxable estate'),
					total(id('txt31'), '31 Estate tax due')
				], '2'),
				editorAmounts: { columns: ['Amount'], descriptionFields: { [id('txt27A')]: id('txtOthers27a'), [id('txt27B')]: id('txtOthers27b') } }
			},
			section('Payments, credits and penalties', [
				amount(id('txt32A'), '32A Allowable foreign estate tax credit'),
				conditionalCredit(previous, '32B Tax paid in the previous return', amended),
				total(id('txt32C'), '32C Total credits and payments'), total(id('txt33'), '33 Tax payable or overpayment'),
				amount(id('txtSurcharge'), '34A Surcharge'), amount(id('txtInterest'), '34B Interest'),
				amount(id('txtCompromise'), '34C Compromise penalty'), total(id('txtTotalPenalties'), '34D Total penalties'),
				total(final, '35 Total amount payable')
			], '2'),
			real, family, stocks, other, transfers, ordinaryDeductions(false)
		],
		period: values => eventDate(values, period), amended: when(amended, 'Y'),
		calculate(values) {
			const { result, set, netE, netC } = estateComputation(values, id, entries, false);
			const net = set(id('txt28'), netE + netC - sum(values, ['txt24', 'txt25', 'txt26', 'txt27A', 'txt27B'].map(id)));
			const spouse = set(id('txt29'), Math.max(0, netC) / 2);
			const taxable = set(id('txt30'), Math.max(0, net - spouse));
			const due = set(id('txt31'), graduatedTax(taxable, legacyBands));
			const credits = set(id('txt32C'), moneyValue(values[id('txt32A')]) + (values[amended] === 'Y' ? moneyValue(values[previous]) : 0));
			const balance = set(id('txt33'), due - credits);
			const penalties = set(id('txtTotalPenalties'), sum(values, ['txtSurcharge', 'txtInterest', 'txtCompromise'].map(id)));
			set(final, balance + penalties);
			return result;
		},
		validate(values) {
			const errors = {
				...validateTransferDate(values, period, false, 'death'),
				...validateExecutor(values, id, false), ...validateTransferRows(values, real, family, stocks, other, transfers),
				...validateEstateAssets(values, id, false)
			};
			const gross = moneyValue(values[id('txt21C')]);
			const funeralLimit = Math.min(200_000, gross * .05);
			const [, funeralExclusive, funeralConjugal] = deductionIds(false)[0];
			if (sum(values, [funeralExclusive, funeralConjugal]) > funeralLimit) {
				errors[values[funeralExclusive] ? funeralExclusive : funeralConjugal] = 'Funeral expenses are limited to 5% of gross estate or ₱200,000, whichever is lower.';
			}
			if (moneyValue(values[id('txt24')]) > Math.min(1_000_000, sum(values, [id('txt19A')]) + moneyValue(values[id('txt19B')]) / 2)) {
				errors[id('txt24')] = 'Limit the deduction to the decedent’s interest in the family home, up to ₱1,000,000.';
			}
			if (moneyValue(values[id('txt25')]) > 1_000_000) errors[id('txt25')] = 'The standard deduction cannot exceed ₱1,000,000.';
			if (moneyValue(values[id('txt26')]) > 500_000) errors[id('txt26')] = 'Medical expenses cannot exceed ₱500,000.';
			return errors;
		},
		output(values) {
			const result = transferAmendmentOutput(values, amended, previous);
			if (values[relief] !== 'Y') result[reliefDetail] = '';
			return result;
		}
	};
}

function paymentSections(id: FieldId) {
	return { ...grid('Part III – Details of payment', ['Payment method', 'Bank or agency', 'Reference number', 'Date', 'Amount'],
		['25 Cash or bank debit memo', '26 Check', '27 Tax debit memo', '28 Other payment'].map((label, index) => {
			const key = ['cash', 'check', 'tax', 'others'][index];
			return [
				index === 3
					? textField(id('othersDetails'), '28 Specify other payment')
					: textField(id(key + 'Method'), label, { computed: true, defaultValue: label }),
				textField(id(key + 'Bank'), 'Bank or agency'),
				textField(id(key + 'Num'), 'Reference number'),
				textField(id(key + 'Date'), 'Payment date', { type: 'date' }),
				amount(id(key + 'Amt'), 'Amount paid')
			];
		}), '6'), editorHidden: true };
}

// BIR Form 1801 (January 2018 ENCS), Items 16–40 and Schedules 1–5.
function revisedEstate(): BusinessTaxDefinition {
	const id = revisedId;
	const period = { month: id('txtDateMonth'), day: id('txtDateDay'), year: id('txtDateYear') };
	const amended = id('amendedRtn');
	const previous = id('txtCredits_TaxPrev');
	const final = id('txtTotPayable');
	const nonresident = id('categoryNonResident');
	const installment = id('instGranted');
	const installmentsApply = when(installment, 'Y');
	const installmentDate = id('txtInstallmentYear');
	const installmentAmount = id('txtInstallment');
	const installmentFrequency = id('frequency');
	const otherFrequency = id('freqOtherInput');
	const standard = id('txtStandardDed_C');
	const familyDeduction = id('txtFamDed_C');
	const relief = id('optTreaty');
	const reliefDetail = id('treatyY');
	const entries = [
		['29 Real properties excluding the family home', 'txtRealProp_A', 'txtRealProp_B', 'txtRealProp_C'],
		['30 Family home', 'txtFam_A', 'txtFam_B', 'txtFam_C'],
		['31 Personal properties', 'txtPersonalProp_A', 'txtPersonalProp_B', 'txtPersonalProp_C'],
		['32 Taxable transfers', 'txtTaxable_A', 'txtTaxable_B', 'txtTaxable_C'],
		['33 Business interest', 'txtBusiness_A', 'txtBusiness_B', 'txtBusiness_C'],
		['34 Gross estate', 'txtGrossEst_A', 'txtGrossEst_B', 'txtGrossEst_C'],
		['35 Ordinary deductions', 'txtOrdDed_A', 'txtOrdDed_B', 'txtOrdDed_C'],
		['36 Estate after ordinary deductions', 'txtEstAfterDed_A', 'txtEstAfterDed_B', 'txtEstAfterDed_C']
	];
	const [real, family, stocks, other, transfers, business] = estateSchedules(true);
	return {
		code: '1801v2018', title: 'Estate Tax Return', revision: 'January 2018 (ENCS)', category: 'Transfer Tax',
		submission: 'local-only', printLayout: 'workpaper', editorHeader: { subtitle: '' }, amount: final,
		editorPageTitles: { '1': 'Estate, executor, and tax payable', '2': 'Computation of tax', '3': 'Real property', '4': 'Personal property, transfers, and business interests', '5': 'Ordinary deductions' },
		editorReferences: {
			[id('txtTaxableEstate')]: { label: 'Item 40', fieldId: id('txtNetTaxEst_C') },
			[id('txtRealProp_A')]: { label: 'Schedule 1', sectionTitle: real.title },
			[id('txtFam_A')]: { label: 'Schedule 1A', sectionTitle: family.title },
			[id('txtPersonalProp_A')]: [{ label: 'Schedule 2', sectionTitle: stocks.title }, { label: 'Schedule 2A', sectionTitle: other.title }],
			[id('txtTaxable_A')]: { label: 'Schedule 3', sectionTitle: transfers.title },
			[id('txtBusiness_A')]: { label: 'Schedule 4', sectionTitle: business.title },
			[id('txtOrdDed_A')]: { label: 'Schedule 5', sectionTitle: 'Schedule 5 – Ordinary deductions' },
			[id('txtNetTaxEst_C')]: { label: 'Return to Item 16', fieldId: id('txtTaxableEstate') }
		},
		editorBackReferences: {
			[real.title]: [{ label: 'Return to Item 29', fieldId: id('txtRealProp_A') }],
			[family.title]: [{ label: 'Return to Item 30', fieldId: id('txtFam_A') }],
			[stocks.title]: [{ label: 'Return to Item 31', fieldId: id('txtPersonalProp_A') }],
			[other.title]: [{ label: 'Return to Item 31', fieldId: id('txtPersonalProp_A') }],
			[transfers.title]: [{ label: 'Return to Item 32', fieldId: id('txtTaxable_A') }],
			[business.title]: [{ label: 'Return to Item 33', fieldId: id('txtBusiness_A') }],
			'Schedule 5 – Ordinary deductions': [{ label: 'Return to Item 35', fieldId: id('txtOrdDed_A') }]
		},
		sections: [
			transferPeriod(period, 'Date of death', amended, id('txtSheets'), id('txtAtc'), 'ES010'),
			estateIdentity(true),
			section('Decedent residence', [
				textField(id('registeredAddress_1'), '8 Residence of decedent at death', { ...required, editorWide: true }),
				choice(nonresident, '9 Was the decedent a nonresident alien?', yesNo, required)
			]),
			executorSection(true),
			section('Tax relief and estate settlement', [
				...reliefFields(relief, reliefDetail, '14', true),
				{ ...yesNoField(id('fileGranted'), '15A Has an extension to file been granted?'), editorRowGroup: 'filing-settlement' },
				{ ...yesNoField(id('settled'), '15B Has the estate been settled judicially?'), editorRowGroup: 'filing-settlement' }
			]),
			section('Payment arrangements', [
				{ ...yesNoField(id('extGranted'), '15C Has an extension to pay been granted?'), editorRowGroup: 'payment-arrangements' },
				{ ...yesNoField(installment, '15D Has installment payment been granted?'), editorRowGroup: 'payment-arrangements' },
				choice(installmentFrequency, '15D Payment frequency', transferOptions('Monthly', 'Quarterly', 'Semiannual', 'Other'), { required: true, visible: installmentsApply }),
				textField(otherFrequency, '15D Other frequency', { required: true, visible: values => installmentsApply(values) && values[installmentFrequency] === 'Other' })
			]),
			{
				...section('Part II – Total tax payable', [
					total(id('txtTaxableEstate'), '16 Net taxable estate'),
					textField(id('txtTaxRate'), '17 Estate tax rate', { computed: true, defaultValue: '6.0%' }),
					total(id('txtEstTaxDue'), '18 Estate tax due'),
					amount(id('txtCredits_ForeignEst'), '19A Allowable foreign estate tax credit'),
					conditionalCredit(previous, '19B Tax paid in the previous return', amended),
					total(id('txtCredits_Tot'), '19C Total credits and payments'),
					total(id('txtTaxPayable'), '20 Tax payable'),
					textField(installmentDate, '21 Due date for remaining installments', { type: 'date', visible: installmentsApply, required: true, editorInlineDescription: true }),
					amount(installmentAmount, '21 Portion of tax approved for installment', { visible: installmentsApply, required: true }),
					{ ...total(id('txtTaxPayable_1st'), '22 First installment payable'), visible: installmentsApply },
					amount(id('txtPen_Surcharge'), '23A Surcharge'), amount(id('txtPen_Interest'), '23B Interest'),
					amount(id('txtPen_Compromise'), '23C Compromise penalty'),
					total(id('txtPen_Tot'), '23D Total penalties'), total(final, '24 Total amount payable')
				]), editorAmounts: { columns: ['Amount'], descriptionFields: { [installmentAmount]: installmentDate } }
			},
			{ ...section('Tax agent details (optional)', [
				textField(id('taxAgentNumber'), 'Tax agent accreditation or attorney roll number'),
				textField(id('taxAgentIssue'), 'Date of issue', { type: 'date' }),
				textField(id('taxAgentExpiry'), 'Date of expiry', { type: 'date' })
			]), editorDisclosure: true },
			taxComputation(id, entries, 'Part IV – Computation of tax', '2'),
			{
				...section('Special deductions and net taxable estate', [
					total(standard, '37A Standard deduction'),
					amount(familyDeduction, '37B Family home deduction', { visible: when(nonresident, 'N') }),
					textField(id('txtOtherDed_Specify'), '37C Description of other deduction'),
					amount(id('txtOtherDed_C'), '37C Other allowable deduction'),
					total(id('txtTotalDed_C'), '37D Total special deductions'),
					total(id('txtNetEst_C'), '38 Net estate'), total(id('txtShareSpouse_C'), '39 Share of surviving spouse'),
					total(id('txtNetTaxEst_C'), '40 Net taxable estate')
				], '2'),
				editorAmounts: { columns: ['Amount'], descriptionFields: { [id('txtOtherDed_C')]: id('txtOtherDed_Specify') } }
			},
			real, family, stocks, other, transfers, business, ordinaryDeductions(true), paymentSections(id)
		],
		period: values => eventDate(values, period), amended: when(amended, 'Y'),
		calculate(values) {
			const { result, set, netE, netC } = estateComputation(values, id, entries, true);
			const nonResidentAlien = values[nonresident] === 'Y';
			const resident = values[nonresident] === 'N';
			if (!nonResidentAlien && !resident) {
				for (const field of [
					'txtStandardDed_C', 'txtTotalDed_C', 'txtNetEst_C', 'txtShareSpouse_C', 'txtNetTaxEst_C',
					'txtTaxableEstate', 'txtEstTaxDue', 'txtCredits_Tot', 'txtTaxPayable', 'txtTaxPayable_1st',
					'txtPen_Tot', 'txtTotPayable'
				]) result[id(field)] = '';
				return result;
			}
			const standardAmount = set(standard, nonResidentAlien ? 500_000 : 5_000_000);
			const familyAmount = resident ? moneyValue(values[familyDeduction]) : 0;
			const deduction = set(id('txtTotalDed_C'), standardAmount + familyAmount + moneyValue(values[id('txtOtherDed_C')]));
			const net = set(id('txtNetEst_C'), netE + netC - deduction);
			const spouse = set(id('txtShareSpouse_C'), Math.max(0, netC) / 2);
			const taxable = set(id('txtNetTaxEst_C'), Math.max(0, net - spouse));
			set(id('txtTaxableEstate'), taxable);
			result[id('txtTaxRate')] = '6.0%';
			const due = set(id('txtEstTaxDue'), taxable * revisedRate);
			const credits = set(id('txtCredits_Tot'), moneyValue(values[id('txtCredits_ForeignEst')]) +
				(values[amended] === 'Y' ? moneyValue(values[previous]) : 0));
			const balance = set(id('txtTaxPayable'), due - credits);
			const first = set(id('txtTaxPayable_1st'), balance - (installmentsApply(values) ? moneyValue(values[installmentAmount]) : 0));
			const penalties = set(id('txtPen_Tot'), sum(values, ['txtPen_Surcharge', 'txtPen_Interest', 'txtPen_Compromise'].map(id)));
			set(final, (first < 0 && penalties > 0 ? 0 : first) + penalties);
			return result;
		},
		validate(values) {
			const errors = {
				...validateTransferDate(values, period, true, 'death'), ...validateExecutor(values, id, true),
				...validateTransferRows(values, real, family, stocks, other, transfers, business),
				...validateEstateAssets(values, id, true)
			};
			if (values[nonresident] === 'N' &&
				moneyValue(values[familyDeduction]) > Math.min(10_000_000, moneyValue(values[id('txtFam_A')]) + moneyValue(values[id('txtFam_B')]) / 2)) {
				errors[familyDeduction] = 'Limit the deduction to the decedent’s interest in the family home, up to ₱10,000,000.';
			}
			if (installmentsApply(values) && moneyValue(values[installmentAmount]) > Math.max(0, moneyValue(values[id('txtTaxPayable')]))) {
				errors[installmentAmount] = 'The installment portion cannot exceed the tax payable.';
			}
			return errors;
		},
		output(values) {
			const result = transferAmendmentOutput(values, amended, previous);
			if (values[relief] !== 'Y') result[reliefDetail] = '';
			if (values[nonresident] !== 'N') result[familyDeduction] = '';
			if (!installmentsApply(values)) {
				for (const field of [installmentFrequency, otherFrequency, installmentDate, installmentAmount, id('txtTaxPayable_1st')]) result[field] = '';
			} else if (values[installmentFrequency] !== 'Other') result[otherFrequency] = '';
			return result;
		}
	};
}

export const estateTaxForms = [legacyEstate(), revisedEstate()];

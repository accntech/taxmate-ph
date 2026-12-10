import { cents, decimal } from '$lib/alphalist/lib/domain';
import { businessTaxFields, getBusinessTaxForm } from './business-tax';
import { juneActivityFieldId, juneActivityFilerApplies, juneActivitySlots } from './individual-income/form-1701/annual-june-activities';
import { incomeIncludesSpouse } from './individual-income/profile-fields';
import { quarterlyIncomeFieldApplies } from './individual-income/quarterly';

export type SawtCreditOption = { value: string; label: string };
type Values = Record<string, string>;
type WithholdingEntry = { returnCreditField?: string; values: Values };

// Use the entered credit fields rather than the subtotals that the return already calculates.
const annualIndividual: Record<string, [taxpayer: [string, string], spouse: [string, string]]> = {
	'1701': [
		['frm1701:txtPg9Sc9I4TaxPayerC1', 'frm1701:txtPg9Sc9I3TaxPayerC1'],
		['frm1701:txtPg9Sc9I4SpouseC2', 'frm1701:txtPg9Sc9I3SpouseC2']
	],
	'1701v2018': [['frm1701:txtPg4IPart7_4A', 'frm1701:txtPg4IPart7_3A'], ['frm1701:txtPg4IPart7_4B', 'frm1701:txtPg4IPart7_3B']],
	'1701A': [['frm1701A:txt60A', 'frm1701A:txt59A'], ['frm1701A:txt60B', 'frm1701A:txt59B']],
	'1701MS': [
		['frm1701MS:txtCreditableFourthQuarterNo4a', 'frm1701MS:txtCreditableTaxNo3a'],
		['frm1701MS:txtCreditableFourthQuarterNo4b', 'frm1701MS:txtCreditableTaxNo3b']
	]
};

const quarterlyIndividual: Record<string, [taxpayer: string, spouse: string]> = {
	'1701Q': ['frm1701q:txt38G', 'frm1701q:txt38H'],
	'1701Qv2018': ['frm1701q:txt58A', 'frm1701q:txt58B']
};

const annualCorporateRegular = ['frm1702RT:txtPg2Pt4I49CreditableTaxWithheldFor4thQuarter', 'frm1702RT:txtPg2Pt4I48CreditableTaxWithheldFromPrevious'] as const;
const annualCorporateExempt = ['frm1702EX:txtPg2Pt4I45CreditableTaxWithheldFor4thQrt', 'frm1702EX:txtPg2Pt4I44CreditableTaxWithheldFromPrevQrt'] as const;
const annualCorporate: Record<string, readonly [string, string]> = {
	'1702RT': ['frm1702RT:txtPg6Sc7I6CreditableTaxWithheldFor4thQuarter', 'frm1702RT:txtPg6Sc7I5CreditableTaxWithheldFromPrevious'],
	'1702RTv2018': annualCorporateRegular,
	'1702RTv2018C': annualCorporateRegular,
	'1702EXv2018': annualCorporateExempt,
	'1702EXv2018C': annualCorporateExempt
};

const quarterlyTotal: Record<string, string> = {
	'1702Q': 'frm1702q:txt31E',
	'1702Qv2008C': 'frm1702q:txt31E',
	'1702Qv2018C': 'frm1702q:Sched4:txtTax5',
	'2551': 'frm2551:txtTax20A',
	'2551Qv2018': 'frm2551Qv2018:txt15',
	'2553': 'frm2553:txt20B'
};

function annualOptions([fourth, previous]: readonly [string, string], context?: string): SawtCreditOption[] {
	const suffix = context ? ` · ${context}` : '';
	return [
		{ value: fourth, label: `Fourth quarter${suffix}` },
		{ value: previous, label: `First three quarters${suffix}` }
	];
}

function juneActivityOptions(values: Values, joint: boolean): SawtCreditOption[] {
	const counts = { Exempt: 0, SpecialRate: 0 };
	return juneActivitySlots(values, joint).flatMap(({ slot, regime }) => {
		const label = `${regime === 'Exempt' ? 'Exempt' : 'Special-rate'} activity ${++counts[regime]}`;
		return (['C1', 'C2'] as const).flatMap(column => {
			if (!juneActivityFilerApplies(values, joint, column, regime)) return [];
			const context = `${column === 'C1' ? 'Taxpayer' : 'Spouse'} · ${label}`;
			return annualOptions([
				juneActivityFieldId(`frm1701:txtPg5mScJI4CreditableTaxFourthQuarter${column}TYPE`, slot),
				juneActivityFieldId(`frm1701:txtPg5mScJI3CreditableTaxThreeQuarters${column}TYPE`, slot)
			], context);
		});
	});
}

function mixedCorporateOptions(formCode: string): SawtCreditOption[] {
	const field = (fourth: boolean, column: string) => formCode === '1702MX'
		? `frm1702MX:txtPg6Sc8I${fourth ? 6 : 5}C${column}`
		: `frm1702MX:txtPg2Sc3It${fourth ? 25 : 24}${column}`;
	return [['C', 'Regular rate'], ['B', 'Special rate'], ['A', 'Exempt']].flatMap(([column, regime]) =>
		annualOptions([field(true, column), field(false, column)], regime));
}

export function sawtCreditOptions(formCode: string, values: Values): SawtCreditOption[] {
	const annual = Object.hasOwn(annualIndividual, formCode) ? annualIndividual[formCode] : undefined;
	if (annual) {
		const joint = incomeIncludesSpouse(formCode, values);
		return [
			...annualOptions(annual[0], joint || formCode === '1701' ? 'Taxpayer' : undefined),
			...(joint ? annualOptions(annual[1], 'Spouse') : []),
			...(formCode === '1701' ? juneActivityOptions(values, joint) : [])
		];
	}
	const quarterly = Object.hasOwn(quarterlyIndividual, formCode) ? quarterlyIndividual[formCode] : undefined;
	if (quarterly) {
		const joint = incomeIncludesSpouse(formCode, values) && quarterlyIncomeFieldApplies(formCode, quarterly[1], values);
		return [
			{ value: quarterly[0], label: joint ? 'This quarter · Taxpayer' : 'This quarter' },
			...(joint ? [{ value: quarterly[1], label: 'This quarter · Spouse' }] : [])
		];
	}
	if (['1702MX', '1702MXv2018', '1702MXv2018C'].includes(formCode)) return mixedCorporateOptions(formCode);
	if (Object.hasOwn(annualCorporate, formCode)) return annualOptions(annualCorporate[formCode]);
	if (!Object.hasOwn(quarterlyTotal, formCode)) return [];
	const value = quarterlyTotal[formCode];
	const businessForm = getBusinessTaxForm(formCode);
	if (businessForm && !businessTaxFields(businessForm).some(field => field.id === value && field.visible?.(values) !== false)) return [];
	return [{ value, label: 'This quarter' }];
}

export function sawtCreditTarget(options: readonly SawtCreditOption[], entry: WithholdingEntry): string | undefined {
	if (entry.returnCreditField) return options.find(option => option.value === entry.returnCreditField)?.value;
	return options.length === 1 ? options[0].value : undefined;
}

export function sawtCreditTotals(options: readonly SawtCreditOption[], entries: readonly WithholdingEntry[]): Values | undefined {
	const amounts = new Map(options.map(({ value }) => [value, 0]));
	for (const entry of entries) {
		const target = sawtCreditTarget(options, entry);
		if (!target) return;
		try {
			const amount = (amounts.get(target) ?? 0) + cents(entry.values.actual_amt_wthld || '0');
			if (!Number.isSafeInteger(amount)) return;
			amounts.set(target, amount);
		} catch {
			return;
		}
	}
	return Object.fromEntries([...amounts].map(([field, amount]) => [field, decimal(amount)]));
}

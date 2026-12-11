import { currencyInputError } from '#lib/components/ui/currency-input/currency.ts';
import { juneSourceDate } from './annual-june-auditor';
import { philippineCalendarDate } from '../../shared/filing-calendar';

type Values = Record<string, string>;
type Regime = 'Exempt' | 'SpecialRate';
type Column = 'C1' | 'C2';
type Activity = { slot: string; regime: Regime };
const prefix = 'frm1701:';
export const juneActivityElection = {
	Exempt: { C1: prefix + 'rdoPg1Pt1I22IncomeExempt', C2: prefix + 'rdoPg4Pt7I107YesNo' },
	SpecialRate: { C1: prefix + 'rdoPg1Pt1I23IncomeSpecial', C2: prefix + 'rdoPg4Pt7I108YesNo' }
};
const regimes = ['Exempt', 'SpecialRate'] as const;
const columns = ['C1', 'C2'] as const;
const nativeSuffix = /^(?:EX|SP)[1-9]\d*$/;
export const juneActivityRegimeId = prefix + 'rdoPg1mTaxRegimeTYPE';
export const juneActivityCountId = prefix + 'txtAttachmentTypes';
const preferredAgencies = new Set(['PEZA', 'ECOZONE', 'BCDA', 'SBMA', 'CDC', 'PPMC', 'JHSEZ', 'MSEZ', 'CEZA', 'ZCSEZA', 'APECO', 'AFAB', 'TEZ', 'EPZA', 'MEPZA']);
const preferredLaws = new Set(['7227', '9400', '7916', '8748', '7922', '7903', '9490', '10083', '9728', '9593']);

export function junePreferredActivity(agency: string, legalBasis: string): boolean {
	return preferredAgencies.has(agency.trim().toUpperCase()) ||
		preferredLaws.has(legalBasis.toUpperCase().replace(/[.\s]/g, '').replace(/^RA/, ''));
}

export function juneActivitySuffix(regime: Regime) {
	return regime === 'Exempt' ? 'EX' : 'SP';
}

export function juneActivityFilerApplies(values: Values, joint: boolean, column: Column, regime: Regime): boolean {
	return (column === 'C1' || joint) && values[juneActivityElection[regime][column]] === 'Yes';
}

export function juneActivityFieldId(template: string, slot: string): string {
	return template.replace(/TYPE$/, slot);
}

export function juneActivityTemplateId(id: string): string {
	return /^frm1701:(?=.*(?:Pg[1-5]m|Pg12Pt9I18))/.test(id)
		? id.replace(/(?:EX|SP)[1-9]\d*$/, 'TYPE') : id;
}

export function juneActivitySlots(values: Values, joint: boolean): Activity[] {
	const enabled = regimes.filter(regime => columns.some(column => juneActivityFilerApplies(values, joint, column, regime)));
	const counts = /^EX(\d+),SP(\d+)$/.exec(values[juneActivityCountId] ?? '');
	const native = new Set(Object.keys(values).flatMap(id =>
		juneActivityTemplateId(id) !== id ? [id.match(/(?:EX|SP)[1-9]\d*$/)![0]] : []));
	const legacy = values[juneActivityRegimeId];
	// Unnumbered drafts keep their worksheet when its regime is still elected.
	const unnumbered = legacy === 'Exempt' || legacy === 'SpecialRate'
		? legacy : !native.size && !counts ? enabled[0] : undefined;
	return enabled.flatMap(regime => {
		const suffix = juneActivitySuffix(regime);
		const slots = [...native].filter(slot => slot.startsWith(suffix));
		const declared = Number(counts?.[regime === 'Exempt' ? 1 : 2] ?? 0);
		// A corrupt imported count must not allocate unbounded draft worksheets.
		const count = Math.min(declared, Math.max(1000, slots.length));
		for (let index = 1; index <= count; index++) {
			const slot = suffix + index;
			if (!native.has(slot)) slots.push(slot);
		}
		const active = slots.filter(slot => !values[juneActivityFieldId(juneActivityRegimeId, slot)]?.startsWith('Removed'))
			.sort((left, right) => Number(left.slice(2)) - Number(right.slice(2)));
		if (unnumbered === regime) active.unshift('TYPE');
		if (!active.length) {
			const next = Math.max(0, ...slots.map(slot => Number(slot.slice(2)))) + 1;
			active.push(suffix + next);
		}
		return active.filter(slot => slot === 'TYPE' || nativeSuffix.test(slot)).map(slot => ({ slot, regime }));
	});
}

const activityDetails = ['1InvestmentPromotion', '2LegalBasis', '3RegisteredActivity', '5EffectivityDateMonth', '6EffectivityDateMonth'];
const ranges = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => index + from);

export function validateJuneActivities(values: Values, joint: boolean): Values {
	const errors: Values = {};
	const entries = juneActivitySlots(values, joint);
	const { year, month, day } = philippineCalendarDate();
	const today = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
	const rawFilingYear = values[prefix + 'txtPg1I1Year']?.trim() ?? '';
	const filingYear = Number(/^\d{2}$/.test(rawFilingYear) ? '20' + rawFilingYear : rawFilingYear);
	for (const { slot, regime } of entries) {
		const key = (name: string) => prefix + name + slot;
		const text = (name: string) => values[key(name)]?.trim() ?? '';
		const index = entries.filter(activity => activity.regime === regime).findIndex(activity => activity.slot === slot) + 1;
		const label = `${regime === 'Exempt' ? 'Exempt' : 'Special-rate'} activity ${index}`;
		const filers = columns.filter(column => juneActivityFilerApplies(values, joint, column, regime));
		for (const column of filers) {
			const name = column === 'C1' ? 'taxpayer' : 'spouse';
			const details = activityDetails.some(item => text('txtPg1mScAI' + item + column));
			const rateName = 'txtPg1mScAI4ISpecialTaxRate' + column;
			const rate = text(rateName);
			const amount = Number(rate);
			if (!details && !(regime === 'SpecialRate' && amount > 0)) {
				const anchor = slot === 'TYPE' && entries.length === 1
					? juneActivityElection[regime][column] : key('txtPg1mScAI1InvestmentPromotion' + column);
				errors[anchor] = `${label}: enter the activity attachment details for the ${name}.`;
			}
			const fromName = 'txtPg1mScAI5EffectivityDateMonth' + column;
			const toName = 'txtPg1mScAI6EffectivityDateMonth' + column;
			const from = juneSourceDate(text(fromName));
			const to = juneSourceDate(text(toName));
			if (text(fromName) && (!from || from > today || (to && from > to))) {
				errors[key(fromName)] = `${label}, ${name}: enter a valid start date no later than today or the end date.`;
			}
			if (text(toName) && !to) errors[key(toName)] = `${label}, ${name}: enter a valid end date.`;
			else if (to && filingYear && Number(to.slice(0, 4)) < filingYear) {
				errors[key(toName)] = `${label}, ${name}: the end date must be in the filing year or later.`;
			}
			if (regime !== 'SpecialRate' || !rate) continue;
			if (!/^\d+(?:\.\d+)?$/.test(rate) || amount > 32) {
				errors[key(rateName)] = `${label}, ${name}: enter a special rate from 0% to 32%.`;
			} else if (amount !== 0 && amount !== 5 && junePreferredActivity(
				text('txtPg1mScAI1InvestmentPromotion' + column), text('txtPg1mScAI2LegalBasis' + column))) {
				errors[key(rateName)] = `${label}, ${name}: the special rate must be 5% or zero.`;
			}
		}
		const validateRow = (descriptionIds: string[], amountIds: string[]) => {
			const filled = descriptionIds.filter(id => text(id));
			const hasAmount = amountIds.some(id => Number(text(id).replaceAll(',', '')) > 0);
			for (const id of amountIds) {
				const error = currencyInputError(text(id));
				if (error) errors[key(id)] = `${label}: ${error}`;
			}
			if (hasAmount) {
				for (const id of descriptionIds) if (!text(id)) errors[key(id)] = `${label}: complete the description and any legal basis.`;
			} else if (filled.length === descriptionIds.length && amountIds.length && amountIds.every(id => !errors[key(id)])) {
				errors[key(amountIds[0])] = `${label}: enter an amount greater than zero for this description.`;
			}
		};
		for (const [stem, indexes, descriptor] of [
			['txtPg2mScEI', ranges(1, 2), 'Description'], ['txtPg3mScGI', ranges(1, 5), 'NatureOfIncome'],
			['txtPg3mScHI', ranges(2, 4), 'Amortization'], ['txtPg4mScHI', ranges(36, 39), 'NatureOfIncome']
		] as const) {
			for (const index of indexes) {
				const item = stem + index;
				validateRow([item + descriptor + 'C1'], filers.map(column => item + (column === 'C1' ? 'C2' : 'C3')));
			}
		}
		for (const index of ranges(1, 4)) {
			const item = 'txtPg4mScII' + index;
			validateRow([item + 'DescriptionC1', item + 'LegalBasisC2'], filers.map(column => item + (column === 'C1' ? 'C3' : 'C4')));
		}
		for (const column of filers) for (const index of [2, 3, 5, 6, 7, 8]) {
			const item = 'txtPg5mScKI' + index;
			validateRow([item + 'Desc' + column], [item + column]);
		}
	}
	return errors;
}

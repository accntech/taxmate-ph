import { getCorporateIncomeForm } from '#lib/forms/corporate-income/index.ts';
import { usesRevisedActivityAttachments } from '#lib/forms/individual-income/form-1701/annual-2018-activities.ts';
import { isRevisedActivityRollupField } from '#lib/forms/individual-income/form-1701/annual-activity-calculations.ts';
import { isShortAnnualEligibilityInput } from '#lib/forms/individual-income/short-returns/annual-short.ts';
import { incomeIncludesSpouse } from '#lib/forms/individual-income/profile-fields.ts';
import { calculateReturn } from '#lib/forms/form-runtime.ts';

export function calculateWorkingReturn(formCode: string, formValues: Record<string, string>): Record<string, string> {
	const calculated = calculateReturn(formCode, formValues);
	if (formCode === '1701A' || formCode === '1701MS') {
		for (const [id, value] of Object.entries(formValues)) {
			if (isShortAnnualEligibilityInput(formCode, id)) calculated[id] = value;
		}
	}
	if (formCode === '1701v2018') {
		// Keep eligibility inputs that can carry centavos in an imported draft.
		for (const item of ['26A', '27A', '26B', '27B']) {
			const id = `frm1701:txtPg3IShed3_${item}`;
			if (id in formValues) calculated[id] = formValues[id];
		}
		if (usesRevisedActivityAttachments(formValues, incomeIncludesSpouse(formCode, formValues))) {
			// Preserve separately entered Part X values when Part XI supplies the displayed rollups.
			for (const id of Object.keys(calculated)) {
				if (!isRevisedActivityRollupField(id)) continue;
				if (id in formValues) calculated[id] = formValues[id];
				else delete calculated[id];
			}
		}
	}
	return calculated;
}

export function projectDraftValues(formCode: string, formValues: Record<string, string>): Record<string, string> {
	const calculated = calculateWorkingReturn(formCode, formValues);
	const values = getCorporateIncomeForm(formCode) ? calculated : { ...formValues };
	if (formCode === '1601EQ') {
		if ('txtEmail' in calculated) values.txtEmail = calculated.txtEmail;
		for (const name of ['txtTotalTaxesWithheld', 'txtTotalRemittances', 'txtTaxStillDue', 'txtTotalPenalties', 'txtTotalAmountDue',
			...[13, 14, 15, 16, 17, 18].flatMap(row => [`txtTaxRate${row}`, `txtTaxWithheld${row}`])]) {
			const id = `frm1601EQ:${name}`;
			if (id in calculated) values[id] = calculated[id];
		}
	} else Object.assign(values, calculated);
	return values;
}

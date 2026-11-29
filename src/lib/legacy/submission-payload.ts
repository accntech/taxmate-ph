import { getReturnPeriod } from '$lib/forms/form-runtime';
import { serializeBusinessTaxSubmission, supportsBusinessTaxSubmission } from './business-tax-submission';
import { serializeCorporateSubmission, supportsCorporateSubmission } from './corporate-submission';
import { serializeIndividualSubmission, supportsIndividualSubmission } from './individual-submission';
import { serializeMixedSubmission, supportsMixedSubmission } from './mixed-submission';
import { serialize1601EQSubmissionXml } from './submission-xml';
import { serializeWithholdingSubmission, supportsWithholdingSubmission } from './withholding-submission';
import { serializeVatPercentageSubmission, supportsVatPercentageSubmission } from './vat-percentage-submission';

export function supportsLegacySubmission(code: string): boolean {
	return code === '1601EQ' || supportsWithholdingSubmission(code) || supportsVatPercentageSubmission(code)
		|| supportsIndividualSubmission(code) || supportsCorporateSubmission(code) || supportsMixedSubmission(code)
		|| supportsBusinessTaxSubmission(code);
}

export function serializeLegacySubmission(code: string, values: Record<string, string>) {
	if (code === '1601EQ') {
		return {
			xml: serialize1601EQSubmissionXml({ ...values, txtFinalFlag: '2' }),
			formCode: code,
			returnPeriod: getReturnPeriod(code, values)
		};
	}
	return serializeWithholdingSubmission(code, values)
		?? serializeVatPercentageSubmission(code, values)
		?? serializeIndividualSubmission(code, values)
		?? serializeCorporateSubmission(code, values)
		?? serializeMixedSubmission(code, values)
		?? serializeBusinessTaxSubmission(code, values);
}

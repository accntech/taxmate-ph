import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { getReturnPeriod } from '#lib/forms/form-runtime.ts';
import { serializeAlcoholExciseSubmission } from './alcohol-excise-submission';
import { serializeAnnualStockSubmission } from './annual-stock-submission';
import { serializeAutomobileExciseSubmission } from './automobile-excise-submission';
import { serializeBeverageExciseSubmission } from './beverage-excise-submission';
import { serializeBusinessTaxSubmission, supportsBusinessTaxSubmission } from './business-tax-submission';
import { serializeCorporateSubmission, supportsCorporateSubmission } from './corporate-submission';
import { serializeCosmeticExciseSubmission } from './cosmetic-excise-submission';
import { serializeDocumentarySubmission, supportsDocumentarySubmission } from './documentary-submission';
import { serializeDocumentaryOnceSubmission } from './documentary-once-submission';
import { serializeDonorSubmission } from './donor-submission';
import { serializeEstateSubmission } from './estate-submission';
import { serializeIaetSubmission } from './iaet-submission';
import { serializeIndividualSubmission, supportsIndividualSubmission } from './individual-submission';
import { serializeLegacyDocumentaryOnceSubmission } from './legacy-documentary-once-submission';
import { serializeLegacyDocumentarySubmission } from './legacy-documentary-submission';
import { serializeLegacyDonorSubmission } from './legacy-donor-submission';
import { serializeLegacyEstateSubmission } from './legacy-estate-submission';
import { serializeLegacyStockDispositionSubmission } from './legacy-stock-disposition-submission';
import { serializeLegacyTobaccoExciseSubmission } from './legacy-tobacco-excise-submission';
import { serializeMineralExciseSubmission } from './mineral-excise-submission';
import { serializeMixedSubmission, supportsMixedSubmission } from './mixed-submission';
import { serializePetroleumExciseSubmission } from './petroleum-excise-submission';
import { serializeRealPropertySubmission } from './real-property-submission';
import { serializeStockDisposition2018Submission, serializeStockDispositionSubmission } from './stock-disposition-submission';
import { serialize1601EQSubmissionXml } from './submission-xml';
import { serializeTobaccoExciseSubmission } from './tobacco-excise-submission';
import { serializeWithholdingSubmission, supportsWithholdingSubmission } from './withholding-submission';
import { serializeVatPercentageSubmission, supportsVatPercentageSubmission } from './vat-percentage-submission';

type SubmissionValues = Record<string, string>;
type SubmissionPayload = { xml: string; formCode: string; returnPeriod: string };
type RevisionEncoder = (values: SubmissionValues) => SubmissionPayload | undefined;
type SubmissionFamily = {
	supports: (code: string) => boolean;
	encode: (code: string, values: SubmissionValues) => SubmissionPayload | undefined;
};

const revisionEncoders = new Map<string, RevisionEncoder>([
	['1704', serializeIaetSubmission],
	['1706', serializeRealPropertySubmission],
	['1707', serializeLegacyStockDispositionSubmission],
	['1707A', values => serializeAnnualStockSubmission(values, '1707A')],
	['1707v2018', serializeStockDisposition2018Submission],
	['1707v2021', serializeStockDispositionSubmission],
	['1707Av2021', serializeAnnualStockSubmission],
	['1800', serializeLegacyDonorSubmission],
	['1800v2018', serializeDonorSubmission],
	['1801', serializeLegacyEstateSubmission],
	['1801v2018', serializeEstateSubmission],
	['2000', serializeLegacyDocumentarySubmission],
	['2000OT', serializeLegacyDocumentaryOnceSubmission],
	['2000OTv2018', serializeDocumentaryOnceSubmission],
	['2200A', serializeAlcoholExciseSubmission],
	['2200AN', serializeAutomobileExciseSubmission],
	['2200Cv2018', serializeCosmeticExciseSubmission],
	['2200M', serializeMineralExciseSubmission],
	['2200P', serializePetroleumExciseSubmission],
	['2200S', serializeBeverageExciseSubmission],
	['2200T', serializeLegacyTobaccoExciseSubmission],
	['2200Tv2020', serializeTobaccoExciseSubmission]
]);

const submissionFamilies = [
	{ supports: supportsDocumentarySubmission, encode: serializeDocumentarySubmission },
	{ supports: supportsWithholdingSubmission, encode: serializeWithholdingSubmission },
	{ supports: supportsVatPercentageSubmission, encode: serializeVatPercentageSubmission },
	{ supports: supportsIndividualSubmission, encode: serializeIndividualSubmission },
	{ supports: supportsCorporateSubmission, encode: serializeCorporateSubmission },
	{ supports: supportsMixedSubmission, encode: serializeMixedSubmission },
	{ supports: supportsBusinessTaxSubmission, encode: serializeBusinessTaxSubmission }
] satisfies readonly SubmissionFamily[];

export function supportsLegacySubmission(code: string): boolean {
	return code === '1601EQ' || revisionEncoders.has(code)
		|| submissionFamilies.some(family => family.supports(code));
}

function encodeSubmission(code: string, values: SubmissionValues): SubmissionPayload | undefined {
	if (code === '1601EQ') {
		return {
			xml: serialize1601EQSubmissionXml({ ...values, txtFinalFlag: '2' }),
			formCode: code,
			returnPeriod: getReturnPeriod(code, values)
		};
	}
	const encodeRevision = revisionEncoders.get(code);
	if (encodeRevision) return encodeRevision(values);
	for (const family of submissionFamilies) {
		const payload = family.encode(code, values);
		if (payload !== undefined) return payload;
	}
}

export type SubmissionEncodingFailure = {
	_tag: 'SubmissionEncodingFailure';
	formCode: string;
	cause: unknown;
};

export function serializeLegacySubmissionEffect(
	code: string,
	values: SubmissionValues
): Effect.Effect<SubmissionPayload | undefined, SubmissionEncodingFailure> {
	return Effect.try({
		try: () => encodeSubmission(code, values),
		catch: cause => ({ _tag: 'SubmissionEncodingFailure', formCode: code, cause })
	});
}

export function serializeLegacySubmission(code: string, values: SubmissionValues): SubmissionPayload | undefined {
	const result = Effect.runSync(Effect.result(serializeLegacySubmissionEffect(code, values)));
	if (Result.isFailure(result)) throw result.failure.cause;
	return result.success;
}

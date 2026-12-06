import { daysInMonth, formatIso, parseIso } from '$lib/components/ui/date-input/date-arithmetic';
import { philippineCalendarDate } from '../../shared/filing-calendar';

const junePrefix = 'frm1701:';
export const june1701AuditorTinId = junePrefix + 'txtPg4Pt7I113ExternalTIN1';
export const june1701CpaNoticeText =
	'The certificate of an independent CPA accredited by the BIR is required if gross quarterly sales, earnings, receipts, or output exceed ₱150,000.';

export function shouldShowJune1701CpaNotice(
	values: Record<string, string>,
	errors: Record<string, string>
): boolean {
	// The installer places the notice after the cover, payment, spouse and auditor checks,
	// and only consumes it when it is the first issue displayed.
	const hasEarlierError = Object.entries(errors).some(([id, message]) => {
		const field = id.slice(junePrefix.length);
		return id === 'txtEmail' || (id.startsWith(junePrefix) &&
			(/^(?:(?:txt|rdo|ddl)Pg1(?![m0-9])|txtTIN4$|txtPg3Pt5I79|txtPg4Pt7I(?:9[5-9]|10\d|11[35])|ddlPg4Pt7I99|rdoPg4Pt7I10\d|txtPg4Pt8I11[2-8])/.test(field) ||
			 message.includes('enter the activity attachment details')));
	});
	if (hasEarlierError) return false;
	const sales = (name: string) => Number(values[junePrefix + name]?.replaceAll(',', ''));
	return (values[junePrefix + 'rdoPg1Pt1I20Deduction'] === 'Itemized' && sales('txtPg5Sc2I3TaxPayerC1') > 600000) ||
		(values[junePrefix + 'rdoPg4Pt7I105Itemized'] === 'Itemized' && sales('txtPg5Sc2I3SpouseC2') > 600000);
}

export function juneSourceDate(value: string): string {
	const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
	const iso = local ? formatIso(Number(local[3]), Number(local[1]), Number(local[2])) : value;
	return parseIso(iso) && Number(iso.slice(0, 4)) >= 1900 ? iso : '';
}

export function validateJuneAuditor(values: Record<string, string>): Record<string, string> {
	const prefix = 'frm1701:';
	const errors: Record<string, string> = {};
	const text = (name: string) => values[prefix + name]?.trim() ?? '';
	const taxId = (stem: string) => [1, 2, 3, 4].map(part => text(stem + part));
	const complete = (parts: string[]) => parts.slice(0, 3).every(part => /^\d{3}$/.test(part)) && /^\d{3,5}$/.test(parts[3]);
	const externalStem = 'txtPg4Pt7I113ExternalTIN';
	const partnerStem = 'txtPg4Pt7I115SigningTIN';
	const externalTin = taxId(externalStem);
	const partnerTin = taxId(partnerStem);
	const signingPartner = text('txtPg4Pt8I114SigningPartner');
	const hasExternalTin = complete(externalTin);
	if (externalTin.some(Boolean) && !hasExternalTin) errors[prefix + externalStem + '1'] = 'Enter a complete external auditor TIN and branch code.';
	if ((signingPartner || partnerTin.some(Boolean)) && !complete(partnerTin))
		errors[prefix + partnerStem + '1'] = 'Enter a complete signing partner TIN and branch code.';
	if (hasExternalTin && !text('txtPg4Pt8I112ExernalEditor')) errors[prefix + 'txtPg4Pt8I112ExernalEditor'] = 'Enter the external auditor name.';
	if (!hasExternalTin && !signingPartner) return errors;

	const accreditation = 'txtPg4Pt8I116BIRAccreditation';
	const issue = 'txtPg4Pt8I117Month';
	const expiry = 'txtPg4Pt8I118Month';
	if (!/^\d{15}$/.test(text(accreditation))) errors[prefix + accreditation] = 'Enter the 15-digit BIR accreditation number.';
	const issued = juneSourceDate(text(issue));
	const expires = juneSourceDate(text(expiry));
	const { year, month, day } = philippineCalendarDate();
	if (!issued || issued > formatIso(year, month, day))
		errors[prefix + issue] = 'Enter a valid accreditation issue date no later than today.';
	if (!expires) errors[prefix + expiry] = 'Enter a valid accreditation expiry date.';
	else if (issued && expires <= issued) errors[prefix + expiry] = 'The accreditation expiry date must be after the issue date.';
	else {
		const start = parseIso(issued);
		if (start && expires > formatIso(start.y + 3, start.m, Math.min(start.d, daysInMonth(start.y + 3, start.m)))) {
			errors[prefix + expiry] = 'The accreditation expiry date cannot be more than three years after issue.';
		}
	}
	return errors;
}

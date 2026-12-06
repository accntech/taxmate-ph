import { joinRegisteredLines, registeredNameLines, type TaxpayerProfile } from '$lib/profiles/profile';
import { philippineCalendarDate } from '../../shared/filing-calendar';

export function form1601EQProfileValues(profile: TaxpayerProfile): Record<string, string> {
	return {
		'frm1601EQ:txtTIN1': profile.tin1,
		'frm1601EQ:txtTIN2': profile.tin2,
		'frm1601EQ:txtTIN3': profile.tin3,
		'frm1601EQ:txtBranchCode': profile.branchCode,
		'frm1601EQ:txtRDOCode': profile.rdoCode,
		'frm1601EQ:txtTaxpayerName': joinRegisteredLines(registeredNameLines(profile)),
		'frm1601EQ:txtAddress': profile.address,
		'frm1601EQ:txtAddress2': joinRegisteredLines([profile.address2, profile.address3]),
		'frm1601EQ:txtZipCode': profile.zipCode,
		'frm1601EQ:txtTelNum': profile.contactNumber,
		'frm1601EQ:optCategory': profile.category,
		txtEmail: (profile.email ?? '').trim().toLowerCase()
	};
}

export function create1601EQValues(profile: TaxpayerProfile): Record<string, string> {
	return {
		...form1601EQProfileValues(profile),
		'frm1601EQ:txtYear': String(philippineCalendarDate().year),
		'frm1601EQ:optQuarter': '',
		'frm1601EQ:optAmendedReturn': 'N',
		'frm1601EQ:optTaxesWithheld': '',
		'frm1601EQ:txtSheetsAttached': '0',
		'frm1601EQ:txtTotalTaxesWithheld': '0.00',
		'frm1601EQ:txtRemittanceFirstMonth': '0.00',
		'frm1601EQ:txtRemittanceSecondMonth': '0.00',
		'frm1601EQ:txtTaxRemittedPreviousReturn': '0.00',
		'frm1601EQ:txtOverremittancePreviousQuarter': '0.00',
		'frm1601EQ:txtTotalRemittances': '0.00',
		'frm1601EQ:txtTaxStillDue': '0.00',
		'frm1601EQ:txtSurcharge': '0.00',
		'frm1601EQ:txtInterest': '0.00',
		'frm1601EQ:txtCompromise': '0.00',
		'frm1601EQ:txtTotalPenalties': '0.00',
		'frm1601EQ:txtTotalAmountDue': '0.00'
	};
}

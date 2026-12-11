import { describe, expect, it } from 'vitest';
import { serializeIndividualSubmission } from '#lib/legacy/individual-submission.ts';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializeLegacySubmission } from '#lib/legacy/submission-payload.ts';

function record(id: string, value: string | boolean): string {
	return `<div>${id}=${value}${id}=</div>`;
}

describe('legacy individual return submissions', () => {
	it.each([
		['1700', { 'frm1700:txtYear': '2017' }, '17', '2014'],
		['1700v2018', { 'frm1700:txtPg1I1Year': '2025' }, '2025', '2014'],
		['1701', { 'frm1701:ddlPg1I1Month': '09', 'frm1701:txtPg1I1Year': '17' }, '0917', '2014'],
		['1701v2018', { 'frm1701:txtPg1I1Month': '09', 'frm1701:txtPg1I1Year': '2025' }, '122025', '2012'],
		['1701A', { 'frm1701A:txtMonth': '09', 'frm1701A:txtYear': '2025' }, '092025', '2014'],
		['1701MS', { 'frm1701MS:txtMonthNo1': '12', 'frm1701MS:txtYearNo1': '2025' }, '122025', '2012'],
		['1701Q', { 'frm1701q:txtYear': '2017', 'frm1701q:DateQuarter': '1' }, '2017Q1', '2012'],
		['1701Qv2018', { 'frm1701q:txtYear': '2025', 'frm1701q:DateQuarter': '3' }, '2025Q3', '2012']
	] as const)('uses the installer filename and footer for %s', (code, values, returnPeriod, footerYear) => {
		const submission = serializeIndividualSubmission(code, { ...values });
		expect(submission).toMatchObject({ formCode: code, returnPeriod });
		expect(submission?.xml).toMatch(/^<\?xml version='1\.0'\?>/);
		expect(submission?.xml.endsWith(`All Rights Reserved BIR ${footerYear}.0`)).toBe(true);
	});

	it('uses individual radio control IDs in installer order and leaves raw text intact', () => {
		const submission = serializeIndividualSubmission('1701Qv2018', {
			'frm1701q:txtYear': '2025',
			'frm1701q:DateQuarter': '2',
			'frm1701q:txtTaxpayerName': 'ONE & TWO',
			txtEmail: 'returns@example.test',
			'income:useSavedSpouse': 'Y',
			ebirOnlineSecret: 'secret'
		});
		const xml = submission?.xml ?? '';
		const quarters = [record('frm1701q:DateQuarter_1', false), record('frm1701q:DateQuarter_2', true), record('frm1701q:DateQuarter_3', false)];
		expect(xml.indexOf(quarters[0])).toBeGreaterThan(xml.indexOf(record('frm1701q:txtYear', '2025')));
		expect(xml.indexOf(quarters[1])).toBeGreaterThan(xml.indexOf(quarters[0]));
		expect(xml.indexOf(quarters[2])).toBeGreaterThan(xml.indexOf(quarters[1]));
		expect(xml).toContain(record('frm1701q:txtTaxpayerName', 'ONE & TWO'));
		expect(xml).toContain(record('txtEmail', 'returns@example.test'));
		expect(xml).toContain(record('ebirOnlineSecret', ''));
		expect(xml).not.toContain('income:useSavedSpouse');
		expect(xml).not.toContain(record('frm1701q:DateQuarter', '2'));
	});

	it('applies the June 1701 text escape and fresh amendment suffix', () => {
		const submission = serializeIndividualSubmission('1701', {
			'frm1701:txtPg1I1Year': '2017',
			'frm1701:ddlPg1I1Month': '12',
			'frm1701:rdoPg1I2Ammend': 'Yes',
			'frm1701:txtPg1Pt1I8TaxFiler': 'PEÑA & SONS'
		});
		expect(submission?.returnPeriod).toBe('1217V1');
		expect(submission?.xml).toContain(record('frm1701:rdoPg1I2AmmendYes', true));
		expect(submission?.xml).toContain(record('frm1701:txtPg1Pt1I8TaxFiler', 'PE%D1A%20%26%20SONS'));
	});

	it('preserves June 1701 Part III payments in the installer submission records', () => {
		const payments = {
			'frm1701:txtPg1Pt3I38CashDrawee': 'PAY01', 'frm1701:txtPg1Pt3I38CashNumber': '0013801',
			'frm1701:txtPg1Pt3I38CashMonth': '04/01/2018', 'frm1701:txtPg1Pt3I38CashAmount': '2381',
			'frm1701:txtPg1Pt3I39CheckDrawee': 'PAY02', 'frm1701:txtPg1Pt3I39CheckNumber': '0013902',
			'frm1701:txtPg1Pt3I39CheckMonth': '04/02/2018', 'frm1701:txtPg1Pt3I39CheckAmount': '3392',
			'frm1701:txtPg1Pt3I40OtherDetailName': 'Voucher', 'frm1701:txtPg1Pt3I40OtherDrawee': 'PAY03',
			'frm1701:txtPg1Pt3I40OtherNumber': '0014003', 'frm1701:txtPg1Pt3I40OtherMonth': '04/03/2018',
			'frm1701:txtPg1Pt3I40OtherAmount': '4403'
		};
		const values = getReturnExportValues('1701', { ...payments, 'frm1701:txtPg1I1Year': '2017' });
		const submission = serializeLegacySubmission('1701', values)!;
		for (const [id, value] of Object.entries(payments)) expect(submission.xml.includes(record(id, value)), id).toBe(true);
	});

	it('inserts the generated RDO selectors at their installer locations', () => {
		const xml = serializeIndividualSubmission('1701', {
			'frm1701:hdnPg1Pt1I6RDOCode': '043',
			'frm1701:ddlPg1Pt4I96RDOCode': '044',
			'frm1701:txtPg1Pt1I5TIN4': '00012'
		})?.xml ?? '';
		const hidden = record('frm1701:hdnPg1Pt1I6RDOCode', '043');
		const select = record('frm1701:ddlPg1Pt1I6RDOCode', '043');
		expect(xml).toContain(hidden);
		expect(xml.indexOf(select)).toBeGreaterThan(xml.indexOf(hidden));
		expect(xml).toContain(record('frm1701:ddlPg1Pt4I96RDOCode', '044'));
		expect(xml).toContain(record('frm1701:txtTIN4', '00012'));
	});

	it('copies each populated exempt or special-rate attachment in installer order', () => {
		const xml = serializeIndividualSubmission('1701v2018', {
			'frm1701:txtAttachmentTypes': 'EX1000000000,SP1',
			'frm1701:rdoPg3mExemptEX2': 'true',
			'frm1701:txtPg3mSchedA_4AEX2': '12345.00',
			'frm1701:rdoPg3mSpecialRateSP1': 'true',
			'frm1701:txtPg3mSchedA_4ASP1': '43210.00',
			'frm1701:rdoPg1I2Amended': 'No'
		})?.xml ?? '';
		const exempt = record('frm1701:rdoPg3mExemptEX2', true);
		const specialRate = record('frm1701:rdoPg3mSpecialRateSP1', true);
		expect(xml).toContain(exempt);
		expect(xml.indexOf(specialRate)).toBeGreaterThan(xml.indexOf(exempt));
		expect(xml).toContain(record('frm1701:txtPg3mSchedA_4AEX2', '12,345.00'));
		expect(xml).toContain(record('frm1701:txtPg3mSchedA_4ASP1', '43,210.00'));
		expect(xml).not.toContain(record('frm1701:rdoPg3mExemptEX1', false));
		expect(xml).toContain(record('frm1701:rdoPg1I2AmendedYes', false));
		expect(xml).toContain(record('frm1701:rdoPg1I2AmendedNo', true));
	});

	it('uses the 1701A repository row IDs and fresh amendment suffix', () => {
		const submission = serializeIndividualSubmission('1701A', {
			'frm1701A:txtMonth': '12',
			'frm1701A:txtYear': '2025',
			'frm1701A:optAmendedReturn': 'Y',
			'frm1701A:txtCtrmodalPartIVA': '2',
			'frm1701A:txtmodalPartIVADesc_1C1': 'ROYALTY',
			'frm1701A:txtmodalPartIVA_1C2': '6500',
			'frm1701A:txtmodalPartIVADesc_2C1': 'OTHER'
		});
		expect(submission?.returnPeriod).toBe('122025V1');
		expect(submission?.xml).toContain(record('frm1701A:txtmodalPartIVADesc_1C1', 'ROYALTY'));
		expect(submission?.xml).toContain(record('frm1701A:txtmodalPartIVA_1C2', '6,500.00'));
		expect(submission?.xml).toContain(record('frm1701A:txtmodalPartIVADesc_2C1', 'OTHER'));
	});

	it('carries MS schedule totals and email on controls owned by frmMain', () => {
		const xml = serializeIndividualSubmission('1701MS', {
			'frm1701MS:txtYearNo1': '2025',
			'frm1701MS:txtAggregateAmountPayable30a': '11025.00',
			'frm1701MS:txtSpecialAllowableNo10a': '8700.00',
			'frm1701MS:sched410A1:Description0': 'QUALIFYING RELIEF',
			txtEmail: 'returns@example.test',
			txtFinalFlag: '2'
		})?.xml ?? '';
		expect(xml).toContain(record('frm1701MS:txtAggregateAmountPayable30a', '11,025'));
		expect(xml).toContain(record('frm1701MS:txtSpecialAllowableNo10a', '8,700'));
		expect(xml).toContain(record('frm1701MS:txtEmaila', 'returns@example.test'));
		expect(xml).not.toContain('frm1701MS:sched410A1:Description0');
		expect(xml).not.toContain(record('txtFinalFlag', '2'));
	});

	it('returns no payload for an unrelated form code', () => {
		expect(serializeIndividualSubmission('2550Q', {})).toBeUndefined();
	});
});

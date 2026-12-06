import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { serializeRealPropertySubmission } from '$lib/legacy/real-property-submission';
import { getReturnExportValues } from '$lib/forms/form-runtime';

const values = {
	'frm1706:transactionDate': '2025-07-01',
	'frm1706:amended': 'N',
	'frm1706:atc': 'II420',
	'frm1706:tin1': '382',
	'frm1706:tin2': '123',
	'frm1706:tin3': '987',
	'frm1706:branch': '001',
	'frm1706:rdo': '043',
	'frm1706:buyerRdo': '044',
	'frm1706:propertyRdo': '045',
	'frm1706:buyerTin': '123-456-789-009',
	'frm1706:sellerName': 'Example Seller & Co.',
	'frm1706:buyerName': 'Example Buyer',
	'frm1706:address': '1 Example Street',
	'frm1706:buyerAddress': '2 Example Street',
	'frm1706:propertyLocation': 'Example Subdivision',
	'frm1706:classification': 'residential',
	'frm1706:landTitle': 'T-1234',
	'frm1706:principalResidence': 'N',
	'frm1706:replaceResidence': 'N',
	'frm1706:multipleProperties': 'N',
	'frm1706:relief': 'N',
	'frm1706:transactionKind': 'cash',
	'frm1706:sellingPrice': '800000',
	txtEmail: 'example@example.test'
};
const prepare = (overrides: Record<string, string> = {}) =>
	serializeRealPropertySubmission(getReturnExportValues('1706', { ...values, ...overrides }));

describe('Form 1706 installer submission copy', () => {
	it('uses the transaction date and title and maps all three RDO code controls independently', () => {
		const payload = prepare();
		expect(payload?.formCode).toBe('1706');
		expect(payload?.returnPeriod).toBe('07012025_T1234');
		expect(payload?.xml).toContain('<div>frm1706:txtRDOCode=043frm1706:txtRDOCode=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtRDOCodeB=044frm1706:txtRDOCodeB=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtRDOCode14A=045frm1706:txtRDOCode14A=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtBranchCode=00001frm1706:txtBranchCode=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtBranchCodeB=00009frm1706:txtBranchCodeB=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtTax=800,000.00frm1706:txtTax=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtRate=48,000.00frm1706:txtRate=</div>');
	});

	it('matches the original HTA cleartext record order and serialization', () => {
		// Independently replayed saveEncryptedProfile(true) from the 7.9.6.2
		// BIR-Form1706.hta (SHA-256 dfad8412f91520d68a27114613e21043306dde3175ff372c20cc00f3260bfd42).
		// The replay used the HTA's frmMain controls, inserted the three RDO selects,
		// populated the synthetic cash-sale values above, and stubbed all I/O.
		expect(createHash('sha256').update(prepare()?.xml ?? '').digest('hex'))
			.toBe('8aa0ace97bb8f886e2656760334d5f4e7d281118f084f988ceeb4d2b8978992e');
	});

	it('uses installment fields and the original transaction date in the filename', () => {
		const payload = prepare({
			'frm1706:transactionKind': 'installment',
			'frm1706:installmentSalePrice': '800000',
			'frm1706:currentPayment': '200000',
			'frm1706:installmentCount': '4',
			'frm1706:collectionDate': '2025-10-01',
			'frm1706:taxableInstallment': '180000'
		});
		expect(payload?.returnPeriod).toBe('07012025_T1234');
		expect(payload?.xml).toContain('<div>frm1706:txtDateMonthI=10frm1706:txtDateMonthI=</div>');
		expect(payload?.xml).toContain('<div>frm1706:opt30D=truefrm1706:opt30D=</div>');
		expect(payload?.xml).toContain('<div>frm1706:txtRate=10,800.00frm1706:txtRate=</div>');
	});

	it('explains why the principal-residence schedule cannot be submitted', () => {
		expect(() => prepare({
			'frm1706:principalResidence': 'Y',
			'frm1706:replaceResidence': 'Y',
			'frm1706:reinvestProceeds': 'Y',
			'frm1706:reinvestedProceeds': '300000'
		})).toThrow('Form 1706 submission does not support the principal-residence schedule in Item 30E.');
	});

	it('rejects tied positive valuation totals where the original calculator retains its previous value', () => {
		expect(() => prepare({
			'frm1706:declaredLandValue': '900000',
			'frm1706:zonalLandValue': '900000'
		})).toThrow('Form 1706 submission cannot reproduce the installer calculation for tied fair market values.');
	});

	it('reserves the first amendment version for native allocation', () => {
		const payload = prepare({ 'frm1706:amended': 'Y', 'frm1706:previousTax': '30000' });
		expect(payload?.returnPeriod).toBe('07012025_T1234V1');
		expect(payload?.xml).toContain('<div>frm1706:txtTaxDue=18,000.00frm1706:txtTaxDue=</div>');
	});

	it('identifies Item 14A when the property RDO is missing', () => {
		expect(() => prepare({ 'frm1706:propertyRdo': '' })).toThrow('Enter a valid property RDO code in Item 14A before submitting Form 1706.');
	});

	it.each([
		['landTitle', '../T-123'],
		['replaceResidence', ''],
		['transactionDate', '2025-02-29']
	])('rejects incomplete or unrepresentable %s', (name, value) => {
		expect(prepare({ ['frm1706:' + name]: value })).toBeUndefined();
	});
});

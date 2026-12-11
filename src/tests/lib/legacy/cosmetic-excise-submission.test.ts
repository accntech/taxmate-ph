import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializeCosmeticExciseSubmission } from '#lib/legacy/cosmetic-excise-submission.ts';

const form = '2200Cv2018';
const record = (name: string, value: string | boolean) => `<div>frm2200C:${name}=${value}frm2200C:${name}=</div>`;

function draft(overrides: Record<string, string> = {}) {
	return getReturnExportValues(form, {
		'frm2200Cv2018:returnDate': '2024-03-10',
		'frm2200Cv2018:amended': 'Y',
		'frm2200Cv2018:txtTIN1': '382',
		'frm2200Cv2018:txtTIN2': '456',
		'frm2200Cv2018:txtTIN3': '789',
		'frm2200Cv2018:txtBranchCode': '00000',
		'frm2200Cv2018:rdoCode': '126',
		'frm2200Cv2018:registeredName': 'Sample & Partner Clinic',
		'frm2200Cv2018:registeredAddress': 'Sample Road',
		'frm2200Cv2018:email': 'forms%test@example.com',
		'frm2200Cv2018:productionRegion': 'National Capital Region (NCR)',
		'frm2200Cv2018:productionProvince': 'No province',
		'frm2200Cv2018:productionCity': 'Quezon City',
		'frm2200Cv2018:relief': 'N',
		'frm2200Cv2018:paymentManner': 'actual',
		'frm2200Cv2018:previousPayment': '50',
		'frm2200Cv2018:schedule1:count': '1',
		'frm2200Cv2018:schedule1:1:nonInvasiveCount': '2',
		'frm2200Cv2018:schedule1:1:excisableCount': '10',
		'frm2200Cv2018:schedule1:1:nonExcisableCount': '1',
		'frm2200Cv2018:schedule1:1:nonInvasiveReceipts': '1000',
		'frm2200Cv2018:schedule1:1:excisableReceipts': '25000',
		'frm2200Cv2018:schedule1:1:vatExemptReceipts': '2000',
		'frm2200Cv2018:schedule1:1:nonExcisableReceipts': '3000',
		'taxmate:vat-payment:25:date': '2024-03-10',
		...overrides
	});
}

describe('January 2018 Form 2200-C legacy RDO submission', () => {
	it('uses legacy location codes and preserves the rounded Schedule 1 amounts in installer order', () => {
		const payload = serializeCosmeticExciseSubmission(draft());
		expect(payload?.formCode).toBe(form);
		expect(payload?.returnPeriod).toBe('03102024');
		const xml = payload?.xml ?? '';
		const expected = [
			['txtPg1I6RDO', '126'],
			['rdoPg1Pt1I6RDO', '126'],
			['txtPg1Pt1I7RegisteredName', 'SAMPLE & PARTNER CLINIC'],
			['txtPg1Pt1I10Email', 'forms%25test@example.com'],
			['txtPg1Pt1I11Region', '130000000'],
			['txtPg1Pt1I11Province', '137400000'],
			['txtPg1Pt1I11City', '137404000'],
			['txtPg1P3I16ExciseTaxDue', '1,350.00'],
			['txtPg1P3I19PmntOnRtrnPrevFiled', '50.00'],
			['txtPg1Pt3I25Date', '03/10/2024'],
			['txtPg2TinC4', '00000'],
			['CPPexcise1', '10.00'],
			['GRexciseNet1', '25,000.00'],
			['ACexcise1', '1,350.00'],
			['ACvat1', '3,642.00'],
			['ACtotAmountBill1', '35,992.00'],
			['ACexciseTotal', '1,350.00']
		] as const;
		let cursor = -1;
		for (const [id, value] of expected) {
			const offset = xml.indexOf(record(id, value));
			expect(offset, id).toBeGreaterThan(cursor);
			cursor = offset;
		}
		expect(xml).toMatch(/All Rights Reserved BIR 2014\.0$/);
	});

	it('clears stale procedure and prior-payment data for a non-amended advance deposit', () => {
		const payload = serializeCosmeticExciseSubmission(draft({
			'frm2200Cv2018:amended': 'N',
			'frm2200Cv2018:paymentManner': 'deposit',
			'frm2200Cv2018:taxPayment': '1500'
		}));
		expect(payload?.xml).toContain(record('rdoPg1Pt2MOPPrepayment', true));
		expect(payload?.xml).toContain(record('GRexciseNet1', '0.00'));
		expect(payload?.xml).toContain(record('txtPg1P3I19PmntOnRtrnPrevFiled', '0.00'));
		expect(payload?.xml).toContain(record('txtPg1P3I24BalToCarryOver', '-1,500.00'));
	});

	it('rejects unrepresentable locations and amounts before transport', () => {
		expect(() => serializeCosmeticExciseSubmission(draft({ 'frm2200Cv2018:productionCity': 'Uncatalogued place' }))).toThrow(/place of business/i);
		expect(() => serializeCosmeticExciseSubmission(draft({ 'frm2200Cv2018:creditableExcise': '0.25' }))).toThrow(/whole peso/i);
	});

	it('recognizes the current spelling of Caloocan and retains the installer district code', () => {
		const payload = serializeCosmeticExciseSubmission(draft({ 'frm2200Cv2018:productionCity': 'City of Caloocan' }));
		expect(payload?.xml).toContain(record('txtPg1Pt1I11Province', '137500000'));
		expect(payload?.xml).toContain(record('txtPg1Pt1I11City', '137501000'));
	});

	it('rejects a billed procedure row missing one of the installer’s required counts', () => {
		expect(() => serializeCosmeticExciseSubmission(draft({
			'frm2200Cv2018:schedule1:1:nonExcisableCount': '0'
		}))).toThrow(/row 1/i);
	});

	it('rejects counts without billed amounts and preserves a complete zero-excise row', () => {
		const receipts = {
			'frm2200Cv2018:schedule1:1:nonInvasiveReceipts': '0',
			'frm2200Cv2018:schedule1:1:excisableReceipts': '0',
			'frm2200Cv2018:schedule1:1:vatExemptReceipts': '0',
			'frm2200Cv2018:schedule1:1:nonExcisableReceipts': '0'
		};
		expect(() => serializeCosmeticExciseSubmission(draft(receipts))).toThrow(/row 1/i);
		const payload = serializeCosmeticExciseSubmission(draft({
			...receipts,
			'frm2200Cv2018:schedule1:1:nonInvasiveReceipts': '100'
		}));
		expect(payload?.xml).toContain(record('ACexcise1', '0.00'));
		expect(payload?.xml).toContain(record('ACtotAmountBill1', '112.00'));
	});

	it('uses the installer date components only for valid dates from 2018', () => {
		expect(serializeCosmeticExciseSubmission(draft({ 'frm2200Cv2018:returnDate': '2024-02-30' }))).toBeUndefined();
		expect(serializeCosmeticExciseSubmission(draft({ 'frm2200Cv2018:returnDate': '2017-12-31' }))).toBeUndefined();
	});
});

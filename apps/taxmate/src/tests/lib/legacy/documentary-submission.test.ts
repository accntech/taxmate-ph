import { describe, expect, it } from 'vitest';
import { calculateReturn } from '#lib/forms/form-runtime.ts';
import { serializeDocumentarySubmission, supportsDocumentarySubmission } from '#lib/legacy/documentary-submission.ts';

const form = '2000v2018';
const prefix = 'frm2000:';
const record = (id: string, value: string | boolean) => `<div>${id}=${value}${id}=</div>`;

function constructiveReturn(overrides: Record<string, string> = {}) {
	return {
		...calculateReturn(form, {
			'frm2000:txtMonth': '09',
			'frm2000:txtYear': '2023',
			'frm2000:AmendedRtn': 'N',
			'frm2000:txtTIN1': '382',
			'frm2000:txtTIN2': '456',
			'frm2000:txtTIN3': '789',
			'frm2000:txtBranchCode': '00000',
			'frm2000:txtRDOCode': '126',
			'frm2000:txtTaxpayerName': 'SAMPLE & PARTNER CORP',
			'txtEmail': 'filing@example.com',
			'frm2000:optParty': '2',
			'frm2000:txtOtherName': 'SAMPLE COUNTERPARTY',
			'frm2000:txtOtherTIN': '111-222-333-00000',
			'frm2000:optMode': 'Mode2',
			dstStampRows: '1',
			drpATCCode0: 'DS106',
			'frm2000:sched1:txtTaxBase0': '5000000',
			...overrides
		})
	};
}

describe('January 2018 Form 2000 legacy RDO submission', () => {
	it('writes controls in installer order with the Annex C constructive-mode amount', () => {
		const payload = serializeDocumentarySubmission(form, constructiveReturn());
		expect(supportsDocumentarySubmission(form)).toBe(true);
		expect(payload?.returnPeriod).toBe('092023');
		expect(payload?.formCode).toBe(form);
		const xml = payload?.xml ?? '';
		const records = [
			[prefix + 'txtRDOCode', '126'],
			[prefix + 'optParty_2', true],
			[prefix + 'txtOtherTIN', '11122233300000'],
			[prefix + 'optMode_2', true],
			[prefix + 'txtTax14', '37,500.00'],
			[prefix + 'txtPg2BranchCode', '00000'],
			['chkSchedule1Delete0', false],
			['drpATCCode0', 'DS106'],
			[prefix + 'sched1:txtTaxBase0', '5,000,000.00'],
			[prefix + 'sched1:txtTaxRate0', 'P1.50/P200'],
			[prefix + 'sched1:txtTaxDue0', '37,500.00'],
			['drpATCCode1', '-'],
			[prefix + 'sched1:txtTotalDue1', '37,500.00'],
			['ds106modNo', true]
		] as const;
		let cursor = -1;
		for (const [id, value] of records) {
			const offset = xml.indexOf(record(id, value));
			expect(offset, id).toBeGreaterThan(cursor);
			cursor = offset;
		}
		expect(xml).toContain(record(prefix + 'txtTaxpayerName', 'SAMPLE & PARTNER CORP'));
		expect(xml).toContain(record('txtEmail', 'filing@example.com'));
		expect(xml).toContain(record(prefix + 'modLabel', 'Is the duration of the charter/contract is 6 months or less?' + ' '.repeat(12)));
		expect(xml).not.toContain('txtFinalFlag');
		expect(xml).toMatch(/^<\?xml version='1\.0'\?>/);
		expect(xml).toMatch(/All Rights Reserved BIR 2012\.0$/);
	});

	it('retains added payment rows in Schedule 2 and formats payment dates', () => {
		const payload = serializeDocumentarySubmission(form, constructiveReturn({
			dstSchedule2Rows: '4',
			...Object.fromEntries(Array.from({ length: 4 }, (_, index) => [
				[`${prefix}sched2:txtPaymentDate${index}`, `2023-09-0${index + 1}`],
				[`${prefix}sched2:txtReceipt${index}`, `RECEIPT-${index + 1}`],
				[`${prefix}sched2:txtAmountPaid${index}`, '200']
			]).flat())
		}));
		expect(payload?.xml).toContain(record(prefix + 'sched2:txtPaymentDate3', '09/04/2023'));
		expect(payload?.xml).toContain(record(prefix + 'sched2:txtReceipt3', 'RECEIPT-4'));
		expect(payload?.xml).toContain(record(prefix + 'sched2:txtAmountPaid3', '200.00'));
		expect(payload?.xml).toContain(record(prefix + 'sched2:txtTotalPayment1', '800.00'));
		expect(payload?.xml).toContain(record(prefix + 'txtTax18', '36,700.00'));
	});

	it('keeps the June 2006 revision and nonconstructive routes off this sender', () => {
		expect(supportsDocumentarySubmission('2000')).toBe(false);
		expect(serializeDocumentarySubmission('2000', constructiveReturn())).toBeUndefined();
		expect(() => serializeDocumentarySubmission(form, constructiveReturn({
			'frm2000:optMode': 'Mode1'
		}))).toThrow(/constructive affixture/i);
	});

	it('rejects changed statutory rates and tax amounts the installer cannot generate', () => {
		expect(() => serializeDocumentarySubmission(form, constructiveReturn({
			'frm2000:txtMonth': '07',
			'frm2000:txtYear': '2025'
		}))).toThrow(/DS106/);
		expect(() => serializeDocumentarySubmission(form, constructiveReturn({
			drpATCCode0: 'DS101',
			'frm2000:sched1:txtTaxBase0': '201'
		}))).toThrow(/DS101/);
	});
});

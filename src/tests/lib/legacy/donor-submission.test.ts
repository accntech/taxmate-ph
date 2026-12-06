import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeDonorSubmission as serialize } from '$lib/legacy/donor-submission';

const date = { 'frm1800v2018:txtMonth': '3', 'frm1800v2018:txtDate': '7', 'frm1800v2018:txtYear': '2024' };
const div = (id: string, value: string) => `<div>${id}=${value}${id}=</div>`;
const form = (id: string, value: string) => div('frm1800v2018:' + id, value);

describe('January 2018 Form 1800 submission encoding', () => {
	it('uses the installer identifiers and preserves extended property schedules', () => {
		const values = getReturnExportValues('1800v2018', {
			...date,
			'frm1800v2018:AmendedRtn': 'Y', 'frm1800v2018:txtTIN1': '382', 'frm1800v2018:txtBranchCode': '00001',
			'frm1800v2018:txtRDOCode': '043', 'frm1800v2018:txtDonorName': 'EXAMPLE DONOR',
			'frm1800v2018:txtDoneeNameA': 'EXAMPLE DONEE', 'frm1800v2018:txtDoneeTINA': '123-456-789-00001',
			'frm1800v2018:TaxTreatyYN': 'Y', 'frm1800v2018:TaxTreaty': 'EXAMPLE LAW',
			'frm1800v2018:taxAgentIssue': '2021-03-04', 'frm1800v2018:TaxCredit17C': '10.00',
			'frm1800v2018:txtDeductionTitle32': 'EXAMPLE DEDUCTION', 'frm1800v2018:txtDeductionAmount32': '1000',
			'frm1800v2018:scheduleARows': '6', 'frm1800v2018:scheduleA:6:particulars': 'PROPERTY A6',
			'frm1800v2018:scheduleA:6:fmv': '60000', 'frm1800v2018:scheduleBRows': '6',
			'frm1800v2018:scheduleB:6:location': 'PROPERTY B6', 'frm1800v2018:scheduleB:6:declaredValue': '100000',
			'frm1800v2018:scheduleB:6:zonalValue': '200000', txtEmail: 'donor@example.test'
		});
		const result = serialize(values);
		expect(result).toMatchObject({ formCode: '1800v2018', returnPeriod: '03072024V1' });
		const xml = result?.xml ?? '';
		for (const record of [
			form('txtMonth', '03'), form('txtDate', '07'), form('txtATC', 'DN 010'), form('AmendedRtn_1', 'true'),
			form('txtPg2TIN1', '382'), form('txtPg2BranchCode', '00001'), form('txtRDOCode', '043'),
			form('txtDoneeTINA', '12345678900001'), form('TaxTreatyYN_Y', 'true'), form('TaxTreaty', 'EXAMPLE LAW'),
			form('txtEmail', 'donor@example.test'), div('txtDateIssue', '03/04/2021'), form('TaxCredit17C', '10.00'),
			form('txtDeductionTitle32', 'EXAMPLE DEDUCTION'), form('TotalNetGiftsSubjectToTax', '9,000.00'),
			div('chkscheduleADelete5', 'false'), form('schedA:txtParticulars5', 'PROPERTY A6'),
			form('schedA:txtTotalPayment1', '60,000.00'), form('schedB1:txtLocation5', 'PROPERTY B6'),
			form('schedB2:txtFairMarketValue5', '200,000.00'), form('schedB2:txtTotal', '200,000.00')
		]) expect(xml).toContain(record);
		expect(xml).not.toContain('txtFinalFlag');
		expect(xml).not.toContain('scheduleA:6:particulars');
		expect(xml.endsWith('All Rights Reserved BIR 2012.0')).toBe(true);
	});

	it('rejects an electronic package that would omit a donee', () => {
		expect(() => serialize({ ...date, 'frm1800v2018:txtDoneeNameContinuation1': 'SIXTH DONEE' })).toThrow(/five donees/);
	});

	it('rejects invalid or pre-2018 donation dates', () => {
		expect(serialize({ ...date, 'frm1800v2018:txtMonth': '2', 'frm1800v2018:txtDate': '31' })).toBeUndefined();
		expect(serialize({ ...date, 'frm1800v2018:txtYear': '2017' })).toBeUndefined();
	});

	it('matches the original clear-text copy with default control state', () => {
		// BIR-Form1800v2018.hta SHA-256 2970cdb380b8506284bffaefb260731d526ba8a58a38dadeec688da26a5e35f3.
		// Replay saveEncryptedProfile(true) with the 168 frmMain controls in order, the
		// dynamic RDO select at 000, and the donation date and current page set by init.
		// Use in-memory stubs for file writes and encryption.
		const result = serialize(date);
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('8fb18cd09ff5d667d9c2f1be75a67bb164a7a76427327c77c11b40df603ebf0c');
	});
});

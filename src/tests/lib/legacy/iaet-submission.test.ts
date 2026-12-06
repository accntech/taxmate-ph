import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeIaetSubmission as serialize } from '$lib/legacy/iaet-submission';

describe('Form 1704 installer submission', () => {
	it('encodes the original control order and fiscal return identity from TaxMate fields', () => {
		const values = getReturnExportValues('1704', {
			'frm1704:periodKind': 'F',
			'frm1704:yearEnded': '2020',
			'frm1704:endMonth': '06',
			'frm1704:amended': 'Y',
			'frm1704:sheets': '2',
			'frm1704:tin1': '382', 'frm1704:tin2': '123', 'frm1704:tin3': '456', 'frm1704:branch': '00001',
			'frm1704:rdo': '043',
			'frm1704:business': 'RESEARCH & DEVELOPMENT',
			'frm1704:name': 'EXAMPLE CO.',
			'frm1704:incorporation': '2012-01-09',
			'frm1704:registeredWithBir': '2012-02-03',
			'frm1704:taxableIncome': '10000',
			'frm1704:taxExemptIncome10Description': 'LAST ADDITION',
			'frm1704:taxExemptIncome10Amount': '37.54',
			'frm1704:capitalPaidUp': '5000.50',
			'frm1704:priorRetainedEarnings': '1200',
			'frm1704:previousTax': '55.25',
			'frm1704:ctcDate': '2020-03-17',
			'frm1704:president': 'PRINTED SIGNATURE LINE',
			txtEmail: 'filing@example.test'
		});
		const result = serialize(values);
		expect(result).toMatchObject({ formCode: '1704', returnPeriod: '062020V1' });
		const tab = '\t\n            ';
		const record = (id: string, value: string) => `<div>${id}=${value}${id}=</div>${tab}`;
		const field = (id: string, value: string) => record(`frm1704:${id}`, value);
		expect(result?.xml).toContain("<?xml version='1.0'?>" + tab
			+ field('itemFiscalStartMonth:_1', 'false') + field('itemFiscalStartMonth:_2', 'true')
			+ field('amendedRtn_1', 'true') + field('amendedRtn_2', 'false')
			+ field('txtSheets', '2') + field('txtAtc', '1C370') + field('monthEnd', '06') + field('txtYearEnded', '2020')
			+ field('txtTin1', '382') + field('txtTin2', '123') + field('txtTin3', '456') + field('txtBranch', '00001')
			+ field('txtRDOCode', '043') + field('txtLineBus', 'RESEARCH & DEVELOPMENT'));
		expect(result?.xml).toContain(field('txt12AMM', '01') + field('txt12ADD', '09') + field('txt12AYYYY', '2012'));
		expect(result?.xml).toContain(field('txt13', '10,000.00'));
		expect(result?.xml).toContain(field('txt14S', 'LAST ADDITION') + field('txt14T', '37.54') + field('txt15A', ''));
		expect(result?.xml).toContain(field('txt23', '10.00') + field('txt24', '623.70') + field('txt25', '55.25'));
		expect(result?.xml).toContain(field('txt31Day', '17') + field('txt31Month', '03') + field('txt31Year', '2020'));
		expect(result?.xml).toContain(field('sched1Txt1', '5,000.50') + field('sched1Txt2', '1,200.00') + field('sched1Txt3', '3,800.50'));
		expect(result?.xml?.endsWith(record('txtEmail', 'filing@example.test') + record('driveSelectTPExport', '0')
			+ tab + 'All Rights Reserved BIR 2012.0')).toBe(true);
		expect(result?.xml).not.toContain('PRINTED SIGNATURE LINE');
		expect(result?.xml.match(/<div>/g)).toHaveLength(123);
	});

	it('uses December for calendar years and rejects incomplete or ineligible periods', () => {
		expect(serialize({ 'frm1704:periodKind': 'C', 'frm1704:yearEnded': '2020' })?.returnPeriod).toBe('122020');
		expect(serialize({ 'frm1704:periodKind': 'F', 'frm1704:yearEnded': '2020' })).toBeUndefined();
		expect(serialize({ 'frm1704:periodKind': 'F', 'frm1704:yearEnded': '2021', 'frm1704:endMonth': '03' })?.returnPeriod).toBe('032021');
		expect(serialize({ 'frm1704:periodKind': 'F', 'frm1704:yearEnded': '2021', 'frm1704:endMonth': '04' })).toBeUndefined();
	});

	it('matches the full clear-text package produced by the original serializer', () => {
		// BIR-Form1704.hta SHA-256 cd4f9f3556902b2aab747d7a17940f890d35e6af94df76e23ce9b2fe9eb32fa0.
		// Run the installed getDrives() to initialize the export selector.
		// Replay saveEncryptedProfile(true) with frmMain controls in source order, insert
		// the dynamic RDO select with default 000, and set the original monthEnd and
		// txtYearEnded controls to 12 and 2020. File and encryption calls are in-memory stubs.
		const result = serialize({ 'frm1704:periodKind': 'C', 'frm1704:yearEnded': '2020' });
		const digest = createHash('sha256').update(result?.xml ?? '').digest('hex');
		expect(digest).toBe('cba307d01e5a4dcf2c48dce00b973f51c6cc6676df97881692cbc60514d75482');
	});
});

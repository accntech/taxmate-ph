import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeLegacyDonorSubmission as serialize } from '$lib/legacy/legacy-donor-submission';

const p = 'frm1800:';
const period = { [p + 'txtDateMonth']: '12', [p + 'txtDateDay']: '31', [p + 'txtDateYear']: '2017' };
const form = (key: string, value: string) => `<div>${p}${key}=${value}${p}${key}=</div>`;

describe('July 1999 Form 1800 submission', () => {
	it('preserves the two donees, separate tax columns and dynamic property schedules', () => {
		const values = getReturnExportValues('1800', {
			...period, [p + 'amendedRtn']: 'Y', [p + 'txtRDOCode']: '043', [p + 'txtDonorName']: 'EXAMPLE DONOR',
			[p + 'txtDonee1Name']: 'EXAMPLE RELATIVE', [p + 'txtRelationshipDonee1']: 'CHILD', [p + 'txtDonee1BranchCode']: '00001',
			[p + 'txtDonee2Name']: 'EXAMPLE STRANGER', [p + 'txtRelationshipDonee2']: 'STRANGER',
			[p + 'rdTreaty']: 'Y', [p + 'selTreaty']: '2', [p + 'txt26C']: '1000', [p + 'scheduleARows']: '2',
			[p + 'scheduleA:2:particulars']: 'CASH GIFT', [p + 'scheduleA:2:stranger']: '100000',
			[p + 'scheduleB:1:classification']: 'RESIDENTIAL', [p + 'scheduleB:1:area']: '50.5',
			[p + 'scheduleB:1:location']: 'EXAMPLE TOWN', [p + 'scheduleB:1:taxDeclaration']: 'TD-001',
			[p + 'scheduleB:1:relative']: '250000', txtEmail: 'filing@example.test'
		});
		const result = serialize(values);
		expect(result).toMatchObject({ formCode: '1800', returnPeriod: '12312017V1' });
		for (const record of [
			form('txt4', 'DN 010'), form('txtRDOCode', '043'), form('txtDonee1Name', 'EXAMPLE RELATIVE'),
			form('txtDonee2Name', 'EXAMPLE STRANGER'), form('rdTreaty:_1', 'true'), form('selTreaty', '2'),
			form('txt25A', '30,000.00'), form('txt25B', '4,000.00'), form('txt29', '33,000.00'),
			'<div>chxschedA0=falsechxschedA0=</div>', '<div>txtSchedAParticulars0=CASH GIFTtxtSchedAParticulars0=</div>',
			'<div>txtSchedBRelative0=250,000.00txtSchedBRelative0=</div>',
			'<div>txtEmail=filing@example.testtxtEmail=</div>'
		]) expect(result?.xml).toContain(record);
		expect(result?.xml).not.toContain('chxschedA1');
	});

	it('rejects an unsupported date, additional donee, or a tax mismatch', () => {
		expect(serialize({ ...period, [p + 'txtDateYear']: '2018' })).toBeUndefined();
		expect(serialize({ ...period, [p + 'txtDateYear']: '1997' })).toBeUndefined();
		expect(() => serialize({ ...period, [p + 'txtDonee3Name']: 'EXTRA DONEE' })).toThrow(/two donees/i);
		expect(() => serialize({ ...period, [p + 'txt24A']: '1000' })).toThrow(/different donor’s tax/i);
	});

	it('matches the complete original clear-text copy', () => {
		// BIR-Form1800.hta SHA-256 a2389baec42efa7b369d66ee17c6fcd07f5c8507b2ad8c3957659c273ac73435.
		// Run the installed getDrives() to initialize the export selector.
		// Replay compute25AB and saveEncryptedProfile(true) using 85 form controls,
		// blank schedules, original date fields, dynamic RDO default 000, and in-memory file writes.
		const result = serialize(getReturnExportValues('1800', period));
		expect(result?.xml).toContain('<div>driveSelectTPExport=0driveSelectTPExport=</div>');
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('6693553ad2132aea853ef67f92adf63399cdde1aac8b529fc241e15f8f6f95c9');
	});
});

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeLegacyEstateSubmission as serialize } from '$lib/legacy/legacy-estate-submission';

const p = 'frm1801:';
const period = { [p + 'txtDateMonth']: '12', [p + 'txtDateDay']: '31', [p + 'txtDateYear']: '2017' };
const form = (key: string, value: string) => `<div>${p}${key}=${value}${p}${key}=</div>`;
const calculate = (values: Record<string, string>) => getReturnExportValues('1801', { ...period, ...values });

describe('July 2003 Form 1801 submission', () => {
	it('maps ownership and deduction columns and preserves a credit on an amended estate', () => {
		const result = serialize(calculate({
			[p + 'amendedRtn']: 'Y', [p + 'txtRdoCode']: '043', [p + 'Notice']: 'Y', [p + 'txtTaxpayer']: 'EXAMPLE ESTATE',
			[p + 'schedule1Rows']: '2', [p + 'schedule1:2:taxDeclaration']: 'TD-001', [p + 'schedule1:2:location']: 'CITY',
			[p + 'schedule1:2:classification']: 'RESIDENTIAL', [p + 'schedule1:2:zonal']: '1500000',
			[p + 'schedule1:2:assessor']: '1200000', [p + 'schedule1:2:exclusive']: '1500000',
			[p + 'familyHome:1:taxDeclaration']: 'TD-002', [p + 'familyHome:1:location']: 'HOME',
			[p + 'familyHome:1:classification']: 'RESIDENTIAL', [p + 'familyHome:1:zonal']: '400000',
			[p + 'familyHome:1:assessor']: '350000', [p + 'familyHome:1:conjugal']: '400000',
			[p + 'txtSc5Conjugal1']: '10000', [p + 'txtSc5Exclusive5']: '20000', [p + 'txt24']: '150000', [p + 'txt25']: '400000',
			[p + 'txt32B']: '100', [p + 'txtInterest']: '20', txtEmail: 'filing@example.test'
		}));
		expect(result).toMatchObject({ formCode: '1801', returnPeriod: '12312017V1' });
		for (const record of [
			form('txt4', 'ES 010'), form('txtRDOCode', '043'), form('Notice:_1', 'true'),
			'<div>txtFMVExclusive0=1,500,000.00txtFMVExclusive0=</div>',
			'<div>txtSched1XLocation0=HOMEtxtSched1XLocation0=</div>',
			form('txtSc5TotalConjugal', '10,000.00'), form('txtSc5TotalExclusive', '20,000.00'),
			form('txt29', '190,000.00'), form('txt30', '1,130,000.00'), form('txt31', '65,400.00'), form('txt35', '65,320.00')
		]) expect(result?.xml).toContain(record);
	});

	it('uses the original signed base for a no-payment estate and rejects post-2017 deaths', () => {
		const result = serialize(calculate({ [p + 'txt25']: '1000000' }));
		expect(result?.xml).toContain(form('txt30', '-1,000,000.00'));
		expect(result?.xml).toContain(form('txt31', '0.00'));
		expect(serialize({ ...period, [p + 'txtDateYear']: '2018' })).toBeUndefined();
	});

	it('rejects unsupported stock classification and a conflicting estate tax', () => {
		expect(() => serialize(calculate({ [p + 'schedule2:1:classification']: 'Listed' }))).toThrow(/stock classification/i);
		expect(() => serialize({ ...period, [p + 'txt28']: '1000000', [p + 'txt31']: '0.00' })).toThrow(/different estate tax/i);
	});

	it('matches the complete original clear-text copy for a zero-balance estate', () => {
		// BIR-Form1801.hta SHA-256 22b8566aef54a2c608ffdf9bf500f8449c5f631b3f5ac22322879aba2c69fe39.
		// Run the installed getDrives() to initialize the export selector.
		// Replay saveEncryptedProfile(true) with the original 111 controls, blank
		// schedules, the transaction date, the dynamic RDO default, and in-memory writes.
		const result = serialize(calculate({}));
		expect(result?.xml).toContain('<div>driveSelectTPExport=0driveSelectTPExport=</div>');
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('16b9703067be93732f2cce331cbae617f61bf1c35245ef3124d91b9409cf028a');
	});
});

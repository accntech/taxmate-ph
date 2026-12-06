import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeLegacyDocumentarySubmission as serialize } from '$lib/legacy/legacy-documentary-submission';

const p = 'frm2000:';
const date = { [p + 'txtMonth1']: '03', [p + 'txtDate']: '07', [p + 'txtForYr']: '2017' };
const now = new Date('2024-05-01T18:03:04Z');
const record = (id: string, value: string) => `<div>${id}=${value}${id}=</div>`;
const field = (id: string, value: string) => record(p + id, value);
const calculate = (values: Record<string, string>) => getReturnExportValues('2000', {
	...date, [p + 'optSection']: 'A', [p + 'txtATC']: 'DS125', [p + 'txt12B']: '170',
	[p + 'txt12G']: '123-456-789', [p + 'txt12H']: '456-789-123-001', ...values
});

describe('June 2006 Form 2000 submission encoding', () => {
	it('preserves constructive affixture, both offsetting parties, and the timestamp', () => {
		const result = serialize(calculate({
			[p + 'AmendedRtn']: 'Y', [p + 'txt12E']: 'EXAMPLE SELLER', [p + 'txt12F']: 'EXAMPLE BUYER',
			[p + 'txtTax16']: '100', [p + 'txtTax18A']: '3'
		}), now);
		expect(result).toMatchObject({ formCode: '2000', returnPeriod: '03072017020304' });
		for (const control of [
			field('AmendedRtn_1', 'true'), field('txtATC', 'DS125'), field('optSection:_1', 'true'),
			field('txt12A', 'IN CASE OF STOCK WITHOUT PAR VALUE '), field('txt12D', '85.00'),
			field('txt12E', 'EXAMPLE SELLER'), field('txt12F', 'EXAMPLE BUYER'), field('txt12G', '123456789'),
			field('txt12H', '456789123001'), field('txtTax19', '-12.00'), record('AtcCode24', 'true'),
			record('Sched1AtcCode24', 'false')
		]) expect(result?.xml).toContain(control);
		expect(result?.xml.split(field('optSection:_2', 'false'))).toHaveLength(3);
		// BIR-Form2000.hta SHA-256 02bd090ccec2aa01a201c3d78e6ba1d49e6bac705df5e1abf4d0f83535c9e715.
		// The replay executes the original modal, calculations, filename and
		// saveEncryptedProfile(true) with 114 native controls and in-memory file capture.
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('e53cb7d052203eb589b4ab320265c2d006a6d847ad938d4d2a297b1432dc1f39');
	});

	it('guards leases and mortgages whose earlier statutory rates differ from the installer', () => {
		expect(() => serialize(calculate({ [p + 'txtATC']: 'DS120', [p + 'txt12B']: '3000' }), now)).toThrow(/DS120/);
		expect(() => serialize(calculate({ [p + 'txtATC']: 'DS121', [p + 'txt12B']: '10000' }), now)).toThrow(/DS121/);
	});

	it('guards retirement, ambiguously encoded sections, unsupported ATCs and hidden payment details', () => {
		expect(serialize(calculate({ [p + 'txtForYr']: '2018' }), now)).toBeUndefined();
		for (const mode of ['B', 'C']) expect(() => serialize(calculate({ [p + 'optSection']: mode }), now)).toThrow(/constructive/i);
		expect(() => serialize(calculate({ [p + 'txtATC']: 'DS106' }), now)).toThrow(/DS106/);
		expect(() => serialize(calculate({ [p + 'txtNumber20']: 'RECEIPT' }), now)).toThrow(/payment details/i);
		expect(() => serialize(calculate({ [p + 'txt12H']: '45678912300001' }), now)).toThrow(/9 or 12 digits/i);
	});
});

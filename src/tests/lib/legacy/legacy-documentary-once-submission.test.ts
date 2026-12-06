import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeLegacyDocumentaryOnceSubmission as serialize } from '$lib/legacy/legacy-documentary-once-submission';

const p = 'frm2000OT:';
const date = { 'frm2000_OT:txtDateMonth': '03', 'frm2000_OT:txtDateDay': '07', 'frm2000_OT:txtDateYear': '2017' };
const record = (id: string, value: string) => `<div>${id}=${value}${id}=</div>`;
const field = (id: string, value: string) => record(p + id, value);
const calculate = (values: Record<string, string>) => getReturnExportValues('2000OT', { ...date, ...values });

describe('June 2006 Form 2000-OT submission encoding', () => {
	it('maps the physical property schedule and preserves the amended balance', () => {
		const result = serialize(calculate({
			[p + 'NatureOfTrans']: 'ordinary', [p + 'txtATC']: 'DO122', [p + 'AmendedRtn']: 'Y',
			[p + 'ClassRealProp']: '3', [p + 'txt12E']: '1000', [p + 'txtSched1A']: '850',
			[p + 'txtSched1B']: '1100', [p + 'txtSched2A']: '400', [p + 'txtSched2B']: '300',
			[p + 'txtLess']: '35', [p + 'txtTax19A']: '2', [p + 'opt21']: '2'
		}));
		expect(result).toMatchObject({ formCode: '2000OT', returnPeriod: '03072017V1' });
		for (const control of [
			field('txtATC', 'DS122'), record('AtcCode3', 'true'), field('NatureOfTrans_2', 'true'),
			field('ClassRealProp_3', 'true'), field('txtSched1A', '1,100.00'), field('txtSched1B', '300.00'),
			field('txtSched2A', '850.00'), field('txtSched2B', '400.00'), field('txtSched5A', '1,500.00'),
			field('txtTax13', '1,500.00'), field('txtTax16', '30.00'), field('txtTax20', '-3.00'), field('opt21:_2', 'true')
		]) expect(result?.xml).toContain(control);
	});

	it('preserves the native DS125 basis and refuses DS102 when tax changes', () => {
		const result = serialize(calculate({
			[p + 'NatureOfTrans']: 'shares', [p + 'txtATC']: 'DO125', [p + 'txt12G']: 'EXAMPLE CORP',
			[p + 'txt12H']: '123-456-789-00001', [p + 'txt12K']: '15000', [p + 'txt12L']: '170'
		}));
		for (const control of [
			field('txtATC', 'DS125'), record('AtcCode2', 'true'), field('opt12_2', 'true'),
			field('txt12H', '12345678900001'), field('txt12K', '0.00'), field('txtTax14', '170.00'),
			field('txtTax15', '0.5'), field('txtTax16', '85.00')
		]) expect(result?.xml).toContain(control);
		const par = { [p + 'NatureOfTrans']: 'shares', [p + 'txtATC']: 'DO102' };
		expect(serialize(calculate({ ...par, [p + 'txt12K']: '100' }))?.xml).toContain(field('txtTax16', '0.75'));
		expect(() => serialize(calculate({ ...par, [p + 'txt12K']: '200' }))).toThrow(/DO102/);
	});

	it('bounds the period and blocks populated payment details outside the package', () => {
		const property = { [p + 'NatureOfTrans']: 'capital', [p + 'txtATC']: 'DO122' };
		expect(serialize(calculate({ ...property, 'frm2000_OT:txtDateYear': '2018' }))).toBeUndefined();
		expect(serialize(calculate({ ...property, 'frm2000_OT:txtDateMonth': '02', 'frm2000_OT:txtDateDay': '30' }))).toBeUndefined();
		expect(() => serialize(calculate({ ...property, [p + 'txtDate22']: '2017-03-07' }))).toThrow(/payment details/i);
	});

	it('matches the complete clear-text package from the installed form', () => {
		// BIR-Form2000OT.hta SHA-256 7cfdc01174c6bd3086c343e1a6ba5b4036f90dc62c23868c3fe49d7adc903190.
		// Replay the original ATC list, DS125 selection, share calculations and
		// saveEncryptedProfile(true) with 78 controls and in-memory file capture.
		const result = serialize(calculate({
			[p + 'NatureOfTrans']: 'shares', [p + 'txtATC']: 'DO125', [p + 'txt12G']: 'EXAMPLE CORP',
			[p + 'txt12H']: '12345678900001', [p + 'txt12L']: '170.00'
		}));
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('130ac1e2a950ec9162c5e2f1100ec9c298d53267bf3975528d17be6b6c88510e');
	});
});

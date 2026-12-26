import { describe, expect, it } from 'vitest';
import { serializeMixedSubmission, supportsMixedSubmission } from '#lib/legacy/mixed-submission.ts';

const field = (name: string) => 'frm1702MX:' + name;
const values = (input: Record<string, string>) => Object.fromEntries(Object.entries(input).map(([key, value]) => [field(key), value]));
const record = (name: string, value: string | boolean) => `<div>${field(name)}=${value}${field(name)}=</div>`;

describe('mixed corporate RDO submissions', () => {
	it('emits all 20 Schedule 12 rows in order, including blank rows and the final TIN segment', () => {
		const xml = serializeMixedSubmission('1702MX', values({
			ddlPg1I2Date: '12', txtPg1I2YearEnd: '2017',
			txtPg8Sc12I1C1: 'First', txtPg8Sc12I20C2tin4: '00001', txtPg8Sc12I20C4: '1,200'
		}))!.xml;
		const names = Array.from(xml.matchAll(/<div>frm1702MX:txtPg8Sc12I(\d+)C1=/g), match => Number(match[1]));
		expect(names).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
		expect(xml).toContain(record('txtPg8Sc12I1C1', 'FIRST'));
		expect(xml).toContain(record('txtPg8Sc12I19C1', ''));
		expect(xml).toContain(record('txtPg8Sc12I20C2tin4', '00001'));
		expect(xml).toContain(record('txtPg8Sc12I20C4', '1200'));
	});

	it.each([
		['1702MX', '0925'],
		['1702MXv2018', '0925V1'],
		['1702MXv2018C', '0925V1']
	])('uses the installer filename period and fresh amendment suffix for %s', (formCode, returnPeriod) => {
		const payload = serializeMixedSubmission(formCode, values({
			ddlPg1I2Date: '09', txtPg1I2YearEnd: '2025', rdoPg1I3Amended: 'Y'
		}));
		expect(payload).toMatchObject({ formCode, returnPeriod });
		expect(payload?.xml).toContain(record('txtPg1I2YearEnd', '25'));
		expect(payload?.xml).toContain(record('rdoPg1I3AmendedYes', true));
		expect(payload?.xml.endsWith('All Rights Reserved BIR 2014.0')).toBe(true);
	});

	it('serializes RDO selection, uppercase text, escaped email, and unformatted amounts', () => {
		const xml = serializeMixedSubmission('1702MXv2018C', {
			...values({
				ddlPg1I2Date: '12', txtPg1I2YearEnd: '2025', txtPg1Pt1I7RDO: '043',
				txtPg1Pt1I9RegisteredName: 'Sample & Co.', txtPg2Sc2Itm1A: '(11,025.00)'
			}),
			txtEmail: 'test$tag@example.test'
		})?.xml ?? '';
		expect(xml).toContain(record('drpPg1Pt1I7RDO', '043'));
		expect(xml).toContain(record('txtPg1Pt1I9RegisteredName', 'SAMPLE & CO.'));
		expect(xml).toContain(record('txtPg1Pt1I12Email', 'test%24tag@example.test'));
		expect(xml).toContain(record('txtPg2Sc2Itm1A', '-11025.00'));
	});

	it('serializes active exempt and special-rate clone fields and radio states', () => {
		const xml = serializeMixedSubmission('1702MXv2018C', values({
			ddlPg1I2Date: '12', txtPg1I2YearEnd: '2025', rdoPg2I1: 'F',
			totalEXAttach: '1', totalSPAttach: '1',
			txtPg1EX1ScBI1: '12345', txtPg1SP1ScBI1: '200234',
			txtPg1EX2ScBI1: '67890'
		}))?.xml ?? '';
		const exempt = record('rdoPg1EX1Exempt', true);
		const special = record('rdoPg1SP1SpecialRate', true);
		expect(xml).toContain(exempt);
		expect(xml.indexOf(special)).toBeGreaterThan(xml.indexOf(exempt));
		expect(xml).toContain(record('txtPg1EX1ScBI1', '12345'));
		expect(xml).toContain(record('txtPg1SP1ScBI1', '200234'));
		expect(xml).not.toContain('frm1702MX:txtPg1EX2ScBI1=');
	});

	it('includes dynamic main and attachment detail rows in their installer tables', () => {
		const xml = serializeMixedSubmission('1702MXv2018C', values({
			ddlPg1I2Date: '12', txtPg1I2YearEnd: '2025', rdoPg2I1: 'F', totalEXAttach: '1',
			txtCtrmodalPg7Sc8: '1', txtPg2Sc3_1Col1: 'other credit', txtPg2Sc3_1Col2: '11', txtPg2Sc3_1Col4: '31',
			txtEX1CtrPg2MScDI17i: '1', txtPg2EX1ScDI17i_1Col1: 'utilities', txtPg2EX1ScDI17i_1Col2: '1,200'
		}))?.xml ?? '';
		expect(xml).toContain(record('txtPg2Sc3_1Col1', 'OTHER CREDIT'));
		expect(xml).toContain(record('txtPg2Sc3_1Col5', '42'));
		expect(xml).toContain(record('txtPg2Sc3_SubTotalCD', '42'));
		expect(xml).toContain(record('txtPg2EX1ScDI17i_1Col1', 'UTILITIES'));
		expect(xml).toContain(record('txtPg2EX1ScDI17i_1Col2', '1200'));
		expect(xml).toContain(record('txtPg2EX1ScDI17i_SubTotal', '1200'));
	});

	it.each(['1702MX', '1702MXv2018', '1702MXv2018C'])('excludes dormant attachment counters and rows on %s', code => {
		const xml = serializeMixedSubmission(code, values({
			ddlPg1I2Date: '12', txtPg1I2YearEnd: '2025', chkPg2Pt4I30MoreThanOne: 'N', rdoPg2I1: 'C',
			totalEXAttach: '1', totalSPAttach: '1', txtPg1EX1ScBI1: '1234', txtPg1SP1ScBI1: '5678'
		}))?.xml ?? '';
		expect(xml).toContain(record('totalEXAttach', '0'));
		expect(xml).toContain(record('totalSPAttach', '0'));
		expect(xml).not.toContain('frm1702MX:txtPg1EX1ScBI1=');
		expect(xml).not.toContain('frm1702MX:txtPg1SP1ScBI1=');
	});

	it('preserves imported legacy supplemental rows under their original numbered IDs', () => {
		const xml = serializeMixedSubmission('1702MX', values({
			ddlPg1I2Date: '12', txtPg1I2YearEnd: '2017', txtCtrmodalPg9Sc13I: '1',
			'txtPg9Sc13I4other-1': 'other income', 'txtPg9Sc13I4CA-1': '1,000'
		}))?.xml ?? '';
		expect(xml).toContain(record('txtPg9Sc13I4other-1', 'OTHER INCOME'));
		expect(xml).toContain(record('txtPg9Sc13I4CA-1', '1000'));
	});

	it('rejects orphaned supplemental counters and invalid active row counts', () => {
		const period = { ddlPg1I2Date: '12', txtPg1I2YearEnd: '2025' };
		expect(serializeMixedSubmission('1702MX', values({ ...period, txtCtrmodalPg9Sc13I: '1' }))).toBeUndefined();
		expect(serializeMixedSubmission('1702MXv2018C',
			values({ ...period, rdoPg2I1: 'F', totalEXAttach: '1000000' }))).toBeUndefined();
		expect(serializeMixedSubmission('1702MXv2018C',
			values({ ...period, txtCtrmodalPg7Sc8: '1000000' }))).toBeUndefined();
	});

	it('exposes only the three selectable mixed revisions', () => {
		expect(supportsMixedSubmission('1702MX')).toBe(true);
		expect(supportsMixedSubmission('1702MXv2018')).toBe(true);
		expect(supportsMixedSubmission('1702MXv2018C')).toBe(true);
		expect(supportsMixedSubmission('1702MXv2018Cxx')).toBe(false);
		expect(serializeMixedSubmission('1702MXv2018Cxx', {})).toBeUndefined();
	});
});

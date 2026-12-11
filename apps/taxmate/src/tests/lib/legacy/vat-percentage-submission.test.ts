import { describe, expect, it } from 'vitest';
import { getWithholdingAtcs } from '#lib/forms/withholding/withholding-definitions.ts';
import { serializeVatPercentageSubmission } from '#lib/legacy/vat-percentage-submission.ts';

const record = (id: string, value: string | number | boolean) => `<div>${id}=${value}${id}=</div>`;

describe('1600-PT and 1600-VT installer submission copies', () => {
	it.each(['1600PTv2018', '1600VTv2018'])('recreates the generated records for %s', (code) => {
		const p = 'frm' + code.slice(0, 6) + ':';
		const chosen = [...new Map(getWithholdingAtcs(code, 'G', { year: 2025, month: 10 })
			.map(option => [option.code, option])).values()].slice(0, 6);
		const values: Record<string, string> = {
			[p + 'txtYear']: '2025', [p + 'txtMonth']: '10', [p + 'optCategory']: 'G',
			[p + 'optWithheld']: 'Y', [p + 'optAmend']: 'Y', [p + 'txtRDOCode']: '044',
			[p + 'txtTaxpayerName']: 'Peña & Co', [p + 'dtSched:txtTin1']: '00123456700000',
			[p + 'dtSched:txtFullname1']: 'First Payee', [p + 'dtSched:amount1']: '9020.12',
			txtEmail: 'payee+test@example.com'
		};
		[...chosen].reverse().forEach(({ code: atc, rate }, index) => Object.assign(values, {
			[p + 'txtAtcCode' + (index + 1)]: atc, [p + 'txtTaxRate' + (index + 1)]: rate,
			[p + 'txtTaxBase' + (index + 1)]: '1234.56', [p + 'txtTaxbeWithHeld' + (index + 1)]: '123.45'
		}));
		const payload = serializeVatPercentageSubmission(code, values);
		expect(payload).toMatchObject({ formCode: code, returnPeriod: '102025' });
		const xml = payload?.xml ?? '';
		expect(xml.startsWith("<?xml version='1.0'?>    \n            <div>")).toBe(true);
		expect(xml).toContain(record(p + 'txtPg1I1Year', '25'));
		expect(xml).toContain(record(p + 'rdoPg1Pt1I6RDO', '044'));
		expect(xml).toContain(record(p + 'rdoPg1I2AmendedYes', true));
		expect(xml).toContain(record(p + 'txtPg1Pt1I7WithholdingAgentsName', 'PEÑA & CO'));
		expect(xml).toContain(record(p + 'txtPg1Pt1I11Email', 'payee+test@example.com'));
		expect(xml).toContain(record(p + 'txtAtcCd1', chosen[0].code));
		expect(xml).toContain(record(p + 'txtPg1P2TaxBase1', '1234.56'));
		expect(xml).toContain(record(p + 'txtTotalOtherTax', '123.45'));
		expect(xml.indexOf(record(p + 'txtAtcCd6', chosen[5].code))).toBeGreaterThan(xml.indexOf(record('hPartIITableSize', '')));
		expect(xml).toContain(record(p + 'Pg2Sc1Name1', 'FIRST PAYEE'));
		expect(xml).toContain(record(p + 'Pg2Sc1AmtOfIncPmt1', '9,020.12'));
		expect(xml.endsWith('All Rights Reserved BIR 2014.0')).toBe(true);
	});

	it('reports populated payee rows beyond the installer limit', () => {
		const p = 'frm1600PT:';
		expect(() => serializeVatPercentageSubmission('1600PTv2018', {
			[p + 'txtYear']: '2025', [p + 'txtMonth']: '10',
			[p + 'optWithheld']: 'Y', [p + '__rows:payees']: '6',
			[p + 'dtSched:txtFullname6']: 'Additional Payee'
		})).toThrow(/five payee rows/);
	});

	it('falls back to the catalog ATC when a saved row lacks an exact rate', () => {
		const code = '1600PTv2018';
		const p = 'frm1600PT:';
		const option = getWithholdingAtcs(code, 'G')[0];
		const result = serializeVatPercentageSubmission(code, {
			[p + 'txtYear']: '2025', [p + 'txtMonth']: '10', [p + 'optCategory']: 'G',
			[p + 'optWithheld']: 'Y', [p + 'txtAtcCode1']: option.code,
			[p + 'txtTaxRate1']: '-1', [p + 'txtTaxBase1']: '100.00'
		});
		expect(result?.xml).toContain(record(p + 'txtAtcCd1', option.code));
		expect(result?.xml).toContain(record(p + 'txtPg1P2TaxBase1', '100.00'));
	});
});

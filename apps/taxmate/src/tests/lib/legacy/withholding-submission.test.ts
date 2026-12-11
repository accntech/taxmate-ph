import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { serializeWithholdingSubmission } from '#lib/legacy/withholding-submission.ts';
import { getWithholdingAtcs } from '#lib/forms/withholding/withholding-definitions.ts';

function record(id: string, value: string | boolean): string {
	return `<div>${id}=${value}${id}=</div>`;
}

describe('withholding installer payloads', () => {
	it.each(['1601F', '1601FQ'])('exports canonical Schedule 1 codes without changing the saved %s draft', (code) => {
		const p = `frm${code}:`;
		const draft = {
			[p + 'optWithheld']: 'Y', [p + 'optRelief']: 'Y', [p + 'reliefDescription']: '2',
			[p + 'treaty:1:code']: ' n/a ', [p + 'treaty:1:atc']: 'wi202',
			[p + 'treaty:1:income']: '1000', [p + 'treaty:1:rate']: '5',
		};
		const result = serializeWithholdingSubmission(code, draft);
		expect(result?.xml).toContain(record('drpTreatyCode0', 'NA'));
		expect(result?.xml).toContain(record('drpATCCode0', 'WI202'));
		expect(draft[p + 'treaty:1:code']).toBe(' n/a ');
	});

	it.each([
		['0619E', '122025', 'txtTax18', 'fd53c1ef64a66f5715d90584f02774262b597525b023857df66ff38d3423a38a'],
		['0619F', '122025WF', 'txtTax19', '83da5c42f216879b099c1674b19423f1827f7cf76ed81b5b8cdc22573fd9a89e']
	])('matches the original RDO serializer replay for %s', (code, period, total, sha256) => {
		const p = `frm${code}:`;
		const result = serializeWithholdingSubmission(code, {
			[p + 'txtMonth']: '12', [p + 'txtYear']: '2025',
			[p + 'optAmend']: 'Y', [p + 'optWithheld']: 'N', [p + 'optCategory']: 'G',
			[p + 'txtRDOCode']: '044', [p + 'txtTaxpayerName']: 'PEÑA & CO',
			[p + 'txtTIN1']: '123', [p + 'txtTIN2']: '456', [p + 'txtTIN3']: '789',
			[p + 'txtBranchCode']: '00000', [p + 'txtLineBus']: 'SERVICES',
			[p + 'txtTaxTypeCode']: 'WF', [p + total]: '1234.56',
			txtEmail: 'report@example.test', ebirOnlineSecret: 'secret'
		});
		expect(result).toMatchObject({ formCode: code, returnPeriod: period });
		const expected = {
			txtMonth: '12', txtYear: '2025', txtDueMonth: '01', txtDueDay: '10', txtDueYear: '2026',
			'optAmend:Y': true, 'optAmend:N': false, 'optWithheld:Y': false, 'optWithheld:N': true,
			txtTaxTypeCode: code === '0619F' ? 'WF' : 'WE', txtRDOCode: '044',
			txtTaxpayerName: 'PEÑA & CO', 'optCategory:G': true, [total]: '1,234.56'
		};
		for (const [field, value] of Object.entries(expected))
			expect(result?.xml).toContain(record(p + field, value));
		expect(result?.xml).toContain(record('txtEmail', 'report@example.test'));
		expect(result?.xml).toContain(record('txtFinalFlag', '0'));
		expect(result?.xml).toContain(record('ebirOnlineSecret', ''));
		expect(result?.xml).not.toContain('=secret');
		expect(result?.xml).toMatch(/^<\?xml version='1\.0'\?>\n {12}<div>/);
		expect(result?.xml).toMatch(/\n {12}\n {12}All Rights Reserved BIR 2012\.0$/);
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex')).toBe(sha256);
	});

	it.each([['MC350', 143], ['MC351', 144]] as const)('encodes 0605 abatement ATC %s and MA at their packaged positions', (atc, index) => {
		const result = serializeWithholdingSubmission('0605', {
			'frm0605:txtATCCode': atc, 'frm0605:txtTaxTypeCode': 'MA'
		});
		expect(result?.xml).toContain(record('txtATCCode', atc));
		expect(result?.xml).toContain(record('txtTaxTypeCode', 'MA'));
		expect(result?.xml).toContain(record('AtcCode' + index, true));
		expect(result?.xml).toContain(record('TaxTypeCode40', true));
	});

	it('uses split dates and a Manila timestamp for a fresh 0605', () => {
		const result = serializeWithholdingSubmission('0605', {
			'frm0605:date': '2025-12-31', 'frm0605:dueDate': '2026-01-20',
			'frm0605:itemFiscalStartMonth': 'Calendar', 'frm0605:itemQuarter': '4',
			'frm0605:itemMannerOfPayment': 'Penalties', 'frm0605:itemModeOfPayment': 'Full payment',
			'frm0605:txtTaxTypeCode': 'IT', 'frm0605:txtATCCode': 'II011',
			txtEmail: 'report@example.test'
		}, new Date('2026-01-12T15:06:05Z'));
		expect(result).toMatchObject({ formCode: '0605', returnPeriod: '12312025230605' });
		for (const [id, value] of Object.entries({
			'frm0605:txtReturnPeriodMonth': '12', 'frm0605:txtReturnPeriodDay': '31',
			'frm0605:txtReturnPeriodYear': '2025', 'frm0605:txtDueDateYear': '2026',
			'frm0605:itemFiscalStartMonth:_1': true, itemQuarter_4: true,
			'frm0605:itemMannerOfPayment:_2': true, 'frm0605:itemModeOfPayment:_3': true,
			txtTaxTypeCode: 'IT', txtATCCode: 'II011', TaxTypeCode9: true
		})) expect(result?.xml).toContain(record(id, value));
	});

	it.each(['1604C', '1604CF', '1604E', '1604Ev2018', '1604F'])(
		'uses the annual period and original contact and remittance records for %s',
		(code) => {
			const p = `frm${code.replace('v2018', '').toLowerCase()}:`;
			const date = code === '1604Ev2018' ? 'txtSched1RemDate1' : 'txtSched1Date1';
			const result = serializeWithholdingSubmission(code, {
				[p + 'txtYear']: '2024', [p + 'txtRDOCode']: '044',
				[p + 'txtTaxpayerName']: 'PEÑA & CO', [p + 'optCategory']: 'P',
				[p + date]: '2024-02-10',
				txtEmail: 'report@example.test'
			});
			expect(result).toMatchObject({ formCode: code, returnPeriod: '2024' });
			const name = code === '1604E' ? 'txtAgentname' :
				code === '1604Ev2018' ? 'txtWthhldngAgntsNme' : 'registeredName';
			expect(result?.xml).toContain(record(p + name, 'PEÑA & CO'));
			expect(result?.xml).toContain(record(p + date, '02/10/2024'));
			expect(result?.xml).toContain(record('txtEmail', 'report@example.test'));
		}
	);


	it.each([
		['1601C', 'frm1601c:', '082017', 'j_id201', '08'],
		['1601Cv2018', 'frm1601c:', '082017', 'AmendedRtn_1', 'true'],
		['1602Qv2018', 'frm1602Q:', '2017Q3', 'qtr_3', 'true'],
		['1603', 'frm1603:', '2017Q3', 'txtMonth2', 'AUG'],
		['1603Qv2018', 'frm1603Q:', '2017Q3', 'optQuarter3', 'true'],
		['1606', 'frm1606:', '08122017_ABC123', 'txtTINS2', '456'],
	])('maps the installer period and controls for %s', (code, p, period, id, value) => {
		const result = serializeWithholdingSubmission(code, {
			[p + 'txtYear']: '2017', [p + 'txtMonth']: '08',
			[p + 'optQuarter']: 'Q3', [p + 'optAmend']: 'Y',
			[p + 'date']: '2017-08-12', [p + 'txtTCT']: 'ABC-123',
			[p + 'sellerTin']: '123-456-789-00123',
			txtEmail: 'report@example.test'
		});
		expect(result).toMatchObject({ formCode: code, returnPeriod: period });
		expect(result?.xml).toContain(record(p + id, value));
	});

	it('separates current-year and year-end adjustment controls for 1601C', () => {
		const p = 'frm1601c:';
		const result = serializeWithholdingSubmission('1601C', {
			[p + 'txtYear']: '2017', [p + 'txtMonth']: '08', [p + 'txtTax19']: '2000.00',
			[p + 'sched1:periodType0']: 'Y', [p + 'sched1:txtMonthYear0']: '2016',
			[p + 'sched1:txtTaxPaid0']: '2000.00', [p + 'sched1:txtAdjustments0']: '2000.00'
		});
		expect(result?.xml).toContain(record(p + 'SectionA:SelMonthYear1_2', true));
		expect(result?.xml).toContain(record(p + 'SectionA:TxtTaxPaidRadio1', '2,000.00'));
		expect(result?.xml).toContain(record(p + 'SectionA:TxtFromYearEndRadio1', '2,000.00'));
		expect(result?.xml).toContain(record(p + 'SectionA:TxtCurrentYearRadio1', '0.00'));
		expect(result?.xml).toContain(record(p + 'txtTax26', '2,000.00'));
	});


	it.each([
		['1600', 'frm1600:', '082017', 'WV040', 'txtAtcCd1'],
		['1600WP', 'frm1600WP:', '08122017', 'WB193', 'txtAtcCode1'],
		['1601E', 'frm1601E:', '082017', 'WC010', 'txtAtcCd1'],
		['1601F', 'frm1601F:', '082017', 'WI202', 'txtAtcCode1'],
		['1601FQ', 'frm1601FQ:', '2017Q3', 'WI226', 'txtAtcCode1']
	])('serializes generated calculation controls for %s', (code, p, period, atc, id) => {
		const result = serializeWithholdingSubmission(code, {
			[p + 'txtYear']: '2017', [p + 'txtMonth']: '08',
			[p + 'optQuarter']: 'Q3', [p + 'date']: '2017-08-12',
			[p + 'optWithheld']: 'Y', [p + 'optCategory']: 'P',
			[p + 'txtAtcCode3']: atc, [p + 'txtTaxBase3']: '10000.00',
			[p + 'txtTaxbeWithHeld3']: '1000.00',
			txtEmail: 'report@example.test'
		});
		expect(result).toMatchObject({ formCode: code, returnPeriod: period });
		expect(result?.xml).toContain(record(p + id, atc));
		expect(result?.xml).toContain(record(p + 'txtTaxBase1', '10,000.00'));
		expect(result?.xml).toContain(record(p + 'txtTaxbeWithHeld1', '1,000.00'));
	});

	it('orders regular ATCs in installer order and resolves exact and fallback payee rates', () => {
		const p = 'frm1600:';
		const catalog = getWithholdingAtcs('1600', 'P');
		const first = catalog.find(option => option.code === 'WV040')!;
		const second = catalog.find(option => option.code === 'WV050')!;
		const result = serializeWithholdingSubmission('1600', {
			[p + 'txtYear']: '2017', [p + 'txtMonth']: '08', [p + 'optWithheld']: 'Y', [p + 'optCategory']: 'P',
			[p + 'txtAtcCode1']: second.code, [p + 'txtTaxRate1']: second.rate,
			[p + 'txtAtcCode2']: first.code, [p + 'txtTaxRate2']: first.rate,
			[p + 'dtSched:drpAtcCode1']: first.code, [p + 'dtSched:txtRatePercent1']: first.rate,
			[p + 'dtSched:drpAtcCode2']: second.code, [p + 'dtSched:txtRatePercent2']: '-1'
		});
		expect(result?.xml).toContain(record(p + 'txtAtcCd1', first.code));
		expect(result?.xml).toContain(record(p + 'txtAtcCd2', second.code));
		expect(result?.xml).toContain(record(p + 'dtSched:naturePayment1', first.description));
		expect(result?.xml).toContain(record(p + 'dtSched:naturePayment2', second.description));
	});

	it('rejects a populated eleventh payee row', () => {
		const p = 'frm1600:';
		expect(() => serializeWithholdingSubmission('1600', {
			[p + 'txtYear']: '2017', [p + 'txtMonth']: '08', [p + 'optWithheld']: 'Y',
			[p + '__rows:payees']: '11', [p + 'dtSched:txtFullname11']: 'ADDITIONAL PAYEE'
		})).toThrow(/supports ten payee rows/);
	});

	it('serializes the original 1602 Section B selector and calculation records', () => {
		const p = 'frm1602:';
		const result = serializeWithholdingSubmission('1602', {
			[p + 'txtYear']: '2017', [p + 'txtMonth']: '08', [p + 'optWithheld']: 'Y',
			[p + 'optRelief']: 'Y', [p + 'reliefDescription']: 'International Tax Treaty',
			[p + 'txt27']: 'JP', [p + 'txt27A']: 'WC161',
			[p + 'txt27B']: '1000.00', [p + 'txt27C']: '8', [p + 'txt27D']: '80.00',
			txtEmail: 'report@example.test'
		});
		expect(result).toMatchObject({ formCode: '1602', returnPeriod: '082017' });
		expect(result?.xml).toContain(record(p + 'MonthEnd', '08'));
		expect(result?.xml).toContain(record(p + 'lstSpecialTax', '2'));
		expect(result?.xml).toContain(record('drpTreatyCodeSecB0', 'JP'));
		expect(result?.xml).toContain(record('drpATCCodeSecB0', 'WC161'));
		expect(result?.xml).toContain(record('txtReqWithheldSecB0', '80.00'));
	});

	it('leaves unsupported form revisions without a payload', () => {
		expect(serializeWithholdingSubmission('1601EQ', {})).toBeUndefined();
		expect(serializeWithholdingSubmission('unknown', {})).toBeUndefined();
	});
});

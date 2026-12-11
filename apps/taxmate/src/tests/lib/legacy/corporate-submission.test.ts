import { describe, expect, it } from 'vitest';
import { corporateIncomeForms, getCorporateIncomeForm } from '#lib/forms/corporate-income/index.ts';
import { serializeCorporateSubmission, supportsCorporateSubmission } from '#lib/legacy/corporate-submission.ts';

describe('corporate submission serialization', () => {
	it.each(['1702Q', '1702Qv2008C', '1702Qv2018C'])('uses the installer filename identity for %s', (code) => {
		const form = getCorporateIncomeForm(code)!;
		const values = { [form.year]: '2025', txtEmail: 'payer@example.test', txtFinalFlag: '0' };
		if (form.quarter) values[form.quarter] = 'Q2';
		if (form.month) values[form.month] = '03';

		expect(supportsCorporateSubmission(code)).toBe(true);
		expect(serializeCorporateSubmission(code, values)).toMatchObject({
			formCode: code,
			returnPeriod: form.quarter ? '2025Q2' : '032025'
		});
	});

	it.each(corporateIncomeForms.filter(({ code }) => code.startsWith('1702MX')).map(({ code }) => code))(
		'keeps the unverified %s annual layout unavailable',
		(code) => {
			expect(supportsCorporateSubmission(code)).toBe(false);
			expect(serializeCorporateSubmission(code, {})).toBeUndefined();
		}
	);

	it.each(['1702EXv2018', '1702EXv2018C'])('uses saved annual period and installer control values for %s', (code) => {
		const form = getCorporateIncomeForm(code)!;
		const payload = serializeCorporateSubmission(code, {
			[form.year]: '2025',
			[form.month!]: '03',
			'frm1702EX:hdnPg1Pt1I7RDO': '040',
			'frm1702EX:txtPg1Pt1I8RegisteredName': 'Acme & Co.',
			'frm1702EX:txtPg1Pt1I10DateofIncorporation': '2020-01-02',
			txtEmail: 'a+b@example.test',
			txtFinalFlag: '0'
		});
		expect(payload?.returnPeriod).toBe('032025');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg1I2YearEnd=25frm1702EX:txtPg1I2YearEnd=</div>');
		expect(payload?.xml).toContain('<div>frm1702EX:rdoPg1Pt1I7RDO=040frm1702EX:rdoPg1Pt1I7RDO=</div>');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg1Pt1I8RegisteredName=ACME & CO.frm1702EX:txtPg1Pt1I8RegisteredName=</div>');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg1Pt1I10DateofIncorporation=01/02/2020frm1702EX:txtPg1Pt1I10DateofIncorporation=</div>');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg1Pt1I12Email=a+b@example.testfrm1702EX:txtPg1Pt1I12Email=</div>');
	});

	it.each(['1702RTv2018', '1702RTv2018C'])('keeps additional tax credits in the %s upload', (code) => {
		const form = getCorporateIncomeForm(code)!;
		const payload = serializeCorporateSubmission(code, {
			[form.year]: '2025',
			[form.month!]: '12',
			'frm1702RT:txtRDO': '040',
			'frm1702RT:txtPg2Pt4I54CtrModal': '1',
			'frm1702RT:txtPg2Pt4I54.1C1': 'Credit',
			'frm1702RT:txtPg2Pt4I54.1C2': '1234',
			txtEmail: 'a@example.test',
			txtFinalFlag: '0'
		});

		expect(payload?.returnPeriod).toBe('122025');
		expect(payload?.xml).toContain('<div>frm1702RT:drpPg1Pt1I7RDOCode=040frm1702RT:drpPg1Pt1I7RDOCode=</div>');
		expect(payload?.xml).toContain('<div>frm1702RT:txtPg2Pt4I54.1C1=Creditfrm1702RT:txtPg2Pt4I54.1C1=</div>');
		expect(payload?.xml).toContain('<div>frm1702RT:txtPg2Pt4I54.1C2=1,234frm1702RT:txtPg2Pt4I54.1C2=</div>');
	});

	it('serializes supplemental schedule controls from the original 1702EX generator', () => {
		const payload = serializeCorporateSubmission('1702EX', {
			'frm1702EX:txtPg1I2YearEnd': '2025',
			'frm1702EX:ddlPg1I2Date': '12',
			Pg7S9Pt2PopLength: '2',
			'frm1702EX:txtPg7Sc9I5DescriptionofPropertyC_5': 'Office',
			'frm1702EX:txtPg7Sc9I8ActualAmountC_5': '12,345'
		});

		expect(payload?.returnPeriod).toBe('122025');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg1I2YearEnd=2025frm1702EX:txtPg1I2YearEnd=</div>');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg7Sc9I5DescriptionofPropertyC_5=OFFICEfrm1702EX:txtPg7Sc9I5DescriptionofPropertyC_5=</div>');
		expect(payload?.xml).toContain('<div>frm1702EX:txtPg7Sc9I8ActualAmountC_5=12345frm1702EX:txtPg7Sc9I8ActualAmountC_5=</div>');
	});

	it('serializes supplemental dates and numeric values for the original 1702RT', () => {
		const payload = serializeCorporateSubmission('1702RT', {
			'frm1702RT:txtPg1I2Year': '2025',
			'frm1702RT:ddlPg1I2Month': '12',
			'frm1702RT:txtCtrmodalPg8Sc12III': '1',
			'frm1702RT:txtPg8Sc12I13CADate1': '2025-02-01',
			'frm1702RT:txtPg8Sc12I14CA-1': '1,234'
		});

		expect(payload?.returnPeriod).toBe('122025');
		expect(payload?.xml).toContain('<div>frm1702RT:txtPg1I2Year=2025frm1702RT:txtPg1I2Year=</div>');
		expect(payload?.xml).toContain('<div>frm1702RT:txtPg8Sc12I13CADate1=02/01/2025frm1702RT:txtPg8Sc12I13CADate1=</div>');
		expect(payload?.xml).toContain('<div>frm1702RT:txtPg8Sc12I14CA-1=1234frm1702RT:txtPg8Sc12I14CA-1=</div>');
	});

	it('serializes the later hidden duplicate telephone control as empty', () => {
		const payload = serializeCorporateSubmission('1702Qv2018C', {
			'frm1702q:txtYrEndYear': '2025',
			'frm1702q:rbQuarter': '2',
			'frm1702q:txtTelNum': '71234567'
		});

		const values = [...(payload?.xml ?? '').matchAll(/<div>frm1702q:txtTelNum=(.*?)frm1702q:txtTelNum=<\/div>/g)];
		expect(values.map((match) => match[1])).toEqual(['71234567', '']);
	});

	it('uses the revised quarterly installer radio IDs and the two-digit fiscal year', () => {
		const payload = serializeCorporateSubmission('1702Qv2018C', {
			'frm1702q:txtYrEndYear': '2025',
			'frm1702q:rbQuarter': 'Q2',
			txtEmail: 'a@example.test',
			txtFinalFlag: '2'
		});

		expect(payload?.xml).toContain('<div>frm1702q:txtYrEndYear=25frm1702q:txtYrEndYear=</div>');
		expect(payload?.xml).toContain('<div>frm1702q:rbQuarter_1=falsefrm1702q:rbQuarter_1=</div>');
		expect(payload?.xml).toContain('<div>frm1702q:rbQuarter_2=truefrm1702q:rbQuarter_2=</div>');
		expect(payload?.xml).toContain('<div>txtFinalFlag=2txtFinalFlag=</div>');
		expect(payload?.xml).not.toContain('<div>frm1702q:rbQuarter=');
	});
});

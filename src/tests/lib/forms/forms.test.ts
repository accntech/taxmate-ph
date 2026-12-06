import { describe, expect, it } from 'vitest';
import { getFormDefinition, listForms } from '$lib/forms';

describe('form metadata', () => {
	it('lists all 79 selectable versions and preserves the first migrated form', () => {
		const forms = listForms();
		expect(forms).toHaveLength(79);
		expect(new Set(forms.map(form => form.code)).size).toBe(79);
		expect(listForms()[0].code).toBe('1601EQ');
		expect(listForms().every(form => form.status === 'ready')).toBe(true);
	});

	it.each([
		'1704', '1706', '1707', '1707v2018', '1707v2021', '1707A', '1707Av2021',
		'1800', '1800v2018', '1801', '1801v2018', '2000', '2000v2018', '2000OT', '2000OTv2018',
		'2200A', '2200Av2020', '2200AN', '2200ANv2018', '2200Cv2018', '2200M', '2200Mv2018',
		'2200P', '2200Pv2020', '2200S', '2200T', '2200Tv2020'
	])('exposes a preparation definition and registered TIN for %s', code => {
		const form = getFormDefinition(code);
		expect(form).toMatchObject({ code, status: 'ready', submission: 'local-only' });
		expect(form?.fields.some(field => field.profileKey === 'tin1')).toBe(true);
	});

	it.each([
		['2550M', 'Value-Added Tax'], ['2550Q', 'Value-Added Tax'], ['2550Qv2024', 'Value-Added Tax'],
		['2551', 'Percentage Tax'], ['2551Qv2018', 'Percentage Tax'], ['2551M', 'Percentage Tax'],
		['2552', 'Percentage Tax'], ['2552v2018', 'Percentage Tax'], ['2553', 'Percentage Tax']
	])('registers %s with an editable return definition', (code, category) => {
		const form = getFormDefinition(code);
		expect(form).toMatchObject({ code, category, status: 'ready' });
		expect(form?.fields.some(field => field.profileKey === 'tin1')).toBe(true);
	});

	it('defines the required legacy field ids for the 1601EQ vertical slice', () => {
		expect(getFormDefinition('1601EQ')?.fields.map((field) => field.id)).toEqual([
			'frm1601EQ:txtYear',
			'frm1601EQ:optQuarter',
			'frm1601EQ:optAmendedReturn',
			'frm1601EQ:optTaxesWithheld',
			'frm1601EQ:txtSheetsAttached',
			'frm1601EQ:txtTIN1',
			'frm1601EQ:txtTIN2',
			'frm1601EQ:txtTIN3',
			'frm1601EQ:txtBranchCode',
			'frm1601EQ:txtRDOCode',
			'frm1601EQ:txtTaxpayerName',
			'frm1601EQ:txtAddress',
			'frm1601EQ:txtAddress2',
			'frm1601EQ:txtZipCode',
			'frm1601EQ:txtTelNum',
			'frm1601EQ:optCategory',
			'txtEmail',
			'frm1601EQ:txtATC13',
			'frm1601EQ:txtTaxBase13',
			'frm1601EQ:txtTaxRate13',
			'frm1601EQ:txtTaxWithheld13',
			'frm1601EQ:txtATC14',
			'frm1601EQ:txtTaxBase14',
			'frm1601EQ:txtTaxRate14',
			'frm1601EQ:txtTaxWithheld14',
			'frm1601EQ:txtATC15',
			'frm1601EQ:txtTaxBase15',
			'frm1601EQ:txtTaxRate15',
			'frm1601EQ:txtTaxWithheld15',
			'frm1601EQ:txtATC16',
			'frm1601EQ:txtTaxBase16',
			'frm1601EQ:txtTaxRate16',
			'frm1601EQ:txtTaxWithheld16',
			'frm1601EQ:txtATC17',
			'frm1601EQ:txtTaxBase17',
			'frm1601EQ:txtTaxRate17',
			'frm1601EQ:txtTaxWithheld17',
			'frm1601EQ:txtATC18',
			'frm1601EQ:txtTaxBase18',
			'frm1601EQ:txtTaxRate18',
			'frm1601EQ:txtTaxWithheld18',
			'frm1601EQ:txtTotalTaxesWithheld',
			'frm1601EQ:txtRemittanceFirstMonth',
			'frm1601EQ:txtRemittanceSecondMonth',
			'frm1601EQ:txtTaxRemittedPreviousReturn',
			'frm1601EQ:txtOverremittancePreviousQuarter',
			'frm1601EQ:txtTotalRemittances',
			'frm1601EQ:txtTaxStillDue',
			'frm1601EQ:txtSurcharge',
			'frm1601EQ:txtInterest',
			'frm1601EQ:txtCompromise',
			'frm1601EQ:txtTotalPenalties',
			'frm1601EQ:txtTotalAmountDue'
		]);
	});
});

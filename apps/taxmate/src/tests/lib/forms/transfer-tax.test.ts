import { describe, expect, it } from 'vitest';
import { businessTaxSectionRows, getBusinessTaxForm, validateBusinessTax, visibleBusinessTaxEditorSections } from '#lib/forms/business-tax/index.ts';
import { type Values } from '#lib/forms/business-tax/types.ts';

function transfer(code: string) {
	const form = getBusinessTaxForm(code);
	expect(form, code).toBeDefined();
	return form!;
}

describe('transfer tax revisions', () => {
	it.each([
		['1800v2018', 'frm1800v2018:txtNumber20', 'frm1800v2018:taxAgentNumber'],
		['1801v2018', 'frm1801v2018:cashNum', 'frm1801v2018:taxAgentNumber']
	])('keeps %s payment fields on the workpaper and retires the standalone editor page', (code, paymentKey, agentKey) => {
		const form = transfer(code);
		const payment = form.sections.find(section => section.title.includes('Details of payment'))!;
		expect(payment.rows?.[0].map(field => field.id)).toContain(paymentKey);
		const editor = visibleBusinessTaxEditorSections(form, form.calculate({}));
		expect(editor).not.toContain(payment);
		expect(editor.find(section => section.fields.some(field => field.id === agentKey))?.page).toBe('1');
	});

	it.each([
		['1800', '2', '3', 'frm1800:txtDonee1Name', 'frm1800:txt21A'],
		['1800v2018', '5', '5', 'frm1800v2018:txtDoneeNameA', 'frm1800v2018:txtDeductionTitle28']
	])('uses named %s drawers while preserving stable donee and deduction keys', (code, doneeSlots, deductionSlots, doneeKey, deductionKey) => {
		const form = transfer(code);
		const donees = form.sections.find(section => businessTaxSectionRows(section).flat().some(field => field.id === doneeKey))!;
		const deductions = form.sections.find(section => businessTaxSectionRows(section).flat().some(field => field.id === deductionKey))!;
		expect(donees.editorDrawer).toMatchObject({ itemLabel: 'donee', fixedSlots: true });
		expect(deductions.editorDrawer).toMatchObject({ itemLabel: 'deduction', fixedSlots: true });
		expect(donees.repeat?.printRows).toBe(Number(doneeSlots));
		expect(deductions.repeat?.printRows).toBe(Number(deductionSlots));
	});

	it.each([
		['1800', 'July 1999 (ENCS)', undefined],
		['1800v2018', 'January 2018 (ENCS)', undefined],
		['1801', 'July 2003 (ENCS)', undefined],
		['1801v2018', 'January 2018 (ENCS)', undefined]
	])('has a separate definition for %s', (code, revision, submission) => {
		const definition = transfer(code);
		expect(definition).toMatchObject({ revision, category: 'Transfer Tax' });
		expect(definition.submission).toBe(submission);
	});

	it('calculates the historical donor rate separately for strangers and relatives', () => {
		const form = transfer('1800');
		const values = form.calculate({
			'frm1800:scheduleA:1:stranger': '50000',
			'frm1800:scheduleA:1:relative': '300000'
		});
		expect(values['frm1800:totalStranger']).toBe('50000.00');
		expect(values['frm1800:totalRelative']).toBe('300000.00');
		expect(values['frm1800:txt25A']).toBe('15000.00');
		expect(values['frm1800:txt25B']).toBe('6000.00');
		expect(values[form.amount]).toBe('21000.00');
	});

	it('applies one annual exemption across current and prior gifts, and uses amendment payments conditionally', () => {
		const form = transfer('1800v2018');
		const base: Values = {
			'frm1800v2018:scheduleA:1:fmv': '300000',
			'frm1800v2018:TotalPriorNetGifts': '150000',
			'frm1800v2018:TaxCredit17C': '1000',
			'frm1800v2018:AmendedRtn': 'N'
		};
		expect(form.calculate(base)[form.amount]).toBe('12000.00');
		expect(form.calculate({ ...base, 'frm1800v2018:AmendedRtn': 'Y' })[form.amount]).toBe('11000.00');
		expect(form.output?.(form.calculate(base))['frm1800v2018:TaxCredit17C']).toBe('');
		expect(form.calculate({ 'frm1800v2018:scheduleA:1:fmv': '200000' })[form.amount]).toBe('0.00');
	});

	it('uses the statutory estate tax brackets for the July 2003 revision', () => {
		const form = transfer('1801');
		const values = form.calculate({
			'frm1801:schedule1:1:exclusive': '2000000',
			'frm1801:txtDateYear': '2017',
			'frm1801:txt25': '1000000'
		});
		expect(values['frm1801:totalSch1AmountExc']).toBe('2000000.00');
		expect(values['frm1801:txt30']).toBe('1000000.00');
		expect(values[form.amount]).toBe('55000.00');
	});

	it('applies the TRAIN standard deduction and excludes inactive installments', () => {
		const form = transfer('1801v2018');
		const base: Values = {
			'frm1801v2018:schedule1:1:exclusive': '6000000',
			'frm1801v2018:txtDateYear': '2024',
			'frm1801v2018:categoryNonResident': 'N',
			'frm1801v2018:txtInstallment': '20000',
			'frm1801v2018:instGranted': 'N'
		};
		expect(form.calculate(base)[form.amount]).toBe('60000.00');
		expect(form.calculate({ ...base, 'frm1801v2018:instGranted': 'Y' })[form.amount]).toBe('40000.00');
	});

	it('uses a lower standard deduction and omits family-home deduction for a nonresident alien', () => {
		const form = transfer('1801v2018');
		const values = form.calculate({
			'frm1801v2018:categoryNonResident': 'Y',
			'frm1801v2018:familyHome:1:exclusive': '2000000',
			'frm1801v2018:txtFamDed_C': '2000000'
		});
		expect(form.calculate({})[form.amount]).toBe('');
		expect(values['frm1801v2018:txtStandardDed_C']).toBe('500000.00');
		expect(values[form.amount]).toBe('90000.00');
		expect(form.output?.(values)['frm1801v2018:txtFamDed_C']).toBe('');
	});

	it('rejects incomplete asset values and allocations with mismatched valuations', () => {
		const form = transfer('1801v2018');
		const validValue = {
			'frm1801v2018:schedule1:1:location': 'Test lot',
			'frm1801v2018:schedule1:1:assessor': '1000000',
			'frm1801v2018:schedule1:1:zonal': '1500000'
		};
		expect(validateBusinessTax(form, validValue)).toHaveProperty(['frm1801v2018:schedule1:1:exclusive']);
		expect(validateBusinessTax(form, {
			...validValue, 'frm1801v2018:schedule1:1:exclusive': '1000000'
		})).toHaveProperty(['frm1801v2018:schedule1:1:exclusive']);
		expect(validateBusinessTax(form, {
			...validValue, 'frm1801v2018:schedule1:1:exclusive': '500000',
			'frm1801v2018:schedule1:1:conjugal': '1000000'
		})).not.toHaveProperty(['frm1801v2018:schedule1:1:exclusive']);
	});

	it('requires a valid named legacy donee distinct from the donor', () => {
		const form = transfer('1800');
		const donor = {
			'frm1800:txtDonorTIN1': '012', 'frm1800:txtDonorTIN2': '345',
			'frm1800:txtDonorTIN3': '678', 'frm1800:txtDonorBranchCode': '00001'
		};
		expect(validateBusinessTax(form, donor)).toHaveProperty(['frm1800:txtDonee1TIN1']);
		const donee = {
			'frm1800:txtDonee1TIN1': '012', 'frm1800:txtDonee1TIN2': '345', 'frm1800:txtDonee1TIN3': '678',
			'frm1800:txtDonee1BranchCode': '00001', 'frm1800:txtDonee1Name': 'Donee', 'frm1800:txtRelationshipDonee1': 'Child'
		};
		expect(validateBusinessTax(form, { ...donor, ...donee })).toHaveProperty(['frm1800:txtDonee1TIN1']);
		expect(validateBusinessTax(form, { ...donor, ...donee, 'frm1800:txtDonee1TIN1': '024' }))
			.not.toHaveProperty(['frm1800:txtDonee1TIN1']);
	});

	it('requires the historical executor’s address and a TIN distinct from the estate', () => {
		const form = transfer('1801');
		const filing = {
			'frm1801:txtTIN1': '001', 'frm1801:txtTIN2': '234', 'frm1801:txtTIN3': '567',
			'frm1801:txtTINE1': '001', 'frm1801:txtTINE2': '234', 'frm1801:txtTINE3': '567',
			'frm1801:txtBranchCodeE': '00001'
		};
		expect(validateBusinessTax(form, filing)).toHaveProperty(['frm1801:txtRAddress']);
		expect(validateBusinessTax(form, filing)).toHaveProperty(['frm1801:txtTINE1']);
	});

	it('reports impossible event dates and rejects an out-of-period donor revision', () => {
		const form = transfer('1800v2018');
		expect(validateBusinessTax(form, {
			'frm1800v2018:txtMonth': '02', 'frm1800v2018:txtDate': '30', 'frm1800v2018:txtYear': '2024'
		})).toHaveProperty(['frm1800v2018:txtMonth']);
		expect(validateBusinessTax(form, {
			'frm1800v2018:txtMonth': '12', 'frm1800v2018:txtDate': '31', 'frm1800v2018:txtYear': '2017'
		})).toHaveProperty(['frm1800v2018:txtMonth']);
	});
});

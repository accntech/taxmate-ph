import { describe, expect, it } from 'vitest';
import { getBusinessTaxForm, validateBusinessTax, visibleBusinessTaxEditorSections } from '#lib/forms/business-tax/index.ts';

describe('documentary stamp tax', () => {
	it.each(['2000', '2000v2018', '2000OT', '2000OTv2018'])('hides payment references from the %s editor and retains their workpaper fields', code => {
		const form = getBusinessTaxForm(code)!;
		const payment = form.sections.find(section => section.title === 'Details of payment')!;
		expect(payment.rows?.[0].map(field => field.id)).toContain(code.startsWith('2000OT') ? 'frm2000OT:txtAgency22' : 'frm2000:txtAgency20');
		expect(visibleBusinessTaxEditorSections(form, form.calculate({}))).not.toContain(payment);
	});

	it('rejects a legacy metered entry with only inclusive dates', () => {
		const form = getBusinessTaxForm('2000')!;
		const values = { 'frm2000:optSection': 'B', dstLegacyMeterRows: '1', dstMeterFrom1: '01/2017', dstMeterTo1: '02/2017' };
		expect(validateBusinessTax(form, values).drpSched1ATC1).toBe('Choose an ATC to start.');
	});

	it('allows continuation after each of the four revised monthly three-slot schedules', () => {
		const form = getBusinessTaxForm('2000v2018')!;
		const schedules = form.sections.filter(section => section.repeat);
		expect(schedules).toHaveLength(4);
		for (const schedule of schedules) {
			expect(schedule.repeat).toMatchObject({ printRows: 3, editorContinuation: true });
		}
		const values = form.calculate({
			'frm2000:txtYear': '2025', 'frm2000:txtMonth': '07', 'frm2000:optMode': 'Mode2',
			dstStampRows: '4', drpATCCode3: 'DS101', 'frm2000:sched1:txtTaxBase3': '10000',
			dstSchedule2Rows: '4', 'frm2000:sched2:txtAmountPaid3': '10'
		});
		expect(values['frm2000:txtTax14']).toBe('75.00');
		expect(values['frm2000:txtTax15B']).toBe('10.00');
	});

	it.each([
		['2000', 'dstLegacyMeterRows', 5],
		['2000OTv2018', 'dstOnceRealRows', 5],
		['2000OTv2018', 'dstOnceSharesRows', 3]
	])('allows %s entries to continue after the %s main slots', (code, key, printRows) => {
		const form = getBusinessTaxForm(code)!;
		const schedule = form.sections.find(section => section.repeat?.countKey === key);
		expect(schedule?.repeat).toMatchObject({ printRows, editorContinuation: true });
	});

	it('uses the CMEPA rate from July 2025 for original issue of shares', () => {
		const form = getBusinessTaxForm('2000v2018')!;
		const values = { 'frm2000:txtYear': '2025', 'frm2000:optMode': 'Mode2', dstStampRows: '1', drpATCCode0: 'DS101', 'frm2000:sched1:txtTaxBase0': '10000' };
		expect(form.calculate({ ...values, 'frm2000:txtMonth': '06' })['frm2000:txtTax14']).toBe('100.00');
		expect(form.calculate({ ...values, 'frm2000:txtMonth': '07' })['frm2000:txtTax14']).toBe('75.00');
	});

	it('computes the 2018 one-time real property tax from the highest applicable value', () => {
		const form = getBusinessTaxForm('2000OTv2018')!;
		const values = form.calculate({ 'frm2000OT:ATC': 'DO122', 'frm2000OT:rbTransNature': 'capital', dstOnceRealRows: '1',
			'frm2000OT:sched1A:txtFMVCol10': '100000', 'frm2000OT:sched1A:txtFMVCol20': '150001',
			'frm2000OT:Sched2:txtGrossSellingPrice': '130000' });
		expect(values['frm2000OT:txtTax15']).toBe('150001.00');
		expect(values['frm2000OT:txtTax17']).toBe('2265.00');
	});

	it('keeps prior payment in a legacy amended draft and excludes it when switched off', () => {
		const form = getBusinessTaxForm('2000OT')!;
		const values = { 'frm2000OT:txt12K': '10000', 'frm2000OT:NatureOfTrans': 'shares', 'frm2000OT:txtATC': 'DO102', 'frm2000OT:txtLess': '10' };
		expect(form.calculate({ ...values, 'frm2000OT:AmendedRtn': 'Y' })[form.amount]).toBe('27.50');
		const original = form.calculate({ ...values, 'frm2000OT:AmendedRtn': 'N' });
		expect(original[form.amount]).toBe('37.50');
		expect(original['frm2000OT:txtLess']).toBe('10');
	});

	it('keeps an inactive legacy metering schedule out of the constructive-affixture total', () => {
		const form = getBusinessTaxForm('2000')!;
		const values = form.calculate({ 'frm2000:optSection': 'A', 'frm2000:txtATC': 'DS101', 'frm2000:txt12B': '10000',
			'dstLegacyMeterRows': '1', drpSched1ATC1: 'DS105', txtTaxBase1: '50' });
		expect(values[form.amount]).toBe('50.00');
	});
});

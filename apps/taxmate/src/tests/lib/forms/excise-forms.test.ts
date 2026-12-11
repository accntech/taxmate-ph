import { describe, expect, it } from 'vitest';
import { getFormDefinition } from '#lib/forms/index.ts';
import { getBusinessTaxForm } from '#lib/forms/business-tax/index.ts';

const revisions = [
	['2200A', '2200-A', 'April 2014 (ENCS)'],
	['2200Av2020', '2200-A', 'January 2020 (ENCS)'],
	['2200AN', '2200-AN', 'October 2002 (ENCS)'],
	['2200ANv2018', '2200-AN', 'January 2018 (ENCS)'],
	['2200Cv2018', '2200-C', 'January 2018'],
	['2200M', '2200-M', 'October 2002 (ENCS)'],
	['2200Mv2018', '2200-M', 'January 2018 (ENCS)'],
	['2200P', '2200-P', 'September 2005 (ENCS)'],
	['2200Pv2020', '2200-P', 'January 2020 (ENCS)'],
	['2200S', '2200-S', 'January 2018'],
	['2200T', '2200-T', 'April 2014 (ENCS)'],
	['2200Tv2020', '2200-T', 'January 2020 (ENCS)']
];

describe('excise tax revisions shipped in eBIRForms 7.9.6.2', () => {
	it.each(revisions)('registers %s as a distinct workpaper', (code, formNumber, revision) => {
		expect(getFormDefinition(code)).toMatchObject({
			code, category: 'Excise Tax', status: 'ready'
		});
		expect(getBusinessTaxForm(code)).toMatchObject({ code, formNumber, revision });
		const background = getBusinessTaxForm(code)?.sections.find(section => section.fields.some(field => field.profileKey));
		const place = background?.fields.find(field => field.id.endsWith(':productionRegion'));
		const name = background?.fields.find(field => field.profileKey === 'taxpayerName');
		expect(place?.label).toMatch(/^\d+ Place of/);
		expect(name?.label).toMatch(/^[678] Registered name$/);
	});
});

const fixtures: [string, string, Record<string, string>, string][] = [
	['2200A', '2016-03-10', { 'schedule1-2:1:atc': 'XA035', 'schedule1-2:1:taxableValue': '1000', 'schedule1-2:1:rateOverride': '20' }, '200.00'],
	['2200Av2020', '2020-01-23', { 'schedule1-2:1:atc': 'XA036', 'schedule1-2:1:taxableQuantity': '10' }, '420.00'],
	['2200AN', '2015-03-10', { 'schedule1:1:atc': 'XG022', 'schedule1:1:taxableUnits': '2', 'schedule1:1:taxableValue': '1400000' }, '64000.00'],
	['2200ANv2018', '2024-03-10', { 'schedule1a:1:atc': 'XG022', 'schedule1a:1:taxableUnits': '1', 'schedule1a:1:taxableValue': '700000', 'schedule1b:1:atc': 'XG110', 'schedule1b:1:taxableUnits': '10', 'schedule1b:1:taxableValue': '1000' }, '70200.00'],
	['2200Cv2018', '2024-03-10', { 'schedule1:1:excisableReceipts': '1000', 'schedule1:1:vatExemptReceipts': '500' }, '75.00'],
	['2200M', '2015-03-10', { 'schedule1:1:atc': 'XM020', 'schedule1:1:localTaxableValue': '1000', 'schedule1:1:importedTaxableValue': '500', 'schedule1:1:importedRate': '2', 'schedule1:1:adjustment': '5' }, '35.00'],
	['2200Mv2018', '2019-03-10', { 'schedule1:1:atc': 'XM010', 'schedule1:1:taxableVolume': '2' }, '200.00'],
	['2200P', '2015-03-10', { 'schedule1:1:atc': 'XP010', 'schedule1:1:local': '100', 'schedule1:1:imported': '20', 'schedule1:1:exports': '30', 'schedule1:1:rateOverride': '4.5' }, '540.00'],
	['2200Pv2020', '2024-03-10', { 'schedule1:1:atc': 'XP010', 'schedule1:1:local': '100', 'schedule1:1:imported': '20', 'schedule1:1:exports': '30' }, '1200.00'],
	['2200S', '2024-03-10', { 'schedule1:1:atc': 'XB090', 'schedule1:1:volume': '10', 'schedule1:1:salesValue': '1000' }, '120.00'],
	['2200T', '2016-03-10', { 'schedule1-2:1:atc': 'XT035', 'schedule1-2:1:taxableValue': '1000', 'schedule1-2:1:rateOverride': '20' }, '200.00'],
	['2200Tv2020', '2022-03-10', { 'schedule1-2:1:atc': 'XT155', 'schedule1-2:1:taxableQuantity': '10' }, '550.00'],
];

function draft(code: string, date: string, inputs: Record<string, string>) {
	const schedules = new Set(Object.keys(inputs).map(key => key.split(':')[0]));
	const counts = Object.fromEntries([...schedules].map(schedule => [schedule + ':count', '1']));
	return Object.fromEntries(Object.entries({
		returnDate: date, paymentManner: 'actual', ...counts, ...inputs,
	}).map(([field, value]) => [`frm${code}:${field}`, value]));
}

describe('excise schedule calculation', () => {
	it.each(fixtures)('carries scheduled excise into %s payments and application', (code, date, inputs, expected) => {
		const form = getBusinessTaxForm(code)!;
		const values = draft(code, date, inputs);
		expect(form.period(values)).toBe(date);
		expect(form.calculate(values)[`frm${code}:exciseTaxDue`]).toBe(expected);
	});

	it('uses the pre-RA 11467 distilled spirits rate until January 22 and keeps inactive entries in the draft', () => {
		const form = getBusinessTaxForm('2200Av2020')!;
		const values = draft(form.code, '2020-01-22', {
			'schedule1-2:1:atc': 'XA036', 'schedule1-2:1:taxableQuantity': '10',
		});
		const prefix = 'frm2200Av2020:';
		const original = form.calculate({ ...values, [prefix + 'amended']: 'N', [prefix + 'previousPayment']: '50' });
		expect(original[prefix + 'taxStillDue']).toBe('243.40');
		expect(original[prefix + 'previousPayment']).toBe('50');
		expect(form.output?.(original)[prefix + 'previousPayment']).toBe('');
		expect(form.calculate({ ...original, [prefix + 'amended']: 'Y' })[prefix + 'taxStillDue']).toBe('193.40');
		const advanceDeposit = form.calculate({ ...original, [prefix + 'paymentManner']: 'deposit', [prefix + 'taxPayment']: '100' });
		expect(advanceDeposit[prefix + 'exciseTaxDue']).toBe('0.00');
		expect(advanceDeposit[prefix + 'balanceToCarry']).toBe('-100.00');
		expect(advanceDeposit[prefix + 'schedule1-2:1:taxableQuantity']).toBe('10');
	});

	it('includes VAT and exempt receipts in the billed total for cosmetics', () => {
		const form = getBusinessTaxForm('2200Cv2018')!;
		const values = draft(form.code, '2024-03-10', {
			'schedule1:1:nonInvasiveReceipts': '200',
			'schedule1:1:excisableReceipts': '1000',
			'schedule1:1:vatExemptReceipts': '500',
			'schedule1:1:nonExcisableReceipts': '300',
		});
		const result = form.calculate(values);
		expect(result['frm2200Cv2018:schedule1:1:vat']).toBe('189.00');
		expect(result['frm2200Cv2018:schedule1:1:amountBilled']).toBe('2264.00');
	});

	it('requires confirmation of the rate when a petroleum period is outside the verified tariff', () => {
		const form = getBusinessTaxForm('2200Pv2020')!;
		const values = draft(form.code, '2026-06-10', { 'schedule1:1:atc': 'XP140', 'schedule1:1:local': '100' });
		expect(form.validate?.(form.calculate(values))['frm2200Pv2020:schedule1:1:rateOverride'])
			.toBe('Enter the rate applicable on the return date.');
	});

	it('requires a verified rate for pick-ups from the 2025 change in exemption', () => {
		const form = getBusinessTaxForm('2200ANv2018')!;
		const fields = { 'schedule1a:1:atc': 'XG055', 'schedule1a:1:taxableUnits': '1', 'schedule1a:1:taxableValue': '700000' };
		const exempt = form.calculate(draft(form.code, '2025-06-30', fields));
		expect(exempt['frm2200ANv2018:schedule1a:1:effectiveRate']).toBe('0');
		const taxed = form.calculate(draft(form.code, '2025-07-01', fields));
		expect(form.validate?.(taxed)['frm2200ANv2018:schedule1a:1:rateOverride'])
			.toBe('Enter the rate applicable on the return date.');
	});
});

it('derives legacy 2200-A case and bulk tax bases using BIR proof rules', () => {
	const form = getBusinessTaxForm('2200A')!;
	const bottle = draft(form.code, '2016-06-10', {
		'schedule1-2:1:atc': 'XA035',
		'schedule1-2:1:calculationMethod': 'bottles',
		'schedule1-2:1:cases': '10',
		'schedule1-2:1:bottlesPerCase': '12',
		'schedule1-2:1:bottleValue': '100',
		'schedule1-2:1:alcoholStrength': '40',
	});
	const bulk = draft(form.code, '2016-06-10', {
		'schedule1-2:1:atc': 'XA036',
		'schedule1-2:1:calculationMethod': 'bulk',
		'schedule1-2:1:bulkLitres': '100',
		'schedule1-2:1:alcoholStrength': '40',
	});
	expect(form.calculate(bottle)['frm2200A:exciseTaxDue']).toBe('1920.00');
	expect(form.calculate(bulk)['frm2200A:exciseTaxDue']).toBe('1664.00');
});

it('includes Schedule 1 imported valuation and adjustments in revised mineral tax', () => {
	const form = getBusinessTaxForm('2200Mv2018')!;
	const values = draft(form.code, '2024-03-10', {
		'schedule1:1:atc': 'XM020',
		'schedule1:1:localTaxableValue': '1000',
		'schedule1:1:importedTaxableValue': '500',
		'schedule1:1:importedRate': '4',
		'schedule1:1:adjustment': '5',
	});
	expect(form.calculate(values)['frm2200Mv2018:exciseTaxDue']).toBe('65.00');
});

describe('excise schedule editor guidance', () => {
	it.each(revisions)('uses a named schedule action and hides inactive prepayment schedules in %s', (code) => {
		const form = getBusinessTaxForm(code)!;
		const schedules = form.sections.filter(section => section.repeat);
		const prepayment = { [`frm${code}:paymentManner`]: 'deposit' };
		const actual = { [`frm${code}:paymentManner`]: 'actual' };
		for (const schedule of schedules) {
			expect(schedule.editorDrawer?.itemLabel).toBeTruthy();
			expect(schedule.visible?.(prepayment)).toBe(false);
			expect(schedule.visible?.(actual)).toBe(true);
			expect(schedule.repeat?.editorContinuation ?? false).toBe(code !== '2200Cv2018');
			expect(schedule.editorDrawer?.summaryFields?.length).toBeGreaterThan(0);
		}
		const references = form.editorReferences?.[`frm${code}:paymentManner`];
		expect(references).toBeDefined();
	});

	it('labels the apportioned alcohol and tobacco schedules by their actual product families', () => {
		const alcohol = getBusinessTaxForm('2200Av2020')!;
		const tobacco = getBusinessTaxForm('2200Tv2020')!;
		expect(alcohol.editorPageTitles?.['3']).toMatch(/fermented liquor/i);
		expect(tobacco.editorPageTitles?.['3']).toMatch(/vapor.*inspection/i);
	});

	it('offers the 2014 bulk alcohol calculation only for distilled spirits while leaving older selections editable', () => {
		const row = getBusinessTaxForm('2200A')!.sections.find(section => section.repeat)?.repeat?.row(1);
		const atc = row?.find(field => field.id.endsWith(':atc'))?.id ?? '';
		const method = row?.find(field => field.id.endsWith(':calculationMethod'));
		const options = (value: string, code: string) =>
			(method?.editorOptions?.(value, { [atc]: code }) ?? method?.options ?? []).map(option => option.value);
		expect(options('basis', 'XA056')).toEqual(['basis', 'bottles']);
		expect(options('basis', 'XA036')).toContain('bulk');
		expect(options('bulk', 'XA056')).toContain('bulk');
	});

	it('groups cosmetic input counts, receipts and computed amounts while preserving the ten-entry limit', () => {
		const form = getBusinessTaxForm('2200Cv2018')!;
		const schedule = form.sections.find(section => section.repeat)!;
		expect(schedule.repeat?.printRows).toBe(10);
		expect(schedule.repeat?.row(1).map(field => field.editorGroup)).toEqual([
			'Procedure counts', 'Procedure counts', 'Procedure counts',
			'Receipts', 'Receipts', 'Receipts', 'Receipts',
			'Calculated amounts', 'Calculated amounts', 'Calculated amounts',
		]);
		expect(schedule.repeat?.row(1).find(field => field.id.endsWith(':due'))?.label).toBe('H Excise tax due');
	});

	it('uses the 2002 automobile return item numbers for tax relief and payment manner', () => {
		const fields = getBusinessTaxForm('2200AN')!.sections.flatMap(section => section.fields);
		expect(fields.find(field => field.id.endsWith(':relief'))?.label).toMatch(/^13 /);
		expect(fields.find(field => field.id.endsWith(':reliefBasis'))?.label).toMatch(/^14 /);
		expect(fields.find(field => field.id.endsWith(':paymentManner'))?.label).toBe('15 Manner of payment');
	});

	it.each(['2200AN', '2200M', '2200P'])('gives form %s a separate address for each location', code => {
		const form = getBusinessTaxForm(code)!;
		const fields = form.sections.flatMap(section => section.fields);
		expect(fields.find(field => field.id === `frm${code}:productionAddress`)).toMatchObject({
			editorGroup: 'Place of production', maxLength: 60
		});
		expect(fields.find(field => field.id === `frm${code}:removalAddress`)).toMatchObject({
			editorGroup: 'Place of removal for this return', maxLength: 60
		});
	});
});

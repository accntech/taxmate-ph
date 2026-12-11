import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializePetroleumExciseSubmission } from '#lib/legacy/petroleum-excise-submission.ts';

const form = '2200P';
const prefix = 'frm2200P:';
const clock = new Date('2026-12-06T16:06:07Z');
const record = (name: string, value: string) => `<div>${prefix}${name}=${value}${prefix}${name}=</div>`;

function draft(overrides: Record<string, string> = {}) {
	return getReturnExportValues(form, {
		'frm2200P:returnDate': '2017-03-10',
		'frm2200P:amended': 'N',
		'frm2200P:txtTIN1': '382',
		'frm2200P:txtTIN2': '456',
		'frm2200P:txtTIN3': '789',
		'frm2200P:txtBranchCode': '00000',
		'frm2200P:rdoCode': '126',
		'frm2200P:registeredName': 'Sample Manufacturer',
		'frm2200P:registeredAddress': 'Sample Road',
		'frm2200P:productionRegion': 'National Capital Region (NCR)',
		'frm2200P:productionProvince': 'No province',
		'frm2200P:productionCity': 'Quezon City',
		'frm2200P:productionAddress': 'Plant 1, Sample Park',
		'frm2200P:removalRegion': 'National Capital Region (NCR)',
		'frm2200P:removalProvince': 'No province',
		'frm2200P:removalCity': 'City of Pasig',
		'frm2200P:removalAddress': 'Warehouse 2, Sample Park',
		'frm2200P:relief': 'N',
		'frm2200P:paymentManner': 'actual',
		'frm2200P:taxPayment': '530.50',
		'frm2200P:schedule1:count': '2',
		'frm2200P:schedule1:1:atc': 'XP060',
		'frm2200P:schedule1:1:local': '100',
		'frm2200P:schedule1:1:imported': '10',
		'frm2200P:schedule1:1:taxPaid': '1',
		'frm2200P:schedule1:1:underbond': '2',
		'frm2200P:schedule1:1:exports': '3',
		'frm2200P:schedule1:1:otherExempt': '4',
		'frm2200P:schedule1:2:atc': 'other',
		'frm2200P:schedule1:2:otherAtc': 'XP299',
		'frm2200P:schedule1:2:otherDescription': 'Additional petroleum product',
		'frm2200P:schedule1:2:otherUnit': 'Litre',
		'frm2200P:schedule1:2:rateOverride': '5.20',
		'frm2200P:schedule1:2:place': 'Bulk depot',
		'frm2200P:schedule1:2:local': '10',
		...overrides
	});
}

describe('September 2005 Form 2200-P legacy RDO submission', () => {
	it('maps historical fixed and custom removals without changing the return totals', () => {
		const payload = serializePetroleumExciseSubmission(draft(), clock);
		expect(payload?.formCode).toBe(form);
		expect(payload?.returnPeriod).toBe('03102017000607');
		const xml = payload?.xml ?? '';
		for (const [id, value] of [
			['txtPlaceofProd', 'Plant 1, Sample Park'], ['txtPlaceofRem', 'Warehouse 2, Sample Park'],
			['txtTax16', '530.50'], ['txtPlaceOfRemoval5', 'Warehouse 2, Sample Park'],
			['txtLocally5', '100.00'], ['txtImported5', '10.00'],
			['txtTaxRem5', '110.00'], ['txtConditional5', '10.00'], ['txtBasicTaxDue5', '478.50'],
			['txtsched1Atc0', 'XP299'], ['txtsched1UnitOfMeasure0', 'Litre'],
			['txtsched1AppRate0', '5.20'], ['txtsched1PlaceOfRemoval0', 'Bulk depot'],
			['txtsched1BasicTaxDue0', '52.00'], ['totalTaxDue', '530.50']
		] as const) expect(xml).toContain(record(id, value));
		expect(xml).toMatch(/All Rights Reserved BIR 2012\.0$/);
	});

	it('refuses historical tariffs outside their effective window and incompatible rates, units, or places', () => {
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:returnDate': '2005-10-31' }), clock)).toThrow(/November 2005/);
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:returnDate': '2018-01-01' }), clock)).toThrow(/December 2017/);
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:schedule1:1:rateOverride': '10' }), clock)).toThrow(/XP060/);
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:schedule1:1:atc': 'XP020' }), clock)).toThrow(/kilograms.*litres/i);
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:schedule1:1:place': 'Another depot' }), clock)).toThrow(/removal address/i);
	});

	it('requires specific addresses and a settled balance and keeps advance deposits out of the sender', () => {
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:productionAddress': '' }), clock)).toThrow(/production address/i);
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:taxPayment': '1' }), clock)).toThrow(/balance/i);
		expect(() => serializePetroleumExciseSubmission(draft({ 'frm2200P:paymentManner': 'deposit' }), clock)).toThrow(/actual removal/i);
	});
});

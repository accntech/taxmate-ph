import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializeAutomobileExciseSubmission } from '#lib/legacy/automobile-excise-submission.ts';

const form = '2200AN';
const input = 'frm2200AN:';
const clock = new Date('2026-12-06T16:06:07Z');
const record = (name: string, value: string | boolean) => `<div>${input}${name}=${value}${input}${name}=</div>`;

function draft(overrides: Record<string, string> = {}) {
	return getReturnExportValues(form, {
		'frm2200AN:returnDate': '2017-03-10',
		'frm2200AN:amended': 'N',
		'frm2200AN:txtTIN1': '382',
		'frm2200AN:txtTIN2': '456',
		'frm2200AN:txtTIN3': '789',
		'frm2200AN:txtBranchCode': '00000',
		'frm2200AN:rdoCode': '126',
		'frm2200AN:registeredName': 'Sample Manufacturer',
		'frm2200AN:registeredAddress': 'Sample Road',
		'frm2200AN:productionRegion': 'National Capital Region (NCR)',
		'frm2200AN:productionProvince': 'No province',
		'frm2200AN:productionCity': 'Quezon City',
		'frm2200AN:productionAddress': 'Plant 1, Sample Industrial Park',
		'frm2200AN:removalRegion': 'National Capital Region (NCR)',
		'frm2200AN:removalProvince': 'No province',
		'frm2200AN:removalCity': 'City of Pasig',
		'frm2200AN:removalAddress': 'Warehouse 2, Sample Industrial Park',
		'frm2200AN:relief': 'N',
		'frm2200AN:paymentManner': 'actual',
		'frm2200AN:taxPayment': '86000',
		'frm2200AN:schedule1:count': '3',
		'frm2200AN:schedule1:1:atc': 'XG022',
		'frm2200AN:schedule1:1:taxableUnits': '2',
		'frm2200AN:schedule1:1:taxableValue': '1500000',
		'frm2200AN:schedule1:2:atc': 'XG100',
		'frm2200AN:schedule1:2:taxableUnits': '3',
		'frm2200AN:schedule1:2:taxableValue': '5000',
		'frm2200AN:schedule1:3:atc': 'other',
		'frm2200AN:schedule1:3:otherAtc': 'XG199',
		'frm2200AN:schedule1:3:otherDescription': 'Other goods',
		'frm2200AN:schedule1:3:otherUnit': 'Per invoice',
		'frm2200AN:schedule1:3:rateOverride': '20',
		'frm2200AN:schedule1:3:taxableUnits': '1',
		'frm2200AN:schedule1:3:taxableValue': '5000',
		...overrides
	});
}

describe('October 2002 Form 2200-AN legacy RDO submission', () => {
	it('encodes fixed automobiles and goods plus Other in their installer controls', () => {
		const payload = serializeAutomobileExciseSubmission(draft(), clock);
		expect(payload?.formCode).toBe(form);
		expect(payload?.returnPeriod).toBe('03102017000607');
		const xml = payload?.xml ?? '';
		for (const [id, value] of [
			['txtPlaceofProd', 'Plant 1, Sample Industrial Park'],
			['txtPlaceofRem', 'Warehouse 2, Sample Industrial Park'],
			['listSched1x1C1', '2.00'],
			['listSched1x1E1', '1,500,000.00'],
			['listSched1x1Due1', '84,000.00'],
			['0', '3.00'],
			['listSched1x2Due0', '1,000.00'],
			['sched1Atc0', 'XG199'],
			['sched1Other0', 'Other goods (Per invoice)'],
			['sched1ExciseTaxDue0', '1,000.00'],
			['totalTaxDue', '86,000.00']
		] as const) expect(xml).toContain(record(id, value));
		expect(xml).toMatch(/All Rights Reserved BIR 2012\.0$/);
	});

	it('rejects missing locations and post-TRAIN returns using the historical automobile brackets', () => {
		expect(() => serializeAutomobileExciseSubmission(draft({
			'frm2200AN:productionAddress': ''
		}), clock)).toThrow(/production address/i);
		expect(() => serializeAutomobileExciseSubmission(draft({
			'frm2200AN:returnDate': '2018-01-01'
		}), clock)).toThrow(/2003.*2017|historical automobile/i);
	});

	it('rejects a positive remaining balance on an actual-removal return', () => {
		expect(() => serializeAutomobileExciseSubmission(draft({
			'frm2200AN:taxPayment': '0'
		}), clock)).toThrow(/balance/i);
	});
});

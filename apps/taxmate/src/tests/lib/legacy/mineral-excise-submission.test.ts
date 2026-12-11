import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializeMineralExciseSubmission } from '#lib/legacy/mineral-excise-submission.ts';

const form = '2200M';
const prefix = 'frm2200M:';
const clock = new Date('2026-12-06T16:06:07Z');
const record = (name: string, value: string) => `<div>${prefix}${name}=${value}${prefix}${name}=</div>`;

function draft(overrides: Record<string, string> = {}) {
	return getReturnExportValues(form, Object.fromEntries(Object.entries({
		returnDate: '2017-03-10',
		amended: 'N',
		quarterly: 'Y',
		txtTIN1: '382',
		txtTIN2: '456',
		txtTIN3: '789',
		txtBranchCode: '00000',
		rdoCode: '126',
		registeredName: 'Sample Mining Company',
		registeredAddress: 'Sample Road',
		lineOfBusiness: 'Mining',
		contact: '0212345678',
		zipCode: '1100',
		productionRegion: 'National Capital Region (NCR)',
		productionProvince: 'No province',
		productionCity: 'Quezon City',
		productionAddress: 'Plant 1, Sample Park',
		removalRegion: 'National Capital Region (NCR)',
		removalProvince: 'No province',
		removalCity: 'City of Pasig',
		removalAddress: 'Warehouse 2, Sample Park',
		relief: 'N',
		paymentManner: 'actual',
		taxPayment: '20',
		'schedule1:count': '1',
		'schedule1:1:atc': 'XM030',
		'schedule1:1:taxableVolume': '10',
		'schedule1:1:localTaxableValue': '1000',
		...overrides
	}).map(([key, value]) => [prefix + key, value])));
}

describe('October 2002 Form 2200-M legacy RDO submission', () => {
	it('uses the installed quarterly flags, fixed schedule slots and Manila filename time', () => {
		const payload = serializeMineralExciseSubmission(draft(), clock);
		expect(payload?.formCode).toBe(form);
		expect(payload?.returnPeriod).toBe('03102017000607');
		const xml = payload?.xml ?? '';
		for (const [id, value] of [
			['txtTaxpayerName', 'SAMPLE MINING COMPANY'], ['quarterlyRtn_1', 'true'], ['quarterlyRtn_2', 'false'],
			['txtPlaceOfExtract3', 'WAREHOUSE 2, SAMPLE PARK'], ['txtA3', '10.00'],
			['txtC3', '1,000.00'], ['txtF3', '20.00'], ['txtJ3', '0.00'], ['txtL3', '20.00'],
			['txtL6', '0.00'], ['txtsched1Atc0', ''], ['txtTax17', '20.00'],
			['txtTax24A', '20.00'], ['txtTax25', '0.00'], ['totalTaxDue', '20.00']
		] as const) expect(xml).toContain(record(id, value));
		expect(xml).toMatch(/All Rights Reserved BIR 2012\.0$/);
	});

	it('writes the separate provisional and final rates and tax amounts for an Other entry', () => {
		const payload = serializeMineralExciseSubmission(draft({
			'schedule1:count': '2',
			'schedule1:2:atc': 'other',
			'schedule1:2:otherAtc': 'xm299',
			'schedule1:2:otherDescription': 'Sample mineral',
			'schedule1:2:otherUnit': 'Tonne',
			'schedule1:2:rateOverride': '2.35',
			'schedule1:2:localTaxableValue': '1000',
			'schedule1:2:importedRate': '3.20',
			'schedule1:2:importedTaxableValue': '20',
			'schedule1:2:adjustment': '2',
			taxPayment: '46.14'
		}), clock);
		const xml = payload?.xml ?? '';
		for (const [id, value] of [
			['txtsched1Atc0', 'XM299'], ['txtsched1Desc0', 'SAMPLE MINERAL (TONNE)'],
			['txtsched1E0', '2.35'], ['txtsched1F0', '23.50'], ['txtsched1I0', '3.20'],
			['txtsched1J0', '0.64'], ['txtsched1K0', '2.00'], ['txtsched1L0', '26.14'],
			['totalTaxDue', '46.14']
		] as const) expect(xml).toContain(record(id, value));
	});

	it('rejects incompatible statutory periods, provisional or final values and incomplete filing data', () => {
		expect(() => serializeMineralExciseSubmission(draft({ returnDate: '2005-10-31' }), clock)).toThrow(/November 2005/);
		expect(() => serializeMineralExciseSubmission(draft({ returnDate: '2018-01-01' }), clock)).toThrow(/December 2017/);
		expect(() => serializeMineralExciseSubmission(draft({ 'schedule1:1:atc': 'XM010' }), clock)).toThrow(/XM010.*calculation/i);
		expect(() => serializeMineralExciseSubmission(draft({ 'schedule1:1:atc': 'XM020' }), clock)).toThrow(/XM020.*calculation/i);
		expect(() => serializeMineralExciseSubmission(draft({ removalAddress: '' }), clock)).toThrow(/removal address/i);
		expect(() => serializeMineralExciseSubmission(draft({ taxPayment: '1' }), clock)).toThrow(/balance/i);
	});

	it('matches the advance deposit radio and disables schedules for a dated deposit or other scheme', () => {
		const deposit = serializeMineralExciseSubmission(draft({
			paymentManner: 'deposit', returnDate: '2026-12-07', 'schedule1:count': '0'
		}), clock);
		expect(deposit?.returnPeriod).toBe('12072026000607');
		expect(deposit?.xml).toContain(record('chkPymntManner_1', 'false'));
		expect(deposit?.xml).toContain(record('chkPymntManner_2', 'true'));
		expect(deposit?.xml).toContain(record('txtTax25', '-20.00'));
		expect(() => serializeMineralExciseSubmission(draft({ paymentManner: 'deposit' }), clock)).toThrow(/today/i);
		expect(() => serializeMineralExciseSubmission(draft({
			paymentManner: 'other', otherPaymentManner: 'Other scheme', returnDate: '2026-12-07'
		}), clock)).toThrow(/Schedule 1/i);
	});
});

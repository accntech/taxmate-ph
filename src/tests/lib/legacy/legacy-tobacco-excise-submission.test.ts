import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializeLegacyTobaccoExciseSubmission } from '#lib/legacy/legacy-tobacco-excise-submission.ts';

const code = '2200T';
const prefix = 'frm2200T:';
const clock = new Date('2026-12-06T16:06:07Z');
const record = (name: string, value: string) => `<div>${prefix}${name}=${value}${prefix}${name}=</div>`;

function draft(overrides: Record<string, string> = {}) {
	return getReturnExportValues(code, Object.fromEntries(Object.entries({
		returnDate: '2017-03-10', amended: 'N',
		txtTIN1: '382', txtTIN2: '456', txtTIN3: '789', txtBranchCode: '00000', rdoCode: '126',
		registeredName: 'Sample Tobacco Manufacturer', registeredAddress: 'Sample Road',
		lineOfBusiness: 'Manufacturing', contact: '0212345678', zipCode: '1100', psic: '12000',
		email: 'Taxpayer@example.com', productionRegion: 'National Capital Region (NCR)',
		productionProvince: 'No province', productionCity: 'Quezon City', removalRegion: 'National Capital Region (NCR)',
		removalProvince: 'No province', removalCity: 'City of Pasig', relief: 'N',
		paymentManner: 'actual', taxPayment: '300.10',
		'schedule1-2:count': '2',
		'schedule1-2:1:atc': 'XT040',
		'schedule1-2:1:taxableQuantity': '10',
		'schedule1-2:2:atc': 'XT090',
		'schedule1-2:2:taxableQuantity': '1',
		...overrides
	}).map(([name, value]) => [prefix + name, value])));
}

describe('April 2014 Form 2200-T legacy RDO submission', () => {
	it('files hand-packed cigarettes and an inspection fee in their original schedule slots', () => {
		const payload = serializeLegacyTobaccoExciseSubmission(draft(), clock);
		expect(payload?.formCode).toBe(code);
		expect(payload?.returnPeriod).toBe('03102017000607');
		const xml = payload?.xml ?? '';
		for (const [id, value] of [
			['txtProTaxable6', '10.00'], ['txtProBasicTaxDue6', '300.00'],
			['txtInsTaxable1', '1.00'], ['txtInsBasicTaxDue1', '0.10'],
			['txtsched1Atc0', 'XT'], ['totalTaxDue', '300.10'], ['txtTax16', '300.10'],
			['txtTax24', '0.00'], ['txtEmailAddress', 'taxpayer@example.com'],
			['txtXT36Total', '0'], ['txtCtrmodalCalculatorXT40', '0']
		] as const) expect(xml).toContain(record(id, value));
		expect(xml).toContain('<div>driveSelectTPExport=0driveSelectTPExport=</div>');
		expect(xml).toMatch(/All Rights Reserved BIR 2014\.0$/);
	});

	it('refuses amounts changed by the installed round-down rule or a mismatched tax tariff', () => {
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({
			'schedule1-2:2:taxableQuantity': '1.05'
		}), clock)).toThrow(/XT090.*round/i);
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({
			'schedule1-2:1:rateOverride': '31'
		}), clock)).toThrow(/XT040.*rate/i);
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({
			returnDate: '2018-01-01'
		}), clock)).toThrow(/2013.*2017/);
	});

	it('requires an unambiguous ATC, compliant identity and a fully settled balance', () => {
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({ 'schedule1-2:1:atc': 'XT010' }), clock)).toThrow(/XT010.*slot/i);
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({ 'schedule1-2:1:atc': 'XT155' }), clock)).toThrow(/XT155.*slot/i);
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({ email: '' }), clock)).toThrow(/email/i);
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({ taxPayment: '1' }), clock)).toThrow(/balance/i);
	});

	it('sets the original deposit radio and Other checkbox only for a same-day advance scheme', () => {
		const result = serializeLegacyTobaccoExciseSubmission(draft({
			returnDate: '2026-12-07', paymentManner: 'other', otherPaymentManner: 'Sample scheme',
			'schedule1-2:count': '0', taxPayment: '20'
		}), clock);
		expect(result?.xml).toContain(record('chkPymntManner_1', 'false'));
		expect(result?.xml).toContain(record('chkPymntManner_2', 'true'));
		expect(result?.xml).toContain(record('chkPymntManner_3', 'true'));
		expect(result?.xml).toContain(record('txtTax24', '-20.00'));
		expect(() => serializeLegacyTobaccoExciseSubmission(draft({
			paymentManner: 'deposit', 'schedule1-2:count': '0'
		}), clock)).toThrow(/today/i);
	});
});

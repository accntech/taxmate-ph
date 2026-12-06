import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeAlcoholExciseSubmission } from '$lib/legacy/alcohol-excise-submission';

const prefix = 'frm2200A:';
const clock = new Date('2026-12-06T16:06:07Z');
function prepare(overrides: Record<string, string> = {}) {
	const fields = {
		returnDate: '2017-03-10', paymentManner: 'actual', taxPayment: '416.30',
		lineOfBusiness: 'Manufacturing', psic: '1101', email: 'filing@example.test', zipCode: '1100', contact: '0212345678',
		productionRegion: 'National Capital Region (NCR)', productionProvince: 'No province', productionCity: 'Quezon City',
		removalRegion: 'National Capital Region (NCR)', removalProvince: 'No province', removalCity: 'Quezon City',
		'schedule1-2:count': '2', 'schedule1-2:1:atc': 'XA035', 'schedule1-2:1:taxableValue': '1000',
		'schedule1-2:2:atc': 'XA036', 'schedule1-2:2:taxableQuantity': '10', ...overrides
	};
	const values = Object.fromEntries(Object.entries(fields).map(([name, value]) => [prefix + name, value]));
	return serializeAlcoholExciseSubmission(getReturnExportValues('2200A', values), clock);
}

describe('April 2014 Form 2200-A RDO submission', () => {
	it('keeps both distilled spirits bases and the installer timestamp', () => {
		const payload = prepare();
		expect(payload?.returnPeriod).toBe('03102017000607');
		for (const [name, value] of [['xa1_taxable1', '1,000.00'], ['xa1_taxable2', '10.00'], ['txtTax18', '416.30'], ['txtTax26', '0.00']]) {
			expect(payload?.xml).toContain(`<div>${prefix}${name}=${value}${prefix}${name}=</div>`);
		}
		// The original installer calculations and saveEncryptedProfile(true) produced these 134 records.
		expect(createHash('sha256').update(payload?.xml ?? '').digest('hex'))
			.toBe('a24dd0ae0063f2fe3e9ed21d21c303877be33eeed8809e96268376d45f758b63');
	});

	it('preserves the additional fermented-liquor row on pre-2017 returns', () => {
		const payload = prepare({ returnDate: '2016-03-10' });
		expect(payload?.xml).toContain(`<div>${prefix}xa3_taxableXA0562=0.00${prefix}xa3_taxableXA0562=</div>`);
		const records = [...(payload?.xml.matchAll(/<div>([^=]+)=/g) ?? [])].map(record => record[1]);
		const row = records.indexOf(prefix + 'xa3_taxableXA0562');
		expect(records.slice(row - 2, row + 3)).toEqual(
			['xa3_exciseTaxDue2', 'xa3_exemptXA0562', 'xa3_taxableXA0562', 'xa3_exciseTaxDueXA0562', 'xa3_exempt3'].map(name => prefix + name));
	});

	it('rejects a mismatched rate, missing paired taxable base, and an unsettled balance', () => {
		expect(() => prepare({ 'schedule1-2:2:rateOverride': '45', taxPayment: '650' })).toThrow(/rate/);
		expect(() => prepare({ 'schedule1-2:count': '1' })).toThrow(/both XA035 and XA036/);
		expect(() => prepare({ taxPayment: '200' })).toThrow(/payment/i);
	});
});

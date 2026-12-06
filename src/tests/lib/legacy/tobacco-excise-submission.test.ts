import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeTobaccoExciseSubmission } from '$lib/legacy/tobacco-excise-submission';

const code = '2200Tv2020';
const prefix = 'frm2200Tv2020:';
const base = {
	returnDate: '2023-03-10', amended: 'N', txtTIN1: '382', txtTIN2: '456', txtTIN3: '789', txtBranchCode: '00000',
	rdoCode: '043', registeredName: 'Example Taxpayer', registeredAddress: '1 Example Street',
	zipCode: '1000', contact: '09123456789', email: 'filing@example.test',
	productionRegion: 'National Capital Region (NCR)', productionProvince: 'No province', productionCity: 'Quezon City',
	removalRegion: 'National Capital Region (NCR)', removalProvince: 'No province', removalCity: 'City of Pasig',
	relief: 'N', paymentManner: 'actual', taxPayment: '600',
	'schedule1-2:count': '1', 'schedule1-2:1:atc': 'XT040', 'schedule1-2:1:taxableQuantity': '10'
};
const draft = (overrides: Record<string, string> = {}) => getReturnExportValues(code,
	Object.fromEntries(Object.entries({ ...base, ...overrides }).map(([key, value]) => [prefix + key, value])));
const prepare = (overrides: Record<string, string> = {}) => serializeTobaccoExciseSubmission(draft(overrides));
const record = (id: string, value: string | boolean) => `<div>${prefix + id}=${value}${prefix + id}=</div>`;

describe('January 2020 Form 2200-T installer submission copy', () => {
	it('puts hand-packed cigarettes in the 2023 fixed row', () => {
		const payload = prepare();
		expect(payload?.formCode).toBe(code);
		expect(payload?.returnPeriod).toBe('03102023');
		expect(payload?.xml).toContain(record('txtSched1_4A_2023_Taxable', '10.00'));
		expect(payload?.xml).toContain(record('txtSched1_4A_2023_Due', '600.00'));
		expect(payload?.xml).toContain(record('txtSched1_TotalDue', '600.00'));
	});

	it('matches the original ordered 278-record RDO cleartext', () => {
		// Replayed BIR-Form2200Tv2020.hta saveEncryptedProfile(true) from
		// eBIRForms 7.9.6.2 with the synthetic sale and in-memory I/O.
		// HTA SHA-256: 8ac4eaa1aa8fd5cc323e62133c6841bd9e8696bd719d27e08f1eef1d201dfe78
		expect(createHash('sha256').update(prepare()?.xml ?? '').digest('hex'))
			.toBe('7f7cf56e220bb523f6b6f3a6ab8d7ea0fe572a68b720cf33982eb5c423ff14d6');
	});

	it('uses the January 23 heated-tobacco row, adds inspection fees and versions an amendment', () => {
		const payload = prepare({
			returnDate: '2020-01-23', amended: 'Y', previousPayment: '20', surcharge: '1',
			'schedule1-2:1:atc': 'XT160', 'schedule1-2:1:exemptQuantity': '2',
			'schedule1-3:count': '1', 'schedule1-3:1:atc': 'XT080', 'schedule1-3:1:taxableQuantity': '10',
			taxPayment: '235'
		});
		expect(payload?.returnPeriod).toBe('01232020V1');
		expect(payload?.xml).toContain(record('txtSched1_5_2020_Due', '0.00'));
		expect(payload?.xml).toContain(record('txtSched1_5_1.23.2020_Export', '2.00'));
		expect(payload?.xml).toContain(record('txtSched1_5_1.23.2020_Due', '250.00'));
		expect(payload?.xml).toContain(record('txtSched1_xt080_Due', '5.00'));
		expect(payload?.xml).toContain(record('txtPay_Penalties', '1.00'));
		expect(payload?.xml).toContain(record('txtBalance', '0.00'));
	});

	it('preserves prepayment, free-text tax relief and native location IDs', () => {
		const xml = prepare({
			paymentManner: 'deposit', taxPayment: '100', relief: 'Y', reliefBasis: 'Special Law',
			'schedule1-2:count': '0'
		})?.xml;
		expect(xml).toContain(record('optPayment_2', true));
		expect(xml).toContain(record('treatyY', 'Special Law'));
		expect(xml).toContain(record('prodCity', '137404000'));
		expect(xml).toContain(record('remCity', '137403000'));
		expect(xml).toContain(record('txtSched1_TotalDue', '0.00'));
		expect(xml).toContain(record('txtBalance', '-100.00'));
	});

	it('rejects tobacco and vapor categories and dates without a compatible fixed slot', () => {
		expect(() => prepare({ 'schedule1-2:1:atc': 'XT010' })).toThrow(/three tobacco subcategories/);
		expect(() => prepare({ 'schedule1-2:1:atc': 'XT165' })).toThrow(/six vapor bottle-size bands/);
		expect(() => prepare({ returnDate: '2024-01-01' })).toThrow(/no verified XT040 rate/);
		expect(() => prepare({ 'schedule1-2:1:rateOverride': '61' })).toThrow(/does not match the installed/);
	});

	it('rejects a fixed-row quantity with more than two decimals', () => {
		expect(() => prepare({ 'schedule1-2:1:taxableQuantity': '10.005' })).toThrow(/two-decimal/);
	});

	it('uses the installer’s inline code for Madalag', () => {
		const xml = prepare({
			productionRegion: 'Region VI (Western Visayas)', productionProvince: 'Aklan', productionCity: 'Madalag'
		})?.xml;
		expect(xml).toContain(record('prodCity', '060400000'));
	});

	it('rejects a settlement total that the original calculator would change', () => {
		expect(() => serializeTobaccoExciseSubmission({ ...draft(), [prefix + 'paymentMadeToday']: '300' }))
			.toThrow(/settlement totals differ/);
	});
});

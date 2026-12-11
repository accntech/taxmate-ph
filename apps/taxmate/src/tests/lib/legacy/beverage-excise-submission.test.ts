import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '#lib/forms/form-runtime.ts';
import { serializeBeverageExciseSubmission } from '#lib/legacy/beverage-excise-submission.ts';

const form = '2200S';
const clock = new Date('2026-12-06T16:06:07Z');
const record = (name: string, value: string | boolean) => `<div>frm2200S:${name}=${value}frm2200S:${name}=</div>`;

function draft(overrides: Record<string, string> = {}) {
	return getReturnExportValues(form, {
		'frm2200S:returnDate': '2024-03-10',
		'frm2200S:amended': 'Y',
		'frm2200S:txtTIN1': '382',
		'frm2200S:txtTIN2': '456',
		'frm2200S:txtTIN3': '789',
		'frm2200S:txtBranchCode': '00000',
		'frm2200S:rdoCode': '126',
		'frm2200S:registeredName': 'Sample & Partner',
		'frm2200S:registeredAddress': 'Sample Road',
		'frm2200S:email': 'forms%test@example.com',
		'frm2200S:productionRegion': 'National Capital Region (NCR)',
		'frm2200S:productionProvince': 'No province',
		'frm2200S:productionCity': 'Quezon City',
		'frm2200S:removalRegion': 'National Capital Region (NCR)',
		'frm2200S:removalProvince': 'No province',
		'frm2200S:removalCity': 'City of Pasig',
		'frm2200S:relief': 'Y',
		'frm2200S:reliefBasis': 'International Tax Treaty',
		'frm2200S:paymentManner': 'actual',
		'frm2200S:payPenalties': 'N',
		'frm2200S:schedule1:count': '3',
		'frm2200S:schedule1:1:atc': 'XB010',
		'frm2200S:schedule1:1:volume': '10',
		'frm2200S:schedule1:1:salesValue': '1000',
		'frm2200S:schedule1:2:atc': 'XB010',
		'frm2200S:schedule1:2:volume': '2.50',
		'frm2200S:schedule1:2:salesValue': '250',
		'frm2200S:schedule1:3:atc': 'XB090',
		'frm2200S:schedule1:3:volume': '5',
		'taxmate:vat-payment:27:date': '2024-03-10',
		...overrides
	});
}

describe('January 2018 Form 2200-S legacy RDO submission', () => {
	it('buckets known beverage removals in the legacy schedule and adds the Manila clock to the filename period', () => {
		const payload = serializeBeverageExciseSubmission(draft(), clock);
		expect(payload?.formCode).toBe(form);
		expect(payload?.returnPeriod).toBe('03102024000607');
		const xml = payload?.xml ?? '';
		for (const [id, value] of [
			['txtRDOCode', '126'],
			['lstTaxTreaty', '2'],
			['PayPenalties', false],
			['txtTax23B', '0.00'],
			['txtDate33', '03/10/2024'],
			['txtSalesValue0', '1,250.00'],
			['txtVolumeRemovals0', '12.50'],
			['txtBasicTaxDue0', '75.00'],
			['txtBasicTaxDue8', '60.00'],
			['txtVolumeRemovals9', '0.00'],
			['txtsched1Atc0', 'XB'],
			['totalTaxDue', '135.00']
		] as const) expect(xml).toContain(record(id, value));
		expect(xml).toContain('<div>frm2200SoptCity=137404000frm2200SoptCity=</div>');
		expect(xml).toContain('<div>frm2200SoptCity1=137403000frm2200SoptCity1=</div>');
		expect(xml).toContain('<div>txtEmail=forms%test@example.comtxtEmail=</div>');
		expect(xml).toMatch(/All Rights Reserved BIR 2014\.0$/);
	});

	it('preserves additional ATC removal records with their selected rates and metadata', () => {
		const payload = serializeBeverageExciseSubmission(draft({
			'frm2200S:schedule1:count': '4',
			'frm2200S:schedule1:4:atc': 'other',
			'frm2200S:schedule1:4:otherAtc': 'XB110',
			'frm2200S:schedule1:4:otherDescription': 'Other taxable beverage',
			'frm2200S:schedule1:4:otherUnit': 'Per litre',
			'frm2200S:schedule1:4:rateOverride': '7.5',
			'frm2200S:schedule1:4:volume': '4'
		}), clock);
		expect(payload?.xml).toContain(record('txtsched1Atc0', 'XB110'));
		expect(payload?.xml).toContain(record('txtsched1Desc0', 'Other taxable beverage'));
		expect(payload?.xml).toContain(record('txtsched1TaxBracket0', 'Per litre'));
		expect(payload?.xml).toContain(record('txtsched1AppTaxRate0', '7.50'));
		expect(payload?.xml).toContain(record('totalTaxDue', '165.00'));
	});

	it('rejects a fixed-category rate override, extra volume precision, and unmappable treaty text', () => {
		expect(() => serializeBeverageExciseSubmission(draft({
			'frm2200S:schedule1:1:rateOverride': '7'
		}), clock)).toThrow(/XB010/);
		expect(() => serializeBeverageExciseSubmission(draft({
			'frm2200S:schedule1:1:volume': '10.234'
		}), clock)).toThrow(/two decimal/);
		expect(() => serializeBeverageExciseSubmission(draft({
			'frm2200S:reliefBasis': 'Unspecified relief'
		}), clock)).toThrow(/tax relief/i);
	});

	it('rejects a repeated additional ATC at the same rate', () => {
		const additional = {
			atc: 'other', otherAtc: 'XB110', otherDescription: 'Other beverage',
			otherUnit: 'Per litre', rateOverride: '7.5', volume: '4'
		};
		const overrides = Object.fromEntries([4, 5].flatMap(row =>
			Object.entries(additional).map(([name, value]) => [`frm2200S:schedule1:${row}:${name}`, value])
		));
		expect(() => serializeBeverageExciseSubmission(draft({
			...overrides, 'frm2200S:schedule1:count': '5'
		}), clock)).toThrow(/row 5 needs a unique/);
	});

	it('uses the date and disabled Schedule 1 fields for prepayment and similar schemes', () => {
		expect(() => serializeBeverageExciseSubmission(draft({
			'frm2200S:paymentManner': 'deposit', 'frm2200S:taxPayment': '1500'
		}), clock)).toThrow(/today’s Manila date/);
		const deposit = serializeBeverageExciseSubmission(draft({
			'frm2200S:returnDate': '2026-12-07',
			'frm2200S:paymentManner': 'deposit',
			'frm2200S:taxPayment': '1500',
			'frm2200S:surcharge': '10',
			'frm2200S:payPenalties': 'Y'
		}), clock);
		expect(deposit?.returnPeriod).toBe('12072026000607');
		expect(deposit?.xml).toContain(record('chkPymntManner_2', true));
		expect(deposit?.xml).toContain(record('chkPymntManner_3', false));
		expect(deposit?.xml).toContain(record('PayPenalties', true));
		expect(deposit?.xml).toContain(record('txtTax23B', '10.00'));
		expect(deposit?.xml).toContain(record('txtVolumeRemovals0', '0.00'));
		const other = serializeBeverageExciseSubmission(draft({
			'frm2200S:returnDate': '2026-12-07',
			'frm2200S:paymentManner': 'other',
			'frm2200S:otherPaymentManner': 'Special scheme',
			'frm2200S:taxPayment': '1500',
			'frm2200S:schedule1:count': '0'
		}), clock);
		expect(other?.xml).toContain(record('chkPymntManner_2', true));
		expect(other?.xml).toContain(record('chkPymntManner_3', true));
		expect(other?.xml).toContain(record('txtOthMannerofPymnt', 'Special scheme'));
	});
});

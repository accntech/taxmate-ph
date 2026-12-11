import { describe, expect, it } from 'vitest';
import { serializeBusinessTaxSubmission } from '#lib/legacy/business-tax-submission.ts';
import { serializeLegacySubmission, supportsLegacySubmission } from '#lib/legacy/submission-payload.ts';
import { legacyVatAtcs } from '#lib/forms/business-tax/vat/vat-legacy.ts';

const revisionCases = [
	['2550M', 'frm2550m:', 'txtTIN1', 'RtnYear', 'txtYear', '', '', ''],
	['2550Q', 'frm2550q:', 'txtTIN1', 'RtnMonth', 'txtYear', 'OptQuarter', 'OptQuarter2', ''],
	['2550Qv2024', 'frm2550qv2024:', 'txtTIN1', 'selectedMonthNo2', 'txtYearNo2', 'OptQuarter', 'OptQuarter2', ''],
	['2551', 'frm2551:', 'txtTIN1', 'rtnMonth', 'txtYear', 'qtr', 'qtr_2', ''],
	['2551Qv2018', 'frm2551Qv2018:', 'txtTIN1', 'rtnMonth', 'txtYear', 'qtr', 'qtr_2', ''],
	['2551M', 'frm2551m:', 'txtTIN1', 'ReturnMonth', 'txtNo3Year', '', '', ''],
	['2553', 'frm2553:', 'txtTIN1', 'itemYearEndMonth', 'txtYearEnded', 'optQtr', 'optQtr:_2', '']
] as const;

const record = (id: string, value: string | boolean) => `<div>${id}=${value}${id}=</div>`;

describe('business tax installer submission', () => {
	it.each(revisionCases)('serializes %s with its native period and identity controls',
		(code, prefix, tin, month, year, quarter, checkedQuarter) => {
			const values = {
				[prefix + tin]: '382',
				[prefix + month]: '06',
				[prefix + year]: '2024',
				...(quarter ? { [prefix + quarter]: '2' } : {})
			};
			expect(supportsLegacySubmission(code)).toBe(true);
			const copy = serializeLegacySubmission(code, values);
			expect(copy?.formCode).toBe(code);
			expect(copy?.returnPeriod).toBe(`062024${quarter ? 'Q2' : ''}`);
			expect(copy?.xml).toContain(record(prefix + tin, '382'));
			expect(copy?.xml.indexOf(record(prefix + month, '06'))).toBeLessThan(copy!.xml.indexOf(record(prefix + tin, '382')));
			if (quarter) expect(copy?.xml).toContain(record(prefix + checkedQuarter, true));
		});

	it('serializes the original stock return date, transaction suffix, and schedule records', () => {
		const copy = serializeLegacySubmission('2552', {
			'frm2552:txtMonth1': '6', 'frm2552:txtDate': '30', 'frm2552:txtForYr': '2025',
			'frm2552:PayPenalties': 'Y', 'frm2552:txtTIN1': '382',
			txtDate1: '2025-06-30', txtSeller1: 'Sample Seller', selTaxRate1: '0.6',
			txtTaxableBase1: '50000.00', txtTaxDue1: '300.00'
		});
		expect(copy?.returnPeriod).toBe('06302025_LSE');
		expect(copy?.xml).toContain(record('frm2552:PayPenalties', true));
		expect(copy?.xml).toContain(record('txtDate1', '06/30/2025'));
		expect(copy?.xml).toContain(record('txtTaxDue1', '300.00'));
		expect(copy?.xml).toMatch(/All Rights Reserved BIR 2012\.0$/);
	});

	const revisedStock = {
		'frm2552:txtPg1I1Month': '6', 'frm2552:txtPg1I1Day': '30', 'frm2552:txtPg1I1Year': '2025',
		'frm2552:rdoPg1I11Transaction': 'LSE', 'frm2552:txtPg1Pt1I9Email': 'filing@example.test',
		'frm2552:txtPg2Pt5Sch1Date1': '2025-06-30', 'frm2552:txtPg2Pt5Sch1Seller1': 'Sample Seller',
		'frm2552:txtPg2Pt5Sch1TaxBase1': '50000.00', 'frm2552:txtPg2Pt5Sch1TaxRate1': '0.6',
		'frm2552:txtPg2Pt5Sch1TaxDue1': '300.00'
	};

	it('serializes the revised stock return with a daily filename and installer controls', () => {
		const copy = serializeLegacySubmission('2552v2018', revisedStock);
		expect(copy?.returnPeriod).toBe('06302025');
		expect(copy?.xml).toContain(record('frm2552:rdoPg1I11TransactionLSE', true));
		expect(copy?.xml).toContain(record('frm2552:txtPg1Pt1I9Email', 'filing@example.test'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1Date1', '06/30/2025'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1Seller1', 'SAMPLE SELLER'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1TaxDue1', '300.00'));
		expect(copy?.xml).toMatch(/All Rights Reserved BIR 2014\.0$/);
	});

	it('keeps a revised taxable transaction from a sparse saved schedule', () => {
		const copy = serializeLegacySubmission('2552v2018', {
			...revisedStock, stockTradeRows1: '6',
			'frm2552:txtPg2Pt5Sch1Date6': '2025-06-29', 'frm2552:txtPg2Pt5Sch1Seller6': 'Extra Seller',
			'frm2552:txtPg2Pt5Sch1TaxDue6': '60.00'
		});
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1Seller5', 'EXTRA SELLER'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1TaxDue5', '60.00'));
	});

	it('packages the revised schedule Add More rows and versions amendments', () => {
		const copy = serializeLegacySubmission('2552v2018', {
			...revisedStock, stockTradeRows1: '6', 'frm2552:rdoPg1I2Amended': 'Y',
			'frm2552:txtPg2Pt5Sch1Date5': '2025-06-28', 'frm2552:txtPg2Pt5Sch1Seller5': 'First Extra Seller',
			'frm2552:txtPg2Pt5Sch1TaxDue5': '30.00',
			'frm2552:txtPg2Pt5Sch1Date6': '2025-06-29', 'frm2552:txtPg2Pt5Sch1Seller6': 'Second Extra Seller',
			'frm2552:txtPg2Pt5Sch1TaxDue6': '60.00'
		});
		expect(copy?.returnPeriod).toBe('06302025V1');
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1Seller5', 'OTHERS'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1_1Col2', 'FIRST EXTRA SELLER'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1_2Col1', '06/29/2025'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1_2Col8', '60.00'));
		expect(copy?.xml).toContain(record('Pg2Pt5Sch1PopLength', '2'));
		expect(copy?.xml).toContain(record('frm2552:txtPg2Pt5Sch1TaxDue5', '90.00'));
	});

	it('requires manual filing for the revised stock tax rate in either the return date or transaction dates', () => {
		expect(() => serializeLegacySubmission('2552v2018', {
			...revisedStock, 'frm2552:txtPg1I1Month': '7', 'frm2552:txtPg1I1Day': '1'
		})).toThrow(/manual filing/i);
		expect(() => serializeLegacySubmission('2552v2018', {
			...revisedStock, 'frm2552:txtPg2Pt5Sch1Date1': '2025-07-01'
		})).toThrow(/manual filing/i);
	});

	it.each([
		['stockSummaryRows', 'frm2552:txtPg2P4I6TransClass', 'Part IV'],
		['stockExemptRows', 'frm2552:txtPg2Pt6Seller6', 'Part VI']
	])('rejects a populated sixth row in %s', (count, field, section) => {
		expect(() => serializeLegacySubmission('2552v2018', {
			...revisedStock, [count]: '6', [field]: 'SIXTH ROW'
		})).toThrow(`supports up to five Form 2552 entries in ${section}`);
	});

	it('emits a populated legacy VAT ATC schedule and percentage tax credit row', () => {
		const vatPrefix = 'frm2550q:';
		const atc = legacyVatAtcs(true)[0].value;
		const vat = serializeBusinessTaxSubmission('2550Q', {
			[vatPrefix + 'txtYear']: '2023', [vatPrefix + 'RtnMonth']: '03', [vatPrefix + 'OptQuarter']: '1',
			'taxmate:vat:legacy:1:count': '1', [vatPrefix + 'txtAtcCde1']: atc,
			[vatPrefix + 'txtAmountSales1']: '1060.00', [vatPrefix + 'txtOutputTax1']: '127.20'
		});
		expect(vat?.xml).toContain(record(vatPrefix + 'txtAtcCde1', atc));
		expect(vat?.xml).toContain(record(vatPrefix + 'txtAmountSales1', '1060.00'));
		const percentage = serializeBusinessTaxSubmission('2551M', {
			'frm2551m:ReturnMonth': '01', 'frm2551m:txtNo3Year': '2017',
			'percentageCreditRows': '1', 'frm2551m:txtNameOfWithAgent1': 'PAYOR'
		});
		expect(percentage?.xml).toContain(record('frm2551m:txtNameOfWithAgent0', 'PAYOR'));
		expect(percentage?.xml).toContain(record('frm2551m:txtTaxWithheld0', '0.00'));
	});

	it.each([
		['2551', 'frm2551:rtnMonth', 'frm2551:txtYear', 'frm2551:qtr', 'frm2551:txtTax14B', 'frm2551:txtTax14D', 'PT120', '5.00', '2.00'],
		['2551M', 'frm2551m:ReturnMonth', 'frm2551m:txtNo3Year', '', 'atcCode1', 'txtTaxRate1', 'PT130', '4.00', '10.00']
	])('checks that %s staged insurance rates are representable by the installer', (code, month, year, quarter, atc, rate, selected, unsupported, supported) => {
		const values = { [month]: '06', [year]: '2009', [atc]: selected, ...(quarter ? { [quarter]: '2' } : {}) };
		expect(() => serializeLegacySubmission(code, { ...values, [rate]: unsupported })).toThrow(/rate.*electronic filing/i);
		expect(serializeLegacySubmission(code, { ...values, [rate]: supported })?.formCode).toBe(code);
	});

	it('replaces revised VAT schedule placeholders and uses Manila’s submission date', () => {
		const copy = serializeBusinessTaxSubmission('2550Qv2024', {
			'frm2550qv2024:selectedMonthNo2': '12', 'frm2550qv2024:txtYearNo2': '2025',
			'frm2550qv2024:OptQuarter': '2', 'taxmate:vat:2024:1:count': '1',
			txtDatePurchase10: '2025-04-02', txtAmountPurchase10: '1000000.00'
		}, new Date('2026-01-02T16:15:00Z'));
		expect(copy?.xml.match(/<div>txtDatePurchase10=/g)).toHaveLength(2);
		expect(copy?.xml).toContain(record('txtDatePurchase10', '04/02/2025'));
		expect(copy?.xml).not.toContain('<div>txtDatePurchase11=');
		expect(copy?.xml).toMatch(/All Rights Reserved BIR 2012\.0<dateFiled>2026\/01\/03<\/dateFiled>\n$/);
	});
});

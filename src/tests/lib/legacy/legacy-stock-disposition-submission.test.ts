import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeLegacyStockDispositionSubmission } from '$lib/legacy/legacy-stock-disposition-submission';

const prefix = 'frm1707:';
const draft = {
	transactionDate: '2017-03-04', amended: 'N', atc: 'II030',
	tin1: '382', tin2: '123', tin3: '987', branch: '001', sellerName: 'Example Taxpayer',
	rdo: '043', address: '1 Example Street', zip: '1000',
	buyerName: 'Example Buyer', buyerAddress: '3 Example Street', buyerTin: '456-123-987-002',
	buyerRdo: '043', buyerZip: '1200', relief: 'N', transactionKind: 'cash',
	stockRows: '1', stockName1: 'Example Shares', stockQuantity1: '100', stockCertificate1: '112',
	stockValue1: '125000', costRows: '1', costParticulars1: 'Original price', costAmount1: '5000',
	transactionTax: '7000'
};

const calculated = (overrides: Record<string, string> = {}) => {
	const values = Object.fromEntries(Object.entries({ ...draft, ...overrides })
		.map(([key, value]) => [prefix + key, value]));
	return getReturnExportValues('1707', values);
};

const prepare = (overrides: Record<string, string> = {}) =>
	serializeLegacyStockDispositionSubmission(calculated(overrides));

describe('Form 1707 July 1999 installer submission copy', () => {
	it('includes the buyer TIN in the filename and uses the graduated cash tax', () => {
		const payload = prepare();
		expect(payload?.formCode).toBe('1707');
		expect(payload?.returnPeriod).toBe('03042017_45612398700002');
		expect(payload?.xml).toContain('<div>frm1707:txtTaxDue=7,000.00frm1707:txtTaxDue=</div>');
		expect(payload?.xml).toContain('<div>txtSched1StockCertNum0=112txtSched1StockCertNum0=</div>');
	});

	it('matches the original cleartext record order and field representation', () => {
		// Replayed the 7.9.6.2 BIR-Form1707.hta saveEncryptedProfile(true) with
		// this synthetic sale and in-memory I/O. HTA SHA-256:
		// 2d7db1157a9ef251271cd36683829d8bda33767cea7a9adff1c67d3276835a93
		expect(createHash('sha256').update(prepare()?.xml ?? '').digest('hex'))
			.toBe('4c47baa81b8d718605a06ac6d06b994a8deed830ced9a57ea18d45600a052bf9');
	});

	it('repeats both schedules, applies an amended credit, and allocates V1', () => {
		const payload = prepare({
			amended: 'Y', previousTax: '1000', surcharge: '100', interest: '50', compromise: '25',
			stockRows: '2', stockName2: 'Second shares', stockQuantity2: '12', stockCertificate2: '123',
			stockValue2: '10000', costRows: '2', costParticulars2: 'Transfer costs', costAmount2: '1000',
			transactionTax: '7900'
		});
		expect(payload?.returnPeriod).toBe('03042017_45612398700002V1');
		expect(payload?.xml).toContain('<div>txtSched1CorpStockName1=Second sharestxtSched1CorpStockName1=</div>');
		expect(payload?.xml).toContain('<div>txtSched2Amt1=1,000.00txtSched2Amt1=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtTotal=7,075.00frm1707:txtTotal=</div>');
	});

	it('checks cash and foreclosure brackets and keeps the treaty tax amount', () => {
		expect(prepare({ stockValue1: '75000', transactionTax: '3500' })?.xml)
			.toContain('<div>frm1707:txtTaxDue=3,500.00frm1707:txtTaxDue=</div>');
		expect(() => prepare({ transactionKind: 'foreclosure', transactionTax: '12000' })).toThrow('Check Item 21.');
		expect(prepare({ transactionKind: 'foreclosure', relief: 'Y', reliefDetails: '1', transactionTax: '20' })?.xml)
			.toContain('<div>frm1707:txtSpecify=1frm1707:txtSpecify=</div>');
	});

	it('preserves matching installment values and refuses to overwrite a different Item 22', () => {
		const values = {
			transactionKind: 'installment', instPrice: '125000', installments: '4', periodInstallment: '1000',
			firstYearCollection: '2000', installmentTax: '2000', collectionDate: '2017-04-09'
		};
		const xml = prepare(values)?.xml;
		expect(xml).toContain('<div>frm1707:txt17Total=2,000.00frm1707:txt17Total=</div>');
		expect(xml).toContain('<div>frm1707:txtTaxDue2=2,000.00frm1707:txtTaxDue2=</div>');
		expect(xml).toContain('<div>frm1707:txt17DateDay=09frm1707:txt17DateDay=</div>');
		expect(xml).not.toContain('txtSched1CorpStockName0');
		expect(() => prepare({ ...values, installmentTax: '300' })).toThrow('copies Item 17G into Item 22');
	});

	it('requires stock certificate numbers and rejects holdings with an Other transaction', () => {
		expect(() => prepare({ stockCertificate1: '' })).toThrow('stock certificate number');
		expect(() => prepare({ transactionKind: 'other', otherTransaction: 'Other disposition' })).toThrow('disables Schedule 1');
		expect(prepare({ transactionKind: 'other', otherTransaction: 'Other disposition', stockRows: '0' })?.xml)
			.toContain('<div>frm1707:txt16Specify=Other dispositionfrm1707:txt16Specify=</div>');
	});

	it('requires both RDOs and the historical date range', () => {
		expect(() => prepare({ buyerRdo: '' })).toThrow('buyer’s RDO codes');
		expect(() => prepare({ transactionDate: '2018-01-01' })).toThrow('through 2017');
		expect(prepare({ transactionDate: '2017-12-31' })?.returnPeriod).toBe('12312017_45612398700002');
	});
});

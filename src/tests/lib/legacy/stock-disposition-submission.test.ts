import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { serializeStockDisposition2018Submission, serializeStockDispositionSubmission } from '$lib/legacy/stock-disposition-submission';
import { getReturnExportValues } from '$lib/forms/form-runtime';

const code = '1707v2021';
const prefix = 'frm1707v2021:';
const draft = {
	transactionDate: '2025-03-04', amended: 'N', atc: 'II030',
	tin1: '382', tin2: '123', tin3: '987', branch: '001', sellerName: 'Example Taxpayer', rdo: '043',
	address: '1 Example Street', zip: '1000', phone: '09123456789', email: 'example+filing@example.test',
	sellerRows: '1', sellerName1: 'Example Seller', sellerAddress1: '2 Example Street', sellerTin1: '382-123-987-001',
	buyerRows: '1', buyerName1: 'Example Buyer', buyerAddress1: '3 Example Street', buyerTin1: '456-123-987-002',
	relief: 'N', transactionKind: 'cash',
	stockRows: '1', stockName1: 'Example Shares', stockQuantity1: '100', stockCertificate1: '112', stockValue1: '15000',
	costRows: '1', costParticulars1: 'Original price', costAmount1: '5000'
};

const calculated = (overrides: Record<string, string> = {}) => {
	const values = Object.fromEntries(Object.entries({ ...draft, ...overrides }).map(([key, value]) => [prefix + key, value]));
	return getReturnExportValues(code, values);
};

const prepare = (overrides: Record<string, string> = {}) => serializeStockDispositionSubmission(calculated(overrides));

describe('Form 1707 April 2021 installer submission copy', () => {
	it('maps a cash disposition to the April 2021 code, transaction date and capital gains records', () => {
		const payload = prepare();
		expect(payload?.formCode).toBe(code);
		expect(payload?.returnPeriod).toBe('03042025');
		expect(payload?.xml).toContain('<div>frm1707:rdoPg1I9TransDescCash=truefrm1707:rdoPg1I9TransDescCash=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg1I7BuyerTIN0=45612398700002frm1707:txtPg1I7BuyerTIN0=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg2P4Sch2NoOfShares1=100.000frm1707:txtPg2P4Sch2NoOfShares1=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg1P2I13TaxDueForTrans=1,500.00frm1707:txtPg1P2I13TaxDueForTrans=</div>');
		expect(payload?.xml).toContain('<div>frm1707:ProfileEmailAddr=example+filing@example.testfrm1707:ProfileEmailAddr=</div>');
	});

	it('matches the original HTA cleartext order and field representation', () => {
		// Replayed the original 7.9.6.2 BIR-Form1707v2021.hta saveEncryptedProfile(true)
		// with this synthetic cash sale, MSHTA text fallback, and in-memory I/O.
		// SHA-256 of the original HTA: 9f7e0f78582b78f7a16576bc2cf668cfeaf0680d1454c0ecbb124cfea84692b9.
		expect(createHash('sha256').update(prepare()?.xml ?? '').digest('hex'))
			.toBe('ea5343a82c621acd0ad22cbcad48e72f1fc393fcaf65a94c6a14d6b5f1be2ed6');
	});

	it('separates installment tax from transaction tax and versions amendments', () => {
		const payload = prepare({
			transactionKind: 'installment', amended: 'Y', previousTax: '50',
			collectionDate: '2025-04-04', instPrice: '15000', installments: '3', periodInstallment: '5000'
		});
		expect(payload?.returnPeriod).toBe('03042025V1');
		expect(payload?.xml).toContain('<div>frm1707:txtPg2P4Sch1I8DateCollection=04/04/2025frm1707:txtPg2P4Sch1I8DateCollection=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg1P2I14TaxDuePmtPriod=750.00frm1707:txtPg1P2I14TaxDuePmtPriod=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg1P2I18TotAmtPyable=700.00frm1707:txtPg1P2I18TotAmtPyable=</div>');
	});

	it('includes additional parties and shares without clipping the original schedules', () => {
		const rows: Record<string, string> = { stockRows: '5', costRows: '5', sellerRows: '4' };
		for (let row = 2; row <= 5; row++) {
			rows['stockName' + row] = 'Share ' + row;
			rows['stockQuantity' + row] = '10';
			rows['stockCertificate' + row] = 'C-' + row;
			rows['stockValue' + row] = '5000';
			rows['costParticulars' + row] = 'Cost ' + row;
			rows['costAmount' + row] = '100';
			if (row <= 4) {
				rows['sellerName' + row] = 'Additional seller ' + row;
				rows['sellerAddress' + row] = 'Example address';
				rows['sellerTin' + row] = '101' + row + '23876';
			}
		}
		const xml = prepare(rows)?.xml ?? '';
		expect(xml).toContain('<div>frm1707:txtPg1I6SellerName3=ADDITIONAL SELLER 4frm1707:txtPg1I6SellerName3=</div>');
		expect(xml).toContain('<div>frm1707:txtPg2P4Sch2NoOfShares4=OTHERSfrm1707:txtPg2P4Sch2NoOfShares4=</div>');
		expect(xml).toContain('<div>frm1707:txtPg2Pt4S2_2Col1=SHARE 5frm1707:txtPg2Pt4S2_2Col1=</div>');
		expect(xml).toContain('<div>frm1707:txtPg2Pt4S3_2Col1=COST 5frm1707:txtPg2Pt4S3_2Col1=</div>');
		expect(xml).toContain('<div>Pg2Pt4S2PopLength=2Pg2Pt4S2PopLength=</div>');
	});

	it('uses the verified 15% rate for a foreign corporation', () => {
		const xml = prepare({ atc: 'IC110', corporationType: 'foreign', transactionKind: 'foreclosure' })?.xml;
		expect(xml).toContain('<div>frm1707:rdoCorpoForeign=truefrm1707:rdoCorpoForeign=</div>');
		expect(xml).toContain('<div>frm1707:txtPg1P2I13AppTaxRate=15frm1707:txtPg1P2I13AppTaxRate=</div>');
	});

	it('rejects a rate that the April 2021 installer cannot reproduce', () => {
		expect(() => serializeStockDispositionSubmission({ ...calculated(), [prefix + 'transactionRate']: '10' }))
			.toThrow('The April 2021 Form 1707 installer expects the 15% tax rate.');
	});
});

const historicalCode = '1707v2018';
const prepareHistorical = (overrides: Record<string, string> = {}) => {
	const values = Object.fromEntries(Object.entries({ ...draft, transactionDate: '2020-03-04', ...overrides })
		.map(([key, value]) => ['frm1707v2018:' + key, value]));
	return serializeStockDisposition2018Submission(getReturnExportValues(historicalCode, values));
};

describe('Form 1707 January 2018 installer submission copy', () => {
	it('uses the historical record ID and whole-peso tax', () => {
		const payload = prepareHistorical({ stockValue1: '15003' });
		expect(payload?.formCode).toBe(historicalCode);
		expect(payload?.returnPeriod).toBe('03042020');
		expect(payload?.xml).toContain('<div>txtPg2P4Sch2TaxBaseSellPrice1:test=15,003.00txtPg2P4Sch2TaxBaseSellPrice1:test=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg1P2I13TaxDueForTrans=1,500.00frm1707:txtPg1P2I13TaxDueForTrans=</div>');
		expect(payload?.xml).not.toContain('txtPg1P2I13AppTaxRate');
		expect(payload?.xml).not.toContain('BrachMask2');
	});

	it('matches the January 2018 source replay across all records', () => {
		// Replayed the January 2018 HTA in the 7.9.6.2 package using the
		// synthetic whole-peso case above and IE name fallback with in-memory I/O.
		// Original HTA SHA-256: ab6f2df2be0de8f9b6562e65489414cf3e256b7bde73ddb12bd17be488266ec4.
		expect(createHash('sha256').update(prepareHistorical({ stockValue1: '15003' })?.xml ?? '').digest('hex'))
			.toBe('c785b88fa8b1d3f3ba4d4b758f33da9e5ef60d942c9b25ad86d9ad4258e692dc');
	});

	it('accepts a variable installment rate below 100% and writes two decimal places', () => {
		const payload = prepareHistorical({
			transactionKind: 'installment', collectionDate: '2020-04-04',
			instPrice: '15000', installments: '3', periodInstallment: '5000',
			installmentRate: '7.5', amended: 'Y', previousTax: '20'
		});
		expect(payload?.returnPeriod).toBe('03042020V1');
		expect(payload?.xml).toContain('<div>frm1707:txtPg2P4Sch1I6ApplcRate=7.50frm1707:txtPg2P4Sch1I6ApplcRate=</div>');
		expect(payload?.xml).toContain('<div>frm1707:txtPg1P2I18TotAmtPyable=355.00frm1707:txtPg1P2I18TotAmtPyable=</div>');
	});

	it('uses 5% for a foreign corporation within the first threshold', () => {
		const xml = prepareHistorical({ atc: 'IC110', corporationType: 'foreign' })?.xml;
		expect(xml).toContain('<div>frm1707:txtPg1P2I13TaxDueForTrans=500.00frm1707:txtPg1P2I13TaxDueForTrans=</div>');
	});

	it('rejects the foreign-corporation calculation the installer applies to the full gain', () => {
		expect(() => prepareHistorical({ atc: 'IC110', corporationType: 'foreign', stockValue1: '125000' }))
			.toThrow('The January 2018 installer applies a different rate calculation to foreign corporation gains above ₱100,000.');
	});

	it('explains when the installer rounding would change the return’s schedule total', () => {
		expect(() => prepareHistorical({
			stockRows: '2', stockValue1: '15000.51',
			stockName2: 'Additional shares', stockQuantity2: '5', stockCertificate2: '113', stockValue2: '6000.51'
		})).toThrow('The January 2018 installer rounds each schedule subtotal to whole pesos and would change the return totals.');
	});

	it.each(['2017-12-31', '2021-04-01'])('rejects a disposition on %s outside the revision range', transactionDate => {
		expect(() => prepareHistorical({ transactionDate }))
			.toThrow('The January 2018 Form 1707 covers transactions from January 1, 2018 through March 31, 2021.');
	});
});

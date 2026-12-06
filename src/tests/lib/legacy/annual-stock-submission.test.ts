import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { serializeAnnualStockSubmission } from '$lib/legacy/annual-stock-submission';
import { serializeLegacySubmission } from '$lib/legacy/submission-payload';
import { getReturnExportValues } from '$lib/forms/form-runtime';

const prefix = 'frm1707Av2021:';
const draft = {
	periodKind: 'C',
	yearEnded: '2025-12-31',
	amended: 'N',
	atc: 'II030',
	tin1: '382',
	tin2: '123',
	tin3: '987',
	branch: '001',
	rdo: '043',
	sellerName: 'Example Seller',
	address: '1 Example Street',
	zip: '1000',
	email: 'example@example.test',
	relief: 'N',
	gainsRows: '1',
	gainsDate1: '2025-03-04',
	gainsStock1: 'Example stock',
	gainsPrice1: '10000',
	gainsCost1: '9000',
	gainsPaid1: '50',
	lossesRows: '0'
};

const prepare = (overrides: Record<string, string> = {}) => {
	const values = Object.fromEntries(Object.entries({ ...draft, ...overrides }).map(([key, value]) => [prefix + key, value]));
	return serializeAnnualStockSubmission(getReturnExportValues('1707Av2021', values));
};

function prepareHistorical(year: string, overrides: Record<string, string> = {}) {
	const values = Object.fromEntries(Object.entries({
		...draft, yearEnded: `${year}-12-31`, gainsDate1: `${year}-03-04`, ...overrides
	}).map(([key, value]) => [`frm1707A:${key}`, value]));
	return serializeLegacySubmission('1707A', getReturnExportValues('1707A', values));
}

it('uses the historical annual stock controls and puts any OTHERS subtotal in the seventh gain slot', () => {
	const gains: Record<string, string> = { gainsRows: '8' };
	for (let row = 2; row <= 8; row++) {
		gains['gainsDate' + row] = '2017-05-06';
		gains['gainsStock' + row] = 'Example ' + row;
		gains['gainsPrice' + row] = '10000';
		gains['gainsCost' + row] = '9000';
	}
	const payload = prepareHistorical('2017', gains);
	expect(payload?.returnPeriod).toBe('12312017');
	expect(payload?.xml).toContain('<div>frm1707A:txtI15TaxDue=400.00frm1707A:txtI15TaxDue=</div>');
	expect(payload?.xml).toContain('<div>frm1707A:txtS1C2NameOfCorporateStockI7=OTHERSfrm1707A:txtS1C2NameOfCorporateStockI7=</div>');
	expect(payload?.xml).toContain('<div>frm1707A:txtS1C2NameOfCorporateStock_2=EXAMPLE 8frm1707A:txtS1C2NameOfCorporateStock_2=</div>');
	expect(payload?.xml).toContain('<div>txtEmail=EXAMPLE@EXAMPLE.TESTtxtEmail=</div>');
	expect(payload?.xml).toContain('<div>driveSelectTPExport=0driveSelectTPExport=</div>');
});

it('does not use the historical graduated rates for a calendar year subject to TRAIN', () => {
	expect(() => prepareHistorical('2018')).toThrow(/historical.*rates/i);
});

describe('Form 1707-A April 2021 installer submission copy', () => {
	it('uses the split year-end date and writes the original uppercase schedule and monetary fields', () => {
		const payload = prepare();
		expect(payload?.returnPeriod).toBe('12312025');
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtS1C1DateOfTransactionI1=03/04/2025frm1707Av2021:txtS1C1DateOfTransactionI1=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtS1C2NameOfCorporateStockI1=EXAMPLE STOCKfrm1707Av2021:txtS1C2NameOfCorporateStockI1=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtI19TotalAmountPayable=100.00frm1707Av2021:txtI19TotalAmountPayable=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:hdnI5TIN4=00001frm1707Av2021:hdnI5TIN4=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:rdoI6RDO=043frm1707Av2021:rdoI6RDO=</div>');
		expect(payload?.xml.endsWith('All Rights Reserved BIR 2014.0')).toBe(true);
	});

	it('matches the original HTA cleartext record order and initialized values', () => {
		// Replayed the 7.9.6.2 BIR-Form1707Av2021.hta saveEncryptedProfile(true)
		// against an initialized frmMain with the synthetic gain above and in-memory I/O.
		// SHA-256 of the original HTA: 9fa3fa93cfdd9003c4ff39097bcad0f988d1146dc2e10cd91e1659f7717a6183.
		expect(createHash('sha256').update(prepare()?.xml ?? '').digest('hex'))
			.toBe('65bb2d8973da0798589b4766c64d107fced9061f7c3ba865737ea92b6df67334');
	});

	it('preserves overflow details and keeps their subtotal in the fourth printed slot', () => {
		const rows: Record<string, string> = { gainsRows: '5' };
		for (let row = 2; row <= 5; row++) {
			rows['gainsDate' + row] = '2025-05-06';
			rows['gainsStock' + row] = 'Example ' + row;
			rows['gainsPrice' + row] = String(row * 1000);
			rows['gainsCost' + row] = String(row * 900);
		}
		const xml = prepare(rows)?.xml ?? '';
		expect(xml).toContain('<div>ModalSched1Length=2ModalSched1Length=</div>');
		expect(xml).toContain('<div>frm1707Av2021:txtS1C2NameOfCorporateStockI4=OTHERSfrm1707Av2021:txtS1C2NameOfCorporateStockI4=</div>');
		expect(xml).toContain('<div>frm1707Av2021:txtS1C2NameOfCorporateStock_1=EXAMPLE 4frm1707Av2021:txtS1C2NameOfCorporateStock_1=</div>');
		expect(xml).toContain('<div>frm1707Av2021:txtS1C2NameOfCorporateStock_2=EXAMPLE 5frm1707Av2021:txtS1C2NameOfCorporateStock_2=</div>');
		expect(xml).toContain('<div>frm1707Av2021:txtS1ModalTotalSellingPrice=9,000.00frm1707Av2021:txtS1ModalTotalSellingPrice=</div>');
	});

	it('uses a fiscal corporate year-end and reserves amendment version 1', () => {
		const payload = prepare({ periodKind: 'F', yearEnded: '2025-06-30', atc: 'IC110', amended: 'Y', previousTax: '200' });
		expect(payload?.returnPeriod).toBe('06302025V1');
		expect(payload?.xml).toContain('<div>frm1707Av2021:rdoI1Fiscal=truefrm1707Av2021:rdoI1Fiscal=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtI19TotalAmountPayable=(100.00)frm1707Av2021:txtI19TotalAmountPayable=</div>');
	});

	it('subtracts losses and keeps prior payments separate when no net capital gains remain', () => {
		const payload = prepare({
			lossesRows: '1', lossesDate1: '2025-04-07', lossesStock1: 'Loss example',
			lossesPrice1: '6000', lossesCost1: '7200'
		});
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtS2C5CapitalLossI1=1,200.00frm1707Av2021:txtS2C5CapitalLossI1=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtI14NetCapitalGainLoss=(200.00)frm1707Av2021:txtI14NetCapitalGainLoss=</div>');
		expect(payload?.xml).toContain('<div>frm1707Av2021:txtI19TotalAmountPayable=(50.00)frm1707Av2021:txtI19TotalAmountPayable=</div>');
	});

	it('rejects a fiscal individual filing before creating any XML', () => {
		expect(() => prepare({ periodKind: 'F', yearEnded: '2025-06-30' })).toThrow('Check the filing period');
	});
});

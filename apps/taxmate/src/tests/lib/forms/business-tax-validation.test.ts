import { describe, expect, it } from 'vitest';
import { businessTaxForms, getBusinessTaxForm, validateBusinessTax } from '#lib/forms/business-tax/index.ts';
import type { Values } from '#lib/forms/business-tax/types.ts';

function errors(code: string, values: Values) {
	return validateBusinessTax(getBusinessTaxForm(code)!, values);
}

const exciseCodes = businessTaxForms.filter(form => form.category === 'Excise Tax').map(form => form.code);

describe('business tax filing dates and payments', () => {
	it.each(exciseCodes)('%s rejects a future return date', code => {
		const date = `frm${code}:returnDate`;
		expect(errors(code, { [date]: '2099-01-01' })[date]).toMatch(/today/);
	});

	it.each([
		['2200A', '1899-12-31'], ['2200AN', '1899-12-31'], ['2200M', '1899-12-31'], ['2200P', '1899-12-31'],
		['2200S', '1899-12-31'], ['2200T', '1899-12-31'], ['2200Tv2020', '1903-12-31'],
		['2200Av2020', '2019-12-31'], ['2200ANv2018', '2017-12-31'], ['2200Cv2018', '2017-12-31'],
		['2200Mv2018', '2017-12-31'], ['2200Pv2020', '2019-12-31']
	])('%s rejects a return date before its earliest accepted date', (code, value) => {
		const date = `frm${code}:returnDate`;
		expect(errors(code, { [date]: value })[date]).toBeTruthy();
	});

	it.each(exciseCodes)('%s requires a positive advance deposit', code => {
		const p = `frm${code}:`;
		const values = { [p + 'paymentManner']: 'deposit' };
		expect(errors(code, values)[p + 'taxPayment']).toMatch(/positive/);
		expect(errors(code, { ...values, [p + 'taxPayment']: '1' })[p + 'taxPayment']).toBeUndefined();
	});

	it('2200Av2020 checks the net shortage after applying payments and credits', () => {
		const p = 'frm2200Av2020:';
		const values = {
			[p + 'paymentManner']: 'actual', [p + 'returnDate']: '2020-01-23',
			[p + 'schedule1-2:count']: '1', [p + 'schedule1-2:1:atc']: 'XA036',
			[p + 'schedule1-2:1:taxableQuantity']: '10',
			[p + 'amended']: 'Y', [p + 'previousPayment']: '10', [p + 'taxPayment']: '15'
		};
		expect(errors('2200Av2020', values)[p + 'taxPayment']).toMatch(/cover/i);
		expect(errors('2200Av2020', { ...values, [p + 'taxPayment']: '410' })[p + 'taxPayment']).toBeUndefined();
	});

	it.each([
		['2551', 'frm2551:', 'forThe', 'txtYear', 'rtnMonth', 'qtr'],
		['2551Qv2018', 'frm2551Qv2018:', 'forThe', 'txtYear', 'rtnMonth', 'qtr'],
		['2553', 'frm2553:', 'itemFiscalStartMonth', 'txtYearEnded', 'itemYearEndMonth', 'optQtr']
	])('%s rejects a quarter that has yet to end', (code, prefix, kind, year, month, quarter) => {
		const values = { [prefix + kind]: 'Y', [prefix + year]: '2099', [prefix + month]: '12', [prefix + quarter]: '1' };
		expect(errors(code, values)[prefix + quarter]).toMatch(/ended/);
	});
});

describe('capital transaction validation', () => {
	it.each([
		['1706', 'transactionDate', '1903-12-31'],
		['1706', 'transactionDate', '2099-01-01'],
		['1707', 'transactionDate', '1903-12-31'],
		['1707', 'transactionDate', '2099-01-01'],
		['1707v2021', 'transactionDate', '2099-01-01'],
		['1707Av2021', 'yearEnded', '2099-12-31']
	])('%s rejects %s=%s outside accepted dates', (code, field, value) => {
		const date = `frm${code}:${field}`;
		expect(errors(code, { [date]: value })[date]).toBeTruthy();
	});

	it('1706 rejects an unsupported buyer RDO code', () => {
		expect(errors('1706', { 'frm1706:buyerRdo': 'abc' })['frm1706:buyerRdo']).toBeTruthy();
	});

	it('1706 rejects the seller’s TIN for the buyer', () => {
		const p = 'frm1706:';
		expect(errors('1706', {
			[p + 'tin1']: '001', [p + 'tin2']: '002', [p + 'tin3']: '003', [p + 'branch']: '00000',
			[p + 'buyerTin']: '001-002-003-000'
		})[p + 'buyerTin']).toMatch(/different/);
	});

	it('1706 validates the count and ordering of installment payments', () => {
		const p = 'frm1706:';
		const validation = errors('1706', {
			[p + 'transactionKind']: 'installment', [p + 'installmentCount']: '0',
			[p + 'transactionDate']: '2025-01-10', [p + 'collectionDate']: '2025-01-09'
		});
		expect(validation[p + 'installmentCount']).toBeTruthy();
		expect(validation[p + 'collectionDate']).toMatch(/transaction date/);
	});

	it('1706 compares saved installment dates with surrounding whitespace', () => {
		const p = 'frm1706:';
		const validation = errors('1706', {
			[p + 'transactionKind']: 'installment', [p + 'installmentCount']: '1',
			[p + 'transactionDate']: ' 2025-01-10 ', [p + 'collectionDate']: '2025-01-09'
		});
		expect(validation[p + 'collectionDate']).toMatch(/transaction date/);
	});

	it('1707v2018 checks the revision window for a saved date with surrounding whitespace', () => {
		const id = 'frm1707v2018:transactionDate';
		expect(errors('1707v2018', { [id]: ' 2021-04-01 ' })[id]).toMatch(/revision/);
	});

	it.each(['1706', '1707v2021'])('%s rejects a future installment collection date', code => {
		const p = `frm${code}:`;
		const validation = errors(code, { [p + 'transactionKind']: 'installment', [p + 'collectionDate']: '2099-01-01' });
		expect(validation[p + 'collectionDate']).toMatch(/today/);
	});

	it.each(['1707', '1707v2018', '1707v2021'])('%s requires a populated share schedule for a cash sale', code => {
		const p = `frm${code}:`;
		expect(errors(code, { [p + 'transactionKind']: 'cash' })[p + 'stockRows']).toBeTruthy();
	});

	it('1707v2021 rejects a populated cash sale with zero shares and basis', () => {
		const p = 'frm1707v2021:';
		const validation = errors('1707v2021', {
			[p + 'transactionKind']: 'cash', [p + 'stockRows']: '1', [p + 'stockName1']: 'TEST',
			[p + 'stockCertificate1']: '42', [p + 'stockQuantity1']: '0', [p + 'stockValue1']: '0'
		});
		expect(validation[p + 'stockQuantity1']).toBeTruthy();
		expect(validation[p + 'stockValue1']).toBeTruthy();
	});
});

describe('counterparty, payment and credit rows', () => {
	it.each(['1', '001-002-003-00000', '12-234-456-7891'])('1800v2018 rejects supplied donee TIN %s', tin => {
		const p = 'frm1800v2018:';
		expect(errors('1800v2018', {
			[p + 'txtTIN1']: '001', [p + 'txtTIN2']: '002', [p + 'txtTIN3']: '003',
			[p + 'txtDoneeNameA']: 'TEST', [p + 'txtDoneeTINA']: tin
		})[p + 'txtDoneeTINA']).toBeTruthy();
	});

	it('1800v2018 permits a named donee with no supplied TIN', () => {
		expect(errors('1800v2018', {
			'frm1800v2018:txtDoneeNameA': 'TEST'
		})['frm1800v2018:txtDoneeTINA']).toBeUndefined();
	});

	it('2000v2018 rejects an incomplete TIN when another party is declared', () => {
		const validation = errors('2000v2018', { 'frm2000:optParty': '1', 'frm2000:txtOtherTIN': '1' });
		expect(validation['frm2000:txtOtherTIN']).toBeTruthy();
	});

	it.each([
		[2, 'Mode2', 'PaymentDate', '2025-02-29'],
		[3, 'Mode1', 'PaymentDate', '2099-01-01'],
		[4, 'Mode3', 'RemittanceDate', '2025-04-31']
	])('2000v2018 checks active Schedule %i dates', (n, mode, field, value) => {
		const id = `frm2000:sched${n}:txt${field}0`;
		expect(errors('2000v2018', { 'frm2000:optMode': mode, [`dstSchedule${n}Rows`]: '1', [id]: value })[id]).toBeTruthy();
		expect(errors('2000v2018', { 'frm2000:optMode': '', [`dstSchedule${n}Rows`]: '1', [id]: value })[id]).toBeUndefined();
	});

	it('2550Qv2024 rejects credit against zero income and preserves positive income entries', () => {
		const values = { 'taxmate:vat:2024:3:count': '1', txtIncomePayment30: '0', txtTotalTaxWithHeld30: '1000000' };
		expect(errors('2550Qv2024', values).txtTotalTaxWithHeld30).toBeTruthy();
		expect(errors('2550Qv2024', { ...values, txtIncomePayment30: '10000', txtTotalTaxWithHeld30: '100' }).txtTotalTaxWithHeld30)
			.toBeUndefined();
	});
});

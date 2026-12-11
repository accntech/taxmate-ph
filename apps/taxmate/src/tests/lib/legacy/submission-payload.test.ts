import { createHash } from 'node:crypto';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listForms } from '#lib/forms/index.ts';
import { createInitialFormValues, ebirformsWorkspace, initialProfile } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
import { getCorporateIncomeForm } from '#lib/forms/corporate-income/index.ts';
import { getIndividualIncomeForm } from '#lib/forms/individual-income/index.ts';
import { getReturnExportValues, withSubmissionBranchCodes } from '#lib/forms/form-runtime.ts';
import { getWithholdingDefinition } from '#lib/forms/withholding/withholding-definitions.ts';
import { serializeLegacySubmission, serializeLegacySubmissionEffect, supportsLegacySubmission } from '#lib/legacy/submission-payload.ts';
import baseline from './fixtures/submission-payload-sha256.json';

const availableForms = listForms().filter(form => form.status === 'ready');

const businessTaxPeriods: Record<string, Record<string, string>> = {
	'1704': { 'frm1704:periodKind': 'C', 'frm1704:yearEnded': '2020' },
	'1706': {
		'frm1706:transactionDate': '2025-07-01', 'frm1706:atc': 'II420', 'frm1706:amended': 'N',
		'frm1706:transactionKind': 'cash', 'frm1706:landTitle': 'T-1234', 'frm1706:sellingPrice': '800000',
		'frm1706:classification': 'residential', 'frm1706:principalResidence': 'N', 'frm1706:replaceResidence': 'N',
		'frm1706:multipleProperties': 'N', 'frm1706:relief': 'N', 'frm1706:rdo': '043',
		'frm1706:buyerRdo': '044', 'frm1706:propertyRdo': '045', 'frm1706:buyerTin': '123-456-789-009',
		'frm1706:tin1': '382', 'frm1706:tin2': '123', 'frm1706:tin3': '987', 'frm1706:branch': '00001',
		'frm1706:sellerName': 'EXAMPLE SELLER', 'frm1706:address': 'EXAMPLE SELLER ADDRESS',
		'frm1706:buyerName': 'EXAMPLE BUYER', 'frm1706:buyerAddress': 'EXAMPLE BUYER ADDRESS',
		'frm1706:propertyLocation': 'EXAMPLE PROPERTY'
	},
	'1800': { 'frm1800:txtDateMonth': '12', 'frm1800:txtDateDay': '31', 'frm1800:txtDateYear': '2017', 'frm1800:amendedRtn': 'N' },
	'1801': { 'frm1801:txtDateMonth': '12', 'frm1801:txtDateDay': '31', 'frm1801:txtDateYear': '2017', 'frm1801:amendedRtn': 'N' },
	'1800v2018': {
		'frm1800v2018:txtMonth': '03', 'frm1800v2018:txtDate': '07', 'frm1800v2018:txtYear': '2024',
		'frm1800v2018:AmendedRtn': 'N', 'frm1800v2018:txtDoneeNameA': 'EXAMPLE DONEE', 'frm1800v2018:txtDoneeTINA': '123-456-789-00001'
	},
	'1801v2018': {
		'frm1801v2018:txtDateMonth': '03', 'frm1801v2018:txtDateDay': '07', 'frm1801v2018:txtDateYear': '2024',
		'frm1801v2018:categoryNonResident': 'N', 'frm1801v2018:amendedRtn': 'N'
	},
	'1707Av2021': {
		'frm1707Av2021:periodKind': 'C', 'frm1707Av2021:yearEnded': '2025-12-31', 'frm1707Av2021:amended': 'N',
		'frm1707Av2021:atc': 'II030', 'frm1707Av2021:relief': 'N', 'frm1707Av2021:gainsRows': '1',
		'frm1707Av2021:gainsDate1': '2025-03-04', 'frm1707Av2021:gainsStock1': 'EXAMPLE STOCK',
		'frm1707Av2021:gainsPrice1': '10000', 'frm1707Av2021:gainsCost1': '9000', 'frm1707Av2021:gainsPaid1': '50',
		'frm1707Av2021:rdo': '043', 'frm1707Av2021:address': 'EXAMPLE ADDRESS',
		'frm1707Av2021:tin1': '382', 'frm1707Av2021:tin2': '123', 'frm1707Av2021:tin3': '987', 'frm1707Av2021:branch': '00001'
	},
	'1707v2021': Object.fromEntries(Object.entries({
		transactionDate: '2025-03-04', amended: 'N', atc: 'II030', relief: 'N', transactionKind: 'cash',
		tin1: '382', tin2: '123', tin3: '987', branch: '00001', sellerName: 'EXAMPLE TAXPAYER',
		rdo: '043', address: 'EXAMPLE ADDRESS', zip: '1000', phone: '09123456789', email: 'filing@example.test',
		sellerRows: '1', sellerName1: 'EXAMPLE SELLER', sellerAddress1: 'EXAMPLE SELLER ADDRESS', sellerTin1: '382-123-987-001',
		buyerRows: '1', buyerName1: 'EXAMPLE BUYER', buyerAddress1: 'EXAMPLE BUYER ADDRESS', buyerTin1: '456-123-987-002',
		stockRows: '1', stockName1: 'EXAMPLE SHARES', stockQuantity1: '100', stockCertificate1: '112', stockValue1: '15000',
		costRows: '1', costParticulars1: 'Original price', costAmount1: '5000'
	}).map(([key, value]) => ['frm1707v2021:' + key, value])),
	'2000': {
		'frm2000:txtMonth1': '03', 'frm2000:txtDate': '07', 'frm2000:txtForYr': '2017', 'frm2000:optSection': 'A',
		'frm2000:txtATC': 'DS125', 'frm2000:txt12B': '170', 'frm2000:txt12G': '123-456-789', 'frm2000:txt12H': '456-789-123-001'
	},
	'2000OT': {
		'frm2000_OT:txtDateMonth': '03', 'frm2000_OT:txtDateDay': '07', 'frm2000_OT:txtDateYear': '2017',
		'frm2000OT:NatureOfTrans': 'shares', 'frm2000OT:txtATC': 'DO125', 'frm2000OT:txt12G': 'EXAMPLE CORP',
		'frm2000OT:txt12H': '12345678900001', 'frm2000OT:txt12L': '170.00'
	},
	'2000v2018': {
		'frm2000:txtMonth': '09', 'frm2000:txtYear': '2023', 'frm2000:optMode': 'Mode2',
		dstStampRows: '1', drpATCCode0: 'DS106', 'frm2000:sched1:txtTaxBase0': '5000000'
	},
	'2000OTv2018': {
		'frm2000OT:txtTransactionDate': '2023-09-15', 'frm2000OT:ATC': 'DO122',
		'frm2000OT:rbTransNature': 'capital', 'frm2000OT:Sched2:txtGrossSellingPrice': '1000'
	},
	'2200Cv2018': {
		'frm2200Cv2018:returnDate': '2024-03-10', 'frm2200Cv2018:paymentManner': 'actual',
		'frm2200Cv2018:productionRegion': 'National Capital Region (NCR)', 'frm2200Cv2018:productionProvince': 'No province',
		'frm2200Cv2018:productionCity': 'Quezon City', 'frm2200Cv2018:schedule1:count': '1',
		'frm2200Cv2018:schedule1:1:nonInvasiveCount': '1', 'frm2200Cv2018:schedule1:1:nonExcisableCount': '1',
		'frm2200Cv2018:schedule1:1:excisableCount': '1', 'frm2200Cv2018:schedule1:1:excisableReceipts': '10000'
	},
	'2200A': {
		'frm2200A:returnDate': '2017-03-10', 'frm2200A:paymentManner': 'actual', 'frm2200A:taxPayment': '416.30',
		'frm2200A:lineOfBusiness': 'Manufacturing', 'frm2200A:psic': '1101', 'frm2200A:email': 'filing@example.test',
		'frm2200A:zipCode': '1100', 'frm2200A:contact': '0212345678',
		'frm2200A:productionRegion': 'National Capital Region (NCR)', 'frm2200A:productionProvince': 'No province', 'frm2200A:productionCity': 'Quezon City',
		'frm2200A:removalRegion': 'National Capital Region (NCR)', 'frm2200A:removalProvince': 'No province', 'frm2200A:removalCity': 'Quezon City',
		'frm2200A:schedule1-2:count': '2', 'frm2200A:schedule1-2:1:atc': 'XA035', 'frm2200A:schedule1-2:1:taxableValue': '1000',
		'frm2200A:schedule1-2:2:atc': 'XA036', 'frm2200A:schedule1-2:2:taxableQuantity': '10'
	},
	'2200AN': {
		'frm2200AN:returnDate': '2017-03-10', 'frm2200AN:paymentManner': 'deposit', 'frm2200AN:taxPayment': '1000',
		'frm2200AN:productionRegion': 'National Capital Region (NCR)', 'frm2200AN:productionProvince': 'No province',
		'frm2200AN:productionCity': 'Quezon City', 'frm2200AN:productionAddress': '1 EXAMPLE PRODUCTION ROAD',
		'frm2200AN:removalRegion': 'National Capital Region (NCR)', 'frm2200AN:removalProvince': 'No province',
		'frm2200AN:removalCity': 'Quezon City', 'frm2200AN:removalAddress': '2 EXAMPLE REMOVAL ROAD'
	},
	'2200M': {
		'frm2200M:returnDate': '2017-03-10', 'frm2200M:paymentManner': 'actual', 'frm2200M:taxPayment': '20', 'frm2200M:quarterly': 'Y',
		'frm2200M:productionRegion': 'National Capital Region (NCR)', 'frm2200M:productionProvince': 'No province',
		'frm2200M:productionCity': 'Quezon City', 'frm2200M:productionAddress': '1 EXAMPLE PRODUCTION ROAD',
		'frm2200M:removalRegion': 'National Capital Region (NCR)', 'frm2200M:removalProvince': 'No province',
		'frm2200M:removalCity': 'Quezon City', 'frm2200M:removalAddress': '2 EXAMPLE REMOVAL ROAD',
		'frm2200M:schedule1:count': '1', 'frm2200M:schedule1:1:atc': 'XM030', 'frm2200M:schedule1:1:taxableVolume': '10',
		'frm2200M:schedule1:1:localTaxableValue': '1000'
	},
	'2200P': {
		'frm2200P:returnDate': '2017-03-10', 'frm2200P:paymentManner': 'actual', 'frm2200P:taxPayment': '435',
		'frm2200P:productionRegion': 'National Capital Region (NCR)', 'frm2200P:productionProvince': 'No province',
		'frm2200P:productionCity': 'Quezon City', 'frm2200P:productionAddress': '1 EXAMPLE PRODUCTION ROAD',
		'frm2200P:removalRegion': 'National Capital Region (NCR)', 'frm2200P:removalProvince': 'No province',
		'frm2200P:removalCity': 'Quezon City', 'frm2200P:removalAddress': '2 EXAMPLE REMOVAL ROAD',
		'frm2200P:schedule1:count': '1', 'frm2200P:schedule1:1:atc': 'XP060', 'frm2200P:schedule1:1:local': '100'
	},
	'2200S': {
		'frm2200S:returnDate': '2024-03-10', 'frm2200S:paymentManner': 'actual',
		'frm2200S:productionRegion': 'National Capital Region (NCR)', 'frm2200S:productionProvince': 'No province',
		'frm2200S:productionCity': 'Quezon City', 'frm2200S:removalRegion': 'National Capital Region (NCR)',
		'frm2200S:removalProvince': 'No province', 'frm2200S:removalCity': 'Quezon City',
		'frm2200S:schedule1:count': '1', 'frm2200S:schedule1:1:atc': 'XB010', 'frm2200S:schedule1:1:volume': '10'
	},
	'2200T': {
		'frm2200T:returnDate': '2017-03-10', 'frm2200T:paymentManner': 'actual', 'frm2200T:taxPayment': '300',
		'frm2200T:registeredName': 'EXAMPLE MANUFACTURER', 'frm2200T:registeredAddress': 'EXAMPLE ADDRESS',
		'frm2200T:lineOfBusiness': 'Manufacturing', 'frm2200T:psic': '12000', 'frm2200T:email': 'filing@example.test',
		'frm2200T:zipCode': '1100', 'frm2200T:contact': '0212345678',
		'frm2200T:productionRegion': 'National Capital Region (NCR)', 'frm2200T:productionProvince': 'No province', 'frm2200T:productionCity': 'Quezon City',
		'frm2200T:removalRegion': 'National Capital Region (NCR)', 'frm2200T:removalProvince': 'No province', 'frm2200T:removalCity': 'Quezon City',
		'frm2200T:schedule1-2:count': '1', 'frm2200T:schedule1-2:1:atc': 'XT040', 'frm2200T:schedule1-2:1:taxableQuantity': '10'
	},
	'2200Tv2020': {
		'frm2200Tv2020:returnDate': '2023-03-10', 'frm2200Tv2020:paymentManner': 'actual', 'frm2200Tv2020:taxPayment': '600',
		'frm2200Tv2020:registeredAddress': 'EXAMPLE ADDRESS', 'frm2200Tv2020:zipCode': '1100', 'frm2200Tv2020:contact': '0212345678',
		'frm2200Tv2020:productionRegion': 'National Capital Region (NCR)', 'frm2200Tv2020:productionProvince': 'No province',
		'frm2200Tv2020:productionCity': 'Quezon City', 'frm2200Tv2020:removalRegion': 'National Capital Region (NCR)',
		'frm2200Tv2020:removalProvince': 'No province', 'frm2200Tv2020:removalCity': 'City of Pasig',
		'frm2200Tv2020:schedule1-2:count': '1', 'frm2200Tv2020:schedule1-2:1:atc': 'XT040', 'frm2200Tv2020:schedule1-2:1:taxableQuantity': '10'
	},
	'2550M': { 'frm2550m:RtnYear': '01', 'frm2550m:txtYear': '2022' },
	'2550Q': { 'frm2550q:txtYear': '2023', 'frm2550q:OptQuarter': '1' },
	'2550Qv2024': { 'frm2550qv2024:txtYearNo2': '2025', 'frm2550qv2024:OptQuarter': '1' },
	'2551': { 'frm2551:txtYear': '2017', 'frm2551:qtr': '1' },
	'2551Qv2018': { 'frm2551Qv2018:txtYear': '2025', 'frm2551Qv2018:qtr': '1' },
	'2551M': { 'frm2551m:txtYear': '2017', 'frm2551m:ReturnMonth': '01', 'frm2551m:txtNo3Year': '2017' },
	'2552': { 'frm2552:txtMonth1': '06', 'frm2552:txtDate': '30', 'frm2552:txtForYr': '2025', 'frm2552:PayPenalties': 'Y' },
	'2552v2018': { 'frm2552:txtPg1I1Month': '06', 'frm2552:txtPg1I1Day': '30', 'frm2552:txtPg1I1Year': '2025', 'frm2552:rdoPg1I11Transaction': 'LSE' },
	'2553': { 'frm2553:txtYearEnded': '2025', 'frm2553:optQtr': '1' }
};

function renameFixture(sourceCode: string, code: string, date: Record<string, string>) {
	return { ...Object.fromEntries(Object.entries(businessTaxPeriods[sourceCode]).map(([key, value]) =>
		[key.replace(`frm${sourceCode}:`, `frm${code}:`), value]
	)), ...date };
}

businessTaxPeriods['1707A'] = renameFixture('1707Av2021', '1707A', {
	'frm1707A:yearEnded': '2017-12-31', 'frm1707A:gainsDate1': '2017-03-04'
});
businessTaxPeriods['1707v2018'] = renameFixture('1707v2021', '1707v2018', { 'frm1707v2018:transactionDate': '2020-03-04' });
businessTaxPeriods['1707'] = renameFixture('1707v2021', '1707', {
	'frm1707:transactionDate': '2017-03-04', 'frm1707:buyerName': 'EXAMPLE BUYER',
	'frm1707:buyerAddress': 'EXAMPLE BUYER ADDRESS', 'frm1707:buyerTin': '456-123-987-002',
	'frm1707:buyerRdo': '043', 'frm1707:buyerZip': '1200', 'frm1707:transactionTax': '500'
});

describe('direct eBIRForms submission coverage', () => {
	beforeEach(() => vi.useFakeTimers({ now: new Date(baseline.clock), toFake: ['Date'] }));
	afterEach(() => vi.useRealTimers());

	it('preserves the absence of an unsupported payload', () => {
		expect(serializeLegacySubmission('unsupported', {})).toBeUndefined();
	});

	it('preserves the original thrown value when the encoder cannot read a field', () => {
		const failure = new Error('cannot read field');
		const values = new Proxy({}, { ownKeys: () => { throw failure; } });
		let thrown: unknown;
		try {
			serializeLegacySubmission('1601EQ', values);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBe(failure);
	});

	it('defers encoding until run and tags the original serialization failure', () => {
		const failure = new Error('cannot read field');
		const ownKeys = vi.fn(() => { throw failure; });
		const program = serializeLegacySubmissionEffect('1601EQ', new Proxy({}, { ownKeys }));

		expect(ownKeys).not.toHaveBeenCalled();
		const result = Effect.runSync(Effect.result(program));
		expect(ownKeys).toHaveBeenCalledOnce();
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) {
			expect(result.failure).toEqual({ _tag: 'SubmissionEncodingFailure', formCode: '1601EQ', cause: failure });
			expect(result.failure.cause).toBe(failure);
		}
	});

	it('enables the normal submission action and builds an installer package for historical Form 1704', () => {
		expect(ebirformsWorkspace.canSubmitReturn('1704')).toBe(true);
		const values = getReturnExportValues('1704', businessTaxPeriods['1704']);
		expect(serializeLegacySubmission('1704', values)).toMatchObject({
			formCode: '1704', returnPeriod: '122020'
		});
	});

	it('routes a compatible constructive-affixture Form 2000 through the usual submission action', () => {
		expect(ebirformsWorkspace.canSubmitReturn('2000v2018')).toBe(true);
		const values = getReturnExportValues('2000v2018', businessTaxPeriods['2000v2018']);
		expect(serializeLegacySubmission('2000v2018', values)).toMatchObject({
			formCode: '2000v2018', returnPeriod: '092023'
		});
	});

	it.each([
		['1706', '07012025_T1234'], ['1707', '03042017_45612398700002'], ['1707v2018', '03042020'], ['1707v2021', '03042025'], ['1707A', '12312017'],
		['2000OT', '03072017'], ['2200Tv2020', '03102023'],
		['1707Av2021', '12312025'], ['1800', '12312017'], ['1800v2018', '03072024'], ['1801', '12312017'],
		['1801v2018', '03072024'], ['2000OTv2018', '09152023'], ['2200Cv2018', '03102024']
	])('exposes %s through the same action and uses its installer filename period', (code, returnPeriod) => {
		expect(ebirformsWorkspace.canSubmitReturn(code)).toBe(true);
		const profile = { ...initialProfile, tin1: '382', taxpayerName: 'EXAMPLE FILING', address: 'EXAMPLE ADDRESS' };
		const values = getReturnExportValues(code, { ...createInitialFormValues(profile, code), ...businessTaxPeriods[code] });
		expect(serializeLegacySubmission(code, values)).toMatchObject({ formCode: code, returnPeriod });
	});

	it('has an installer payload encoder for all catalog revisions that support electronic filing', () => {
		const missing = availableForms.filter(form => form.submission !== 'local-only' && !supportsLegacySubmission(form.code));
		expect(missing.map(form => form.code)).toEqual([]);
	});

	it('keeps preparation-only revisions out of the live sender', () => {
		const local = availableForms.filter(form => form.submission === 'local-only');
		expect(local.map(form => form.code).sort()).toEqual(['1621', '2200ANv2018', '2200Av2020', '2200Mv2018', '2200Pv2020']);
		expect(local.some(form => supportsLegacySubmission(form.code))).toBe(false);
	});

	it.each([['2000', /^03072017\d{6}$/], ['2200A', /^03102017\d{6}$/], ['2200AN', /^03102017\d{6}$/], ['2200M', /^03102017\d{6}$/],
		['2200P', /^03102017\d{6}$/], ['2200S', /^03102024\d{6}$/], ['2200T', /^03102017\d{6}$/]])('uses the transaction date and a timestamp for the Form %s native filename', (code, period) => {
		expect(ebirformsWorkspace.canSubmitReturn(code)).toBe(true);
		const values = getReturnExportValues(code, businessTaxPeriods[code]);
		expect(serializeLegacySubmission(code, values)?.returnPeriod).toMatch(period);
	});

	it.each(['2200Av2020', '2200ANv2018', '2200Mv2018', '2200Pv2020'])('keeps %s preparation-only when the installer lacks a production route', code => {
		expect(ebirformsWorkspace.canSubmitReturn(code)).toBe(false);
		expect(supportsLegacySubmission(code)).toBe(false);
	});

	it.each(availableForms.map(form => form.code).filter(supportsLegacySubmission))('builds a package from the editor value model for %s', code => {
		const profile = { ...initialProfile, tin1: '382', taxpayerName: 'EXAMPLE FILING', lineOfBusiness: 'Services' };
		const values = createInitialFormValues(profile, code);
		const corporate = getCorporateIncomeForm(code);
		const income = getIndividualIncomeForm(code);
		const withholding = getWithholdingDefinition(code);
		const quarter = corporate?.quarter ?? income?.quarter ?? withholding?.quarterField ?? 'frm1601EQ:optQuarter';
		const month = corporate?.month ?? withholding?.monthField;
		values[quarter] = corporate || income ? '1' : 'Q1';
		if (month) values[month] = '01';
		if (income) values[income.year] ||= code === '1700' ? '2017' : '2025';
		if (withholding?.dateField) values[withholding.dateField] = '2026-01-25';
		if (code === '1606') values['frm1606:txtTCT'] = 'T-123456';
		Object.assign(values, businessTaxPeriods[code]);
		const prepared = getReturnExportValues(code, withSubmissionBranchCodes(code, values));
		const payload = serializeLegacySubmission(code, { ...prepared, txtEmail: profile.email });
		expect(payload?.formCode).toBe(code);
		const period = code === '1606' ? /^01252026_T123456$/ : code === '1706' ? /^07012025_T1234$/
			: code === '1707' ? /^03042017_45612398700002$/ : code === '2552' ? /^06302025_LSE$/ : /^[A-Z\d]+$/i;
		expect(payload?.returnPeriod).toMatch(period);
		expect(payload?.xml).toMatch(/<div>[^=]+=382[^=]+=<\/div>/);
		const original = (baseline.forms as Record<string, string[]>)[code];
		expect([payload?.returnPeriod, createHash('sha256').update(payload?.xml ?? '').digest('hex')]).toEqual(original);
	});

	it('keeps forms outside the TaxMate catalog out of the legacy sender', () => {
		expect(supportsLegacySubmission('2550DS')).toBe(false);
	});
});

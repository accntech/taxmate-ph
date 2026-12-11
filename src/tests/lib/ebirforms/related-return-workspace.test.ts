import { beforeEach, expect, it, vi } from 'vitest';
import { ebirformsWorkspace as workspace, initialProfile } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';

import { getEbirformsShellState } from '#lib/ebirforms/shell-state.svelte.ts';
import { serializeLegacyXml } from '#lib/legacy/xml.ts';

const quarter = 'frm1601EQ:optQuarter';
const year = 'frm1601EQ:txtYear';
const amended = 'frm1601EQ:optAmendedReturn';

beforeEach(async () => {
	const storage = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value)
	});
	vi.stubGlobal('window', {});
	vi.stubGlobal('navigator', { locks: { request: async (_name: string, callback: () => unknown) => callback() } });
	workspace.profiles = [{ ...initialProfile }];
	workspace.discardReturnChanges();
	await workspace.loadCreatedReturns();
});

it('marks a new return amended after an external filing for the same quarter and clears it for a different quarter', async () => {
	const filed = workspace.createReturn(initialProfile.id, '1601EQ')!;
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(await workspace.recordExternalSubmission(filed, 'efps', '2025-04-20T10:00:00')).toBe(true);

	workspace.createReturn(initialProfile.id, '1601EQ');
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	await vi.waitFor(() => expect(workspace.formValues[amended]).toBe('Y'));

	workspace.updateFormValues({ [quarter]: 'Q2' });
	await vi.waitFor(() => expect(workspace.formValues[amended]).toBe('N'));
});

it('prefills 1701Q prior income from a recorded filing and preserves a saved override', async () => {
	const code = '1701Qv2018';
	const field = 'frm1701q:txt50A';
	const base = { 'frm1701q:txtYear': '2025', 'frm1701q:optTaxpayerType': '2', 'frm1701q:optATC': 'II017' };
	const filed = workspace.createReturn(initialProfile.id, code)!;
	workspace.updateFormValues({ ...base, 'frm1701q:DateQuarter': '1', 'frm1701q:txt47A': '80000' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(await workspace.recordExternalSubmission(filed, 'efps', '2025-05-10T09:15:00')).toBe(true);

	const next = workspace.createReturn(initialProfile.id, code)!;
	workspace.updateFormValues({ ...base, 'frm1701q:DateQuarter': '2' });
	await vi.waitFor(() => expect(Number(workspace.formValues[field])).toBe(80000));
	expect(workspace.formValues['frm1701q:AmendedRtn']).toBe('N');
	workspace.updateFormValues({ [field]: '75000' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(workspace.openReturn(next)).toBe(true);
	await workspace.refreshRelatedReturns(true);
	expect(Number(workspace.formValues[field])).toBe(75000);
	workspace.applyRelatedReturns(true, { amendment: false, fields: [field] });
	expect(Number(workspace.formValues[field])).toBe(75000);
});

it('offers a historical external mark for confirmation without treating its values as filed evidence', async () => {
	const saved = workspace.createReturn(initialProfile.id, '1601EQ')!;
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	const storage = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!);
	Object.assign(storage.returns[0], { status: 'Submitted', finalFlag: '1', submissionChannel: 'efps', submittedAt: 1_744_000_000_000 });
	localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify(storage));
	await workspace.loadCreatedReturns();

	workspace.createReturn(initialProfile.id, '1601EQ');
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	await vi.waitFor(() => expect(workspace.relatedReturns?.amendment.status).toBe('ambiguous'));
	expect(workspace.formValues[amended]).toBe('N');
	await workspace.selectRelatedFiling(`external-mark:${saved}`);
	expect(workspace.formValues[amended]).toBe('Y');
});

it('prefills 2550Q excess input tax across year-end before saving the new quarter', async () => {
	const code = '2550Qv2024';
	const prefix = 'frm2550qv2024:';
	const filed = workspace.createReturn(initialProfile.id, code)!;
	workspace.updateFormValues({
		[prefix + 'txtYearNo2']: '2024',
		[prefix + 'OptQuarter']: '4',
		[prefix + 'optAmend']: 'Y',
		[prefix + 'OptShortPrd']: 'N',
		[prefix + 'domesticPurchase']: '100000'
	});
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(await workspace.recordExternalSubmission(filed, 'efps', '2025-01-20T09:15:00')).toBe(true);
	workspace.createReturn(initialProfile.id, code);
	workspace.updateFormValues({
		[prefix + 'txtYearNo2']: '2025',
		[prefix + 'OptQuarter']: '1',
		[prefix + 'optAmend']: 'Y',
		[prefix + 'OptShortPrd']: 'N'
	});
	await vi.waitFor(() => expect(workspace.formValues[prefix + 'inputTaxCarried']).toBe('12000'));
});

it('asks for actual monthly payment before applying a filed 0619-E amount and preserves edits', async () => {
	const source = workspace.createReturn(initialProfile.id, '0619E')!;
	workspace.updateFormValues({ 'frm0619E:txtYear': '2025', 'frm0619E:txtMonth': '01', 'frm0619E:txtTax14': '4200' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(await workspace.recordExternalSubmission(source, 'efps', '2025-02-10T09:15:00')).toBe(true);
	const target = workspace.createReturn(initialProfile.id, '1601EQ')!;
	const firstMonth = 'frm1601EQ:txtRemittanceFirstMonth';
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	await vi.waitFor(() => expect(workspace.relatedReturns?.proposals).toContainEqual(expect.objectContaining({
		field: firstMonth, amount: 4200, requiresPaymentConfirmation: true
	})));
	workspace.applyRelatedReturns();
	expect(Number(workspace.formValues[firstMonth])).toBe(0);
	expect(workspace.confirmRelatedPayment(firstMonth, '')).toBe(false);
	expect(workspace.confirmRelatedPayment(firstMonth, '3,900.50')).toBe(true);
	expect(Number(workspace.formValues[firstMonth])).toBe(3900.50);
	workspace.updateFormValues({ [firstMonth]: '3901' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(workspace.openReturn(target)).toBe(true);
	await workspace.refreshRelatedReturns(true);
	expect(Number(workspace.formValues[firstMonth])).toBe(3901);
});

it('corrects recorded payment evidence without changing the filing date or adding a second payment', async () => {
	const source = workspace.createReturn(initialProfile.id, '0619E')!;
	workspace.updateFormValues({ 'frm0619E:txtYear': '2025', 'frm0619E:txtMonth': '02', 'frm0619E:txtTax14': '4500' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	const date = '2025-03-10T09:15:00';
	const payment = { taxPaid: '4000.00', penaltiesPaid: '0.00', paidOn: '2025-03-10', reference: 'PAY-2' };
	expect(await workspace.recordExternalSubmission(source, 'efps', date, payment)).toBe(true);
	expect(await workspace.recordExternalSubmission(source, 'efps', date, { ...payment, taxPaid: '4100.00' })).toBe(true);
	expect(workspace.recordedPayment(source)?.taxPaid).toBe('4100.00');
	workspace.createReturn(initialProfile.id, '1601EQ');
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	await vi.waitFor(() => expect(Number(workspace.formValues['frm1601EQ:txtRemittanceSecondMonth'])).toBe(4100));
});

it('keeps the annual quarterly row out of the draft until the unrecorded payment is reconciled', async () => {
	const quarterly = workspace.createReturn(initialProfile.id, '1601EQ')!;
	workspace.updateFormValues({
		[year]: '2025', [quarter]: 'Q1', 'frm1601EQ:optTaxesWithheld': 'Y',
		'frm1601EQ:txtATC13': 'WI010', 'frm1601EQ:txtTaxBase13': '200000'
	});
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(await workspace.recordExternalSubmission(quarterly, 'efps', '2025-04-20T09:15:00')).toBe(true);
	const annual = workspace.createReturn(initialProfile.id, '1604Ev2018')!;
	const field = 'frm1604e:txtSched1TaxWithheld1';
	workspace.updateFormValues({ 'frm1604e:txtYear': '2025' });
	await vi.waitFor(() => expect(workspace.relatedReturns?.proposals).toContainEqual(expect.objectContaining({
		field, amount: 10000, requiresPaymentConfirmation: true
	})));
	expect(workspace.confirmRelatedPayment(field, '9000')).toBe(false);
	expect(workspace.confirmRelatedPayment(field, '10000', ['stale-filing-id'])).toBe(false);
	expect(Number(workspace.formValues[field] || 0)).toBe(0);
	expect(workspace.confirmRelatedPayment(field, '10000')).toBe(true);
	expect(workspace.formValues['frm1604e:txtSched1RemDate1'] || '').toBe('');
	workspace.updateFormValues({ [field]: '9900' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(workspace.openReturn(annual)).toBe(true);
	expect(Number(workspace.formValues[field])).toBe(9900);
});

it('reviews current receipt records by quarter on a submitted 1604-E without changing its values', async () => {
	const monthly = workspace.createReturn(initialProfile.id, '0619E')!;
	workspace.updateFormValues({ 'frm0619E:txtYear': '2025', 'frm0619E:txtMonth': '01', 'frm0619E:txtTax14': '150' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	const january = { taxPaid: '140', penaltiesPaid: '0', paidOn: '2025-02-09', reference: 'JAN-RECEIPT' };
	expect(await workspace.recordExternalSubmission(monthly, 'efps', '2025-02-10T09:15:00', january)).toBe(true);
	expect(await workspace.recordExternalSubmission(monthly, 'efps', '2025-02-10T09:15:00', { ...january, taxPaid: '150' })).toBe(true);

	const quarterly = workspace.createReturn(initialProfile.id, '1601EQ')!;
	workspace.updateFormValues({
		[year]: '2025', [quarter]: 'Q1', 'frm1601EQ:optTaxesWithheld': 'Y',
		'frm1601EQ:txtATC13': 'WI010', 'frm1601EQ:txtTaxBase13': '20000'
	});
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(await workspace.recordExternalSubmission(quarterly, 'efps', '2025-04-20T09:15:00', {
		taxPaid: '850', penaltiesPaid: '5', paidOn: '2025-04-19', reference: 'Q1-RECEIPT'
	})).toBe(true);

	const annual = workspace.createReturn(initialProfile.id, '1604Ev2018')!;
	workspace.updateFormValues({ 'frm1604e:txtYear': '2025' });
	expect(await workspace.saveActiveReturn()).toBe(true);
	const draft = workspace.createdReturns.find(record => record.id === annual)!;
	expect(workspace.recordedExternalFilings).toHaveLength(3);
	expect(await workspace.missingAnnualPaymentQuarters({ ...draft, values: { ...draft.values, 'frm1604e:txtSched1TaxWithheld1': '', 'frm1604e:txtSched1Penalties1': '' } })).toEqual([1]);
	expect(await workspace.missingAnnualPaymentQuarters({ ...draft, values: { ...draft.values, 'frm1604e:txtSched1TaxWithheld1': '1000' } })).toEqual([]);
	const compensation = await workspace.annualCompensationRemittanceReview({
		formCode: '1604C', returnPeriod: '2025', values: {}, tin: '123456789', branch: '00000'
	}, [initialProfile]);
	expect(compensation).toHaveLength(12);
	expect(compensation[0]).toMatchObject({ month: 1, receipts: [] });
	expect(await workspace.recordExternalSubmission(annual, 'efps', '2026-02-15T09:15:00')).toBe(true);
	expect(workspace.openReturn(annual)).toBe(true);
	const before = { ...workspace.formValues };
	const review = await workspace.loadQuarterReceipts(1);
	expect(review).toMatchObject({ quarter: 1, declaredWithholding: 1000, recordedPrincipal: 1000, recordedPenalties: 5, difference: 0 });
	expect(review.receipts).toHaveLength(2);
	expect(review.receipts).toEqual(expect.arrayContaining([
		expect.objectContaining({ reference: 'JAN-RECEIPT', principal: 150 }),
		expect.objectContaining({ reference: 'Q1-RECEIPT', principal: 850 })
	]));
	expect((await workspace.loadQuarterReceipts(2)).receipts).toEqual([]);
	expect(workspace.formValues).toEqual(before);
});

it('keeps the editor and restart guard in sync through a profile correction and a bulk draft deletion', async () => {
	const id = workspace.createReturn(initialProfile.id, '1601EQ')!;
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(workspace.suspendReturnForProfile(initialProfile.id, '1601EQ', id, '/return')).toBe(true);
	expect(workspace.profileCorrectionReturnTo(initialProfile.id)).toBe('/return');
	expect(workspace.resumeReturnAfterProfile(initialProfile.id, '1601EQ', '/return')).toBe(true);
	workspace.updateFormValues({ [year]: '2023' });
	expect(getEbirformsShellState()?.restartBlocked(true)).toBe(true);
	expect(getEbirformsShellState()?.restartBlocked(false)).toBe(false);
	expect(await workspace.deleteDrafts(initialProfile.id, [id])).toEqual([id]);
	expect(workspace.activeReturnId).toBeNull();
});

it('imports revised 1701 activities, retains unrelated values and acknowledges the CPA notice', () => {
	workspace.createReturn(initialProfile.id, '1701v2018');
	workspace.updateFormValues({ 'frm1701:Pg3mTaxRegimeACT2': 'Special Rate', 'custom:note': 'retain' });
	workspace.importBuffer = serializeLegacyXml({ 'frm1701:rdoPg3mExemptEX1': 'true', txtFinalFlag: '1' });
	workspace.importLegacyXml();
	expect(workspace.formValues['frm1701:Pg3mTaxRegimeTYPE']).toBe('Exempt');
	expect(workspace.formValues['frm1701:Pg3mTaxRegimeACT2']).toBeUndefined();
	expect(workspace.formValues['custom:note']).toBe('retain');
	expect(workspace.finalFlag).toBe('1');
	workspace.june1701CpaNoticeOpen = true;
	workspace.acknowledgeJune1701CpaNotice();
	expect(workspace.june1701CpaNoticeOpen).toBe(false);
	expect(workspace.statusMessage).toContain('CPA certificate notice acknowledged');
});

it('uses the native receipt matched by upload ID and persists manual history confirmation for the selected period', async () => {
	const event = { id: 'upload', formCode: '1601Cv2018', returnPeriod: '202501', tin: '123456789', branch: '00000',
		submittedAt: 1740000000000, source: 'upload', amended: false };
	const payment = { taxPaid: '234', penaltiesPaid: '0', paidOn: '2025-02-10', reference: 'BANK-234' };
	const data = { version: 1, returns: [], archivedTaxpayerIds: [], nativePaymentReceipts: [
		{ id: 'receipt', historyId: event.id, workingCopyId: 'work', formCode: event.formCode, payment }
	] };
	const invoke = vi.fn(async (command: string) => {
		if (command === 'query_filing_history') return [event];
		if (command === 'load_working_returns') return data;
		if (command === 'load_app_settings') return {};
		throw new Error(command);
	});
	vi.stubGlobal('isTauri', true);
	vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke } });
	try {
		const review = await workspace.annualCompensationRemittanceReview({
			formCode: '1604C', returnPeriod: '2025', values: {}, tin: event.tin, branch: event.branch
		}, [initialProfile]);
		expect(review[0].receipts).toContainEqual(expect.objectContaining({ reference: payment.reference, principal: 234 }));
	} finally {
		vi.stubGlobal('isTauri', false);
		vi.stubGlobal('window', {});
	}
	const draft = workspace.createReturn(initialProfile.id, '1601EQ')!;
	workspace.updateFormValues({ [year]: '2025', [quarter]: 'Q1' });
	const read = localStorage.getItem;
	localStorage.getItem = vi.fn().mockImplementationOnce(() => { throw new Error('History unavailable'); });
	try {
		const result = await workspace.refreshRelatedReturns(true);
		expect(result?.amendment.status).toBe('unavailable');
		workspace.confirmUnavailableFilingHistory();
	} finally {
		localStorage.getItem = read;
	}
	expect(await workspace.saveActiveReturn()).toBe(true);
	expect(workspace.createdReturns.find(record => record.id === draft)?.filingReview?.historyUnavailableConfirmed).toBe(true);
});

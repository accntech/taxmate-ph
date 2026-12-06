import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeDocumentaryOnceSubmission as serialize } from '$lib/legacy/documentary-once-submission';

const p = 'frm2000OT:';
const transaction = { [p + 'txtTransactionDate']: '2024-03-07', [p + 'optParty']: '2' };
const record = (key: string, value: string) => `<div>${key}=${value}${key}=</div>`;
const formRecord = (key: string, value: string) => record(p + key, value);
const calculate = (values: Record<string, string>) => getReturnExportValues('2000OTv2018', values);

describe('January 2018 Form 2000-OT submission encoding', () => {
	it('preserves both bands of a continuation property and the original control identities', () => {
		const values = calculate({
			...transaction, [p + 'AmendedRtn']: 'Y', [p + 'ATC']: 'DO122', [p + 'rbTransNature']: 'capital',
			[p + 'txtTIN1']: '382', [p + 'txtBranchCode']: '00001', [p + 'txtTaxpayerName']: 'EXAMPLE CO.',
			[p + 'txtOtherTIN']: '123-456-789-00001', [p + 'txtRealLocation']: 'EXAMPLE CITY',
			[p + 'txtTax18']: '10.00', [p + 'txtTax20A']: '4.00', txtEmail: 'filing@example.test',
			dstOnceRealRows: '6', [p + 'sched1A:txtOCTNo5']: 'TITLE-6', [p + 'sched1A:txtLoc5']: 'PROPERTY SIX',
			[p + 'sched1A:txtLot5']: 'I', [p + 'sched1A:txtClassification5']: '5',
			[p + 'sched1A:txtFMVCol15']: '900', [p + 'sched1A:txtFMVCol25']: '1000'
		});
		const result = serialize(values);
		expect(result).toMatchObject({ formCode: '2000OTv2018', returnPeriod: '03072024V1' });
		for (const control of [
			formRecord('txtTransactionDate', '03/07/2024'), formRecord('AmendedRtn_1', 'true'), formRecord('ATC_2', 'true'),
			formRecord('optParty_2', 'true'), formRecord('txtOtherTIN', '12345678900001'), formRecord('rbTransNature_2', 'true'),
			formRecord('txtPg2TIN1', '382'), formRecord('txtPg2BranchCode', '00001'), formRecord('txtPg2TaxpayerName', 'EXAMPLE CO.'),
			record('txtEmail', 'filing@example.test'), record('chkSchedule1ADelete5', 'false'), record('chkSchedule1A1Delete5', 'false'),
			formRecord('sched1A:txtOCTNo5', 'TITLE-6'), formRecord('sched1A:txtLoc5', 'PROPERTY SIX'),
			formRecord('sched1A:txtLot5', 'Improvement'), formRecord('sched1A:txtClassification5', 'RC'),
			formRecord('sched1A:txtFMVSubTot5', '1,000.00'), formRecord('Sched2:txtTaxableBase', '1,000.00'),
			formRecord('txtTax16', 'P15 / P1,000'), formRecord('txtTax17', '15.00'), formRecord('txtTax21', '9.00')
		]) expect(result?.xml).toContain(control);
		expect(result?.xml).not.toContain('txtFinalFlag');
	});

	it('preserves additional stock transfers and suppresses the inactive property schedule', () => {
		const result = serialize(calculate({
			...transaction, [p + 'ATC']: 'DO125', [p + 'rbTransNature']: 'shares',
			dstOnceSharesRows: '4', [p + 'sched1B:txtNameOfCorpStock3']: 'EXAMPLE ISSUER', [p + 'sched1B:txtDSTPaid3']: '120',
			dstOnceRealRows: '6', [p + 'sched1A:txtLoc5']: 'INACTIVE PROPERTY'
		}));
		expect(result?.xml).toContain(formRecord('sched1B:txtNameOfCorpStock3', 'EXAMPLE ISSUER'));
		expect(result?.xml).toContain(formRecord('txtTax17', '60.00'));
		expect(result?.xml).not.toContain('INACTIVE PROPERTY');
	});

	it('blocks electronic filing when the original package would recompute a different tax', () => {
		expect(() => serialize(calculate({
			...transaction, [p + 'ATC']: 'DO122', [p + 'rbTransNature']: 'capital', [p + 'Sched2:txtGrossSellingPrice']: '1001'
		}))).toThrow(/DO122/);
		expect(() => serialize(calculate({
			...transaction, [p + 'ATC']: 'DO102', [p + 'rbTransNature']: 'shares',
			dstOnceSharesRows: '1', [p + 'sched1B:txtParValOfShares0']: '201'
		}))).toThrow(/DO102/);
	});

	it('rejects payment details the electronic package cannot represent', () => {
		expect(() => serialize(calculate({
			...transaction, [p + 'ATC']: 'DO122', [p + 'rbTransNature']: 'ordinary',
			[p + 'Sched2:txtGrossSellingPrice']: '1000', [p + 'txtNumber22']: 'REFERENCE-123'
		}))).toThrow(/payment details/i);
	});

	it('matches the complete clear-text package from the original serializer', () => {
		// BIR-Form2000OTv2018.hta SHA-256 4932998731a55d1170db2b32621a6a9d009fcf4c55543616fbb037c5788e670f.
		// Replay saveEncryptedProfile(true) with the original 125 frmMain controls,
		// DO122, the buyer and capital-asset options, the date and current page, and
		// in-memory stubs for filesystem and encryption calls.
		const result = serialize(calculate({ ...transaction, [p + 'ATC']: 'DO122', [p + 'rbTransNature']: 'capital' }));
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('b37b8be749ab28f2d4c79a2adb4889eddf51f6627c5fd1e2f8dde8cbef0942df');
	});
});

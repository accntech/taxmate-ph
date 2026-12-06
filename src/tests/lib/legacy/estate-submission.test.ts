import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getReturnExportValues } from '$lib/forms/form-runtime';
import { serializeEstateSubmission as serialize } from '$lib/legacy/estate-submission';

const p = 'frm1801v2018:';
const resident = { [p + 'txtDateMonth']: '3', [p + 'txtDateDay']: '7', [p + 'txtDateYear']: '2024', [p + 'categoryNonResident']: 'N' };
const form = (key: string, value: string) => `<div>${p}${key}=${value}${p}${key}=</div>`;
const calculate = (values: Record<string, string>) => getReturnExportValues('1801v2018', { ...resident, ...values });

describe('January 2018 Form 1801 submission', () => {
	it('serializes two-band real property and family-home ownership, insurance, and installments', () => {
		const values = calculate({
			[p + 'amendedRtn']: 'Y', [p + 'txtRdoCode']: '043', [p + 'tinA_1']: '382', [p + 'branchCode_1']: '00001',
			[p + 'registeredName_1']: 'EXAMPLE ESTATE', [p + 'txtFamDed_C']: '1000000',
			[p + 'instGranted']: 'Y', [p + 'frequency']: 'Semiannual', [p + 'txtInstallmentYear']: '2025-04-25',
			[p + 'txtInstallment']: '10000', [p + 'txtPen_Surcharge']: '100', [p + 'schedule1Rows']: '3',
			[p + 'schedule1:3:title']: 'TCT-103', [p + 'schedule1:3:taxDeclaration']: 'TD-103',
			[p + 'schedule1:3:location']: 'EXAMPLE TOWN', [p + 'schedule1:3:lot']: 'Lot', [p + 'schedule1:3:area']: '200',
			[p + 'schedule1:3:classification']: 'RC', [p + 'schedule1:3:assessor']: '4500000',
			[p + 'schedule1:3:zonal']: '5000000', [p + 'schedule1:3:exclusive']: '5000000',
			[p + 'familyHome:1:title']: 'TCT-201', [p + 'familyHome:1:taxDeclaration']: 'TD-201',
			[p + 'familyHome:1:location']: 'EXAMPLE HOME', [p + 'familyHome:1:area']: '180', [p + 'familyHome:1:classification']: 'RR',
			[p + 'familyHome:1:assessor']: '2000000', [p + 'familyHome:1:zonal']: '1900000', [p + 'familyHome:1:conjugal']: '2000000',
			[p + 'otherPersonal:1:particulars']: 'LIFE INSURANCE PROCEEDS INCLUDED IN THE ESTATE',
			[p + 'otherPersonal:1:exclusive']: '1000000', [p + 'taxNum']: 'TDM-01', txtEmail: 'filing@example.test'
		});
		const result = serialize(values);
		expect(result).toMatchObject({ formCode: '1801v2018', returnPeriod: '03072024V1' });
		for (const record of [
			form('txtDateMonth', '03'), form('amendedRtn_1', 'true'), form('txtAtc', 'ES 010'), form('txtRDOCode_1', '043'),
			form('tinA_2', '382'), form('branchCode_2', '00001'), form('registeredName_2', 'EXAMPLE ESTATE'),
			form('freq_Semi', 'true'), form('txtInstallmentYear', '04/25/2025'), form('txtEmail', 'filing@example.test'),
			form('sched1Loc_3', 'EXAMPLE TOWN'), form("sched1Class_3'", 'RC'), form('sched1Zonal_3', '5,000,000.00'),
			form('sched1AConj_1', '2,000,000.00'), form('sched2AParticulars_1', 'LIFE INSURANCE PROCEEDS INCLUDED IN THE ESTATE'),
			form('txtFamDed_C', '1,000,000.00'), form('txtShareSpouse_C', '1,000,000.00'),
			form('txtNetTaxEst_C', '1,000,000.00'), form('txtEstTaxDue', '60,000.00'), form('txtTotPayable', '50,100.00'),
			'<div>frm1801v2018taxkNum=TDM-01frm1801v2018taxkNum=</div>'
		]) expect(result?.xml).toContain(record);
		expect(result?.xml).not.toContain('txtFinalFlag');
	});

	it('writes the signed installer taxable-estate amount without changing the zero tax due', () => {
		const result = serialize(calculate({ [p + 'categoryNonResident']: 'Y', [p + 'txtFamDed_C']: '100000' }));
		expect(result?.xml).toContain(form('txtNetTaxEst_C', '-500,000.00'));
		expect(result?.xml).toContain(form('txtEstTaxDue', '0.00'));
		expect(result?.xml).toContain(form('txtFamDed_C', '0.00'));
	});

	it('blocks a negative conjugal balance that would change the spouse-share computation', () => {
		expect(() => serialize(calculate({ [p + 'sched5EstateConj']: '200000' }))).toThrow(/spouse/i);
	});

	it('rejects incomplete property records and tax-agent data without an electronic field', () => {
		expect(() => serialize(calculate({ [p + 'schedule1:1:location']: 'INCOMPLETE ROW', [p + 'schedule1:1:exclusive']: '500000' })))
			.toThrow(/Schedule 1, row 1/);
		expect(() => serialize(calculate({ [p + 'taxAgentNumber']: 'ACCREDITATION-123' }))).toThrow(/tax agent/i);
	});

	it('matches the original clear-text copy including initialized dynamic schedules', () => {
		// BIR-Form1801v2018.hta SHA-256 73a61ea30fc8d5a5bf371d618f24805ee8a89dcd8f4adad219a75bae0b19f5bf.
		// Replay two rows per original Add function with the source tables' existing
		// rows and totals in place, then run the original calculate_Part4
		// routine and saveEncryptedProfile in memory. Set the date and page, the
		// resident flag and deduction, and Item 17 from the supplied taxRate.xml.
		const result = serialize(calculate({}));
		expect(result?.xml.match(/<div>/g)).toHaveLength(212);
		expect(createHash('sha256').update(result?.xml ?? '').digest('hex'))
			.toBe('8a471deccac590531b989ab98cba075add661337be161de0e8387347b8512730');
	});
});

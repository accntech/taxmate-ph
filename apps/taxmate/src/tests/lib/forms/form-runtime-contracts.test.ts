import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getFormDefinition, listForms } from '#lib/forms/index.ts';
import * as runtime from '#lib/forms/form-runtime.ts';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';

const profile: TaxpayerProfile = {
	id: 'fixture', taxpayerName: 'Sample Taxpayer', tin1: '123', tin2: '456', tin3: '789',
	branchCode: '00123', address: 'Sample Road', email: 'Fixture@example.test', rdoCode: '040',
	address2: '', address3: '', taxpayerName2: '', zipCode: '1234', contactNumber: '1234567', category: 'P'
};
beforeEach(() => vi.useFakeTimers({ now: new Date(2025, 3, 15, 12), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

function signatures(code: string, values: Record<string, string>) {
	const results = {
		calculated: runtime.calculateReturn(code, values),
		exported: runtime.getReturnExportValues(code, values),
		validation: runtime.validateReturnValues(code, values),
		submission: runtime.withSubmissionBranchCodes(code, values),
		period: runtime.getReturnPeriod(code, values),
		amount: runtime.getReturnAmount(code, values),
		tin: runtime.getReturnTin(code, values, profile),
		amended: runtime.getReturnAmended(code, values),
		emailField: runtime.getReturnEmailFieldId(code),
		email: runtime.getReturnEmail(code, values, profile),
		draft: runtime.getManagedTaxpayerValues(code, profile, 'Draft', values),
		final: runtime.getManagedTaxpayerValues(code, profile, 'Final', values),
		inputAfterCalls: values
	};
	// A separate digest for each operation identifies the contract that changed.
	return Object.fromEntries(Object.entries(results).map(([name, value]) => [
		name, createHash('sha256').update(JSON.stringify(value) ?? 'undefined').digest('hex')
	]));
}

it.each(listForms().map(form => form.code))('preserves runtime outputs and caller data for %s', code => {
	const initial = runtime.createInitialFormValues(profile, code);
	const populated = { ...initial };
	for (const field of getFormDefinition(code)!.fields) {
		if (field.profileKey === 'branchCode') populated[field.id] = '023';
		else if (field.profileKey === 'rdoCode') populated[field.id] = '040A';
		else if (field.type === 'number') populated[field.id] = '1250.25';
		else if (field.options?.length) populated[field.id] = field.options[0];
	}
	expect({ empty: signatures(code, {}), initial: signatures(code, initial), populated: signatures(code, populated) }).toMatchSnapshot();
});

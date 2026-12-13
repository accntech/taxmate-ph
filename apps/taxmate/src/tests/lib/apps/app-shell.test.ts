import { describe, expect, it } from 'vitest';
import {
	buildTaxpayerFormsRoute,
	buildTaxpayerRoute,
	getSuiteApp,
	listSuiteApps,
	listSuiteNavItems
} from '#lib/apps/app-shell.ts';

describe('suite app shell metadata', () => {
	it('lists all three compliance workspaces as active', () => {
		expect(listSuiteApps()).toEqual([
			{
				id: 'ebirforms',
				name: 'Tax Returns',
				description: 'Create, save, submit, and print BIR forms by taxpayer.',
				href: '/ebirforms/taxpayers',
				status: 'active'
			},
			{
				id: 'vat-relief',
				name: 'VAT Relief',
				description: 'Prepare VAT listings and export DAT files by taxpayer.',
				href: '/vat-relief',
				status: 'active'
			},
			{
				id: 'alphalist',
				name: 'Alphalist',
				description: 'Withholding tax alphalist preparation workspace.',
				href: '/alphalist',
				status: 'active'
			}
		]);
	});

	it('finds suite apps by id', () => {
		expect(getSuiteApp('ebirforms')?.name).toBe('Tax Returns');
		expect(getSuiteApp('missing')).toBeUndefined();
	});

	it('builds taxpayer-scoped Tax Returns routes', () => {
		expect(buildTaxpayerRoute('1234567890000')).toBe('/ebirforms/taxpayers/1234567890000');
		expect(buildTaxpayerFormsRoute('1234567890000', '1601EQ')).toBe(
			'/ebirforms/taxpayers/1234567890000/forms/1601EQ'
		);
	});

	it('defines the field kit shell navigation order', () => {
		expect(listSuiteNavItems().map((item) => item.id)).toEqual([
			'home',
			'ebirforms',
			'vat-relief',
			'alphalist',
			'tin-library',
			'tamp'
		]);
		expect(listSuiteNavItems()[1]).toMatchObject({
			id: 'ebirforms',
			stepLabel: 'Prepare',
			shortName: 'Returns'
		});
	});
});

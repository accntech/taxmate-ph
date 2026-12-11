import { describe, expect, it } from 'vitest';
import { getBusinessTaxForm } from '#lib/forms/business-tax/index.ts';
import type { Values } from '#lib/forms/business-tax/types.ts';

const prefix = 'frm2200Av2020:';
const metroManila = 'National Capital Region (NCR)';
const centralLuzon = 'Region III (Central Luzon)';
const centralVisayas = 'Region VII (Central Visayas)';

function locationField(part: string, scope = 'production') {
	return getBusinessTaxForm('2200Av2020')!.sections.flatMap(section => section.fields)
		.find(field => field.id === prefix + scope + part)!;
}

function options(part: string, values: Values, scope = 'production') {
	const field = locationField(part, scope);
	return field.editorOptions?.(values[field.id] ?? '', values).map(option => option.value);
}

describe('excise location selection', () => {
	it('provides all 18 regions and scopes cities to a province', () => {
		const regionId = prefix + 'productionRegion';
		const provinceId = prefix + 'productionProvince';
		expect(options('Region', {})).toHaveLength(18);
		expect(locationField('Province').editorDisabled?.({})).toBe(true);
		expect(options('Province', {})).toEqual([]);
		expect(options('City', {})).toEqual([]);
		expect(options('Province', { [regionId]: centralLuzon })).toContain('Bulacan');
		expect(options('Province', { [regionId]: centralLuzon })).not.toContain('Cebu');
		expect(options('City', { [regionId]: centralLuzon, [provinceId]: 'Bulacan' })).toContain('Norzagaray');
		expect(options('City', { [regionId]: centralLuzon, [provinceId]: 'Bulacan' })).not.toContain('City of Cebu');
	});

	it('opens NCR cities directly and gives independent cities their own choice', () => {
		const regionId = prefix + 'productionRegion';
		const provinceId = prefix + 'productionProvince';
		const cityId = prefix + 'productionCity';
		const ncr = locationField('Region').editorPatch?.(metroManila, {});
		expect(ncr).toEqual({ [regionId]: metroManila, [provinceId]: 'No province', [cityId]: '' });
		expect(locationField('City').editorDisabled?.(ncr!)).toBe(false);
		expect(options('City', ncr!)).toEqual(expect.arrayContaining(['Quezon City', 'Pateros']));
		expect(options('City', ncr!)).toHaveLength(17);
		expect(options('City', { [regionId]: 'Metro Manila' })).toContain('Quezon City');
		expect(options('Province', { [regionId]: centralVisayas })).toContain('No province');
		expect(options('City', { [regionId]: centralVisayas, [provinceId]: 'No province' })).toContain('City of Cebu');
		expect(options('City', { [regionId]: centralVisayas, [provinceId]: 'Cebu' })).not.toContain('City of Cebu');
	});

	it('clears only the changed location’s descendants and keeps text from older drafts', () => {
		const regionId = prefix + 'productionRegion';
		const provinceId = prefix + 'productionProvince';
		const cityId = prefix + 'productionCity';
		const removalRegionId = prefix + 'removalRegion';
		const saved: Values = {
			[regionId]: 'Historical District', [provinceId]: 'Old Province Name',
			[cityId]: 'Preserved City', [removalRegionId]: centralVisayas
		};
		expect(options('Region', saved)).toContain('Historical District');
		expect(options('Province', saved)).toContain('Old Province Name');
		expect(options('City', saved)).toContain('Preserved City');
		expect(getBusinessTaxForm('2200Av2020')!.calculate(saved)).toMatchObject(saved);
		expect(locationField('Region').editorPatch?.('Historical District', saved)).toEqual({ [regionId]: 'Historical District' });
		expect(locationField('Region').editorPatch?.(centralLuzon, saved)).toEqual({
			[regionId]: centralLuzon, [provinceId]: '', [cityId]: ''
		});
		expect(locationField('Province').editorPatch?.('Pampanga', { ...saved, [regionId]: centralLuzon })).toEqual({
			[provinceId]: 'Pampanga', [cityId]: ''
		});
	});
});

import directory from './excise-psgc-2026-q3.json';
import { textField } from '../percentage/percentage-fields';
import type { BusinessTaxField, Values } from '../types';

const noProvince = 'No province';
const regions = directory.regions;
type Region = typeof regions[number];

function locationKey(name?: string) {
	return name?.trim().toLocaleLowerCase('en-PH') ?? '';
}

function selectedRegion(name?: string) {
	const key = locationKey(name);
	if (!key) return;
	if (key === 'metro manila') return regions.find(region => region.code === '1300000000');
	return regions.find(region => region.code === key || locationKey(region.name) === key ||
		locationKey(region.name.match(/\(([A-Z]{2,})\)$/)?.[1]) === key);
}

function selectedProvince(region: Region | undefined, name?: string) {
	const key = locationKey(name);
	return region?.provinces.find(province => province.code === key || locationKey(province.name) === key);
}

function locationOptions(names: readonly string[], saved: string) {
	const options = names.map(name => ({ value: name, label: name }));
	if (saved && !names.includes(saved)) options.unshift({ value: saved, label: saved });
	return options;
}

function provinceOptions(region: Region | undefined, saved: string) {
	const names = region?.provinces.map(province => province.name) ?? [];
	if (region?.independent.length) names.push(noProvince);
	return locationOptions(names, saved);
}

function cityOptions(region: Region | undefined, province: string | undefined, saved: string) {
	const names = locationKey(province) === locationKey(noProvince) || (!province && !region?.provinces.length)
		? region?.independent
		: selectedProvince(region, province)?.places;
	return locationOptions(names ?? [], saved);
}

export function exciseLocationFields(
	id: (name: string) => string,
	scope: string,
	item: number,
	group: string
): BusinessTaxField[] {
	const regionId = id(scope + 'Region');
	const provinceId = id(scope + 'Province');
	const cityId = id(scope + 'City');

	function field(key: string, label: string, editor: Partial<BusinessTaxField>) {
		return textField(key, `${item} ${group} — ${label}`, {
			required: true, editorLabel: label, editorGroup: group, editorCombo: true, ...editor
		});
	}

	return [
		field(regionId, 'Region', {
			editorPlaceholder: 'Choose region',
			editorOptions: (saved) => locationOptions(regions.map(region => region.name), saved),
			editorPatch: (value, values) => {
				const region = selectedRegion(value);
				if (locationKey(value) === locationKey(values[regionId]) || (region && region === selectedRegion(values[regionId]))) {
					return { [regionId]: value };
				}
				return {
					[regionId]: value,
					[provinceId]: region && !region.provinces.length && region.independent.length ? noProvince : '',
					[cityId]: ''
				};
			}
		}),
		field(provinceId, 'Province', {
			editorPlaceholder: 'Choose province',
			editorDisabled: values => !values[regionId] && !values[provinceId],
			editorOptions: (saved, values) => provinceOptions(selectedRegion(values[regionId]), saved),
			editorPatch: (value, values) => {
				const region = selectedRegion(values[regionId]);
				const province = selectedProvince(region, value);
				if (locationKey(value) === locationKey(values[provinceId]) || (province && province === selectedProvince(region, values[provinceId]))) {
					return { [provinceId]: value };
				}
				return { [provinceId]: value, [cityId]: '' };
			}
		}),
		field(cityId, 'City or municipality', {
			editorPlaceholder: 'Choose city or municipality',
			editorDisabled: values => {
				if (values[cityId]) return false;
				const region = selectedRegion(values[regionId]);
				return !values[regionId] || (!values[provinceId] && (!region || region.provinces.length > 0));
			},
			editorOptions: (saved, values) => cityOptions(selectedRegion(values[regionId]), values[provinceId], saved)
		})
	];
}

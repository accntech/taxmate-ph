import legacyLocations from './excise-submission-location-codes.json';

// Normalized geographic names and code relationships from eBIRForms 7.9.6.2
// xml/region.xml, xml/province.xml, and xml/city.xml (2200C records).
// The register preserves the original option values, including their leading zeros.
function locationName(value: string) {
	return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
		.replace(/\b(?:city of|municipality of|city)\b/g, ' ')
		.replace(/[^a-z0-9]+/g, ' ').trim();
}

export function resolveExciseSubmissionLocation(
	rawRegion: string, rawProvince: string, rawCity: string, excludedProvince?: string
) {
	const regionName = locationName(rawRegion);
	const regionLabel = locationName(rawRegion.split('(')[0]);
	const provinceName = locationName(rawProvince);
	const selectedCity = locationName(rawCity);
	const cityName = selectedCity === 'caloocan' ? 'kalookan' : selectedCity;
	const metroManila = ['metro manila', 'ncr'].includes(regionName);
	const region = legacyLocations.region.find(([code, full, short]) =>
		[code, full, short].includes(regionName)
		|| short === regionLabel
		|| (short === 'mimaropa' && regionLabel === 'mimaropa region')
		|| (metroManila && code === '130000000'))?.[0];
	const candidates = legacyLocations.city.filter(([parent, province, city, name]) =>
		parent === region && province !== excludedProvince && (city === cityName || name.replace(/ capital$/, '') === cityName.replace(/ capital$/, ''))
		&& (provinceName === 'no province' || legacyLocations.province.some(([regionCode, provinceCode, provinceLabel]) =>
			parent === regionCode && provinceCode === province && [provinceCode, provinceLabel].includes(provinceName))));
	return candidates.length === 1 ? candidates[0] : undefined;
}

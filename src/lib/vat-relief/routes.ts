import { resolve } from '$app/paths';

export const vatDirectoryData = 'taxmate:vat-relief-directory';

const listingTypes = {
	S: 'sales',
	P: 'purchases',
	I: 'importations',
	V: 'nonresident-services'
} as const;

type ListingKind = keyof typeof listingTypes;

export function vatListingKind(listingType: string) {
	return Object.keys(listingTypes).find(kind => listingTypes[kind as ListingKind] === listingType) as ListingKind | undefined;
}

export function vatListingsHref(id: string) {
	return resolve('/vat-relief/taxpayers/[id]/listings', { id });
}

export function vatListingHref(id: string, month: string, kind: ListingKind, isNew = false) {
	const path = resolve('/vat-relief/taxpayers/[id]/listings/[month]/[listingType]', {
		id, month, listingType: listingTypes[kind]
	});
	return isNew ? `${path}?new=true` : path;
}

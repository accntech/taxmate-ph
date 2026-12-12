import type { RecordRow } from '#lib/ebirforms/record-table.svelte';
import type { vatListingKind } from './routes';

export type ListingKind = NonNullable<ReturnType<typeof vatListingKind>>;
export type ListingEntry = Record<string, string> & { id: string };
export type ListingField = { key: string; label: string; type: string; max: number };
export type Counterparty = { id: string; identifier: string; label: string; fields: Record<string, string> };
type ListingTaxpayer = { name: string; identifier: string };
export type SavedListing = RecordRow & {
  listing: string; listingType: string; kind: ListingKind; period: string; status: string; entries: number; vat: string; vatAmount: string; href: string;
};
export type ListingDetail = {
  screen: 'listing';
  taxpayer: ListingTaxpayer;
  kind: ListingKind;
  title: string;
  singular: string;
  listingType: string;
  month: string;
  rows: ListingEntry[];
  archived: boolean;
  newListing: boolean;
  saving: boolean;
  statistics: { label: string; value: string }[];
  counterparties: Counterparty[];
  fields: ListingField[];
  removedLabel?: string;
};
export type VatListingView =
  | { screen: 'loading' }
  | { screen: 'error'; heading: string; detail: string; retry: boolean }
  | { screen: 'index'; checklistId?: string; taxpayer: ListingTaxpayer; fiscalYearStart: number; saving: boolean; rows: SavedListing[] }
  | ListingDetail;

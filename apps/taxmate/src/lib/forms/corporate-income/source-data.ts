import type { CorporateField, CorporatePage, CorporateRow } from './types';

type FieldDetails = Omit<CorporateField, 'id' | 'kind'>;
type FieldList = CorporateField | CorporateField[];

export type MixedSourceData = {
	source: string;
	sha256: string;
	pages: CorporatePage[];
	operations: { target: string; add: string[]; subtract: string[] }[];
};

export const yesNoChoices = [{ value: 'Y', label: 'Yes' }, { value: 'N', label: 'No' }];
export const filingPeriodChoices = [{ value: 'C', label: 'Calendar' }, { value: 'F', label: 'Fiscal' }];
export const numberedMonthChoices = Array.from({ length: 12 }, (_, i) => {
	const value = String(i + 1).padStart(2, '0');
	return { value, label: value };
});

export function unprefixedCorporateField(id: string, kind: CorporateField['kind'], { label, ...details }: FieldDetails = {}): CorporateField {
	if (details.options) details.options = details.options.map(choice => ({ ...choice }));
	return { id, label, kind, ...details };
}

export function corporateField(prefix: string) {
	return (id: string, kind: CorporateField['kind'], details?: FieldDetails) =>
		unprefixedCorporateField(prefix + id, kind, details);
}

function labelFields(label: string, fields: FieldList): CorporateField[] {
	const list = Array.isArray(fields) ? fields : [fields];
	for (const field of list) field.label ??= label;
	return list;
}

export function corporateRow(label: string, fields: FieldList, item?: string): CorporateRow {
	const row = { label, fields: labelFields(label, fields) };
	return item === undefined ? row : { ...row, item };
}

// Keep the original property order for sources that list the item before the fields.
export function numberedCorporateRow(label: string, item: string, fields: FieldList): CorporateRow {
	return { label, item, fields: labelFields(label, fields) };
}

export function corporateSourceRows(first: number, last: number, row: (item: number) => CorporateRow): CorporateRow[] {
	return Array.from({ length: last - first + 1 }, (_, index) => row(first + index));
}

export function editableCorporateField({ readonly: _readonly, ...field }: CorporateField): CorporateField {
	return field;
}

export function reviseCorporateFields(
	pages: CorporatePage[],
	prefix: string,
	overrides: Record<string, (field: CorporateField, row: CorporateRow) => CorporateField>
): CorporatePage[] {
	const revised = structuredClone(pages);
	const pending = new Map(Object.entries(overrides).map(([id, override]) => [prefix + id, override]));
	for (const page of revised) for (const section of page.sections) for (const row of section.rows) {
		row.fields = row.fields.map(field => {
			const override = pending.get(field.id);
			if (!override) return field;
			pending.delete(field.id);
			return override(field, row);
		});
	}
	if (pending.size) throw new Error(`Missing corporate source fields: ${[...pending.keys()].join(', ')}`);
	return revised;
}

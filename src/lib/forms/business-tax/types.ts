import type { TaxpayerProfile } from '$lib/profiles/profile';
import type { DateSegmentIds } from '$lib/components/ui/date-input/date-helpers';

export type Values = Record<string, string>;

export type BusinessTaxEditorReference = { label: string; visible?: (values: Values) => boolean } & ({ fieldId: string } | { sectionTitle: string });

export type BusinessTaxAmountLayout = {
	columns: string[];
	rows?: (string | null)[][];
	descriptionFields?: Record<string, string>;
};

export type BusinessTaxField = {
	id: string;
	label: string;
	type: 'text' | 'money' | 'number' | 'decimal' | 'date' | 'select' | 'checkbox';
	required?: boolean;
	defaultValue?: string;
	profileKey?: keyof TaxpayerProfile;
	options?: { value: string; label: string; code?: string; description?: string }[];
	computed?: boolean;
	allowNegative?: boolean;
	maxLength?: number;
	visible?: (values: Values) => boolean;
	editorWide?: boolean;
	editorPlaceholder?: string;
	editorInlineDescription?: boolean;
	editorDateSegments?: DateSegmentIds;
	editorMonthYear?: {
		monthId: string;
		label: string;
		minYear?: number;
		calendar?: { id: string; value: string; storeMonth?: boolean };
	};
	editorValue?: (values: Values) => string | undefined;
};

export type BusinessTaxSection = {
	title: string;
	page?: string;
	fields: BusinessTaxField[];
	rows?: BusinessTaxField[][];
	columns?: string[];
	editorAmounts?: BusinessTaxAmountLayout;
	editorTable?: {
		columns: string[];
		row: (fields: BusinessTaxField[], values: Values) => BusinessTaxField[];
	};
	editorTotals?: BusinessTaxField[];
	editorInlineDetails?: { ownerId: string; itemLabel: string };
	editorDrawer?: { title: string; amount: string };
	editorHidden?: boolean;
	visible?: (values: Values) => boolean;
	// Keep the section heading in the editor even when its entry controls do not apply.
	editorContentsVisible?: (values: Values) => boolean;
	editorInactiveMessage?: (values: Values) => string;
	repeat?: { countKey: string; initial: number; max?: number; printRows: number; row: (index: number) => BusinessTaxField[] };
};

export type BusinessTaxDefinition = {
	code: string;
	title: string;
	category: 'Value-Added Tax' | 'Percentage Tax';
	revision: string;
	submission?: 'local-only';
	sections: BusinessTaxSection[];
	editorHeader: { title?: string; subtitle: string };
	editorReferences?: Record<string, BusinessTaxEditorReference | BusinessTaxEditorReference[]>;
	editorBackReferences?: Record<string, BusinessTaxEditorReference[]>;
	editorPageTitles?: Record<string, string>;
	amount: string;
	period: (values: Values) => string;
	calculate: (values: Values) => Values;
	validate?: (values: Values) => Values;
	amended?: (values: Values) => boolean;
	output?: (values: Values) => Values;
};

export const maxBusinessTaxRows = 999;
export const businessTaxContinuationRows = 12;

export const businessTaxQuarterOptions = ['First', 'Second', 'Third', 'Fourth'].map((ordinal, index) => ({
	value: String(index + 1),
	label: ordinal + ' Quarter'
}));

export function businessTaxRowCount(values: Values, countKey: string, initial: number, max = maxBusinessTaxRows): number {
	const count = Number(values[countKey]);
	return Number.isSafeInteger(count) ? Math.max(initial, Math.min(count, max)) : initial;
}

export function moneyValue(value: string | undefined): number {
	const text = value?.trim().replaceAll(',', '').replace(/^\((.+)\)$/, '-$1') ?? '';
	if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return 0;
	const number = Number(text);
	return Number.isFinite(number) ? number : 0;
}

export function moneyString(value: number): string {
	return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
}

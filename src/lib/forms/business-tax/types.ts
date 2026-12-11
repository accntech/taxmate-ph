import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import type { DateSegmentIds } from '#lib/components/ui/date-input/date-helpers.ts';

export type Values = Record<string, string>;

export type BusinessTaxEditorReference = { label: string; visible?: (values: Values) => boolean } & ({ fieldId: string } | { sectionTitle: string });

export type BusinessTaxAmountLayout = {
	widePairedAmounts?: boolean;
	columns: string[];
	rows?: (string | null)[][];
	descriptionFields?: Record<string, string>;
	disclosure?: { label: string; fieldIds: string[] };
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
	editorLabel?: string;
	editorHelp?: string | ((values: Values) => string | undefined);
	editorGroup?: string;
	editorRowGroup?: string;
	editorRowColumns?: number;
	editorIdentityItem?: string;
	editorPair?: boolean;
	editorMultiline?: boolean;
	editorTin?: true | { label: string; segmentIds: string[] };
	editorTinOwner?: string;
	editorMonthYearValue?: boolean;
	editorRequired?: boolean;
	editorPending?: (values: Values) => boolean;
	editorOptions?: (value: string, values: Values) => NonNullable<BusinessTaxField['options']>;
	editorCombo?: boolean;
	editorDisabled?: (values: Values) => boolean;
	editorPatch?: (value: string, values: Values) => Values;
	editorSummaryValue?: (values: Values) => string | undefined;
	editorCalendarYear?: (values: Values) => boolean;
	editorDateSegments?: DateSegmentIds;
	editorDateLabel?: string;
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
	printKeepTogetherFrom?: string;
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
	editorDrawer?: {
		title: string;
		amount?: string;
		itemLabel?: string;
		summaryFields?: string[];
		emptyMessage?: string;
		fixedSlots?: boolean;
	};
	editorDescription?: string | ((values: Values) => string | undefined);
	editorDisclosure?: boolean;
	editorIdentityHeading?: boolean;
	editorHidden?: boolean;
	visible?: (values: Values) => boolean;
	// Keep the section heading in the editor even when its entry controls do not apply.
	editorContentsVisible?: (values: Values) => boolean;
	editorInactiveMessage?: (values: Values) => string;
	repeat?: {
		countKey: string;
		initial: number;
		max?: number;
		printRows: number;
		editorContinuation?: boolean;
		row: (index: number) => BusinessTaxField[];
	};
};

export type BusinessTaxDefinition = {
	code: string;
	formNumber?: string;
	title: string;
	category: 'Value-Added Tax' | 'Percentage Tax' | 'Capital Gains Tax' | 'Income Tax' | 'Transfer Tax' | 'Documentary Stamp Tax' | 'Excise Tax';
	revision: string;
	submission?: 'local-only';
	printLayout?: 'workpaper';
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

export function businessTaxRowLimit(countKey: string): number {
	return countKey.startsWith('taxmate:vat:2024:') ? Infinity : maxBusinessTaxRows;
}

export const businessTaxQuarterOptions = ['First', 'Second', 'Third', 'Fourth'].map((ordinal, index) => ({
	value: String(index + 1),
	label: ordinal + ' Quarter'
}));

export function businessTaxRowCount(values: Values, countKey: string, initial: number, max = businessTaxRowLimit(countKey)): number {
	const count = Number(values[countKey]);
	return Number.isSafeInteger(count) ? Math.max(initial, Math.min(count, max)) : initial;
}

export function isBusinessTaxIsoDate(value: string | undefined): value is string {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(value + 'T00:00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function counterpartyTinDigits(value: string | undefined): string {
	const tin = value?.trim() ?? '';
	if (/^\d{9}(?:\d{3}|\d{5})?$/.test(tin)) return tin;
	return /^\d{3}[ -]\d{3}[ -]\d{3}(?:[ -](?:\d{3}|\d{5}))?$/.test(tin) ? tin.replace(/[ -]/g, '') : '';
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

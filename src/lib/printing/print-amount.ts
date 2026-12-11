import { formatCurrencyInput, type CurrencyDecimals } from '#lib/components/ui/currency-input/currency.ts';

/** Print an empty monetary field as zero using the form's existing precision. */
export function formatPrintAmount(value: string | undefined, decimals: CurrencyDecimals = 2): string {
	return formatCurrencyInput(value?.trim() ? value : '0', decimals, true);
}

export function isPaymentDetailsSection(title: string): boolean {
	return /\b(?:details of payment|payment details)\b/i.test(title);
}

/** Preserve the form's precision for amounts that will actually print. */
export function formatPrintPaymentAmount(value: string | undefined, decimals: CurrencyDecimals = 2): string {
	const formatted = formatPrintAmount(value, decimals);
	return /^-?0(?:\.00)?$/.test(formatted) ? '' : formatted;
}

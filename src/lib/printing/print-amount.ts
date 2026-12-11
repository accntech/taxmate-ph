import { formatCurrencyInput, type CurrencyDecimals } from '#lib/components/ui/currency-input/currency.ts';

/** Print an empty monetary field as zero using the form's existing precision. */
export function formatPrintAmount(value: string | undefined, decimals: CurrencyDecimals = 2): string {
	return formatCurrencyInput(value?.trim() ? value : '0', decimals, true);
}

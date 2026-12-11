import * as Result from 'effect/Result';

const amountPattern = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;

type CurrencyAmount = { normalized: string; amount: number };
type CurrencyParseError = 'blank' | 'invalid';

function parseCurrencyInput(value: string, allowNegative: boolean): Result.Result<CurrencyAmount, CurrencyParseError> {
	const trimmed = value.trim();
	const candidate = trimmed.replace(/^₱\s*/, '');
	if (!candidate) return Result.fail(trimmed ? 'invalid' : 'blank');
	const signed = allowNegative ? candidate.replace(/^\((.*)\)$/, '-$1') : candidate;
	const negative = allowNegative && signed.startsWith('-');
	const unsigned = negative ? signed.slice(1) : signed;
	const magnitude = allowNegative ? unsigned.replace(/^\.(?=\d)/, '0.') : unsigned;
	if (!amountPattern.test(magnitude)) return Result.fail('invalid');
	const normalized = (negative ? '-' : '') + magnitude.replaceAll(',', '');
	const amount = Number(normalized);
	return Number.isFinite(amount) ? Result.succeed({ normalized, amount }) : Result.fail('invalid');
}

/** Only remove separators after validating their grouping. */
export function normalizeCurrencyInput(value: string, allowNegative = false): string | null {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Result.isSuccess(parsed)) return parsed.success.normalized;
	return parsed.failure === 'blank' ? '' : null;
}

export type CurrencyDecimals = 0 | 2;

const formatters = {
	0: new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 }),
	2: new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
};

export function roundWholePeso(value: number): number {
	const rounded = Number(value.toFixed(0));
	return rounded === 0 ? 0 : rounded;
}

export function formatCurrencyInput(value: string, decimals: CurrencyDecimals = 2, allowNegative = false): string {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Result.isFailure(parsed)) return value;
	const { amount } = parsed.success;
	return formatters[decimals].format(decimals === 0 ? roundWholePeso(amount) : amount);
}

export function currencyInputError(value: string, allowNegative = false): string {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Result.isSuccess(parsed) || parsed.failure === 'blank') return '';
	return allowNegative ? 'Enter an amount such as 1,234.56 or -1,234.56.' : 'Enter an amount such as 1,234.56, zero or greater.';
}

/** Commit editing while preserving blank, invalid and unfinished text. */
export function commitCurrencyInput(value: string, decimals: CurrencyDecimals = 2, allowNegative = false): string {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Result.isFailure(parsed)) return parsed.failure === 'blank' ? '' : value;
	const { normalized, amount } = parsed.success;
	return decimals === 0 ? String(roundWholePeso(amount)) : normalized;
}

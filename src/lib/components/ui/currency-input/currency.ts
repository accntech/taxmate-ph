import * as Either from 'effect/Either';

const amountPattern = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;

type CurrencyAmount = { normalized: string; amount: number };
type CurrencyParseError = 'blank' | 'invalid';

function parseCurrencyInput(value: string, allowNegative: boolean): Either.Either<CurrencyAmount, CurrencyParseError> {
	const trimmed = value.trim();
	const candidate = trimmed.replace(/^₱\s*/, '');
	if (!candidate) return Either.left(trimmed ? 'invalid' : 'blank');
	const signed = allowNegative ? candidate.replace(/^\((.*)\)$/, '-$1') : candidate;
	const negative = allowNegative && signed.startsWith('-');
	const unsigned = negative ? signed.slice(1) : signed;
	const magnitude = allowNegative ? unsigned.replace(/^\.(?=\d)/, '0.') : unsigned;
	if (!amountPattern.test(magnitude)) return Either.left('invalid');
	const normalized = (negative ? '-' : '') + magnitude.replaceAll(',', '');
	const amount = Number(normalized);
	return Number.isFinite(amount) ? Either.right({ normalized, amount }) : Either.left('invalid');
}

/** Only remove separators after validating their grouping. */
export function normalizeCurrencyInput(value: string, allowNegative = false): string | null {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Either.isRight(parsed)) return parsed.right.normalized;
	return parsed.left === 'blank' ? '' : null;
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
	if (Either.isLeft(parsed)) return value;
	const { amount } = parsed.right;
	return formatters[decimals].format(decimals === 0 ? roundWholePeso(amount) : amount);
}

export function currencyInputError(value: string, allowNegative = false): string {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Either.isRight(parsed) || parsed.left === 'blank') return '';
	return allowNegative ? 'Enter an amount such as 1,234.56 or -1,234.56.' : 'Enter an amount such as 1,234.56, zero or greater.';
}

/** Commit editing while preserving blank, invalid and unfinished text. */
export function commitCurrencyInput(value: string, decimals: CurrencyDecimals = 2, allowNegative = false): string {
	const parsed = parseCurrencyInput(value, allowNegative);
	if (Either.isLeft(parsed)) return parsed.left === 'blank' ? '' : value;
	const { normalized, amount } = parsed.right;
	return decimals === 0 ? String(roundWholePeso(amount)) : normalized;
}

import { normalizeCurrencyInput, roundWholePeso } from '$lib/components/ui/currency-input/currency';
import { formatIso } from '$lib/components/ui/date-input/date-arithmetic';
import { philippineCalendarDate } from '../../shared/filing-calendar';
import { juneSourceDate } from './annual-june-auditor';

const paymentId = (item: string, stem: string, suffix: string) => `frm1701:txtPg1Pt3I${item}${stem}${suffix}`;

function paymentRow(item: string, label: string, stem: string) {
	return {
		item, label,
		drawee: paymentId(item, stem, 'Drawee'),
		number: paymentId(item, stem, 'Number'),
		date: paymentId(item, stem, 'Month'),
		amount: paymentId(item, stem, 'Amount')
	};
}

export const june1701Payments = [
	paymentRow('38', 'Cash/Bank Debit Memo', 'Cash'),
	paymentRow('39', 'Check', 'Check'),
	{ ...paymentRow('40', 'Others', 'Other'), detail: paymentId('40', 'Other', 'DetailName') }
] as const;

export const june1701PaymentSection = 'Part III - Details of Payment';
export function validateJune1701Payments(values: Record<string, string>, payable: number): Record<string, string> {
	const errors: Record<string, string> = {};
	const { year, month, day } = philippineCalendarDate();
	const today = formatIso(year, month, day);
	const positiveAmounts: string[] = [];
	let total = 0;

	for (const row of june1701Payments) {
		const date = values[row.date]?.trim();
		if (date) {
			const parsed = juneSourceDate(date);
			if (!parsed || parsed > today) errors[row.date] = 'Enter a valid payment date from 1900 through today.';
		}

		const normalized = normalizeCurrencyInput(values[row.amount] ?? '');
		if (normalized === null) {
			errors[row.amount] = 'Enter a nonnegative payment amount.';
			continue;
		}
		const amount = roundWholePeso(Number(normalized));
		if (amount > 0) {
			positiveAmounts.push(row.amount);
			total += amount;
		}
	}

	if (positiveAmounts.length && !june1701Payments.some(row => errors[row.amount]) && total !== payable) {
		for (const field of positiveAmounts) errors[field] = 'The total payments must equal the total amount payable in Item 32.';
	}

	return errors;
}

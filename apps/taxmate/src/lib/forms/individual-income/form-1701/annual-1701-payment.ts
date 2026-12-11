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

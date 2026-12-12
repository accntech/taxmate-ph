// Store the displayed name so existing custom checklist rows can match these reports.
const categories = {
	Alphalists: [
		'SAWT',
		'MAP',
		'QAP',
		'Annual Alphalist of Employees',
		'Annual Alphalist of Payees – Expanded',
		'Annual Alphalist of Payees – Final'
	],
	'VAT Reports (RELIEF)': [
		'Summary List of Sales',
		'Summary List of Purchases',
		'Summary List of Importations'
	],
	'Inventory Reports': ['Annual Inventory List'],
	'Books of Accounts': [
		'Loose-leaf Books',
		'Computerized Books',
		'Loose-leaf Invoices and Other Records'
	],
	'Financial Statements (eAFS)': [
		'Financial Statements and Attachments',
		'Related Party Transactions (1709)'
	],
	'Employer Submissions': ['BIR Form 2316', 'Certified List for Substituted Filing'],
	'Sworn Declarations': ["Withholding Agent's Declaration (Annex C)"],
	'Other Reports': [
		'Monthly e-Sales',
		'Lessee Information Statement',
		'List of Medical Practitioners',
		'Industry-specific Reports'
	]
};

export const filingReports = Object.entries(categories).flatMap(([group, names]) =>
	names.map(label => ({ group, label, value: label, badge: `BIR submissions ${group}` }))
);

export function filingReport(name: string) {
	const key = name.toLowerCase();
	return filingReports.find(report => report.value.toLowerCase() === key);
}

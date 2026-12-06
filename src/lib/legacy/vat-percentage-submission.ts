import {
	getWithholdingAtcs,
	getWithholdingDefinition,
	withholdingSchedules
} from '$lib/forms/withholding/withholding-definitions';

type Values = Record<string, string>;

export function supportsVatPercentageSubmission(code: string): boolean {
	return code === '1600PTv2018' || code === '1600VTv2018';
}

function amountNumber(value: string): number {
	const number = Number(value.replaceAll(',', '').replace(/^\((.+)\)$/, '-$1'));
	if (!Number.isFinite(number)) throw new Error('Invalid amount in 1600-PT or 1600-VT submission.');
	return number;
}

function currency(value: number, grouped: boolean): string {
	const [whole, cents] = value.toFixed(2).split('.');
	return (grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole) + '.' + cents;
}

/** frmMain control order and transforms in the 1600-PT and 1600-VT installer HTAs.
 * getRdo, getATCCode and changedrpATCList insert the runtime controls.
 */
export function serializeVatPercentageSubmission(code: string, values: Values):
	{ xml: string; returnPeriod: string; formCode: string } | undefined {
	if (!supportsVatPercentageSubmission(code)) return undefined;
	const definition = getWithholdingDefinition(code)!;
	const p = definition.prefix;
	const read = (id: string, fallback = '') => values[p + id] || fallback;
	const year = read('txtYear');
	const month = read('txtMonth');
	if (!/^20\d{2}$/.test(year) || !/^(0[1-9]|1[0-2])$/.test(month)) return undefined;

	const category = read('optCategory');
	const catalog = getWithholdingAtcs(code, category);
	const schedules = withholdingSchedules(definition, values);
	const withheld = read('optWithheld') === 'Y';
	const selected = new Map<number, { atc: string; base: string; rate: string; tax: string }>();
	if (withheld) {
		for (const { fields: [atcField, baseField, rateField, taxField] } of schedules.find(s => s.id === 'atc')!.rows) {
			const atc = values[atcField.id];
			if (!atc) continue;
			const rate = values[rateField.id] ?? '';
			const matching = catalog.findIndex(option => option.code === atc && Number(option.rate) === Number(rate));
			const index = matching >= 0 ? matching : catalog.findIndex(option => option.code === atc);
			if (index < 0 || selected.has(index)) throw new Error(`The installer cannot represent the selected ATC row for ${atc}.`);
			selected.set(index, { atc, base: values[baseField.id] ?? '', rate: catalog[index].rate, tax: values[taxField.id] ?? '0.00' });
		}
	}
	const atcRows = [...selected.entries()].sort(([left], [right]) => left - right).map(([, row]) => row);
	const payees = schedules.find(s => s.id === 'payees')!.rows;
	if (withheld && payees.slice(5).some(({ fields }) =>
		fields.some(({ id }) => values[id] && !/^0(?:\.0+)?$/.test(values[id]))
	)) {
		throw new Error('The installer accepts five payee rows for this revision.');
	}

	const records: string[] = [];
	const add = (id: string, value: string | number | boolean) => records.push(`<div>${id}=${value}${id}=</div>`);
	const text = (id: string, value: string) => add(p + id, value.toUpperCase());
	const money = (id: string, value: string) => add(p + id, currency(amountNumber(value), true));
	const choice = (id: string, value: string) => {
		add(p + id + 'Yes', value === 'Y');
		add(p + id + 'No', value === 'N');
	};
	const emitAtc = (row: (typeof atcRows)[number] | undefined, index: number) => {
		text('txtAtcCd' + index, row?.atc ?? '');
		add(p + 'txtPg1P2TaxBase' + index, row?.base ? currency(amountNumber(row.base), false) : '');
		text('txtPg1P2TaxRate' + index, row?.rate ?? '');
		add(p + 'txtPg1P2TaxWithheld' + index, currency(amountNumber(row?.tax ?? '0'), false));
	};

	text('txtPg1I1Month', month);
	text('txtPg1I1Year', year.slice(2));
	choice('rdoPg1I2Amended', read('optAmend', 'N'));
	choice('rdoPg1I3TaxWithheld', read('optWithheld', 'N'));
	text('txtPg1I4NoOfSheets', read('txtSheets', '0'));
	const tinParts = ['txtTIN1', 'txtTIN2', 'txtTIN3', 'txtBranchCode'];
	tinParts.forEach((name, index) => text('txtPg1TIN' + (index + 1), read(name)));
	if (code === '1600VTv2018') add('BranchMask', '00000');
	text('txtPg1I6RDO', read('txtRDOCode'));
	text('rdoPg1Pt1I6RDO', read('txtRDOCode', '000'));
	const taxpayerName = read('txtTaxpayerName');
	text('txtPg1Pt1I7WithholdingAgentsName', taxpayerName);
	text('txtPg1Pt1I8RegisteredAddress', read('txtAddress'));
	text('txtPg1Pt1I8RegisteredAddress2', read('txtAddress2'));
	text('txPg1I8ZipCode', read('txtZipCode'));
	text('txtPg1Pt1I9ContactNumber', read('txtTelNum'));
	add(p + 'rdoPg1I10CategoryofWthholdAgentPriv', category === 'P');
	add(p + 'rdoPg1I10CategoryofWthholdAgentGovt', category === 'G');
	add(p + 'txtPg1Pt1I11Email', escape(values.txtEmail ?? read('txtEmail')));
	choice('rdoPg1I12TaxRelief', read('optRelief', 'N'));
	text('txtPg1Pt1I12TaxReliefSpec', read('optRelief') === 'Y' ? read('reliefDescription') : '');
	for (let index = 0; index < 5; index++) emitAtc(atcRows[index], index + 1);

	money('txtTotalOtherTax', String(atcRows.slice(5).reduce((total, row) => total + amountNumber(row.tax), 0)));
	for (const field of [
		'I18TotTaxWithheld', 'I19TaxRemittedInRtrn', 'I20OthrPymntsMade', 'I21TotTaxPymntsMade',
		'I22TaxStillDueOverremit', 'I23Surcharge', 'I24Interest', 'I25Compromise', 'I26TotPenalties',
		'I27TotAmtStillDueOverremit'
	]) money('txtPg1P2' + field, read('txtPg1P2' + field, '0'));
	for (const field of ['Indiv', 'NonIndiv', 'TaxAcredNo', 'DateOfIssue', 'DateOfExpiry']) {
		text('txtPg1Pt4' + field, read('txtPg1Pt4' + field));
	}
	for (const field of [
		'I28CashC1', 'I28CashC2', 'I28Date', 'I28CashC3', 'I29CheckC1', 'I29CheckC2', 'I29Date', 'I29CheckC3',
		'I30TaxDebitC2', 'I30Date', 'I30TaxDebitC3', 'I31OthersC1', 'I31OthersC2', 'I31OthersC3', 'I31Date', 'I31OthersC4'
	]) text('txtPg1Pt3' + field, read('txtPg1Pt3' + field));

	tinParts.forEach((name, index) => text('txtPg2TinC' + (index + 1), read(name)));
	if (code === '1600VTv2018') add('BrachMask2', '0000');
	text('txtPg2RegisteredName', taxpayerName);
	payees.slice(0, 5).forEach(({ fields: [tin, name, atc, base, rate, tax] }, index) => {
		const row = index + 1;
		const value = (field: { id: string }, fallback = '') => (withheld && values[field.id]) || fallback;
		const tinValue = value(tin);
		text('Pg2Sc1SeqNo' + row, String(row));
		text('Pg2Sc1TIN' + row, row === 5 ? tinValue.replaceAll(',', '').replace(/^\((.+)\)$/, '-$1') : tinValue);
		text('Pg2Sc1Name' + row, value(name));
		text('Pg2Sc1ATC' + row, value(atc));
		money('Pg2Sc1AmtOfIncPmt' + row, value(base, '0'));
		text('Pg2Sc1TaxRate' + row, value(rate, '0.00'));
		money('Pg2Sc1AmtOfTxWthhld' + row, value(tax, '0'));
	});
	money('Pg2Sc1TotTxWthhldAndRmtted', withheld ? read('dtSched:TotaltaxWithheld', '0') : '0');
	text('txtLOB', read('txtLineBus'));
	text('txtCurrentPage', '1');
	text('txtMaxPage', '2');
	catalog.forEach((_, index) => add('AtcCode' + (index + 1), selected.has(index)));
	add('hPartIITableSize', '');
	atcRows.slice(5).forEach((row, index) => emitAtc(row, index + 6));
	add('driveSelectTPExport', '');
	add('txtFinalFlag', values.txtFinalFlag ?? '0');
	add('txtEnroll', 'N');
	for (const id of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) add(id, '');

	const separator = '    \n            ';
	return {
		xml: `<?xml version='1.0'?>${separator}${records.join(separator)}${separator}${separator}All Rights Reserved BIR 2014.0`,
		returnPeriod: month + year,
		formCode: code
	};
}

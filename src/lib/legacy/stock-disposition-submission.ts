import { validIsoDate } from '$lib/forms/business-tax/capital/capital-fields';
import { stockTransactionForms } from '$lib/forms/business-tax/capital/capital-stock-transaction';
import capitalPrintFields from '$lib/forms/business-tax/packaged-data/packaged-capital-fields.json';
import { counterpartyTinDigits, maxBusinessTaxRows, moneyValue } from '$lib/forms/business-tax/types';
import { formatFiveDigitBranchCode } from '$lib/profiles/profile';
import { isPackagedRdoCode } from '$lib/profiles/rdo-codes';

type Revision = '1707v2018' | '1707v2021';
const wire = 'frm1707:';
const mappedFields = (code: Revision) => new Map(Object.entries(capitalPrintFields[code]).flatMap(([source, targets]) =>
	targets.filter(target => target.startsWith(wire)).map(target => [target.slice(wire.length), source] as const)
));
const identity = [
	'txtPg1I1Month txtPg1I1Day txtPg1I1Year rdoPg1I2AmendedYes rdoPg1I2AmendedNo rdoPg1I3ATCIndiv txtPg1I3Indiv',
	'rdoPg1I3ATCCorp txtPg1I3Corp txtPg1I4NoOfSheets txtPg1TIN1 txtPg1TIN2 txtPg1TIN3 txtPg1TIN4',
	'ProfileName ProfileAddress1 ProfileAddress2 ProfileZipCode ProfileContactNum ProfileEmailAddr rdoPg1Pt1I5RDO'
].join(' ').split(' ');
const financial = [
	'txtPg1P2I10TaxBase txtPg1P2I11AllowExpnse txtPg1P2I12NetCptalChnged txtPg1P2I13AppTaxRate txtPg1P2I13TaxDueForTrans',
	'txtPg1P2I14TaxDuePmtPriod txtPg1P2I15TaxPaidInPrevRtrn txtPg1P2I16TaxPayable txtPg1P2I17Surcharge',
	'txtPg1P2I17Interest txtPg1P2I17Compromise txtPg1P2I17TotPenalties txtPg1P2I18TotAmtPyable'
].join(' ').split(' ');
const installments = [
	'I1SellPrice', 'I2CostExpense', 'I3AssumMortgage', 'I4NumInstallments', 'I5InstallmentAmt', 'I6ApplcRate',
	'I7PeriodTaxDue', 'I8DateCollection', 'I9TotCollection'
];
const moneyKeys = new Set([
	'taxBase', 'allowedCosts', 'netGain', 'transactionTax', 'installmentTax', 'previousTax', 'balance', 'surcharge',
	'interest', 'compromise', 'totalPenalties', 'payable', 'stockTotal', 'costTotal', 'instPrice', 'instCosts',
	'mortgage', 'periodInstallment', 'scheduleTax', 'firstYearCollection'
]);

function formattedAmount(amount: number, precision = 2): string {
	const [whole, decimals] = amount.toFixed(precision).split('.');
	return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimals;
}

function installerDate(date: string): string {
	if (!date) return '';
	if (!validIsoDate(date)) throw new Error('Enter valid dates before submitting Form 1707.');
	const [year, month, day] = date.split('-');
	return month + '/' + day + '/' + year;
}

function rowCount(value: string): number {
	const count = Number(value);
	if (!Number.isSafeInteger(count) || count < 0 || count > maxBusinessTaxRows) {
		throw new Error('The Form 1707 schedule row count is invalid.');
	}
	return count;
}

export function serializeStockDispositionSubmission(values: Record<string, string>) {
	return serializeDisposition('1707v2021', values);
}

export function serializeStockDisposition2018Submission(values: Record<string, string>) {
	return serializeDisposition('1707v2018', values);
}

/** Common RDO form order and revision differences from the original 7.9.6.2 HTAs. */
function serializeDisposition(code: Revision, values: Record<string, string>) {
	const historical = code === '1707v2018';
	const prefix = 'frm' + code + ':';
	const form = stockTransactionForms.find(definition => definition.code === code)!;
	const aliases = mappedFields(code);
	const field = (key: string) => values[prefix + key] ?? '';
	const date = field('transactionDate');
	const transaction = field('transactionKind');
	const installment = transaction === 'installment';
	const amended = field('amended') || 'N';
	const relief = field('relief') || 'N';
	const atc = field('atc');
	const individual = atc === 'II030';
	const corporation = field('corporationType');
	const branch = formatFiveDigitBranchCode(field('branch'));
	const rdo = field('rdo').trim();
	const email = field('email') || values.txtEmail || '';

	if (!validIsoDate(date) || !['cash', 'foreclosure', 'installment', 'other'].includes(transaction)
		|| !['Y', 'N'].includes(amended) || !['Y', 'N'].includes(relief) || (!individual && atc !== 'IC110')) return undefined;
	if (historical && (date < '2018-01-01' || date > '2021-03-31')) {
		throw new Error('The January 2018 Form 1707 covers transactions from January 1, 2018 through March 31, 2021.');
	}
	if (!individual && !['domestic', 'foreign'].includes(corporation)) {
		throw new Error('Choose a domestic or foreign corporation in Item 3 before submitting Form 1707.');
	}
	if (!isPackagedRdoCode(rdo) || !/^\d{5}$/.test(branch) || !['tin1', 'tin2', 'tin3'].every(key => /^\d{3}$/.test(field(key)))
		|| !['sellerName', 'address', 'zip', 'phone'].every(key => field(key).trim()) || !email.trim()) {
		throw new Error('Complete the filing taxpayer details before submitting Form 1707.');
	}
	if (Object.keys(form.validate?.(values) ?? {}).length) {
		throw new Error('Check the date, parties and schedules before submitting Form 1707.');
	}
	if ((relief === 'Y' && !field('reliefDetails').trim()) || (transaction === 'other' && !field('otherTransaction').trim())) return undefined;
	const rate = field(installment ? 'installmentRate' : 'transactionRate');
	if (!historical && Number(rate) !== 15) throw new Error('The April 2021 Form 1707 installer expects the 15% tax rate.');
	if (historical && installment && (!/^\d{1,2}(?:\.\d{1,2})?$/.test(rate) || Number(rate) >= 100)) {
		throw new Error('Enter a Schedule 1 tax rate below 100% with at most two decimals before submitting the January 2018 Form 1707.');
	}

	const [year, month, day] = date.split('-');
	const collection = field('collectionDate');
	if (installment && (!validIsoDate(collection) || collection < date || !/^[1-9]\d{0,2}$/.test(field('installments'))
		|| moneyValue(field('periodInstallment')) <= 0 || moneyValue(field('instPrice')) <= 0)) {
		throw new Error('Complete Schedule 1 installment dates, amounts and count before submitting Form 1707.');
	}

	const stocks = Array.from({ length: installment ? 0 : rowCount(field('stockRows')) }, (_, index) => {
		const row = index + 1;
		const title = field('stockName' + row).trim();
		const quantity = moneyValue(field('stockQuantity' + row));
		const certificate = field('stockCertificate' + row).trim();
		const value = moneyValue(field('stockValue' + row));
		if (!title || !certificate || quantity <= 0 || value <= 0 || quantity >= 1e12 || title.length > 100 || certificate.length > 40) {
			throw new Error('Check the share name, certificate number, quantity and amount before submitting Form 1707.');
		}
		return { title, quantity: formattedAmount(quantity, historical ? 2 : 3), certificate, value };
	});
	const costs = Array.from({ length: installment ? 0 : rowCount(field('costRows')) }, (_, index) => {
		const row = index + 1;
		const title = field('costParticulars' + row).trim();
		const value = moneyValue(field('costAmount' + row));
		if (!title || title.length > 100 || value <= 0) throw new Error('Check the description and amount of each Form 1707 cost.');
		return { title, value };
	});
	const stockExtra = stocks.length > 4 ? stocks.slice(3) : [];
	const costExtra = costs.length > 4 ? costs.slice(3) : [];
	const sum = (rows: { value: number }[]) => rows.reduce((total, row) => total + row.value, 0);
	const rounded = (amount: number) => Number(amount.toFixed(historical ? 0 : 2));
	const fixedStocks = stockExtra.length ? stocks.slice(0, 3).concat({
		title: 'OTHERS', quantity: 'OTHERS', certificate: 'OTHERS', value: historical ? rounded(sum(stockExtra)) : sum(stockExtra)
	}) : stocks;
	const fixedCosts = costExtra.length ? costs.slice(0, 3).concat({ title: 'OTHERS', value: historical ? rounded(sum(costExtra)) : sum(costExtra) }) : costs;
	if ((stocks.length === 4 && stocks[3].title.toUpperCase() === 'OTHERS')
		|| (costs.length === 4 && costs[3].title.toUpperCase() === 'OTHERS')) {
		throw new Error('Form 1707 reserves the name OTHERS in row four for the schedule subtotal.');
	}

	const scheduleTotal = (rows: { value: number }[]) => historical
		? rows.reduce((total, row) => rounded(total + row.value), 0) : sum(rows);
	const taxBase = scheduleTotal(fixedStocks);
	const allowedCosts = scheduleTotal(fixedCosts);
	if (historical && (taxBase !== moneyValue(field('taxBase')) || allowedCosts !== moneyValue(field('allowedCosts')))) {
		throw new Error('The January 2018 installer rounds each schedule subtotal to whole pesos and would change the return totals.');
	}
	const netGain = rounded(taxBase - allowedCosts);
	const historicalForeign = historical && !individual && corporation === 'foreign' && !installment && transaction !== 'other';
	if (historicalForeign && netGain > 100000) {
		throw new Error('The January 2018 installer applies a different rate calculation to foreign corporation gains above ₱100,000.');
	}
	const transactionRate = historicalForeign ? .05 : .15;
	const transactionTax = historical && transaction === 'other' ? 0 : rounded(Math.max(netGain, 0) * transactionRate);
	const installmentTax = installment ? rounded(moneyValue(field('periodInstallment')) * (historical ? Number(rate) / 100 : .15)) : 0;
	const previousTax = amended === 'Y' ? moneyValue(field('previousTax')) : 0;
	const balance = rounded((installment ? installmentTax : transactionTax) - previousTax);
	const totalPenalties = rounded(['surcharge', 'interest', 'compromise'].reduce((total, key) => total + moneyValue(field(key)), 0));
	const taxTotals = { taxBase, allowedCosts, netGain, transactionTax, installmentTax, balance,
		totalPenalties, payable: balance < 0 && totalPenalties > 0 ? totalPenalties : rounded(balance + totalPenalties) };
	if (Object.entries(taxTotals).some(([key, result]) => rounded(moneyValue(field(key))) !== rounded(result))) {
		throw new Error('The Form 1707 tax computation differs from the installer calculation. No submission package was created.');
	}

	const address = field('address');
	if (address.length > 160) throw new Error('The Form 1707 installer limits the filing taxpayer address to 160 characters.');
	const overrides: Record<string, string | boolean> = {
		txtPg1I1Month: month, txtPg1I1Day: day, txtPg1I1Year: year, rdoPg1I2AmendedYes: amended === 'Y',
		rdoPg1I2AmendedNo: amended === 'N', rdoPg1I8TaxReliefYes: relief === 'Y', rdoPg1I8TaxReliefNo: relief === 'N',
		txtPg1I3Indiv: 'II 030', txtPg1I3Corp: 'IC 110', txtPg1I4NoOfSheets: field('sheets') || '0',
		txtPg1TIN4: branch, txtPg2TinC4: branch, rdoPg1Pt1I5RDO: rdo, ProfileEmailAddr: email,
		ProfileAddress1: address.slice(0, 80), ProfileAddress2: address.slice(80),
		txtPg1P2I13AppTaxRate: installment ? '' : '15',
		txtPg2P4Sch1I6ApplcRate: historical ? (installment ? formattedAmount(Number(rate)) : '0.00') : (installment ? '15' : ''),
		txtPg1P2I13TaxDueForTrans: installment ? '0.00' : netGain < 0 ? '0' : formattedAmount(transactionTax),
		txtPg1P2I15TaxPaidInPrevRtrn: formattedAmount(previousTax),
		txtPg2P4Sch2TotAmount: formattedAmount(taxBase), txtPg2P4Sch3TotAmount: formattedAmount(allowedCosts),
		txtPg2P4Sch1I4NumInstallments: installment ? field('installments') : '0',
		rdoCorpoDomestic: !individual && corporation === 'domestic', rdoCorpoForeign: !individual && corporation === 'foreign',
		txtLOB: field('lineOfBusiness'), txtCurrentPage: '1', txtMaxPage: '2'
	};
	const records: [string, string | boolean][] = [];
	const add = (id: string, value: string | boolean) => records.push([wire + id, value]);
	const mapped = (control: string) => {
		if (control in overrides) {
			add(control, overrides[control]);
			return;
		}
		const [source, choice] = (aliases.get(control) ?? '').split('=');
		const key = source.slice(prefix.length);
		const value = values[source] ?? '';
		if (choice) add(control, value === choice);
		else if (/^(accreditationIssued|accreditationExpires|paymentDate\d|collectionDate)$/.test(key)) add(control, installerDate(value));
		else if (moneyKeys.has(key) || (value && /^paymentAmount\d$/.test(key))) add(control, formattedAmount(moneyValue(value)));
		else add(control, value);
	};

	identity.forEach(mapped);
	for (const [role, title, item] of [['seller', 'Seller', 6], ['buyer', 'Buyer', 7]] as const) {
		const count = rowCount(field(role + 'Rows'));
		for (let index = 0; index < Math.max(3, count); index++) {
			const row = index + 1;
			const name = field(role + 'Name' + row);
			const address = field(role + 'Address' + row);
			const tin = counterpartyTinDigits(field(role + 'Tin' + row));
			if (row <= count && (!name.trim() || !address.trim() || !tin || name.length > 50 || address.length > 100)) {
				throw new Error('Each Form 1707 ' + role + ' needs a name, address and TIN that fit the installer fields.');
			}
			const base = 'txtPg1I' + item + title;
			records.push(['chk' + title + 'Delete' + index, false]);
			add(base + 'Name' + index, row <= count ? name : '');
			add(base + 'Addr' + index, row <= count ? address : '');
			add(base + 'TIN' + index, row <= count ? tin.slice(0, 9) + formatFiveDigitBranchCode(tin.slice(9) || '000') : '');
		}
	}

	'rdoPg1I8TaxReliefYes rdoPg1I8TaxReliefNo txtPg1I8TaxReliefSpec rdoPg1I9TransDescCash rdoPg1I9TransDescInstallment rdoPg1I9TransDescForeclosure rdoPg1I9TransDescOthers txtPg1I9TransDescSpec'
		.split(' ').forEach(mapped);
	for (const id of financial) {
		if (!historical || id !== 'txtPg1P2I13AppTaxRate') mapped(id);
	}
	const signatory = [field('signatory'), field('designation')].filter(Boolean).join(', ');
	add('txtPg1Pt4Indiv', individual ? signatory : '');
	add('txtPg1Pt4NonIndiv', individual ? '' : signatory);
	for (const id of ['txtPg1Pt4TaxAcredNo', 'txtPg1Pt4DateOfIssue', 'txtPg1Pt4DateOfExpiry']) mapped(id);
	for (const [item, name] of [[28, 'Cash'], [29, 'Check'], [30, 'TaxDebit'], [31, 'Others']] as const) {
		const start = 'txtPg1Pt3I' + item;
		for (let col = historical && item === 30 ? 2 : 1; col <= (item === 31 ? 3 : 2); col++) mapped(start + name + 'C' + col);
		mapped(start + 'Date');
		mapped(start + name + 'C' + (item === 31 ? 4 : 3));
	}
	for (let index = 1; index <= 4; index++) mapped('txtPg2TinC' + index);
	if (!historical) records.push(['BrachMask2', '00000']);
	mapped('txtPg2RegisteredName');
	installments.forEach(id => mapped('txtPg2P4Sch1' + id));

	for (let row = 1; row <= 4; row++) add('txtPg2P4Sch2NameOfCorpStock' + row, fixedStocks[row - 1]?.title ?? '');
	for (let row = 1; row <= 4; row++) {
		const detail = fixedStocks[row - 1];
		add('txtPg2P4Sch2NoOfShares' + row, detail?.quantity ?? '0.00');
		add('txtPg2P4Sch2StockCertNo' + row, detail?.certificate ?? '');
		const taxableValue = formattedAmount(detail?.value ?? 0);
		// The January 2018 HTA reads the control by name but writes its literal ID.
		if (historical && row === 1) records.push(['txtPg2P4Sch2TaxBaseSellPrice1:test', taxableValue]);
		else add('txtPg2P4Sch2TaxBaseSellPrice' + row, taxableValue);
	}
	mapped('txtPg2P4Sch2TotAmount');
	for (let row = 1; row <= 4; row++) {
		add('txtPg2P4Sch3Particulars' + row, fixedCosts[row - 1]?.title ?? '');
		add('txtPg2P4Sch3Amount' + row, formattedAmount(fixedCosts[row - 1]?.value ?? 0));
	}
	mapped('txtPg2P4Sch3TotAmount');
	for (const id of ['txtLOB', 'txtCurrentPage', 'txtMaxPage']) mapped(id);

	// The stock continuation is split into two native tables. The file stores all
	// names first, then the quantity, certificate and amount triples.
	stockExtra.forEach(({ title }, index) => add('txtPg2Pt4S2_' + (index + 1) + 'Col1', title));
	stockExtra.forEach(({ quantity, certificate, value }, index) => {
		const id = 'txtPg2Pt4S2_' + (index + 1) + 'Col';
		add(id + '2', quantity);
		add(id + '3', certificate);
		add(id + '4', formattedAmount(value));
	});
	records.push(['Pg2Pt4S2SubTotal', stockExtra.length ? formattedAmount(historical ? rounded(sum(stockExtra)) : sum(stockExtra)) : '']);
	costExtra.forEach(({ title, value }, index) => {
		const id = 'txtPg2Pt4S3_' + (index + 1) + 'Col';
		add(id + '1', title);
		add(id + '2', formattedAmount(value));
	});
	records.push(['Pg2Pt4S3SubTotal', costExtra.length ? formattedAmount(historical ? rounded(sum(costExtra)) : sum(costExtra)) : '']);
	mapped('rdoCorpoDomestic');
	mapped('rdoCorpoForeign');
	records.push(['driveSelectTPExport', '0'], ['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0.00'], ['txtEnroll', 'N']);
	for (const id of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([id, '']);
	records.push(['Pg2Pt4S2PopLength', stockExtra.length ? String(stockExtra.length) : '']);
	records.push(['Pg2Pt4S3PopLength', costExtra.length ? String(costExtra.length) : '']);

	const tab = '    \n            ';
	const body = records.map(([id, value]) => {
		const encoded = id === wire + 'ProfileEmailAddr' ? escape(String(value))
			: typeof value === 'string' ? value.toUpperCase() : value;
		return `<div>${id}=${encoded}${id}=</div>${tab}`;
	}).join('');
	return {
		formCode: code, returnPeriod: month + day + year + (amended === 'Y' ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2014.0`
	};
}

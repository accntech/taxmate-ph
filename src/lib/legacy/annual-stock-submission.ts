import { annualStockForms } from '$lib/forms/business-tax/capital/capital-stock-annual';
import { graduatedShareTax, validIsoDate } from '$lib/forms/business-tax/capital/capital-fields';
import capitalPrintFields from '$lib/forms/business-tax/packaged-data/packaged-capital-fields.json';
import { maxBusinessTaxRows, moneyValue } from '$lib/forms/business-tax/types';
import { formatFiveDigitBranchCode } from '$lib/profiles/profile';
import { isPackagedRdoCode } from '$lib/profiles/rdo-codes';

const firstPageCommon = [
	'rdoI1Calendar rdoI1Fiscal txtI1YearEndMonth txtI1YearEndDay txtI1YearEndYear rdoI2AmemdedYes rdoI2AmemdedNo txtI3Sheets',
	'rdoI4ATCII030 txtI4TCII030 rdoI4ATCIC110 txtI4ATCIC110 txtI5TIN1 txtI5TIN2 txtI5TIN3 txtI5BranchMask hdnI5TIN4 hdnRDO rdoI6RDO'
];
const firstPageTotals = [
	'rdoI11TaxTreatyYes rdoI11TaxTreatyNo txtI11ASpecify txtI12TotalCapitalGains txtI13TotalCapitalLoss txtI14NetCapitalGainLoss',
	'txtI15TaxDue txtI16ATotalTaxPaid txtI16BTotalTaxPaid txtI16CTotalTaxPaid txtI17TaxStillPayable',
	'txtI18ASurcharge txtI18BInterest txtI18CCompromise txtI18DPenalties txtI19TotalAmountPayable'
];
const firstPageControls = {
	'1707A': [...firstPageCommon, 'txtI7TelNo txtI8RegisteredName txtLineOfBusiness txtI9RegisteredAddress txtI10ZipCode',
		...firstPageTotals, 'rdoI19Refund rdoI19TaxCreditCertificate'].join(' ').split(' '),
	'1707Av2021': [...firstPageCommon, 'txtI8RegisteredName txtLineOfBusiness txtI9RegisteredAddress txtI10ZipCode txtI7TelNo txtI11Email',
		firstPageTotals[0], 'txtI16ApplicableTaxRate', ...firstPageTotals.slice(1)].join(' ').split(' ')
};
const fieldMappings = Object.fromEntries((['1707A', '1707Av2021'] as const).map(code => {
	const prefix = `frm${code}:`;
	return [code, new Map(Object.entries(capitalPrintFields[code]).flatMap(([source, targets]) =>
		targets.filter(target => target.startsWith(prefix)).map(target => [target.slice(prefix.length), source] as const)
	))];
}));
const paymentTables = ['BankDebitMemo', 'Check', 'TaxDebitMemo', 'Others'];
const alwaysMoney = new Set([
	'capitalGains', 'capitalLosses', 'netGain', 'taxDue', 'scheduleTaxPaid', 'previousTax', 'paymentCredits',
	'balance', 'surcharge', 'interest', 'compromise', 'totalPenalties', 'payable', 'gainsPriceTotal', 'gainsCostTotal', 'gainsNetTotal', 'gainsPaidTotal',
	'lossesPriceTotal', 'lossesCostTotal', 'lossesNetTotal'
]);
const gainColumns = ['C1DateOfTransaction', 'C2NameOfCorporateStock', 'C3SellingPrice', 'C4Cost', 'C5CapitalGains', 'C6TaxPaid'];
const lossColumns = ['C1DateOfTransaction', 'C2NameOfCorporateStock', 'C3SellingPrice', 'C4Cost', 'C5CapitalLoss'];
const round = (value: number) => Math.round(value * 100) / 100;

function installerAmount(value: number) {
	const [whole, cents] = Math.abs(round(value)).toFixed(2).split('.');
	const amount = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
	return value < 0 ? '(' + amount + ')' : amount;
}

function installerDate(value: string) {
	if (!value) return '';
	if (!validIsoDate(value)) throw new Error('Enter valid dates before submitting Form 1707-A.');
	const [year, month, day] = value.split('-');
	return month + '/' + day + '/' + year;
}

type Detail = { date: string; stock: string; amounts: number[] };
function totalDetails(rows: Detail[], columns: number): number[] {
	return rows.reduce((totals, row) => totals.map((value, index) => round(value + row.amounts[index])), Array<number>(columns).fill(0));
}

function readSchedule(field: (key: string) => string, kind: 'gains' | 'losses', capacity: number): Detail[] {
	const count = Number(field(kind + 'Rows'));
	if (!Number.isSafeInteger(count) || count < 0 || count > maxBusinessTaxRows) {
		throw new Error('The Form 1707-A schedule row count is invalid.');
	}
	return Array.from({ length: count }, (_, index) => {
		const row = index + 1;
		const date = installerDate(field(kind + 'Date' + row));
		const stock = field(kind + 'Stock' + row).trim();
		const priceText = field(kind + 'Price' + row).trim();
		const costText = field(kind + 'Cost' + row).trim();
		const price = round(moneyValue(priceText));
		const cost = round(moneyValue(costText));
		const gain = kind === 'gains';
		const difference = round(gain ? price - cost : cost - price);
		if (!date || !stock || !priceText || !costText || price < 0 || cost < 0 || difference <= 0) {
			throw new Error('Complete the date, stock name, selling price and cost for each Form 1707-A transaction.');
		}
		if (row === capacity && count === capacity && stock.toUpperCase() === 'OTHERS') {
			throw new Error('Form 1707-A reserves the name OTHERS in the last printed row for the schedule subtotal.');
		}
		return {
			date, stock,
			amounts: gain ? [price, cost, difference, round(moneyValue(field('gainsPaid' + row)))] : [price, cost, difference]
		};
	});
}

/** Uses each original HTA's cleartext RDO record order and OTHERS schedule convention. */
export function serializeAnnualStockSubmission(values: Record<string, string>, code: '1707A' | '1707Av2021' = '1707Av2021') {
	const legacy = code === '1707A';
	const gainCapacity = legacy ? 7 : 4;
	const prefix = `frm${code}:`;
	const form = annualStockForms.find(definition => definition.code === code)!;
	const mappedFields = fieldMappings[code];
	const field = (key: string) => values[prefix + key] ?? '';
	const period = field('periodKind') || 'C';
	const yearEnd = field('yearEnded');
	const amended = field('amended') || 'N';
	const relief = field('relief') || 'N';
	const atc = field('atc');
	const branch = formatFiveDigitBranchCode(field('branch'));
	const rdo = field('rdo').trim();
	const individual = atc === 'II030';

	if (!validIsoDate(yearEnd) || (period !== 'C' && period !== 'F') || (!individual && atc !== 'IC110')
		|| !['Y', 'N'].includes(amended) || !['Y', 'N'].includes(relief)) return undefined;
	// RMO 18-2022 confirms the TRAIN/CREATE rate changes by taxpayer type. The
	// older HTA has only the graduated rates and no field to distinguish corporation types.
	if (legacy && yearEnd >= '2018-01-01') {
		throw new Error('The historical Form 1707-A encoder supports the prior graduated rates for year-ends through 2017.');
	}
	if (!isPackagedRdoCode(rdo) || !/^\d{5}$/.test(branch) || !['tin1', 'tin2', 'tin3'].every(key => /^\d{3}$/.test(field(key)))
		|| !field('sellerName').trim() || !field('address').trim() || (relief === 'Y' && !field('reliefDetails').trim())) return undefined;
	if (Object.keys(form.validate?.({ ...values, [prefix + 'periodKind']: period }) ?? {}).length) {
		throw new Error('Check the filing period and transaction dates and amounts before submitting Form 1707-A.');
	}

	const gains = readSchedule(field, 'gains', gainCapacity);
	const losses = readSchedule(field, 'losses', 4);
	const totals = totalDetails(gains, 4);
	const lossTotals = totalDetails(losses, 3);
	const capitalGains = totals[2];
	const capitalLosses = lossTotals[2];
	const netGain = round(capitalGains - capitalLosses);
	const taxDue = Math.max(0, round(legacy ? graduatedShareTax(netGain) : netGain * .15));
	const scheduleTaxPaid = totals[3];
	const previousTax = amended === 'Y' ? round(moneyValue(field('previousTax'))) : 0;
	const paymentCredits = round(scheduleTaxPaid + previousTax);
	const balance = round(taxDue - paymentCredits);
	if (legacy && balance < 0 && !['R', 'T'].includes(field('overpayment'))) {
		throw new Error('Select an overpayment disposition before submitting the historical Form 1707-A.');
	}
	const totalPenalties = round(['surcharge', 'interest', 'compromise'].reduce((sum, key) => sum + moneyValue(field(key)), 0));
	const payable = balance < 0 && totalPenalties > 0 ? totalPenalties : round(balance + totalPenalties);
	const calculated = {
		capitalGains, capitalLosses, netGain, taxDue, scheduleTaxPaid, paymentCredits, balance, totalPenalties, payable,
		gainsPriceTotal: totals[0], gainsCostTotal: totals[1], gainsNetTotal: totals[2], gainsPaidTotal: totals[3],
		lossesPriceTotal: lossTotals[0], lossesCostTotal: lossTotals[1], lossesNetTotal: lossTotals[2]
	};
	if (Object.entries(calculated).some(([key, value]) => round(moneyValue(field(key))) !== value)) {
		throw new Error('The Form 1707-A tax computation differs from the installer calculation. No submission package was created.');
	}

	const [year, month, day] = yearEnd.split('-');
	const email = field('email') || values.txtEmail || '';
	const supplied: Record<string, string | boolean> = {
		txtI1YearEndMonth: month, txtI1YearEndDay: day, txtI1YearEndYear: year,
		rdoI1Calendar: period === 'C', rdoI1Fiscal: period === 'F',
		rdoI2AmemdedYes: amended === 'Y', rdoI2AmemdedNo: amended === 'N',
		rdoI11TaxTreatyYes: relief === 'Y', rdoI11TaxTreatyNo: relief === 'N',
		txtI11ASpecify: relief === 'Y' ? field('reliefDetails') : '',
		txtI4TCII030: 'II030', txtI4ATCIC110: 'IC110', txtI3Sheets: field('sheets') || '0',
		hdnI5TIN4: branch, hdnI5TIN4P2: branch, txtI5BranchMask: branch, txtI5BranchMaskP2: branch,
		hdnRDO: rdo, rdoI6RDO: rdo, txtLineOfBusiness: field('lineOfBusiness'),
		txtI11Email: email, txtI16ApplicableTaxRate: '15', txtI16BTotalTaxPaid: installerAmount(previousTax)
	};
	const records: [string, string | boolean][] = [];
	const add = (id: string, value: string | boolean) => records.push([prefix + id, value]);
	const mapped = (control: string) => {
		if (control in supplied) {
			add(control, supplied[control]);
			return;
		}
		const [source, choice] = (mappedFields.get(control) ?? '').split('=');
		const key = source.slice(prefix.length);
		const value = values[source] ?? '';
		if (choice) add(control, value === choice);
		else if (/^(accreditationIssued|accreditationExpires|paymentDate\d)$/.test(key)) add(control, installerDate(value));
		else if (alwaysMoney.has(key) || (value && /^paymentAmount\d$/.test(key))) {
			add(control, installerAmount(moneyValue(value)));
		} else add(control, value);
	};
	firstPageControls[code].forEach(mapped);
	if (!legacy) {
		const signatory = [field('signatory'), field('designation')].filter(Boolean).join(', ');
		records.push(['frm1707:txtPg1Pt4Indiv', individual ? signatory : ''], ['frm1707:txtPg1Pt4NonIndiv', individual ? '' : signatory]);
		for (const id of ['txtPg1Pt4TaxAcredNo', 'txtPg1Pt4DateOfIssue', 'txtPg1Pt4DateOfExpiry']) mapped(id);
		for (const table of paymentTables) {
			for (let index = 1; index <= (table === 'Others' ? 5 : 4); index++) mapped('txtPg1Pt2' + table + 'Col' + index);
		}
		for (const id of ['txtI5TIN1P2', 'txtI5TIN2P2', 'txtI5TIN3P2', 'txtI5BranchMaskP2', 'hdnI5TIN4P2', 'txtI8RegisteredNameP2']) mapped(id);
	}

	const renderDetails = (schedule: 1 | 2, rows: Detail[], columns: string[]) => {
		const capacity = schedule === 1 ? gainCapacity : 4;
		const overflow = rows.length > capacity ? rows.slice(capacity - 1) : [];
		const fixed = overflow.length ? rows.slice(0, capacity - 1).concat({
			date: '', stock: 'OTHERS', amounts: totalDetails(overflow, columns.length - 2)
		}) : rows;
		const writeRow = (row: Detail | undefined, suffix: string, first: number, last: number) => {
			const output = row ? [row.date, row.stock, ...row.amounts.map(installerAmount)] : [];
			for (let col = first; col < last; col++) add('txtS' + schedule + columns[col] + suffix, output[col] ?? (col < 2 ? '' : '0.00'));
		};
		const firstGroup = legacy ? columns.length : schedule === 1 ? 3 : 2;
		for (let index = 0; index < capacity; index++) writeRow(fixed[index], 'I' + (index + 1), 0, firstGroup);
		if (!legacy) {
			for (let index = 0; index < capacity; index++) writeRow(fixed[index], 'I' + (index + 1), firstGroup, columns.length);
		}
		return {
			count: overflow.length,
			writeOverflow() {
				overflow.forEach((row, index) => writeRow(row, '_' + (index + 1), 0, columns.length));
			},
			subtotals: overflow.length ? totalDetails(overflow, columns.length - 2).map(installerAmount) : []
		};
	};

	const gainOverflow = renderDetails(1, gains, gainColumns);
	if (legacy) mapped('txtS1I20TotalSellingPrice');
	mapped('txtS1I20TotalCost');
	if (!legacy) mapped('txtS1I20TotalSellingPrice');
	mapped('txtS1I20TotalCapitalGains');
	mapped('txtS1I20TotalTaxPaid');
	const lossOverflow = renderDetails(2, losses, lossColumns);
	for (const id of ['txtS2I21TotalSellingPrice', 'txtS2I21TotalCost', 'txtS2I21TotalCapitalLoss']) mapped(id);
	if (!legacy) {
		add('txtLOB', '');
		add('txtCurrentPage', '1');
		add('txtMaxPage', '2');
	}
	records.push(['ModalSched1Length', String(gainOverflow.count)], ['ModalSched2Length', String(lossOverflow.count)]);
	gainOverflow.writeOverflow();
	for (const [index, suffix] of ['SellingPrice', 'Cost', 'CapitalGains', 'TaxPaid'].entries()) {
		add('txtS1ModalTotal' + suffix, gainOverflow.subtotals[index] ?? '0.00');
	}
	lossOverflow.writeOverflow();
	for (const [index, suffix] of ['SellingPrice', 'Cost', 'CapitalLoss'].entries()) {
		add('txtS2ModalTotal' + suffix, lossOverflow.subtotals[index] ?? '0.00');
	}

	records.push(['txtFinalFlag', values.txtFinalFlag === '2' ? '2' : '0'], ['txtEnroll', 'N']);
	for (const id of ['ebirOnlineConfirmUsername', 'ebirOnlineUsername', 'ebirOnlineSecret']) records.push([id, '']);
	if (legacy) records.push(['txtEmail', email]);
	else add('txtI11Email', '');
	records.push(['driveSelectTPExport', '0']);

	const tab = '    \n                ';
	const body = records.map(([id, value]) =>
		`<div>${id}=${typeof value === 'string' ? value.toUpperCase() : value}${id}=</div>${tab}`).join('');
	return {
		formCode: code,
		// Reserve the first amended filename for the native next-version allocator.
		returnPeriod: month + day + year + (amended === 'Y' ? 'V1' : ''),
		xml: `<?xml version='1.0'?>${tab}${body}${tab}All Rights Reserved BIR 2014.0`
	};
}

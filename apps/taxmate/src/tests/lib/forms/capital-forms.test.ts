import { describe, expect, it } from 'vitest';
import { businessTaxSectionRows, getBusinessTaxForm, visibleBusinessTaxEditorSections } from '#lib/forms/business-tax/index.ts';

describe('capital gains and accumulated earnings revisions', () => {
	it.each([
		['1704', 'June 2003 (ENCS)'],
		['1706', 'July 1999 (ENCS)'],
		['1707', 'July 1999 (ENCS)'],
		['1707v2018', 'January 2018 (ENCS)'],
		['1707v2021', 'April 2021 (ENCS)'],
		['1707A', 'June 2001 (ENCS)'],
		['1707Av2021', 'April 2021 (ENCS)']
	])('can create the %s revision from the form catalog', (code, revision) => {
		expect(getBusinessTaxForm(code)?.revision).toBe(revision);
	});
});

describe('capital tax examples', () => {
	function calculate(code: string, fields: Record<string, string>) {
		const prefix = `frm${code}:`;
		const form = getBusinessTaxForm(code)!;
		const values = form.calculate(Object.fromEntries(Object.entries(fields).map(([key, value]) => [prefix + key, value])));
		return (key: string) => values[prefix + key];
	}

	it('1704 includes additions, reserves and penalties through Item 28', () => {
		const result = calculate('1704', {
			taxableIncome: '100000', finalTaxIncome1Amount: '5000', nolco: '3000',
			capitalPaidUp: '9000', priorRetainedEarnings: '4000', corporateExpansion: '2000',
			dividends: '7000', incomeTaxPaid: '4000', amended: 'Y', previousTax: '1000', interest: '20'
		});
		expect(result('reservedNeeds')).toBe('7000.00');
		expect(result('taxDue')).toBe('9000.00');
		expect(result('payable')).toBe('8020.00');
	});

	it('1706 taxes the higher of selling price or fair value and ignores a stored amended credit on an original return', () => {
		const result = calculate('1706', {
			transactionKind: 'cash', sellingPrice: '900000', declaredLandValue: '600000',
			zonalLandValue: '850000', declaredImprovementValue: '170000', birImprovementValue: '130000',
			amended: 'N', previousTax: '1000'
		});
		expect(result('taxBase')).toBe('1020000.00');
		expect(result('payable')).toBe('61200.00');
	});

	it('1706 prorates the taxable base to the share of proceeds unused for a replacement residence', () => {
		const result = calculate('1706', {
			transactionKind: 'cash', atc: 'II420', principalResidence: 'Y', replaceResidence: 'Y',
			reinvestProceeds: 'Y', sellingPrice: '4000000', zonalLandValue: '5000000', reinvestedProceeds: '3000000'
		});
		expect(result('taxBase')).toBe('1250000.00');
		expect(result('taxDue')).toBe('75000.00');
	});

	it.each([
		['1707', '10500.00', { transactionTax: '10500' }],
		['1707v2018', '22500.00', {}],
		['1707v2021', '22500.04', {}]
	])('%s preserves the shipped treatment of tax on a stock transaction', (code, expected, extra) => {
		const result = calculate(code, {
			stockRows: '1', stockValue1: '200000.25', costRows: '1', costAmount1: '50000',
			atc: 'II030', transactionKind: 'cash', ...extra
		} as Record<string, string>);
		expect(result('netGain')).toBe(code === '1707v2018' ? '150000.00' : '150000.25');
		expect(result('payable')).toBe(expected);
	});

	it.each([['1707A', '5000.00'], ['1707Av2021', '15000.00']])(
		'%s aggregates gains and losses before applying the revision rate', (code, expected) => {
			const result = calculate(code, {
				gainsRows: '1', gainsPrice1: '220000', gainsCost1: '100000', gainsPaid1: '2000',
				lossesRows: '1', lossesPrice1: '30000', lossesCost1: '50000', amended: 'N', previousTax: '500'
			});
			expect(result('netGain')).toBe('100000.00');
			expect(result('taxDue')).toBe(expected);
			expect(result('paymentCredits')).toBe('2000.00');
		}
	);
});

describe('revision-specific capital tax validation', () => {
	it.each([
		['1707v2018', 'transactionDate', '2017-12-31'],
		['1707v2018', 'transactionDate', '2021-04-01'],
		['1707v2021', 'transactionDate', '2021-03-31'],
		['1707A', 'yearEnded', '2021-12-31'],
		['1707Av2021', 'yearEnded', '2020-12-31']
	])('%s flags %s outside the revision window', (code, dateField, value) => {
		const id = `frm${code}:${dateField}`;
		expect(getBusinessTaxForm(code)?.validate?.({ [id]: value })[id]).toMatch(/revision/);
	});

	it('uses the 2018 foreign corporation rate only on the part of the gain in each bracket', () => {
		const form = getBusinessTaxForm('1707v2018')!;
		const result = form.calculate({
			'frm1707v2018:atc': 'IC110', 'frm1707v2018:corporationType': 'foreign',
			'frm1707v2018:transactionKind': 'cash', 'frm1707v2018:stockRows': '1', 'frm1707v2018:stockValue1': '150000'
		});
		expect(result[form.amount]).toBe('10000.00');
	});

	it('keeps the installment amount when its transaction type changes and excludes it from tax due', () => {
		const form = getBusinessTaxForm('1707v2021')!;
		const id = (field: string) => `frm1707v2021:${field}`;
		const draft = { [id('transactionKind')]: 'installment', [id('periodInstallment')]: '20000' };
		const installment = form.calculate(draft);
		expect(installment[form.amount]).toBe('3000.00');
		const cash = form.calculate({ ...installment, [id('transactionKind')]: 'cash' });
		expect(cash[form.amount]).toBe('0.00');
		expect(cash[id('periodInstallment')]).toBe('20000');
		expect(form.calculate({ ...cash, [id('transactionKind')]: 'installment' })[form.amount]).toBe('3000.00');
	});

	it('rejects a fiscal year submitted under the individual ATC on the annual return', () => {
		const form = getBusinessTaxForm('1707Av2021')!;
		expect(form.validate?.({ 'frm1707Av2021:atc': 'II030', 'frm1707Av2021:periodKind': 'F' })['frm1707Av2021:periodKind'])
			.toBe('Individuals must use a calendar year.');
	});
});

it('includes the first day of a fiscal year ending on leap day', () => {
	const form = getBusinessTaxForm('1707Av2021')!;
	const id = (field: string) => `frm1707Av2021:${field}`;
	const errors = form.validate?.({
		[id('atc')]: 'IC110', [id('periodKind')]: 'F', [id('yearEnded')]: '2024-02-29',
		[id('gainsRows')]: '1', [id('gainsDate1')]: '2023-03-01'
	});
	expect(errors).not.toHaveProperty(id('gainsDate1'));
});

describe('capital editors and saved drafts', () => {
	it.each(['1706', '1707', '1707v2018', '1707v2021', '1707Av2021'])(
		'hides post-computation payment instruments in %s while preserving saved amounts for output',
		(code) => {
			const form = getBusinessTaxForm(code)!;
			const key = `frm${code}:paymentAmount0`;
			const values = { [key]: '135.50' };
			const editorSections = visibleBusinessTaxEditorSections(form, values);
			expect(editorSections.some(section => /Details of payment/i.test(section.title))).toBe(false);
			expect(editorSections.some(section => section.fields.some(field => field.id === `frm${code}:signatory`))).toBe(true);
			expect(form.sections.some(section => businessTaxSectionRows(section).flat().some(field => field.id === key))).toBe(true);
			expect(form.output?.(values)[key]).toBe('135.50');
		}
	);

	it.each([
		['14', 'taxExemptIncome'],
		['15', 'excludedIncome'],
		['16', 'finalTaxIncome']
	])('presents item %s as ten fixed slots without rekeying a sparse draft', (item, key) => {
		const form = getBusinessTaxForm('1704')!;
		const draft = { [`frm1704:${key}10Description`]: 'Existing adjustment', [`frm1704:${key}10Amount`]: '250' };
		const schedule = visibleBusinessTaxEditorSections(form, draft).find(section => section.title.startsWith(item))!;
		expect(schedule.editorDrawer?.fixedSlots).toBe(true);
		expect(schedule.repeat?.max).toBe(10);
		expect(businessTaxSectionRows(schedule, draft).map(row => row[0].id))
			.toEqual(Array.from({ length: 10 }, (_, index) => `frm1704:${key}${index + 1}Description`));
		expect(form.calculate(draft)['frm1704:totalAdditions']).toBe('250.00');
		expect(form.output?.(draft)).toMatchObject(draft);
	});

	it('links 1706 taxable base to the applicable source item for each transaction branch', () => {
		const form = getBusinessTaxForm('1706')!;
		const key = (field: string) => `frm1706:${field}`;
		const reference = form.editorReferences?.[key('taxBase')];
		const refs = [reference ?? []].flat();
		for (const [kind, fields] of [
			['cash', ['sellingPrice', 'fairMarketValue']],
			['foreclosure', ['bidPrice', 'fairMarketValue']],
			['installment', ['taxableInstallment']],
			['other', ['otherTaxBase']]
		] as const) {
			const values = { [key('transactionKind')]: kind };
			expect(refs.filter(link => link.visible?.(values) !== false).flatMap(link => 'fieldId' in link ? [link.fieldId] : []))
				.toEqual(fields.map(key));
		}
	});

	it('places 1706 seller, buyer and property fields into their independently named sections', () => {
		const sections = getBusinessTaxForm('1706')!.sections;
		const ownerOf = (field: string) => sections.find(section => section.fields.some(item => item.id === `frm1706:${field}`))?.title;
		expect(ownerOf('sellerName')).toMatch(/Seller/);
		expect(ownerOf('buyerName')).toMatch(/Buyer/);
		expect(ownerOf('propertyLocation')).toMatch(/Property/);
		expect(ownerOf('propertyRdo')).toMatch(/Property/);
		const replacement = sections.flatMap(section => section.fields).find(field => field.id === 'frm1706:replaceResidence');
		expect(replacement?.visible?.({ 'frm1706:atc': 'II420', 'frm1706:principalResidence': 'N' })).toBe(true);
	});

	it.each(['1707', '1707v2018', '1707v2021'])('keeps %s balance pending before choosing a transaction', (code) => {
		const form = getBusinessTaxForm(code)!;
		const balance = form.sections.flatMap(section => section.fields).find(field => field.id === `frm${code}:balance`)!;
		expect(balance.editorPending?.({})).toBe(true);
		expect(balance.editorPending?.({
			[`frm${code}:transactionKind`]: 'cash', [`frm${code}:stockRows`]: '1', [`frm${code}:transactionTax`]: '0'
		})).toBe(false);
	});
});

it.each(['1707A', '1707Av2021'])('offers a calendar year only to an individual in %s', (code) => {
	const form = getBusinessTaxForm(code)!;
	const filingPeriod = form.sections[0].fields.find(field => field.id === `frm${code}:periodKind`)!;
	expect(filingPeriod.editorOptions?.('C', { [`frm${code}:atc`]: 'II030' }).map(choice => choice.value)).toEqual(['C']);
	expect(filingPeriod.editorOptions?.('F', { [`frm${code}:atc`]: 'IC110' }).map(choice => choice.value)).toEqual(['C', 'F']);
});

it('includes records beyond the four base rows of April 2021 annual gains', () => {
	const form = getBusinessTaxForm('1707Av2021')!;
	const values = {
		'frm1707Av2021:gainsRows': '5', 'frm1707Av2021:gainsPrice5': '10000',
		'frm1707Av2021:gainsCost5': '5000', 'frm1707Av2021:gainsPaid5': '750'
	};
	const section = form.sections.find(entry => entry.repeat?.countKey === 'frm1707Av2021:gainsRows')!;
	expect(section.repeat).toMatchObject({ printRows: 4, editorContinuation: true });
	expect(businessTaxSectionRows(section, values)).toHaveLength(5);
	expect(form.calculate(values)).toMatchObject({
		'frm1707Av2021:capitalGains': '5000.00', 'frm1707Av2021:scheduleTaxPaid': '750.00', 'frm1707Av2021:payable': '0.00'
	});
});

it('1706 marks the liability pending until the selected branch has its entry source', () => {
	const form = getBusinessTaxForm('1706')!;
	const key = (name: string) => `frm1706:${name}`;
	const fields = form.sections.flatMap(section => section.fields);
	const liability = fields.find(field => field.id === key('payable'))!;
	expect(liability.editorPending?.({})).toBe(true);
	for (const [kind, source] of [
		['cash', 'sellingPrice'], ['foreclosure', 'bidPrice'],
		['installment', 'taxableInstallment'], ['other', 'otherTaxBase']
	]) {
		const draft = { [key('transactionKind')]: kind };
		expect(liability.editorPending?.(draft)).toBe(true);
		expect(liability.editorPending?.({ ...draft, [key(source)]: '0' })).toBe(false);
	}
	expect(liability.editorPending?.({
		[key('transactionKind')]: 'cash', [key('sellingPrice')]: '2000000', [key('atc')]: 'II420',
		[key('principalResidence')]: 'Y', [key('replaceResidence')]: 'Y', [key('reinvestProceeds')]: 'Y'
	})).toBe(true);
	expect(liability.editorPending?.({ [key('transactionKind')]: 'exempt' })).toBe(false);
});

it.each(['1707', '1707v2018', '1707v2021'])('shows entry counts instead of a filing limit for %s stock schedules', (code) => {
	const form = getBusinessTaxForm(code)!;
	const schedules = form.sections.filter(section =>
		['stockRows', 'costRows', 'sellerRows', 'buyerRows'].some(key => section.repeat?.countKey === `frm${code}:${key}`));
	expect(schedules.every(section => section.repeat?.editorContinuation)).toBe(true);
});

it('emphasizes Form 1704 item 9 separately from editable reserve amounts', () => {
	const form = getBusinessTaxForm('1704')!;
	const group = form.sections.find(section => section.title.includes('Qualifying reserve categories'))!;
	expect(group.fields.some(field => field.id === 'frm1704:reserveTotal')).toBe(false);
	expect(group.editorTotals?.some(field => field.id === 'frm1704:reserveTotal')).toBe(true);
	expect(form.calculate({ 'frm1704:corporateExpansion': '250' })['frm1704:reserveTotal']).toBe('250.00');
});

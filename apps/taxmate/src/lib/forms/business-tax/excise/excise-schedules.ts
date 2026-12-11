import { amount, choice, count, option, textField, total, when } from '../percentage/percentage-fields';
import {
	alcohol, automobiles, beverages, datedExciseRate, legacyPetroleum, legacyPetroleumRates, minerals, nonEssential,
	petroleum, tobacco, type ExciseProduct,
} from './excise-products';
import { businessTaxRowCount, maxBusinessTaxRows, moneyString, moneyValue, type BusinessTaxField, type BusinessTaxSection, type Values } from '../types';
import { schedule } from '../vat/vat-fields';

export type ExciseScheduleKind = 'alcohol' | 'tobacco' | 'beverages' | 'cosmetic' | 'automobiles-legacy'
	| 'automobiles-revised' | 'minerals-legacy' | 'minerals-revised' | 'petroleum';

type ScheduleOptions = {
	code: string;
	product: string;
	kind: ExciseScheduleKind;
	id: (name: string) => string;
	filingDate: string;
	paymentManner: string;
};

type ExciseSchedule = {
	section: BusinessTaxSection;
	calculate: (values: Values) => number;
	validate: (values: Values, errors: Values) => void;
	hasEntries: (values: Values) => boolean;
};

type ProductRow = ReturnType<typeof productRow>;
type Drawer = NonNullable<BusinessTaxSection['editorDrawer']>;
type SchedulePresentation = Pick<Drawer, 'itemLabel' | 'summaryFields' | 'emptyMessage'> & {
	description?: string;
};

const asDecimal = (id: string, label: string, settings: Partial<BusinessTaxField> = {}) =>
	textField(id, label, { type: 'decimal', ...settings });

function group(label: string, fields: BusinessTaxField[]): BusinessTaxField[] {
	return fields.map(field => ({ ...field, editorGroup: label }));
}

function useSchedule(
	options: ScheduleOptions,
	key: string,
	title: string,
	page: string,
	makeFields: (id: (field: string) => string) => BusinessTaxField[],
	calculateRow: (values: Values, id: (field: string) => string) => number,
	validateRow: ((values: Values, id: (field: string) => string, errors: Values) => void) | undefined,
	drawer: Drawer,
	description?: string,
	max?: number,
): ExciseSchedule {
	const scope = (index: number) => (field: string) => options.id(`${key}:${index}:${field}`);
	const countKey = options.id(`${key}:count`);
	const sumKey = options.id(`${key}:total`);
	const indices = (values: Values) => Array.from({ length: businessTaxRowCount(values, countKey, 0, max) }, (_, index) => index + 1);
	const totalPending = (values: Values) => !hasEntries(values);
	const table = schedule(title, page, countKey, index => makeFields(scope(index)), [
		{ ...total(sumKey, 'Total excise tax due'), editorPending: totalPending },
	], { printRows: max ?? maxBusinessTaxRows, max, editorDrawer: drawer });
	table.editorDescription = description;
	if (table.repeat && max === undefined) table.repeat.editorContinuation = true;
	// A column marker puts the drawer's total beneath its rows using the shared layout.
	table.columns = makeFields(scope(1)).map(field => field.label);
	const active = (values: Values) => values[options.paymentManner] !== 'deposit';
	table.visible = active;
	const hasEntries = (values: Values) => active(values) && indices(values).some(index => {
		const id = scope(index);
		return makeFields(id).some(field => {
			const value = values[field.id]?.trim();
			return !field.computed && !!value && value !== field.defaultValue && field.visible?.(values) !== false
				&& (!['money', 'number', 'decimal'].includes(field.type) || moneyValue(value) !== 0);
		});
	});

	return {
		section: table,
		calculate(values: Values) {
			const subtotal = active(values)
				? indices(values).reduce((sum, index) => sum + calculateRow(values, scope(index)), 0)
				: 0;
			values[sumKey] = moneyString(subtotal);
			return moneyValue(values[sumKey]);
		},
		validate(values, errors) {
			if (!validateRow || !active(values)) return;
			for (const index of indices(values)) validateRow(values, scope(index), errors);
		},
		hasEntries,
	};
}

const custom = option('other', 'Other applicable ATC');

function productRow(products: ExciseProduct[], id: (field: string) => string) {
	const atc = id('atc');
	const detail = id('description');
	const manual = when(atc, custom.value);
	const hasCode = (values: Values) => !!values[atc];
	return {
		hasCode,
		selected: (values: Values) => products.find(item => item.code === values[atc]),
		fields: [
			choice(atc, 'ATC', products.map(item => ({
				value: item.code, code: item.code, label: item.description, description: `${item.description} · ${item.unit}`
			})).concat([{ ...custom, code: 'Other', description: custom.label }]), { required: true }),
			textField(id('otherAtc'), 'Specify the other code', { required: true, visible: manual, maxLength: 12 }),
			textField(id('otherDescription'), 'Specify the other product', { required: true, visible: manual }),
			textField(id('otherUnit'), 'Specify the other unit or price bracket', { required: true, visible: manual }),
			textField(detail, 'Product description', { computed: true, visible: hasCode }),
			textField(id('unit'), 'Unit of measure or price bracket', { computed: true, visible: hasCode }),
		],
		describe(values: Values, item?: ExciseProduct) {
			values[detail] = item?.description ?? (manual(values) ? values[id('otherDescription')] ?? '' : '');
			values[id('unit')] = item?.unit ?? (manual(values) ? values[id('otherUnit')] ?? '' : '');
		},
	};
}

function rateFields(
	id: (field: string) => string,
	label: string,
	hasCode: ProductRow['hasCode'],
	pending: (values: Values) => boolean,
): BusinessTaxField[] {
	return group('Rate', [
		textField(id('effectiveRate'), label, { computed: true, visible: hasCode, editorPending: pending }),
		asDecimal(id('rateOverride'), 'Applicable rate override', {
			visible: hasCode,
			editorHelp: 'Enter a verified rate if the return date or ATC has no listed rate, or if an applicable rate differs.',
		}),
	]);
}

function selectedRate(values: Values, id: (field: string) => string, suggested?: number): number | undefined {
	const override = values[id('rateOverride')]?.trim();
	const rate = override ? moneyValue(override) : suggested;
	values[id('effectiveRate')] = rate === undefined ? '' : String(rate);
	return rate;
}

function writeDue(values: Values, id: (field: string) => string, due: number) {
	values[id('due')] = moneyString(due);
	return moneyValue(values[id('due')]);
}

function requireRate(values: Values, id: (field: string) => string, errors: Values, taxBase: number) {
	if (taxBase > 0 && !values[id('effectiveRate')]) errors[id('rateOverride')] = 'Enter the rate applicable on the return date.';
}

function withProduct(
	options: ScheduleOptions,
	key: string,
	title: string,
	page: string,
	products: ExciseProduct[],
	presentation: SchedulePresentation,
	body: (id: (field: string) => string, product: ProductRow) => BusinessTaxField[],
	assess: (values: Values, id: (field: string) => string, item?: ExciseProduct) => number,
	validate: (values: Values, id: (field: string) => string, errors: Values) => void,
): ExciseSchedule {
	const pending = (id: (field: string) => string) => (values: Values) =>
		!values[options.filingDate] || !values[id('atc')] || !values[id('effectiveRate')];
	return useSchedule(options, key, title, page, id => {
		const product = productRow(products, id);
		const dueLabel = options.kind.startsWith('minerals-') ? 'L Excise tax due' : 'Excise tax due';
		return [
			...product.fields,
			...body(id, product),
			...group('Calculated amount', [{ ...total(id('due'), dueLabel), editorPending: pending(id), visible: product.hasCode }]),
		];
	}, (values, id) => {
		const product = productRow(products, id);
		const item = product.selected(values);
		product.describe(values, item);
		return writeDue(values, id, assess(values, id, item));
	}, validate, {
		title: 'Product description',
		amount: options.kind.startsWith('minerals-') ? 'L Excise tax due' : 'Excise tax due',
		itemLabel: presentation.itemLabel,
		emptyMessage: presentation.emptyMessage,
		summaryFields: presentation.summaryFields,
	}, presentation.description);
}

function alcoholBasis(id: (field: string) => string, values: Values) {
	const read = (field: string) => moneyValue(values[id(field)]);
	const atc = values[id('atc')];
	const proof = ['XA035', 'XA036'].includes(atc) ? read('alcoholStrength') / 50 : 1;
	const method = values[id('calculationMethod')];
	if (method === 'bulk' && ['XA035', 'XA036'].includes(atc)) {
		return (atc === 'XA035' ? read('bulkValue') : read('bulkLitres')) * proof;
	}
	if (method === 'bottles') {
		const bottles = read('cases') * read('bottlesPerCase');
		return bottles * (atc === 'XA035' ? read('bottleValue') : read('bottleLitres')) * proof;
	}
	return undefined;
}

function alcoholCalculator(id: (field: string) => string, product: ProductRow): BusinessTaxField[] {
	const selected = (values: Values) => !!product.selected(values);
	const bottled = (values: Values) => selected(values) && values[id('calculationMethod')] === 'bottles';
	const spirits = (values: Values) => ['XA035', 'XA036'].includes(values[id('atc')]);
	const bulk = (values: Values) => spirits(values) && values[id('calculationMethod')] === 'bulk';
	const adValorem = when(id('atc'), 'XA035');
	const methods = [
		option('basis', 'Enter taxable basis'),
		option('bottles', 'Calculate from cases and bottles'),
		option('bulk', 'Calculate from bulk removals'),
	];
	return [
		choice(id('calculationMethod'), 'Enter or calculate the taxable basis', methods, {
			defaultValue: 'basis',
			visible: selected,
			editorOptions: (value, values) => spirits(values) || value === 'bulk'
				? methods
				: methods.filter(method => method.value !== 'bulk'),
		}),
		count(id('cases'), 'Number of cases', { required: true, visible: bottled }),
		count(id('bottlesPerCase'), 'Bottles per case', { required: true, visible: bottled }),
		amount(id('bottleValue'), 'Net retail price per bottle', { required: true, visible: values => bottled(values) && adValorem(values) }),
		asDecimal(id('bottleLitres'), 'Litres per bottle', { required: true, visible: values => bottled(values) && !adValorem(values) }),
		amount(id('bulkValue'), 'Bulk net retail value', { required: true, visible: values => bulk(values) && adValorem(values) }),
		asDecimal(id('bulkLitres'), 'Bulk volume in litres', { required: true, visible: values => bulk(values) && !adValorem(values) }),
		asDecimal(id('alcoholStrength'), 'Alcohol by volume (%)', { required: true, visible: values => spirits(values) && (bottled(values) || bulk(values)) }),
		textField(id('calculatedBasis'), 'Calculated taxable basis', { computed: true, visible: values => bottled(values) || bulk(values) }),
	];
}

function useAlcoholOrTobacco(options: ScheduleOptions): ExciseSchedule[] {
	const isAlcohol = options.kind === 'alcohol';
	const revised = options.code.endsWith('v2020');
	const products = isAlcohol
		? alcohol
		: revised ? tobacco : tobacco.filter(item => !['XT160', 'XT165', 'XT170', 'XT180', 'XT190', 'XT200'].includes(item.code));
	const continuations = isAlcohol ? ['XA056', 'XA057'] : ['XT170', 'XT180', 'XT080', 'XT090', 'XT100', 'XT110', 'XT120', 'XT190', 'XT200'];
	const legacyAlcohol = isAlcohol && !revised;
	const continuationTitle = isAlcohol ? 'Additional fermented liquor' : 'Vapor products and inspection fees';
	const split = (page: string, forPage: ExciseProduct[]) => withProduct(
		options, `schedule1-${page}`, page === '2' ? 'Schedule 1 — Removals and excise tax due' : `Schedule 1 — ${continuationTitle}`,
		page, forPage,
		{
			itemLabel: isAlcohol ? 'alcohol removal' : page === '3' ? 'vapor or inspection entry' : 'tobacco removal',
			emptyMessage: page === '3' ? 'No entries for these ATCs.' : isAlcohol ? 'No alcohol removals entered.' : 'No tobacco removals entered.',
			summaryFields: ['ATC', 'Specify the other code', 'Taxable quantity', 'Unit of measure or price bracket', 'Taxable value'],
			description: revised && page === '2'
				? isAlcohol
					? 'Enter alcohol removals here. Use the additional fermented liquor schedule for XA056 and XA057.'
					: 'Enter tobacco and heated tobacco removals here. Use the vapor and inspection schedule for vapor products and specified inspection fees.'
				: page === '3'
					? isAlcohol
						? 'Use XA056 for the upper fermented liquor price bracket and XA057 for microbreweries and small establishments.'
						: 'Enter vapor product removals and inspection fees for tobacco, heated tobacco and vapor products.'
					: undefined,
		},
		(id, product) => {
			const percent = (values: Values) => product.selected(values)?.basis === 'percent' || values[id('manualBasis')] === 'percent';
			const direct = (values: Values) => !legacyAlcohol || !product.selected(values) ||
				!['bottles', 'bulk'].includes(values[id('calculationMethod')]);
			const valueBasis = (values: Values) => product.hasCode(values) && percent(values);
			const quantityBasis = (values: Values) => product.hasCode(values) && !percent(values);
			return [
				...group('Taxable basis', [
					choice(id('manualBasis'), 'Basis for other ATC', [option('specific', 'Quantity'), option('percent', 'Value')],
						{ required: true, visible: when(id('atc'), custom.value) }),
					...(legacyAlcohol ? alcoholCalculator(id, product) : []),
					amount(id('exemptValue'), 'Export or exempt value', { visible: valueBasis }),
					amount(id('taxableValue'), 'Taxable value', { required: true, visible: values => valueBasis(values) && direct(values) }),
					asDecimal(id('exemptQuantity'), 'Export or exempt quantity', { visible: quantityBasis }),
					asDecimal(id('taxableQuantity'), 'Taxable quantity', {
						required: true,
						visible: values => quantityBasis(values) && direct(values),
						editorHelp: 'Enter quantity in the unit shown for the selected ATC.',
					}),
				]),
				...rateFields(id, 'Applicable rate', product.hasCode, values => !values[options.filingDate] || !values[id('effectiveRate')]),
			];
		},
		(values, id, item) => {
			const date = values[options.filingDate] ?? '';
			const preferredRate = item ? datedExciseRate(options.code, item.code, date) ?? item.rate : undefined;
			const rate = selectedRate(values, id, preferredRate) ?? 0;
			const percentage = item?.basis === 'percent' || values[id('manualBasis')] === 'percent';
			const calculated = legacyAlcohol && item ? alcoholBasis(id, values) : undefined;
			if (legacyAlcohol) values[id('calculatedBasis')] = calculated === undefined ? '' : moneyString(calculated);
			const taxable = calculated ?? moneyValue(values[id(percentage ? 'taxableValue' : 'taxableQuantity')]);
			return taxable * rate / (percentage ? 100 : 1);
		},
		(values, id, errors) => {
			const item = forPage.find(product => product.code === values[id('atc')]);
			const percent = item?.basis === 'percent' || values[id('manualBasis')] === 'percent';
			const calculated = legacyAlcohol && item ? alcoholBasis(id, values) : undefined;
			requireRate(values, id, errors, calculated ?? moneyValue(values[id(percent ? 'taxableValue' : 'taxableQuantity')]));
			if (legacyAlcohol && item) {
				if (values[id('calculationMethod')] === 'bulk' && !['XA035', 'XA036'].includes(item.code)) {
					errors[id('calculationMethod')] = 'Bulk calculation is available for the XA035 and XA036 distilled-spirit entries.';
				}
				if (values[id('alcoholStrength')] && moneyValue(values[id('alcoholStrength')]) > 100 && calculated !== undefined) {
					errors[id('alcoholStrength')] = 'Enter a percentage from 0 to 100.';
				}
			}
		},
	);
	if (!revised) return [split('2', products)];
	return [split('2', products.filter(item => !continuations.includes(item.code))), split('3', products.filter(item => continuations.includes(item.code)))];
}

function useBeverages(options: ScheduleOptions) {
	return withProduct(
		options, 'schedule1', 'Schedule 1 — Removals of sweetened beverages', '2', beverages,
		{
			itemLabel: 'beverage removal',
			emptyMessage: 'No beverage removals entered. Add a removal with its ATC and volume in litres.',
			summaryFields: ['ATC', 'Specify the other code', 'Volume removed in litres'],
		},
		(id, product) => [
			...group('Sales and removals', [
				amount(id('salesValue'), 'Sales value', { visible: product.hasCode }),
				asDecimal(id('volume'), 'Volume removed in litres', { required: true, visible: product.hasCode }),
			]),
			...rateFields(id, 'Applicable rate per litre', product.hasCode, values => !values[id('effectiveRate')]),
		],
		(values, id, item) => moneyValue(values[id('volume')]) * (selectedRate(values, id, item?.rate) ?? 0),
		(values, id, errors) => requireRate(values, id, errors, moneyValue(values[id('volume')])),
	);
}

function useCosmetics(options: ScheduleOptions) {
	// 2200-C January 2018 Schedule 1, columns A–J. The return rounds H–J to pesos.
	const pending = (id: (field: string) => string) => (values: Values) =>
		!['nonInvasiveCount', 'excisableCount', 'nonExcisableCount', 'nonInvasiveReceipts', 'excisableReceipts',
			'vatExemptReceipts', 'nonExcisableReceipts'].some(field => moneyValue(values[id(field)]) !== 0);
	return useSchedule(
		options, 'schedule1', 'Schedule 1 — Cosmetic procedures performed', '2',
		id => [
			...group('Procedure counts', [
				count(id('nonInvasiveCount'), 'A Non-invasive procedures'),
				count(id('excisableCount'), 'B Excisable invasive procedures'),
				count(id('nonExcisableCount'), 'C Non-excisable invasive procedures'),
			]),
			...group('Receipts', [
				amount(id('nonInvasiveReceipts'), 'D Non-invasive receipts net of VAT'),
				amount(id('excisableReceipts'), 'E Excisable receipts net of VAT and excise'),
				amount(id('vatExemptReceipts'), 'F Excisable receipts exempt from VAT'),
				amount(id('nonExcisableReceipts'), 'G Non-excisable receipts net of VAT'),
			]),
			...group('Calculated amounts', [
				{ ...total(id('due'), 'H Excise tax due'), editorPending: pending(id) },
				{ ...total(id('vat'), 'I VAT'), editorPending: pending(id) },
				{ ...total(id('amountBilled'), 'J Total amount billed'), editorPending: pending(id) },
			]),
		],
		(values, id) => {
			const read = (name: string) => moneyValue(values[id(name)]);
			const taxableForVat = read('nonInvasiveReceipts') + read('excisableReceipts') + read('nonExcisableReceipts');
			const exemptFromVat = read('vatExemptReceipts');
			const due = Math.round((read('excisableReceipts') + exemptFromVat) * 0.05);
			const vat = Math.round((taxableForVat + due) * 0.12);
			values[id('vat')] = moneyString(vat);
			values[id('amountBilled')] = moneyString(Math.round(taxableForVat + exemptFromVat + due + vat));
			return writeDue(values, id, due);
		},
		undefined,
		{
			itemLabel: 'procedure entry',
			emptyMessage: 'No procedure entries. Add the applicable counts and receipts.',
			title: 'Procedures',
			amount: 'H Excise tax due',
			summaryFields: ['A Non-invasive procedures', 'B Excisable invasive procedures', 'C Non-excisable invasive procedures',
				'E Excisable receipts net of VAT and excise', 'J Total amount billed'],
		},
		undefined,
		10,
	);
}

function useAutomobiles(options: ScheduleOptions): ExciseSchedule[] {
	const revised = options.kind === 'automobiles-revised';
	const breakdown = (key: string, title: string, itemLabel: string, emptyMessage: string, products: ExciseProduct[]) => withProduct(
		options, key, title, '2', products,
		{ itemLabel, emptyMessage, summaryFields: ['ATC', 'Specify the other code', 'Unit of measure or price bracket', 'Taxable units', 'Taxable selling price or market value'] },
		(id, product) => [
			...group('Number of units', [
				count(id('exemptUnits'), 'Exempt or underbond units', { visible: product.hasCode }),
				count(id('taxableUnits'), 'Taxable units', { required: true, visible: product.hasCode }),
			]),
			...group('Selling price or market value', [
				amount(id('exemptValue'), 'Exempt or underbond selling price or market value', { visible: product.hasCode }),
				amount(id('taxableValue'), 'Taxable selling price or market value', {
					required: true,
					visible: product.hasCode,
					editorHelp: 'When the ATC uses a price bracket, the taxable value divided by the unit count must fall within that bracket.',
				}),
			]),
			...rateFields(id, 'Applicable rate (%)', product.hasCode, values => !values[id('effectiveRate')]),
		],
		(values, id, item) => {
			const date = values[options.filingDate] ?? '';
			const pickupRate = revised && item?.code === 'XG055' && date >= '2018-01-01' && date < '2025-07-01' ? 0 : undefined;
			const rate = selectedRate(values, id, pickupRate ?? item?.rate) ?? 0;
			const taxableValue = moneyValue(values[id('taxableValue')]);
			const units = moneyValue(values[id('taxableUnits')]);
			if (revised || !item?.minimum) return taxableValue * rate / 100;
			const unitPrice = units ? taxableValue / units : 0;
			if (!withinPriceBracket(item, unitPrice)) return 0;
			const taxPerUnit = (item.base ?? 0) + (unitPrice - item.minimum) * rate / 100;
			return moneyValue(moneyString(taxPerUnit)) * units;
		},
		(values, id, errors) => {
			const item = products.find(product => product.code === values[id('atc')]);
			const taxableValue = moneyValue(values[id('taxableValue')]);
			const units = moneyValue(values[id('taxableUnits')]);
			requireRate(values, id, errors, taxableValue);
			if (taxableValue > 0 && !units) {
				errors[id('taxableUnits')] = 'Enter the taxable unit count for this value.';
			}
			if (item && taxableValue > 0 && units && !withinPriceBracket(item, taxableValue / units)) {
				errors[id('taxableValue')] = 'The taxable value per unit falls outside the selected ATC bracket.';
			}
		},
	);
	if (!revised) return [breakdown('schedule1', 'Schedule 1 — Automobile and non-essential goods removals',
		'automobile or non-essential good', 'No automobile or non-essential goods removals entered.', [...automobiles(false), ...nonEssential])];
	return [
		breakdown('schedule1a', 'Schedule 1A — Automobile removals', 'automobile', 'No automobile removals entered.', automobiles(true)),
		breakdown('schedule1b', 'Schedule 1B — Non-essential goods removals', 'non-essential good', 'No non-essential goods removals entered.', nonEssential),
	];
}

function withinPriceBracket(item: ExciseProduct, unitPrice: number): boolean {
	return item.maximum === undefined || (unitPrice > (item.minimum ?? 0) && unitPrice <= item.maximum);
}

function mineralRate(product: ExciseProduct | undefined, date: string, revised: boolean): number | undefined {
	if (!product) return undefined;
	if (revised && date >= '2018-01-01' && date < '2025-01-01') {
		if (product.code === 'XM010') return date < '2019-01-01' ? 50 : date < '2020-01-01' ? 100 : 150;
		if (['XM020', 'XM030', 'XM040'].includes(product.code)) return 4;
		if (product.code === 'XM050') return 6;
		if (product.code === 'XM051') return 0;
	}
	if (!revised && date && date < '2018-01-01') {
		if (product.code === 'XM010') return 10;
		if (['XM020', 'XM030', 'XM040'].includes(product.code)) return 2;
		if (product.code === 'XM050') return 3;
	}
	return undefined;
}

function useMinerals(options: ScheduleOptions) {
	const revised = options.kind === 'minerals-revised';
	return withProduct(
		options, 'schedule1', 'Schedule 1 — Mineral removals', '2', minerals,
		{
			itemLabel: 'mineral removal',
			emptyMessage: revised ? 'No mineral removals entered. Add locally extracted or imported mineral removals.' : 'No mineral removals entered.',
			summaryFields: ['ATC', 'Specify the other code', 'Place of removal for this product', 'A Taxable volume', 'Unit of measure or price bracket'],
		},
		(id, product) => [
			textField(id('place'), 'Place of removal for this product', { visible: product.hasCode }),
			...group(revised ? 'Locally extracted minerals' : 'Provisional value', [
				asDecimal(id('taxableVolume'), 'A Taxable volume', { visible: product.hasCode, editorHelp: 'Use the unit shown for the selected ATC.' }),
				asDecimal(id('exemptVolume'), 'B Exempt volume', { visible: product.hasCode }),
				amount(id('localTaxableValue'), revised ? 'C Locally extracted taxable market value' : 'C Provisional taxable market value',
					{ editorLabel: 'Taxable market value', visible: product.hasCode }),
				amount(id('localExemptValue'), revised ? 'D Locally extracted exempt market value' : 'D Provisional exempt market value',
					{ editorLabel: 'Exempt market value', visible: product.hasCode }),
				...rateFields(id, 'E Applicable rate', product.hasCode, values => !values[options.filingDate] || !values[id('effectiveRate')]),
				{ ...total(id('localDue'), revised ? 'F Tax due on locally extracted minerals' : 'F Tax due on provisional value'), visible: product.hasCode },
			]),
			...group(revised ? 'Bureau of Customs valuation' : 'Final value', [
				amount(id('importedTaxableValue'), revised ? 'G BOC taxable value net of excise and VAT' : 'G Final taxable market value',
					{ editorLabel: revised ? 'Taxable value net of excise and VAT' : 'Taxable market value', visible: product.hasCode }),
				amount(id('importedExemptValue'), revised ? 'H BOC exempt value net of excise and VAT' : 'H Final exempt market value',
					{ editorLabel: revised ? 'Exempt value net of excise and VAT' : 'Exempt market value', visible: product.hasCode }),
				asDecimal(id('importedRate'), revised ? 'I Rate on BOC value (%)' : 'I Rate on final value (%)', { visible: product.hasCode }),
				{ ...total(id('importedDue'), revised ? 'J Tax due on BOC value' : 'J Tax due on final value'), visible: product.hasCode },
			]),
			...group('Adjustment', [
				amount(id('adjustment'), 'K Adjustment per final value', { allowNegative: true, visible: product.hasCode }),
			]),
		],
		(values, id, item) => {
			const read = (name: string) => moneyValue(values[id(name)]);
			const rate = selectedRate(values, id, mineralRate(item, values[options.filingDate] ?? '', revised)) ?? 0;
			const localDue = item?.basis === 'specific' ? read('taxableVolume') * rate : read('localTaxableValue') * rate / 100;
			const importedDue = read('importedTaxableValue') * read('importedRate') / 100;
			values[id('localDue')] = moneyString(localDue);
			values[id('importedDue')] = moneyString(importedDue);
			// Column L of Schedule 1 is F + J + K in the BIR workpaper.
			return moneyValue(values[id('localDue')]) + moneyValue(values[id('importedDue')]) + read('adjustment');
		},
		(values, id, errors) => {
			const item = minerals.find(product => product.code === values[id('atc')]);
			requireRate(values, id, errors, moneyValue(values[id(item?.basis === 'specific' ? 'taxableVolume' : 'localTaxableValue')]));
			if (moneyValue(values[id('importedTaxableValue')]) && !values[id('importedRate')]) {
				errors[id('importedRate')] = 'Enter the applicable rate on the BOC or final value.';
			}
		},
	);
}

function usePetroleum(options: ScheduleOptions) {
	const revised = options.code === '2200Pv2020';
	return withProduct(
		options, 'schedule1', 'Schedule 1 — Petroleum removals', '2', revised ? petroleum : legacyPetroleum,
		{
			itemLabel: 'petroleum removal',
			emptyMessage: 'No petroleum removals entered. Add a removal with its ATC, quantity and site.',
			summaryFields: ['ATC', 'Specify the other code', 'Place of removal for this product', 'Total taxable removals', 'Unit of measure or price bracket', 'Total tax-paid, exempt, or conditional tax-free removals'],
		},
		(id, product) => [
			textField(id('place'), 'Place of removal for this product', { visible: product.hasCode }),
			...group('Taxable quantities', [
				asDecimal(id('local'), 'Locally manufactured or produced', { visible: product.hasCode, editorHelp: 'Use the unit shown for the selected ATC.' }),
				asDecimal(id('imported'), 'Imported', { visible: product.hasCode }),
				textField(id('taxable'), 'Total taxable removals', { computed: true, visible: product.hasCode }),
			]),
			...group('Tax-paid and exempt quantities', [
				asDecimal(id('taxPaid'), 'Tax-paid imported stocks', { visible: product.hasCode }),
				asDecimal(id('underbond'), 'Underbond', { visible: product.hasCode }),
				asDecimal(id('exports'), 'Exports', { visible: product.hasCode }),
				asDecimal(id('otherExempt'), 'Other tax-free or exempt removals', { visible: product.hasCode }),
				textField(id('taxFree'), 'Total tax-paid, exempt, or conditional tax-free removals', { computed: true, visible: product.hasCode }),
			]),
			...rateFields(id, 'Applicable rate per unit', product.hasCode, values => !values[options.filingDate] || !values[id('effectiveRate')]),
		],
		(values, id, item) => {
			const sum = (fields: string[]) => fields.reduce((total, field) => total + moneyValue(values[id(field)]), 0);
			const taxable = sum(['local', 'imported']);
			values[id('taxable')] = String(taxable);
			values[id('taxFree')] = String(sum(['taxPaid', 'underbond', 'exports', 'otherExempt']));
			const date = values[options.filingDate] ?? '';
			const tariff = !item ? undefined
				: revised && date >= '2020-01-01' && date < '2026-01-01' ? item.rate
				: !revised && date >= '2005-09-01' && date < '2018-01-01' ? legacyPetroleumRates[item.code] : undefined;
			const rate = selectedRate(values, id, tariff) ?? 0;
			return taxable * rate;
		},
		(values, id, errors) => requireRate(values, id, errors, moneyValue(values[id('taxable')])),
	);
}

export function makeExciseSchedules(options: ScheduleOptions) {
	let schedules: ExciseSchedule[];
	switch (options.kind) {
		case 'alcohol':
		case 'tobacco': schedules = useAlcoholOrTobacco(options); break;
		case 'beverages': schedules = [useBeverages(options)]; break;
		case 'cosmetic': schedules = [useCosmetics(options)]; break;
		case 'automobiles-legacy':
		case 'automobiles-revised': schedules = useAutomobiles(options); break;
		case 'minerals-legacy':
		case 'minerals-revised': schedules = [useMinerals(options)]; break;
		case 'petroleum': schedules = [usePetroleum(options)]; break;
	}

	const revisedAutomobiles = options.kind === 'automobiles-revised';
	const consolidatedTax = options.id('schedule1c:total');
	const sections = schedules.map(schedule => schedule.section);
	if (revisedAutomobiles) sections.push({
		title: 'Schedule 1C — Consolidated excise tax due',
		page: '2',
		fields: [total(consolidatedTax, 'Total automobile and non-essential goods excise tax')],
		editorAmounts: { columns: ['Amount'] },
		visible: values => values[options.paymentManner] !== 'deposit',
	});

	return {
		sections,
		calculate(values: Values) {
			const subtotal = schedules.reduce((sum, schedule) => sum + schedule.calculate(values), 0);
			if (revisedAutomobiles) values[consolidatedTax] = moneyString(subtotal);
			return subtotal;
		},
		validate(values: Values) {
			const errors: Values = {};
			for (const schedule of schedules) schedule.validate(values, errors);
			return errors;
		},
		hasEntries: (values: Values) => schedules.some(schedule => schedule.hasEntries(values)),
	};
}

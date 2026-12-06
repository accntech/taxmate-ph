export type ExciseProduct = {
	code: string;
	description: string;
	unit: string;
	rate?: number;
	basis?: 'percent' | 'specific';
	minimum?: number;
	maximum?: number;
	base?: number;
};

export function product(
	code: string,
	description: string,
	unit: string,
	rate?: number,
	basis: ExciseProduct['basis'] = 'specific'
): ExciseProduct {
	return { code, description, unit, rate, basis };
}

// Section 150-B, NIRC, added by RA 10963. ATC list follows the January 2018 return.
export const beverages: ExciseProduct[] = [
	product('XB010', 'Sweetened juice drinks', 'Litre', 6),
	product('XB020', 'Sweetened tea', 'Litre', 6),
	product('XB030', 'Carbonated beverages', 'Litre', 6),
	product('XB040', 'Flavoured water', 'Litre', 6),
	product('XB050', 'Energy and sports drinks', 'Litre', 6),
	product('XB060', 'Other powdered drinks', 'Litre', 6),
	product('XB070', 'Cereal and grain beverages', 'Litre', 6),
	product('XB080', 'Other non-alcoholic beverages with added sugar', 'Litre', 6),
	product('XB090', 'Beverages containing high-fructose corn syrup', 'Litre', 12),
	product('XB100', 'Beverages sweetened solely with coconut sap sugar or steviol glycosides', 'Litre', 0),
];

// Items 1–3 of Schedule 1 and its continuation, RMC 34-2021 Annex A / RA 11467.
export const alcohol: ExciseProduct[] = [
	product('XA035', 'Distilled spirits — ad valorem', 'Net retail value', undefined, 'percent'),
	product('XA036', 'Distilled spirits — specific', 'Proof litre'),
	product('XA061', 'Sparkling wines and champagne — lower price bracket', 'Litre'),
	product('XA062', 'Sparkling wines and champagne — upper price bracket', 'Litre'),
	product('XA070', 'Still and carbonated wine — up to 14% alcohol', 'Litre'),
	product('XA080', 'Still and carbonated wine — over 14% through 25% alcohol', 'Litre'),
	product('XA090', 'Fortified wine — over 25% alcohol', 'Proof litre or litre as applicable'),
	product('XA055', 'Fermented liquor — lower price bracket', 'Litre'),
	product('XA056', 'Fermented liquor — upper price bracket', 'Litre'),
	product('XA057', 'Fermented liquor — microbrewery or small establishment', 'Litre'),
];

// 2200-T Schedule 1 and continuation. Form-specific effective dates are used below.
export const tobacco: ExciseProduct[] = [
	product('XT010', 'Manufactured or partially prepared tobacco', 'Kilogram'),
	product('XT020', 'Chewing tobacco', 'Kilogram'),
	product('XT035', 'Cigars — ad valorem', 'Net retail value', undefined, 'percent'),
	product('XT036', 'Cigars — specific', 'Cigar'),
	product('XT040', 'Hand-packed cigarettes', 'Pack'),
	product('XT155', 'Machine-packed cigarettes', 'Pack'),
	product('XT160', 'Heated tobacco products', 'Pack'),
	product('XT165', 'Vapor products under RA 11346', 'Applicable volume band'),
	product('XT170', 'Vapor products — nicotine salt', 'Millilitre'),
	product('XT180', 'Vapor products — conventional nicotine', '10 millilitres'),
	product('XT080', 'Inspection fee — cigars', '1,000 cigars', 0.5),
	product('XT090', 'Inspection fee — cigarettes', '1,000 sticks', 0.1),
	product('XT100', 'Inspection fee — leaf tobacco', 'Kilogram', 0.02),
	product('XT110', 'Inspection fee — scraps and other manufactured tobacco', 'Kilogram', 0.03),
	product('XT120', 'Inspection and monitoring fee — additional import blending tobacco', 'Applicable unit'),
	product('XT190', 'Inspection fee — heated tobacco', '1,000 units', 0.1),
	product('XT200', 'Inspection fee — vapor products', 'Millilitre', 0.01),
];

const alcoholRates2020 = {
	XA035: [20, 22, 22, 22, 22, 22],
	XA036: [24.34, 42, 47, 52, 59, 66],
	XA061: [328.98, 50, 53, 56.18, 59.55, 63.12],
	XA062: [921.15, 50, 53, 56.18, 59.55, 63.12],
	XA070: [39.48, 50, 53, 56.18, 59.55, 63.12],
	XA080: [78.96, 50, 53, 56.18, 59.55, 63.12],
	XA090: [undefined, 50, 53, 56.18, 59.55, 63.12],
	XA055: [26.43, 35, 37, 39, 41, 43],
	XA056: [26.43, 35, 37, 39, 41, 43],
	XA057: [36.85, 35, 37, 39, 41, 43],
} satisfies Record<string, (number | undefined)[]>;

const tobaccoRates2020 = {
	XT010: [2.31, 2.31, 2.40, 2.50, 2.60],
	XT020: [1.97, 1.97, 2.05, 2.13, 2.22],
	XT035: [20, 20, 20, 20, 20],
	XT036: [6.57, 6.57, 6.83, 7.10, 7.38],
	XT040: [45, 45, 50, 55, 60],
	XT155: [45, 45, 50, 55, 60],
	XT160: [10, 25, 27.5, 30, 32.5],
	XT170: [undefined, 37, 42, 47, 52],
	XT180: [undefined, 45, 50, 55, 60],
} satisfies Record<string, (number | undefined)[]>;

// RMO 17-2013 implements RA 10351 for the legacy April 2014 returns.
const legacyAlcoholRates: Record<string, number[]> = {
	XA035: [15, 15, 20, 20, 20],
	XA036: [20, 20, 20, 20.8, 21.63],
};

const legacyTobaccoRates: Record<string, number[]> = {
	XT010: [1.75, 1.82, 1.89, 1.97, 2.05],
	XT035: [20, 20, 20, 20, 20],
	XT040: [12, 15, 18, 21, 30],
};

export function datedExciseRate(code: string, atc: string, date: string): number | undefined {
	const year = Number(date.slice(0, 4));
	if (code === '2200A' || code === '2200T') {
		const table = code === '2200A' ? legacyAlcoholRates : legacyTobaccoRates;
		return table[atc]?.[year - 2013];
	}
	const table: Record<string, (number | undefined)[]> = code === '2200Av2020' ? alcoholRates2020 : tobaccoRates2020;
	const row = table[atc];
	if (!row || year < 2020) return undefined;
	const index = year === 2020 ? (date < '2020-01-23' ? 0 : 1) : year - 2019;
	return row[index];
}

const carClasses = [
	['XG02', 'Passenger car'],
	['XG03', 'Utility vehicle'],
	['XG04', 'Passenger van'],
	['XG06', 'Other automobile'],
] as const;
const legacyBrackets = [
	['Up to PHP 600,000', 2, 0, 600000, 0],
	['Over PHP 600,000 through PHP 1.1 million', 20, 600000, 1100000, 12000],
	['Over PHP 1.1 million through PHP 2.1 million', 40, 1100000, 2100000, 112000],
	['Over PHP 2.1 million', 60, 2100000, Infinity, 512000],
] as const;
const revisedBrackets = [
	['Up to PHP 600,000', 4, 0, 600000],
	['Over PHP 600,000 through PHP 1 million', 10, 600000, 1000000],
	['Over PHP 1 million through PHP 4 million', 20, 1000000, 4000000],
	['Over PHP 4 million', 50, 4000000, Infinity],
] as const;

export function automobiles(revised: boolean): ExciseProduct[] {
	if (!revised) {
		return [...carClasses, ['XG05', 'Pick-up'] as const].flatMap(([code, description]) =>
			legacyBrackets.map(([bracket, rate, minimum, maximum, base], index) => ({
				...product(code + (index + 1), description, bracket, rate, 'percent'), minimum, maximum, base,
			}))
		).concat([{ ...product('XG055', 'Exempt pick-up', 'Declared exempt', 0, 'percent'), minimum: 0, maximum: Infinity, base: 0 }]);
	}
	return [
		...carClasses.flatMap(([code, description]) => revisedBrackets.map(([bracket, rate, minimum, maximum], index) => ({
			...product(code + (index + 1), description, bracket, rate, 'percent'), minimum, maximum,
		}))),
		...revisedBrackets.map(([bracket, rate, minimum, maximum], index) => ({
			...product(['XG065', 'XG071', 'XG072', 'XG073'][index], 'Hybrid vehicle', bracket, rate / 2, 'percent'),
			minimum, maximum,
		})),
		product('XG055', 'Pick-up', 'Exemption depends on return period', undefined, 'percent'),
		product('XG068', 'Purely electric vehicle', 'Exempt', 0, 'percent'),
	];
}

export const nonEssential = [
	product('XG100', 'Jewellery, pearls and precious or semi-precious stones', 'Market value', 20, 'percent'),
	product('XG110', 'Perfume and toilet water', 'Market value', 20, 'percent'),
	product('XG120', 'Pleasure and sports vessels', 'Market value', 20, 'percent'),
];

export const minerals = [
	product('XM010', 'Coal and coke', 'Metric tonne'),
	product('XM020', 'Non-metallic minerals and quarry resources', 'Market value', undefined, 'percent'),
	product('XM030', 'Copper and other metallic minerals', 'Market value', undefined, 'percent'),
	product('XM040', 'Gold and chromite', 'Market value', undefined, 'percent'),
	product('XM050', 'Indigenous petroleum', 'Market value', undefined, 'percent'),
	product('XM051', 'Locally extracted natural gas or liquefied natural gas', 'Declared base', undefined, 'percent'),
	product('XM060', 'Other mineral products', 'Declared base', undefined, 'percent'),
];

// 2200-P January 2020 Schedule 1, RMC 28-2021 Annex A, figures for the printed tariff.
export const petroleum = [
	product('XP010', 'Lubricating oils', 'Litre', 10), product('XP020', 'Greases', 'Kilogram', 10),
	product('XP030', 'Processed gas', 'Litre', 10), product('XP040', 'Waxes and petrolatum', 'Kilogram', 10),
	product('XP050', 'Denatured alcohol for motive power', 'Litre', 10),
	product('XP060', 'Unleaded premium gasoline', 'Litre', 10), product('XP080', 'Regular gasoline', 'Litre', 10),
	product('XP085', 'Pyrolysis gasoline', 'Litre', 10), product('XP090', 'Naphtha', 'Litre', 10),
	product('XP100', 'Naphtha for petrochemicals', 'Litre', 0), product('XP105', 'Qualifying naphtha or pyrolysis gasoline', 'Litre', 0),
	product('XP110', 'Aviation gasoline', 'Litre', 4), product('XP120', 'Aviation turbo jet fuel', 'Litre', 4),
	product('XP130', 'Kerosene', 'Litre', 5), product('XP131', 'Kerosene for aviation', 'Litre', 4),
	product('XP140', 'Diesel fuel oil', 'Litre', 6), product('XP150', 'LPG for motive power', 'Kilogram', 6),
	product('XP160', 'LPG', 'Kilogram', 3), product('XP165', 'LPG for petrochemical production', 'Kilogram', 0),
	product('XP170', 'Asphalt', 'Kilogram', 10), product('XP180', 'Bunker fuel oil and similar fuel', 'Litre', 6),
	product('XP190', 'Lubricating oil or grease base stocks', 'Litre', 10),
	product('XP200', 'Petroleum coke', 'Metric tonne', 6), product('XP210', 'Qualifying petroleum coke', 'Metric tonne', 0),
	product('XP220', 'Lubricating oil and grease additives', 'Litre or kilogram', 10),
];

export const legacyPetroleum = petroleum.filter(item => item.code !== 'XP105').concat([
	product('XP070', 'Leaded premium gasoline', 'Litre'),
]);

// The September 2005 workpaper permits entry of the locally applicable rate.
// These are the legacy product rates supplied with that schedule, before TRAIN.
export const legacyPetroleumRates: Record<string, number> = {
	XP010: 4.5, XP020: 4.5, XP030: 0.05, XP040: 3.5, XP050: 0.05, XP060: 4.35,
	XP070: 5.35, XP080: 4.35, XP085: 7, XP090: 4.35, XP100: 0, XP110: 5.35,
	XP120: 3.67, XP130: 0, XP131: 3.67, XP140: 0, XP150: 0, XP160: 0, XP165: 0,
	XP170: 0.56, XP180: 0, XP190: 4.5, XP200: 2.5, XP210: 0, XP220: 8,
};

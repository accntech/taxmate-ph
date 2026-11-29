// Package 7.9.6.2 ATC table. Preserve order: 2551Qv2018 saves the one-based selection index.
export type PercentageAtc = { code: string; label: string; rate: number };

export const quarterlyAtcs: PercentageAtc[] = [
	{ code: 'PT010', label: 'Person exempt from vat under sec. 109(bb) (sec. 116)', rate: 3 },
	{ code: 'PT040', label: 'Domestic carriers and keepers of garages (sec. 117)', rate: 3 },
	{ code: 'PT041', label: 'International carriers (sec. 118)', rate: 3 },
	{ code: 'PT060', label: 'Franchises on gas and water utilities (sec. 119)', rate: 2 },
	{
		code: 'PT070',
		label: 'Franchises on radio/tv broadcasting companies whose annual gross receipts do not exceed p10m (sec. 119)',
		rate: 3
	},
	{
		code: 'PT090',
		label: 'Overseas dispatch, message or conversation originating from the philippines (sec. 120)',
		rate: 10
	},
	{
		code: 'PT101',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - commissions and discounts from lending activities - maturity period is more than five (5) years',
		rate: 1
	},
	{
		code: 'PT102',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - dividends and equity shares and net income of subsidiaries',
		rate: 0
	},
	{
		code: 'PT103',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - royalties, rentals of property, real or personal, profits from exchange and all other gross income',
		rate: 7
	},
	{
		code: 'PT104',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - net trading gains within the taxable year on foreign currency, debt securities, derivatives, and other financial instruments',
		rate: 7
	},
	{
		code: 'PT105',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - commissions and discounts from lending activities - maturity period is five (5) years or less',
		rate: 5
	},
	{
		code: 'PT113',
		label:
			'Tax on other non-bank financial intermediaries not performing quasi-banking functions (sec. 122) - commissions and discounts from lending activities - maturity period is five (5) years or less',
		rate: 5
	},
	{
		code: 'PT114',
		label:
			'Tax on other non-bank financial intermediaries not performing quasi-banking functions (sec. 122) - commissions and discounts from lending activities - maturity period is more than five (5) years',
		rate: 1
	},
	{
		code: 'PT115',
		label:
			'Tax on other non-bank financial intermediaries not performing quasi-banking functions (sec. 122) - from all other items treated as gross income under the code',
		rate: 5
	},
	{ code: 'PT120', label: 'Life insurance premiums (sec. 123)', rate: 2 },
	{ code: 'PT130', label: 'Agents of foreign insurance companies (sec.124) - insurance agents', rate: 4 },
	{
		code: 'PT132',
		label:
			'Agents of foreign insurance companies (sec.124) - owners of property obtaining directly with foreign insurance companies',
		rate: 5
	},
	{ code: 'PT140', label: 'Cockpits (sec. 125)', rate: 18 },
	{
		code: 'PT150',
		label:
			'Tax on amusement places, such as cabarets, night and day clubs, videoke bars, karaoke bars, karaoke television, karaoke boxes, music lounges and other similar establishments (sec. 125)',
		rate: 18
	},
	{ code: 'PT160', label: 'Boxing exhibition (sec. 125)', rate: 10 },
	{ code: 'PT170', label: 'Professional basketball games (sec. 125)', rate: 15 },
	{ code: 'PT180', label: 'Jai-alai and race tracks (sec. 125)', rate: 30 },
	{ code: 'PT010', label: 'Person exempt from vat under sec. 109(bb) (sec. 116)', rate: 1 }
];

export const monthlyAtcs: PercentageAtc[] = [
	{ code: 'PT010', label: 'Person exempt from vat under sec. 109(bb) (sec. 116)', rate: 3 },
	{ code: 'PT040', label: 'Domestic carriers and keepers of garages (sec. 117)', rate: 3 },
	{ code: 'PT041', label: 'International carriers (sec. 118)', rate: 3 },
	{ code: 'PT060', label: 'Franchises on gas and water utilities (sec. 119)', rate: 2 },
	{
		code: 'PT070',
		label: 'Franchises on radio/tv broadcasting companies whose annual gross receipts do not exceed p10m (sec. 119)',
		rate: 3
	},
	{
		code: 'PT101',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - commissions and discounts from lending activities - maturity period is more than five (5) years',
		rate: 1
	},
	{
		code: 'PT102',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - dividends and equity shares and net income of subsidiaries',
		rate: 0
	},
	{
		code: 'PT103',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - royalties, rentals of property, real or personal, profits from exchange and all other gross income',
		rate: 7
	},
	{
		code: 'PT104',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - net trading gains within the taxable year on foreign currency, debt securities, derivatives, and other financial instruments',
		rate: 7
	},
	{
		code: 'PT105',
		label:
			'Tax on banks and non-bank financial intermediaries performing quasi-banking functions (sec. 121) - commissions and discounts from lending activities - maturity period is five (5) years or less',
		rate: 5
	},
	{
		code: 'PT113',
		label:
			'Tax on other non-bank financial intermediaries not performing quasi-banking functions (sec. 122) - commissions and discounts from lending activities - maturity period is five (5) years or less',
		rate: 5
	},
	{
		code: 'PT114',
		label:
			'Tax on other non-bank financial intermediaries not performing quasi-banking functions (sec. 122) - commissions and discounts from lending activities - maturity period is more than five (5) years',
		rate: 1
	},
	{
		code: 'PT115',
		label:
			'Tax on other non-bank financial intermediaries not performing quasi-banking functions (sec. 122) - from all other items treated as gross income under the code',
		rate: 5
	},
	{ code: 'PT118', label: 'Preferential tax rate on microfinance ngos', rate: 2 },
	{ code: 'PT120', label: 'Life insurance premiums (sec. 123)', rate: 2 },
	{ code: 'PT130', label: 'Tax on agents of foreign insurance companies', rate: 10 },
	{
		code: 'PT132',
		label:
			'Agents of foreign insurance companies (sec.124) - owners of property obtaining directly with foreign insurance companies',
		rate: 5
	}
];

export const specialAtcs: PercentageAtc[] = [
	{ code: 'OT010', label: 'Pagcor', rate: 5 },
	{ code: 'OT012', label: 'Others', rate: 5 },
	{ code: 'OT011', label: 'Clark development corporations', rate: 5 },
	{ code: 'OT011', label: 'Special/regular/economic free port zone enterprises', rate: 5 }
];

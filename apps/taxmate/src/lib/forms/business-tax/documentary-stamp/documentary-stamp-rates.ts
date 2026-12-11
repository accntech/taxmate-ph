const descriptions: Record<string, string> = {
	DS010: 'Other documentary stamps',
	DS101: 'Original issue of shares',
	DS102: 'Transfer of shares with par value',
	DS103: 'Foreign bonds and certificates',
	DS104: 'Certificates of profits or interest',
	DS105: 'Bank checks, drafts and non-interest-bearing instruments',
	DS106: 'Original issue of debt instruments',
	DS107: 'Acceptance of foreign bills payable in the Philippines',
	DS108: 'Foreign bills of exchange and letters of credit',
	DS109: 'Life insurance policies',
	DS110: 'Property insurance policies',
	DS111: 'Fidelity bonds and other insurance',
	DS112: 'Annuities and pre-need plans',
	DS113: 'Indemnity bonds',
	DS114: 'Certificates',
	DS115: 'Warehouse receipts',
	DS116: 'Authorized number game tickets',
	DS117: 'Bills of lading or receipts',
	DS118: 'Voting proxies',
	DS119: 'Powers of attorney',
	DS120: 'Leases and other hiring agreements',
	DS121: 'Mortgages, pledges and deeds of trust',
	DS124: 'Assignments and renewals of instruments',
	DS125: 'Transfer of shares without par value',
	DS126: 'Bills of exchange or drafts',
	DS130: 'Charter party, up to 1,000 gross tons',
	DS131: 'Charter party, 1,001 to 10,000 gross tons',
	DS132: 'Charter party, above 10,000 gross tons'
};

export const stampCodeOptions = Object.entries(descriptions).map(([code, description]) => ({
	value: code, code, description, label: `${code} · ${description}`
}));

const lifeCeilings = [100_000, 300_000, 500_000, 750_000, 1_000_000, Infinity];
const lifeAmounts = [0, 20, 50, 100, 150, 200];
const charterMinimums: Record<string, number> = { DS130: 1000, DS131: 2000, DS132: 3000 };
export const needsCharterMonths = (code: string) => code in charterMinimums;
export const needsStampOverride = (code: string, revised: boolean, period: string) =>
	['DS010', 'DS124'].includes(code) || (code === 'DS103' && (!revised || period < '2025-07'));

// RR 4-2018 and RR 19-2025 determine statutory unit rates and effective dates.
export function documentaryStamp(code: string, base: number, revised: boolean, period: string, term: number, plan: string) {
	if (base <= 0) return { rate: '', due: 0 };
	const unit = (amount: number, divisor: number) => ({ rate: `${amount} / ${divisor}`, due: Math.ceil(base / divisor) * amount });
	const fixed = (rate: string, due: number) => ({ rate, due });
	const cmepa = revised && period >= '2025-07';
	const scale = revised ? 1 : 0.5;
	switch (code) {
		case 'DS101': return cmepa ? fixed('0.75%', base * 0.0075) : unit(2 * scale, 200);
		case 'DS102': return unit(1.5 * scale, 200);
		case 'DS103': return fixed('0.75%', base * 0.0075);
		case 'DS104': return unit(scale, 200);
		case 'DS105': return fixed(`${3 * scale} per instrument`, base * 3 * scale);
		case 'DS106': {
			const prorate = term > 0 && term < 365 ? term / 365 : 1;
			const tax = cmepa ? fixed('0.75%', base * 0.0075) : unit(revised ? 1.5 : 1, 200);
			return { rate: prorate < 1 ? `${tax.rate} × ${term}/365` : tax.rate, due: tax.due * prorate };
		}
		case 'DS107':
		case 'DS108':
		case 'DS126': return unit(0.6 * scale, 200);
		case 'DS109': return fixed('Life insurance table', lifeAmounts[lifeCeilings.findIndex(ceiling => base <= ceiling)] * scale);
		case 'DS110':
		case 'DS111': return unit(0.5 * scale, 4);
		case 'DS112': return unit((plan === 'preneed' ? 0.4 : 1) * scale, 200);
		case 'DS113': return unit(0.3 * scale, 4);
		case 'DS114':
		case 'DS118': return fixed(`${30 * scale} per instrument`, base * 30 * scale);
		case 'DS115': return fixed(`${30 * scale} above 200`, base > 200 ? 30 * scale : 0);
		case 'DS116': return unit(0.2 * scale, 1);
		case 'DS117': return fixed('Bill-of-lading table', (base < 100 ? 0 : base <= 1000 ? 2 : 20) * scale);
		case 'DS119': return fixed(`${10 * scale} per instrument`, base * 10 * scale);
		case 'DS120': return fixed('Lease table', (6 + 2 * Math.ceil(Math.max(0, base - 2000) / 1000)) * scale);
		case 'DS121': return fixed('Mortgage table', (40 + 20 * Math.ceil(Math.max(0, base - 5000) / 5000)) * scale);
		case 'DS125': return fixed('50% of original DST', base * 0.5);
		case 'DS130':
		case 'DS131':
		case 'DS132': {
			const minimum = charterMinimums[code] * scale;
			return fixed('Charter term table', term > 0 ? minimum + Math.max(0, term - 6) * minimum / 10 : 0);
		}
		default: return fixed('', 0);
	}
}

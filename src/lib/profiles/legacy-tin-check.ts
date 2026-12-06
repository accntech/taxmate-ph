/** Match the check-digit helper used by the legacy Validate handlers. */
export function hasValidLegacyTinChecksum(tin: string): boolean {
	if (!/^\d{9}$/.test(tin) || ['000000000', '222222222', '999999999'].includes(tin)) return false;

	let sum = 0;
	for (let index = 0; index < 8; index++) {
		const shifted = (Number(tin[index]) + 8 - index) % 10;
		const product = shifted * (256 >> index);
		// The native helper repeatedly sums decimal digits to obtain a single digit.
		if (product > 0) sum += (product - 1) % 9 + 1;
	}
	const expected = (10 - sum % 10) % 10;
	const entered = Number(tin[8]);
	const numericTin = Number(tin);
	return entered === expected ||
		(numericTin > 900_000_004 && numericTin < 905_180_009 && (entered + 9) % 10 === expected);
}

import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { get1601EQATCs, get1601EQATCDescription, get1601EQRate } from '#lib/forms/withholding/form-1601-eq/form-1601-eq-atcs.ts';

it.each(['P', 'G', '', 'constructor', '__proto__'])('preserves codes, descriptions and year-specific rates for "%s"', category => {
	const codes = get1601EQATCs(category);
	const rows = [...codes, 'absent'].map(code => [
		code, get1601EQATCDescription(code, category), get1601EQRate(code, category, 2018), get1601EQRate(code, category, 2019)
	]);
	expect(createHash('sha256').update(JSON.stringify(rows)).digest('hex')).toMatchSnapshot();
	expect(get1601EQATCs(category)).not.toBe(codes);
});

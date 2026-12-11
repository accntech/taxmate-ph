import { describe, expect, it } from 'vitest';
import { getWithholdingPrintComponent, getWithholdingPrintStyles } from '#lib/printing/withholding-print-registry.ts';

describe('withholding print registry', () => {
	it('preserves errors for unknown forms', async () => {
		await expect(getWithholdingPrintComponent('unknown')).rejects.toThrow('No print component is available for unknown.');
		await expect(getWithholdingPrintStyles('unknown')).rejects.toThrow('No print stylesheet is available for unknown.');
	});
});

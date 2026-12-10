import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('every withholding print loader returns its component and exact source stylesheet', async ({ page }) => {
	await page.route('**/__print-registry-test', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
	await page.goto('/__print-registry-test');
	const results = await page.evaluate(async () => {
		const root = '/src/lib';
		const registry = await import(root + '/printing/withholding-print-registry.ts') as typeof import('../../src/lib/printing/withholding-print-registry');
		const catalog = await import(root + '/forms/withholding/withholding-definitions.ts') as typeof import('../../src/lib/forms/withholding/withholding-definitions');
		const rows = [];
		for (const code of ['1601EQ', ...catalog.withholdingDefinitions.map(form => form.code)]) {
			const component = await registry.getWithholdingPrintComponent(code);
			const monthly = code === '0619E' || code === '0619F';
			const directory = code === '0605' ? 'form-0605' : code === '1601EQ' ? 'withholding/form-1601-eq' : monthly ? 'withholding/form-0619' : 'withholding/printing';
			const stem = directory + '/form-' + (code === '1601EQ' ? '1601-eq' : code.toLowerCase()) + '-print';
			const expected = await import(root + '/forms/' + stem + '.svelte');
			const css = await registry.getWithholdingPrintStyles(code);
			const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(css));
			rows.push({ code, stem, monthly, componentMatches: typeof component === 'function' && component === expected.default, css: Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('') });
		}
		return rows;
	});
	const read = (file: string) => readFileSync(new URL('../../src/lib/forms/' + file, import.meta.url), 'utf8');
	const shared = read('shared/withholding-print.css');
	expect(results).toHaveLength(24);
	for (const { code, componentMatches, css, stem, monthly } of results) {
		const style = read(stem + '.css');
		const layout = monthly ? read('withholding/form-0619/form-0619-layout.css') : '';
		expect(componentMatches, code).toBe(true);
		expect(css, code).toBe(createHash('sha256').update([shared, style, layout].join('\n')).digest('hex'));
	}
});

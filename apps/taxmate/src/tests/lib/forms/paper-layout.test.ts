import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

import { corporatePaperSource } from '#lib/forms/corporate-income/printing/paper-source.ts';
import type { PaperLayout, SchedulePaper } from '#lib/forms/shared/paper-layout.ts';
import { expandPaper, expandSchedule, type PaperSource, type ScheduleSource } from '#lib/forms/shared/paper-patterns.ts';

function checkResources(paper: PaperLayout | SchedulePaper) {
	const styles = new Set<number>();
	const choices = new Set<number>();
	JSON.stringify(paper, (_, entry) => {
		if (entry?.style !== undefined) styles.add(entry.style);
		if (entry?.field === 'choice') choices.add(entry.choices);
		if (entry?.art !== undefined) expect(entry.art).toMatch(/^\/forms\//);
		return entry;
	});
	for (const index of styles) expect(paper.styles[index]).toBeTypeOf('string');
	for (const index of choices) expect(paper.choices[index]).toBeInstanceOf(Array);
	if ('sheets' in paper) {
		expect(paper.sheets.length).toBeGreaterThan(0);
	} else {
		const bands = new Map<string, number>();
		for (const { section, index } of paper.bands) {
			expect(index).toBe(bands.get(section) ?? 0);
			bands.set(section, index + 1);
		}
		expect(bands.size).toBeGreaterThan(0);
	}
}

for (const family of ['business-tax', 'corporate-income', 'individual-income']) {
	const directory = new URL(`../../../lib/forms/${family}/printing/`, import.meta.url);
	const files = readdirSync(directory, { recursive: true, encoding: 'utf8' });

	test(`${family} print resources do not require HTML templates`, () => {
		expect(files.filter(file => file.endsWith('.html'))).toEqual([]);
	});

	for (const file of files.filter(name => /layouts\/.*\.json$/.test(name))) {
		test(`${family} / ${file} has self-contained print data`, () => {
			const source = readFileSync(new URL(file, directory), 'utf8');
			expect(source).not.toMatch(/<(?:table|input|script|template)\b|javascript:|https?:\/\/|url\s*\(/i);
			const data: PaperSource | ScheduleSource = JSON.parse(source);
			if ('bands' in data) checkResources(expandSchedule(data));
			else checkResources(expandPaper(data));
		});
	}
}

test('a missing or recursive paper pattern fails before rendering', () => {
	const paper = { styles: [], choices: [], sheets: [{ use: 'row' }] };
	expect(() => expandPaper(paper)).toThrow('Unknown paper pattern: row');
	expect(() => expandPaper({ ...paper, patterns: { row: { use: 'row' } } })).toThrow('Circular paper pattern: row');
	expect(() => expandPaper({ ...paper, patterns: { row: { slot: 'id' } } })).toThrow('Missing paper slot: id');
	expect(() => expandPaper(paper, true)).toThrow('Missing CREATE print layout');
});

test('repeated fields use their own values and preserve empty text and style zero', () => {
	const paper = {
		styles: ['text-align: right;'], choices: [],
		patterns: { amount: { field: 'text', id: { slot: 'id' }, style: { slot: 'style' }, value: { slot: 'value' } } },
		sheets: [{ use: 'amount', id: 'taxpayer', style: 0, value: '' }, { use: 'amount', id: 'spouse', style: 0, value: '0' }]
	};
	expect(expandPaper(paper).sheets).toEqual([
		{ field: 'text', id: 'taxpayer', style: 0, value: '' },
		{ field: 'text', id: 'spouse', style: 0, value: '0' }
	]);
});

test.each([
	['1702Qv2008C', 'txtTaxRate', 'value', '2%', '2.00'],
	['1702EXv2018C', 'frm1702EX:txtPg2Pt4I40TaxRate', 'value', '', '0'],
	['1702RTv2018C', 'frm1702RT:txtPg2TIN4', 'limit', '3', '5'],
	['1702MXv2018C', 'frm1702MX:txtPg1Pt1I6TINC4', 'limit', '5', '3']
])('%s keeps its own field settings when sharing print sections', (code, id, key, original, revised) => {
	const { file, create } = corporatePaperSource(code);
	const url = new URL(`../../../lib/forms/corporate-income/printing/${file}`, import.meta.url);
	const source: PaperSource = JSON.parse(readFileSync(url, 'utf8'));
	const revision = expandPaper(source, create);
	checkResources(revision);
	function setting(layout: PaperLayout) {
		const found = new Set<string>();
		JSON.stringify(layout.sheets, (_, entry) => {
			if (entry?.bind?.corporateField === id) found.add(entry[key]);
			return entry;
		});
		return [...found];
	}
	expect(setting(revision)).toEqual([revised]);
	expect(setting(expandPaper(source))).toEqual([original]);
});

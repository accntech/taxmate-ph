import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

import type { PaperLayout, SchedulePaper } from '#lib/forms/shared/paper-layout.ts';

const families = ['business-tax', 'corporate-income', 'individual-income'];

for (const family of families) {
	const directory = new URL(`../../../lib/forms/${family}/printing/`, import.meta.url);
	const files = readdirSync(directory, { recursive: true, encoding: 'utf8' });

	test(`${family} print resources do not require HTML templates`, () => {
		expect(files.filter(file => file.endsWith('.html'))).toEqual([]);
	});

	for (const file of files.filter(name => /layouts\/.*\.json$/.test(name))) {
		test(`${family} / ${file} has self-contained print data`, () => {
			const source = readFileSync(new URL(file, directory), 'utf8');
			expect(source).not.toMatch(/<(?:table|input|script|template)\b|javascript:|https?:\/\/|url\s*\(/i);
			const styles = new Set<number>();
			const choices = new Set<number>();
			const paper: PaperLayout | SchedulePaper = JSON.parse(source, (_, entry) => {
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
		});
	}
}

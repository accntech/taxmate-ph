import { describe, expect, it } from 'vitest';
import { createNameSearch, parseDirectory, publicationDate } from '#lib/tamp/directory.ts';
import { getFuzzyMatchParts } from '#lib/tamp/fuzzy-search.ts';

const record = { name: 'ALPHA TRADING', rdo: '08A - Sample', type: 'Non-Individual', date: '2023-06-22', state: 'added' };
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).buffer;

describe('TAMP directory', () => {
	it('preserves historical and duplicate entries and the original office labels', () => {
		const { rows, filters, latest } = parseDirectory(bytes([
			record, { ...record, rdo: 'LTS - Example', date: '2018-10-08', state: 'removed' }, record
		]));
		expect(new Set(rows.map(row => row.id)).size).toBe(3);
		expect(filters.find(filter => filter.key === 'rdo')?.options.map(option => option.label))
			.toEqual(['08A - Sample', 'LTS - Example']);
		expect(publicationDate(latest)).toBe('Jun 22, 2023');
	});

	it('ranks fuzzy name matches and highlights only matching letters', () => {
		const searchNames = createNameSearch();
		const { rows } = parseDirectory(bytes([record, { ...record, name: 'APEX' }, { ...record, name: 'OTHER' }]));
		expect(searchNames(rows, ' ap ').map(row => row.name)).toEqual(['APEX', 'ALPHA TRADING']);
		expect(getFuzzyMatchParts('ap', record.name).filter(part => part.matched).map(part => part.text))
			.toEqual(['A', 'P']);
		expect(searchNames(rows, '08A')).toEqual([]);
		expect(searchNames(rows, '  ')).toBe(rows);
	});

	it('keeps source order for new ties and resets narrowing on edits and refresh', () => {
		const search = createNameSearch();
		const rows = ['AABZ', 'BABZ', 'BBZ', 'ZED'].map(name => ({ id: name, name }));
		const names = (query: string) => search(rows, query).map(row => row.name);
		expect(names('a')).toEqual(['AABZ', 'BABZ']);
		expect(names('b')).toEqual(['BABZ', 'BBZ', 'AABZ']);
		expect(names('bz')).toEqual(['BBZ', 'AABZ', 'BABZ']);
		expect(names('b')).toEqual(['BABZ', 'BBZ', 'AABZ']);
		expect(names('Z')).toEqual(['ZED', 'BBZ', 'AABZ', 'BABZ']);
		expect(names('zoo')).toEqual([]);
		expect(search([{ id: 'new', name: 'Zoo' }], 'zoo')).toHaveLength(1);
	});

	it('rejects empty, malformed and partially invalid downloads before caching', () => {
		for (const value of [[], {}, null, [record, null], ...[
			{ type: 'Unknown' }, { state: 'unknown' }, { date: '2023-02-30' }, { name: ' ' }, { rdo: 1 }
		].map(fields => [record, { ...record, ...fields }])]) {
			expect(() => parseDirectory(bytes(value))).toThrow();
		}
		expect(() => parseDirectory(new ArrayBuffer(1))).toThrow();
	});
});

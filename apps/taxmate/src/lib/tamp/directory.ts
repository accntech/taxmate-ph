import type { RecordRow } from '#lib/ebirforms/record-table.svelte';
import { fuzzyMatch } from './fuzzy-search';

const types = ['Individual', 'Non-Individual'];
const states = ['added', 'existing', 'removed'];
const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const offices = new Intl.Collator('en', { numeric: true });

export function publicationDate(date: string) {
	return dates.format(new Date(date));
}

export function statusLabel(state: string) {
	return state[0].toUpperCase() + state.slice(1);
}

export function parseDirectory(bytes: ArrayBuffer) {
	const records: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	if (!Array.isArray(records) || !records.length) throw new Error('Empty taxpayer directory');

	const rdos = new Set<string>();
	const publications = new Set<string>();
	const rows: RecordRow[] = records.map((record, index) => {
		const { name, rdo, type, date, state } = record ?? {};
		if (typeof name !== 'string' || !name.trim() || typeof rdo !== 'string' || !rdo.trim() ||
			!types.includes(type) || !states.includes(state) || typeof date !== 'string' ||
			!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) {
			throw new Error('Invalid taxpayer record');
		}
		rdos.add(rdo);
		publications.add(date);
		// A publication may contain multiple identical rows.
		return { id: String(index), name, rdo, type, date, state };
	});
	rows.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
	const dates = [...publications].sort().reverse();
	const options = (values: string[], label = (value: string) => value) =>
		values.map(value => ({ value, label: label(value) }));
	const filters = [
		{ key: 'rdo', label: 'RDO', searchable: true, options: options([...rdos].sort(offices.compare)) },
		{ key: 'type', label: 'Type', options: options(types) },
		{ key: 'state', label: 'Status', options: options(states, statusLabel) },
		{ key: 'date', label: 'Publication date', options: options(dates, publicationDate) }
	];
	return { rows, filters, latest: dates[0] };
}

// Accountech scores a match by the number of skipped letters. Keep alphabetical
// order within each score without copying or sorting hundreds of thousands of rows.
export function searchNames(rows: RecordRow[], query: string) {
	const term = query.trim();
	if (!term) return rows;
	const matches: RecordRow[][] = [];
	for (const row of rows) {
		const score = fuzzyMatch(term, String(row.name));
		if (score >= 0) (matches[score] ??= []).push(row);
	}
	return matches.flat();
}

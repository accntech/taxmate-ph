import type { RecordRow } from '#lib/ebirforms/record-table.svelte';
import { scoreLowercaseName } from './fuzzy-search';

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
			(!publications.has(date) && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date))) {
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

// Each directory release replaces the rows array. Keep only this page's last search.
export function createNameSearch() {
	let source: RecordRow[] | undefined;
	let names: string[] = [];
	let previous = '';
	let candidates: number[] = [];
	let results: RecordRow[] = [];

	return (rows: RecordRow[], query: string) => {
		const term = query.trim().toLowerCase();
		if (rows !== source) {
			source = rows;
			names = [];
			previous = '';
			candidates = [];
			results = [];
		}
		if (!term) return rows;
		if (term === previous) return results;
		if (!names.length) names = rows.map(row => String(row.name).toLowerCase());

		// Extending a subsequence can only eliminate candidates. Keep them in source
		// order because names with different scores can tie on the next keystroke.
		const narrow = previous !== '' && term.startsWith(previous);
		const count = narrow ? candidates.length : rows.length;
		const next: number[] = [];
		const buckets: RecordRow[][] = [];
		for (let i = 0; i < count; i++) {
			const index = narrow ? candidates[i] : i;
			const score = scoreLowercaseName(term, names[index]);
			if (score < 0) continue;
			next.push(index);
			(buckets[score] ??= []).push(rows[index]);
		}
		previous = term;
		candidates = next;
		results = buckets.flat();
		return results;
	};
}

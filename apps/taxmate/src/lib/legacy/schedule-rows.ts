// Wire records follow the printed schedule's row order. Both endpoints are inclusive.
export function scheduleRows<T>(first: number, last: number, controls: (row: number) => T[]): T[] {
	const records: T[] = [];
	for (let row = first; row <= last; row++) records.push(...controls(row));
	return records;
}

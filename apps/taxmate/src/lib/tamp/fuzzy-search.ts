export type FuzzyMatchPart = { text: string; matched: boolean; start: number };

// Collect positions only when rendering highlights, not while scoring the full directory.
export function fuzzyMatch(query: string, target: string, matchedIndices?: number[]): number {
	const q = query.toLowerCase();
	const t = target.toLowerCase();
	let qi = 0;
	let score = 0;
	let lastMatchIndex = -1;

	for (let ti = 0; ti < t.length && qi < q.length; ti++) {
		if (t[ti] === q[qi]) {
			score += ti === lastMatchIndex + 1 ? 0 : ti - (lastMatchIndex + 1);
			lastMatchIndex = ti;
			matchedIndices?.push(ti);
			qi++;
		}
	}

	return qi === q.length ? score : -1;
}

export function getFuzzyMatchParts(query: string, target: string): FuzzyMatchPart[] {
	const indices: number[] = [];
	if (!query || fuzzyMatch(query, target, indices) < 0) {
		return [{ text: target, matched: false, start: 0 }];
	}

	const parts: FuzzyMatchPart[] = [];
	let cursor = 0;
	for (let i = 0; i < indices.length; i++) {
		const start = indices[i];
		if (start > cursor) {
			parts.push({ text: target.slice(cursor, start), matched: false, start: cursor });
		}
		let end = start + 1;
		while (indices[i + 1] === end) {
			end++;
			i++;
		}
		parts.push({ text: target.slice(start, end), matched: true, start });
		cursor = end;
	}
	if (cursor < target.length) {
		parts.push({ text: target.slice(cursor), matched: false, start: cursor });
	}
	return parts;
}

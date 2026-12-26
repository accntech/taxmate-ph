export type FuzzyMatchPart = { text: string; matched: boolean; start: number };

// Collect positions only when rendering highlights, not while scoring the full directory.
export function scoreLowercaseName(query: string, target: string, matchedIndices?: number[]): number {
	let cursor = 0;
	for (let i = 0; i < query.length; i++) {
		const index = target.indexOf(query[i], cursor);
		if (index < 0) return -1;
		matchedIndices?.push(index);
		cursor = index + 1;
	}
	// The score counts skipped characters before and between the matched letters.
	return cursor - query.length;
}

export function getFuzzyMatchParts(query: string, target: string): FuzzyMatchPart[] {
	const indices: number[] = [];
	if (!query || scoreLowercaseName(query.toLowerCase(), target.toLowerCase(), indices) < 0) {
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

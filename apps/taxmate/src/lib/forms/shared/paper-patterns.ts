import type { PaperLayout, SchedulePaper } from './paper-layout';

type Patterns = Record<string, unknown>;
type Sheets = { sheets: unknown[]; choices?: PaperLayout['choices'] };
export type PaperSource = Omit<PaperLayout, 'sheets'> & Sheets & { patterns?: Patterns; create?: Sheets };
export type ScheduleSource = Omit<SchedulePaper, 'bands'> & { patterns?: Patterns; bands: unknown[] };

// Patterns belong to one layout. A use supplies named values for the pattern's
// slots, e.g. {"use":"text1","id":"txtYear"} fills each {"slot":"id"}.
// Resolve data only, before passing the result to the existing DOM renderer.
function expand(nodes: unknown[], patterns: Patterns = {}) {
	const active = new Set<string>();
	function resolve(node: unknown, values: Record<string, unknown>): unknown {
		if (Array.isArray(node)) return node.map(child => resolve(child, values));
		if (!node || typeof node !== 'object') return node;
		if ('slot' in node && typeof node.slot === 'string') {
			if (!Object.hasOwn(values, node.slot)) throw new Error(`Missing paper slot: ${node.slot}`);
			return values[node.slot];
		}
		if ('use' in node && typeof node.use === 'string') {
			const name = node.use;
			if (!Object.hasOwn(patterns, name)) throw new Error(`Unknown paper pattern: ${name}`);
			if (active.has(name)) throw new Error(`Circular paper pattern: ${name}`);
			active.add(name);
			const result = resolve(patterns[name], node);
			active.delete(name);
			return result;
		}
		return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, resolve(child, values)]));
	}
	return nodes.map(node => resolve(node, {}));
}

export function expandPaper(source: PaperSource, create = false): PaperLayout {
	const revision = create ? source.create : source;
	if (!revision) throw new Error('Missing CREATE print layout.');
	return {
		styles: source.styles,
		choices: revision.choices ?? source.choices,
		sheets: expand(revision.sheets, source.patterns) as PaperLayout['sheets']
	};
}

export function expandSchedule(source: ScheduleSource): SchedulePaper {
	return {
		styles: source.styles,
		choices: source.choices,
		bands: expand(source.bands, source.patterns) as SchedulePaper['bands']
	};
}

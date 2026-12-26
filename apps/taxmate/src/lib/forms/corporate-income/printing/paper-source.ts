// These editions share sheet sections with the earlier return. The revised
// 2018 quarterly return has its own layout and must stay separate.
const sharedLayouts = new Map([
	['1702qv2008c', '1702q'],
	['1702rtv2018c', '1702rtv2018'],
	['1702exv2018c', '1702exv2018'],
	['1702mxv2018c', '1702mxv2018']
]);

export function corporatePaperSource(code: string) {
	const key = code.toLowerCase();
	const base = sharedLayouts.get(key);
	return { file: `./layouts/form-${base ?? key}.json`, create: base !== undefined };
}

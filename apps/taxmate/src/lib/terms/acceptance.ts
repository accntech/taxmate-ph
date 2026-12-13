export const termsKey = 'taxmate-ph-accepted-terms';

export function acceptanceRecord(terms: string) {
	return JSON.stringify({ terms: terms.trim().replaceAll('\r\n', '\n'), acceptedAt: new Date().toISOString() });
}

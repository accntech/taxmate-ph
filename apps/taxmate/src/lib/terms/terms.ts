import markdown from './terms-and-conditions.md?raw';
import { acceptanceRecord, termsKey } from './acceptance.ts';

const terms = markdown.trim().replaceAll('\r\n', '\n');
const [header, ...sections] = terms.split(/^## /m);
export const [title, revision] = header.slice(2).trim().split(/\n\s*\n/);
export const clauses = sections.map(section => section.trim().split(/\n\s*\n/));

function readAcceptedTerms(): string | undefined {
	try {
		const saved = JSON.parse(localStorage.getItem(termsKey) ?? 'null');
		if (typeof saved?.terms === 'string' && typeof saved.acceptedAt === 'string' && Number.isFinite(Date.parse(saved.acceptedAt))) {
			return saved.terms;
		}
	} catch {
		// Missing, unreadable or corrupt storage requires a fresh decision.
	}
}

// Keep routing and the layout on the same decision throughout this launch.
const previousTerms = typeof window === 'undefined' ? undefined : readAcceptedTerms();
export const needsTerms = typeof window !== 'undefined' && previousTerms !== terms;
export const termsUpdated = needsTerms && previousTerms !== undefined;

export function saveAcceptance() {
	try {
		localStorage.setItem(termsKey, acceptanceRecord(terms));
		return readAcceptedTerms() === terms;
	} catch {
		return false;
	}
}

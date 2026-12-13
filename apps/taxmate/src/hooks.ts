import type { Reroute } from '@sveltejs/kit/hooks';
import { needsTerms } from '#lib/terms/terms.ts';

// Resolve to the data-free home route without changing the requested URL.
// The layout shows only the terms until a reload starts an accepted session.
export const reroute: Reroute = () => needsTerms ? '/' : undefined;

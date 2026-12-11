import { loadAlphalistWorkspace } from '#lib/alphalist/workspace-data.ts';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async () => ({
  alphalist: await loadAlphalistWorkspace()
});

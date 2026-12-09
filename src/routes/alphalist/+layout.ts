import { loadAlphalistWorkspace } from '$lib/alphalist/workspace-data';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async () => ({
  alphalist: await loadAlphalistWorkspace()
});

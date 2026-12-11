import type { PageLoad } from './$types';
import { ebirformsWorkspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
import { formatProfileStoreError } from '#lib/tauri/profile-store.ts';
import { vatDirectoryData } from '#lib/vat-relief/routes.ts';
import { loadWorkspaceWithProfiles } from '#lib/vat-relief/storage.ts';

export const load: PageLoad = async ({ depends }) => {
	depends(vatDirectoryData);

	try {
		const [{ workspace, profiles }] = await Promise.all([
			loadWorkspaceWithProfiles(),
			ebirformsWorkspace.loadCreatedReturns()
		]);
		return { directory: { owners: workspace.owners, profiles, error: null } };
	} catch (cause) {
		return { directory: { owners: [], profiles: [], error: formatProfileStoreError(cause) } };
	}
};

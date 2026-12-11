import type { PageLoad } from './$types';
import { loadWorkspaceWithProfiles } from '#lib/vat-relief/storage.ts';

export const load: PageLoad = async ({ params, depends }) => {
	depends('taxmate:vat-relief-taxpayer');
	try {
		const { workspace, profiles } = await loadWorkspaceWithProfiles();
		return {
			profile: profiles.find(profile => profile.id === params.id),
			owner: workspace.owners.find(owner => owner.id === params.id),
			profileError: null
		};
	} catch (cause) {
		return { profile: undefined, owner: undefined, profileError: cause instanceof Error ? cause.message : String(cause) };
	}
};

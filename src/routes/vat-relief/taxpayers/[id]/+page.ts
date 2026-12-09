import type { PageLoad } from './$types';
import type { ReliefOwner } from '$lib/profiles/linked-taxpayers';
import type { TaxpayerProfile } from '$lib/profiles/profile';
import { loadWorkspaceWithProfiles } from '$lib/vat-relief/storage.js';

export const load: PageLoad = async ({ params, depends }) => {
	depends('taxmate:vat-relief-taxpayer');
	try {
		const { workspace, profiles } = await loadWorkspaceWithProfiles();
		return {
			profile: (profiles as TaxpayerProfile[]).find(profile => profile.id === params.id),
			owner: (workspace.owners as ReliefOwner[]).find(owner => owner.id === params.id),
			profileError: null
		};
	} catch (cause) {
		return { profile: undefined, owner: undefined, profileError: cause instanceof Error ? cause.message : String(cause) };
	}
};

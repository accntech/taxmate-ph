import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
import { loadTinLibrary } from '$lib/profiles/tin-library';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('taxmate:tin-library');
	const [profileResult] = await Promise.all([
		workspace.readTaxpayerProfiles(),
		workspace.loadCreatedReturns()
	]);
	if (profileResult.error !== null) {
		return { library: { profileResult, entries: [], error: profileResult.error.message } };
	}

	try {
		const entries = await loadTinLibrary({ profiles: profileResult.profiles });
		return { library: { profileResult, entries, error: '' } };
	} catch (cause) {
		return { library: { profileResult, entries: [], error: String(cause) } };
	}
};

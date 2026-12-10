import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
import { loadTinLibrarySnapshot } from '$lib/profiles/tin-library';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('taxmate:tin-library');
	const [profileResult] = await Promise.all([
		workspace.readTaxpayerProfiles(),
		workspace.loadCreatedReturns()
	]);
	if (profileResult.error !== null) {
		return { library: { profileResult, entries: [], baseline: null, error: profileResult.error.message } };
	}

	try {
		const { entries, baseline } = await loadTinLibrarySnapshot({ profiles: profileResult.profiles });
		return { library: { profileResult, entries, baseline, error: '' } };
	} catch (cause) {
		return { library: { profileResult, entries: [], baseline: null, error: String(cause) } };
	}
};

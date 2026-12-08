import { ebirformsWorkspace as workspace } from './ebirforms-workspace.svelte';

export const ebirformsListData = 'taxmate:ebirforms-list';

export async function loadEbirformsList() {
	// A hover can start this load. The destination page applies the profile result when it receives the data.
	const [profileResult, storageReady] = await Promise.all([
		workspace.readTaxpayerProfiles(),
		workspace.ensureWorkingCopiesLoaded()
	]);
	return { profileResult, storageReady, storageError: storageReady ? '' : workspace.statusMessage };
}

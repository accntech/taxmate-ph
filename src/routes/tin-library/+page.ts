import * as Effect from 'effect/Effect';
import { ebirformsWorkspace as workspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
import { loadTinLibrarySnapshot } from '#lib/profiles/tin-library.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('taxmate:tin-library');
	const [profileResult] = await Promise.all([
		workspace.readTaxpayerProfiles(),
		workspace.loadCreatedReturns()
	]);
	const unavailable = (error: string) => ({ library: { profileResult, entries: [], baseline: null, error } });
	if (profileResult.error !== null) return unavailable(profileResult.error.message);

	const snapshot = Effect.tryPromise(async () => {
		const { entries, baseline } = await loadTinLibrarySnapshot({ profiles: profileResult.profiles });
		return { library: { profileResult, entries, baseline, error: '' } };
	});
	return Effect.runPromise(Effect.catch(snapshot, failure => Effect.succeed(unavailable(String(failure.cause)))));
};

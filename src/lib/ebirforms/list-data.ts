import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { ebirformsWorkspace as workspace } from './ebirforms-workspace.svelte';

export const ebirformsListData = 'taxmate:ebirforms-list';

export function loadEbirformsList() {
	// Hover preloads read both sources. The destination page applies the result.
	const reads = Effect.tryPromise(() => Promise.all([
		workspace.readTaxpayerProfiles(),
		workspace.ensureWorkingCopiesLoaded()
	]));
	return runPromiseWithCause(Effect.map(reads, ([profileResult, storageReady]) => ({
		profileResult, storageReady, storageError: storageReady ? '' : workspace.statusMessage
	})));
}

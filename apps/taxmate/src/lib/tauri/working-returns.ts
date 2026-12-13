import { invoke, isTauri } from '@tauri-apps/api/core';
import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import type { CreatedReturn, CreatedReturnsData, DraftDeletion } from '#lib/ebirforms/created-returns.ts';
import { loadNativeAppSettings } from './app-settings';
import { createEffectTransport, invokeEffect } from './effect-invoke';

export type WorkingReturnsBaseline = {
	revisions: [string, number, string | null][];
	archivedTaxpayerIds: string[];
};

export function createWorkingReturnsClient(call: typeof invoke = invoke) {
	const send = createEffectTransport(call);
	return {
		load: async () => {
			if (call !== invoke || !isTauri()) return send<CreatedReturnsData | null>('load_working_returns');
			const preflight = Effect.tryPromise({
				try: loadNativeAppSettings,
				catch: cause => ({ _tag: 'AppSettingsPreflightFailure' as const, cause })
			});
			const load = invokeEffect<CreatedReturnsData | null, 'load_working_returns'>('load_working_returns');
			return runPromisePreservingError(Effect.mapError(Effect.andThen(preflight, load), failure => failure.cause));
		},
		save: (data: CreatedReturnsData, baseline?: WorkingReturnsBaseline) =>
			send<void>('save_working_returns', baseline ? { data, baseline } : { data }),
		saveOne: (record: CreatedReturn, previous: CreatedReturn | null) =>
			send<boolean | null>('save_working_return', { record, previous }),
		deleteDrafts: (taxpayerId: string, confirmedIds: string[], revisions?: Record<string, number>) =>
			send<DraftDeletion>('delete_draft_working_returns', { taxpayerId, confirmedIds, ...(revisions ? { revisions } : {}) })
	};
}

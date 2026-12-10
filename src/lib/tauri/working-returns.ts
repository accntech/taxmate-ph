import { invoke, isTauri } from '@tauri-apps/api/core';
import type { CreatedReturn, CreatedReturnsData, DraftDeletion } from '$lib/ebirforms/created-returns';
import { loadNativeAppSettings } from './app-settings';

export type WorkingReturnsBaseline = {
	revisions: [string, number, string | null][];
	archivedTaxpayerIds: string[];
};

export function createWorkingReturnsClient(call: typeof invoke = invoke) {
	return {
		load: async () => {
			if (call === invoke && isTauri()) await loadNativeAppSettings();
			return call<CreatedReturnsData | null>('load_working_returns');
		},
		save: (data: CreatedReturnsData, baseline?: WorkingReturnsBaseline) =>
			call<void>('save_working_returns', baseline ? { data, baseline } : { data }),
		saveOne: (record: CreatedReturn, previous: CreatedReturn | null) =>
			call<void>('save_working_return', { record, previous }),
		deleteDrafts: (taxpayerId: string, confirmedIds: string[]) =>
			call<DraftDeletion>('delete_draft_working_returns', { taxpayerId, confirmedIds })
	};
}

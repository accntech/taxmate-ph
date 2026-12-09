import { invoke, isTauri } from '@tauri-apps/api/core';
import type { CreatedReturnsData, DraftDeletion } from '$lib/ebirforms/created-returns';
import { loadNativeAppSettings } from './app-settings';

export function createWorkingReturnsClient(call: typeof invoke = invoke) {
	return {
		load: async () => {
			if (call === invoke && isTauri()) await loadNativeAppSettings();
			return call<CreatedReturnsData | null>('load_working_returns');
		},
		save: (data: CreatedReturnsData) => call<void>('save_working_returns', { data }),
		deleteDrafts: (taxpayerId: string, confirmedIds: string[]) =>
			call<DraftDeletion>('delete_draft_working_returns', { taxpayerId, confirmedIds })
	};
}

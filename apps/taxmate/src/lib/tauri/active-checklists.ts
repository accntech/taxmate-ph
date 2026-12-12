import { isTauri } from '@tauri-apps/api/core';
import { loadCreatedReturnsData } from '#lib/ebirforms/created-returns.ts';
import { loadNativeAppSettings } from './app-settings';
import { invokePromise } from './effect-invoke';
import { createProfileStoreClient } from './profile-store';
import { filingChecklistKey } from './suite-workspaces';

type ActiveChecklist = { id: string; taxpayerName: string; document: string };

export async function listActiveChecklists(): Promise<ActiveChecklist[]> {
	if (isTauri()) {
		await loadNativeAppSettings();
		return invokePromise<ActiveChecklist[]>('list_active_filing_checklists');
	}

	// An empty checklist store needs no profile read when the notification bell mounts.
	const prefix = filingChecklistKey('');
	if (!Object.keys(localStorage).some(key => key.startsWith(prefix))) return [];
	const profiles = await createProfileStoreClient().load();
	const lists = profiles.flatMap(({ id, taxpayerName }) => {
		const document = localStorage.getItem(filingChecklistKey(id));
		return document === null ? [] : [{ id, taxpayerName, document }];
	});
	if (!lists.length) return [];
	const archived = new Set(loadCreatedReturnsData().archivedTaxpayerIds);
	return lists.filter(({ id }) => !archived.has(id));
}

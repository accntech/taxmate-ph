import { invoke, isTauri } from '@tauri-apps/api/core';
import { ebirformsWorkspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
import type { TaxpayerProfile } from '$lib/profiles/profile';
import { createProfileStoreClient } from '$lib/tauri/profile-store';
import type { Workspace } from './lib/domain';
import { load } from './lib/storage';
import type { LocalAccess } from './local-accounts.svelte';

export type AlphalistWorkspaceData = {
  access: LocalAccess;
  workspace: Workspace | null;
  profiles: TaxpayerProfile[];
  loadFailed: boolean;
};

export async function loadAlphalistWorkspace(): Promise<AlphalistWorkspaceData> {
  let access: LocalAccess = { enabled: false, username: null, administrator: false, operators: [] };
  try {
    if (isTauri() && navigator.userAgent.includes('Windows')) {
      access = await invoke<LocalAccess>('alphalist_local_accounts', { request: { action: 'status' } });
    }
    if (access.enabled && !access.username) {
      return { access, workspace: null, profiles: [], loadFailed: false };
    }
    const [workspace, profiles] = await Promise.all([
      load(),
      createProfileStoreClient().load(),
      ebirformsWorkspace.loadCreatedReturns()
    ]);
    return { access, workspace, profiles, loadFailed: false };
  } catch {
    return { access, workspace: null, profiles: [], loadFailed: true };
  }
}

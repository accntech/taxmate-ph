import { invoke, isTauri } from '@tauri-apps/api/core';
import { ebirformsWorkspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
import type { TaxpayerProfile } from '$lib/profiles/profile';
import { annualYear } from '$lib/forms/carry-forward/withholding-payments';
import { createProfileStoreClient } from '$lib/tauri/profile-store';
import { createReturnHistoryClient } from '$lib/tauri/return-history';
import type { Filing, Profile, Workspace } from './lib/domain';
import { createFiledReturnProfileMatcher, externalFiledReturns, syncFiledReturns } from './lib/filed-returns';
import { load, persist } from './lib/storage';
import type { LocalAccess } from './local-accounts.svelte';

export type AlphalistWorkspaceData = {
  access: LocalAccess;
  workspace: Workspace | null;
  revision?: string;
  profiles: TaxpayerProfile[];
  loadFailed: boolean;
  filingSyncFailed?: boolean;
  hiddenSawtFilingIds?: string[];
};

let loading: Promise<AlphalistWorkspaceData> | undefined;

export function loadAlphalistWorkspace(): Promise<AlphalistWorkspaceData> {
  return loading ??= readWorkspace().finally(() => { loading = undefined; });
}

export async function loadAnnualRemittanceReview(filing: Filing, profile: Profile) {
  if ((filing.form !== '1604E' && filing.form !== '1604C') ||
    filing.profileId !== profile.id || filing.month !== 12 || filing.year < 2018) {
    throw new Error('Select an annual 1604-C or 1604-E filing from 2018 or later.');
  }
  const returnPeriod = String(filing.year);
  const profiles = await createProfileStoreClient().load();
  const context = {
    returnPeriod, tin: profile.tin, branch: profile.branch.padStart(5, '0'),
    values: { [annualYear]: returnPeriod }
  };
  if (filing.form === '1604C') {
    const rows = await ebirformsWorkspace.annualCompensationRemittanceReview({ ...context, formCode: '1604C' }, profiles);
    return { form: '1604C', rows } as const;
  }
  const rows = await ebirformsWorkspace.annualExpandedRemittanceReview({ ...context, formCode: '1604Ev2018' }, profiles, true);
  return { form: '1604E', rows } as const;
}

async function readWorkspace(): Promise<AlphalistWorkspaceData> {
  let access: LocalAccess = { enabled: false, username: null, administrator: false, operators: [] };
  try {
    if (isTauri() && navigator.userAgent.includes('Windows')) {
      access = await invoke<LocalAccess>('alphalist_local_accounts', { request: { action: 'status' } });
    }
    if (access.enabled && !access.username) {
      return { access, workspace: null, profiles: [], loadFailed: false };
    }
    const [{ workspace, revision }, profiles, workingReturnsLoaded] = await Promise.all([
      load(),
      createProfileStoreClient().load(),
      ebirformsWorkspace.loadCreatedReturns()
    ]);
    if (profiles.length) {
      try {
        const profileIds = new Set(profiles.map(profile => profile.id));
        const matchProfile = createFiledReturnProfileMatcher(workspace.profiles.filter(profile => profileIds.has(profile.id)));
        const history = isTauri() ? await createReturnHistoryClient().loadStored().catch(() => null) : [];
        const submittedCopies = new Map(ebirformsWorkspace.createdReturns.flatMap(record =>
          record.status === 'Submitted' && record.submissionHistoryId ? [[record.submissionHistoryId, record.id]] : []
        ));
        const native = (history ?? []).map(source => {
          const workingCopyId = submittedCopies.get(source.id);
          return { ...source, sawtSourceId: workingCopyId ? `return:${workingCopyId}` : undefined };
        });
        const external = workingReturnsLoaded
          ? externalFiledReturns(ebirformsWorkspace.recordedExternalFilings, ebirformsWorkspace.createdReturns)
          : [];
        const { workspace: next, hiddenSawtFilingIds } = syncFiledReturns(
          workspace, [...native, ...external], matchProfile
        );
        const savedRevision = next === workspace ? revision : await persist(next, revision);
        return { access, workspace: next, revision: savedRevision, profiles, hiddenSawtFilingIds, loadFailed: false, filingSyncFailed: history === null || !workingReturnsLoaded };
      } catch {
        return { access, workspace, revision, profiles, loadFailed: false, filingSyncFailed: true };
      }
    }
    return { access, workspace, revision, profiles, loadFailed: false };
  } catch {
    return { access, workspace: null, profiles: [], loadFailed: true };
  }
}

import { invoke, isTauri } from '@tauri-apps/api/core';
import { ebirformsWorkspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
import type { TaxpayerProfile } from '$lib/profiles/profile';
import { filingPeriodBounds } from '$lib/forms/carry-forward/resolve';
import { annualYear } from '$lib/forms/carry-forward/withholding-payments';
import { hasSawtReturnRows } from '$lib/forms/sawt-return-rows';
import { hasSawtWithholdingFields, reportedSawtWithholding } from '$lib/forms/sawt-withholding';
import { parseLegacyXml } from '$lib/legacy/xml';
import { createProfileStoreClient } from '$lib/tauri/profile-store';
import { createReturnHistoryClient, readFiledReturnXml, type SubmittedReturn } from '$lib/tauri/return-history';
import type { Filing, Profile, Workspace } from './lib/domain';
import { externalFiledReturns, syncFiledReturns, unresolvedFiscalQuarter } from './lib/filed-returns';
import { load, persist } from './lib/storage';
import type { LocalAccess } from './local-accounts.svelte';

export type AlphalistWorkspaceData = {
  access: LocalAccess;
  workspace: Workspace | null;
  profiles: TaxpayerProfile[];
  loadFailed: boolean;
  filingSyncFailed?: boolean;
  hiddenSawtFilingIds?: string[];
};

async function withFiledEvidence(source: SubmittedReturn, workingCopyId?: string) {
  const needsPeriod = unresolvedFiscalQuarter(source);
  const needsWithholding = source.hasCreditableWithholding === undefined && hasSawtWithholdingFields(source.formCode);
  const supportsRows = hasSawtReturnRows(source.formCode);
  const sawtSourceId = workingCopyId ? `return:${workingCopyId}` : undefined;
  const knownEmpty = supportsRows && source.hasCreditableWithholding === false;
  const needsRows = supportsRows && !knownEmpty;
  if (!needsPeriod && !needsWithholding && !needsRows) return { ...source, sawtSourceId, sawtFields: knownEmpty ? {} : undefined };
  try {
    const { xml } = await readFiledReturnXml(source.id);
    const values = parseLegacyXml(xml);
    const periodEnd = source.periodEnd ?? filingPeriodBounds(source.formCode, source.returnPeriod, values)?.periodEnd;
    const hasCreditableWithholding = source.hasCreditableWithholding
      ?? reportedSawtWithholding(source.formCode, values, periodEnd ?? source.returnPeriod);
    return { ...source, periodEnd, hasCreditableWithholding, sawtSourceId, sawtFields: needsRows ? values : undefined };
  } catch {
    // Older history may not have retained the filed XML.
    return source;
  }
}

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
  const rows = await ebirformsWorkspace.annualExpandedRemittanceReview({ ...context, formCode: '1604Ev2018' }, profiles);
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
    const [workspace, profiles, workingReturnsLoaded] = await Promise.all([
      load(),
      createProfileStoreClient().load(),
      ebirformsWorkspace.loadCreatedReturns()
    ]);
    if (profiles.length) {
      try {
        const history = isTauri() ? await createReturnHistoryClient().load().catch(() => null) : [];
        const submittedCopies = new Map(ebirformsWorkspace.createdReturns.flatMap(record =>
          record.status === 'Submitted' && record.submissionHistoryId ? [[record.submissionHistoryId, record.id]] : []
        ));
        const native = await Promise.all((history ?? []).map(source => withFiledEvidence(source, submittedCopies.get(source.id))));
        const external = workingReturnsLoaded
          ? externalFiledReturns(ebirformsWorkspace.recordedExternalFilings, ebirformsWorkspace.createdReturns)
          : [];
        const profileIds = new Set(profiles.map(profile => profile.id));
        const { workspace: next, hiddenSawtFilingIds } = syncFiledReturns(
          workspace, [...native, ...external], workspace.profiles.filter(profile => profileIds.has(profile.id))
        );
        if (next !== workspace) await persist(next);
        return { access, workspace: next, profiles, hiddenSawtFilingIds, loadFailed: false, filingSyncFailed: history === null || !workingReturnsLoaded };
      } catch {
        return { access, workspace, profiles, loadFailed: false, filingSyncFailed: true };
      }
    }
    return { access, workspace, profiles, loadFailed: false };
  } catch {
    return { access, workspace: null, profiles: [], loadFailed: true };
  }
}

import { invoke, isTauri } from '@tauri-apps/api/core';
import * as Effect from 'effect/Effect';
import { isUnknownError } from 'effect/Cause';
import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { ebirformsWorkspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
import { normalizeTinParts, type TaxpayerProfile } from '#lib/profiles/profile.ts';
import { annualYear } from '#lib/forms/carry-forward/withholding-payments.ts';
import { createProfileStoreClient } from '#lib/tauri/profile-store.ts';
import { createReturnHistoryClient, type SubmittedReturn } from '#lib/tauri/return-history.ts';
import type { Filing, Profile, Workspace } from './lib/domain';
import { createFiledReturnProfileMatcher, externalFiledReturns, syncFiledReturns } from './lib/filed-returns';
import { readSuiteWorkspaceSnapshot } from '#lib/tauri/suite-workspaces.ts';
import { planQapDrafts, type QapDraftPlan, type QapSubmission } from './lib/qap-drafts';
import { load, persist } from './lib/storage';
import type { LocalAccess } from './local-accounts.svelte';

export type AlphalistWorkspaceData = {
  access: LocalAccess;
  workspace: Workspace | null;
  revision?: string;
  profiles: TaxpayerProfile[];
  loadFailed: boolean;
  filingSyncFailed?: boolean;
  qapSubmissions?: QapSubmission[];
  hiddenSawtFilingIds?: string[];
};

let loading: Promise<AlphalistWorkspaceData> | undefined;

export function loadAlphalistWorkspace(): Promise<AlphalistWorkspaceData> {
  return loading ??= Effect.runPromise(readWorkspace()).finally(() => { loading = undefined; });
}

export function loadAnnualRemittanceReview(filing: Filing, profile: Profile) {
  return runPromisePreservingError(Effect.gen(function* () {
    if ((filing.form !== '1604E' && filing.form !== '1604C') ||
      filing.profileId !== profile.id || filing.month !== 12 || filing.year < 2018) {
      return yield* Effect.fail(new Error('Select an annual 1604-C or 1604-E filing from 2018 or later.'));
    }

    const returnPeriod = String(filing.year);
    const profiles = yield* Effect.tryPromise(() => createProfileStoreClient().load());
    const context = {
      returnPeriod, tin: profile.tin, branch: profile.branch.padStart(5, '0'),
      values: { [annualYear]: returnPeriod }
    };
    if (filing.form === '1604C') {
      const rows = yield* Effect.tryPromise(() =>
        ebirformsWorkspace.annualCompensationRemittanceReview({ ...context, formCode: '1604C' }, profiles)
      );
      return { form: '1604C', rows } as const;
    }
    const rows = yield* Effect.tryPromise(() =>
      ebirformsWorkspace.annualExpandedRemittanceReview({ ...context, formCode: '1604Ev2018' }, profiles, true)
    );
    return { form: '1604E', rows } as const;
  }).pipe(Effect.mapError(error => isUnknownError(error) ? error.cause : error)));
}

function readWorkspace(): Effect.Effect<AlphalistWorkspaceData> {
  let access: LocalAccess = { enabled: false, username: null, administrator: false, operators: [] };
  return Effect.gen(function* () {
    if (isTauri() && navigator.userAgent.includes('Windows')) {
      access = yield* Effect.tryPromise(() =>
        invoke<LocalAccess>('alphalist_local_accounts', { request: { action: 'status' } })
      );
    }
    if (access.enabled && !access.username) {
      return { access, workspace: null, profiles: [], loadFailed: false };
    }

    // Start all adapters in the caller's turn, including when a second caller joins the load.
    const [snapshot, profiles, workingReturnsLoaded] = yield* Effect.tryPromise(() => {
      const shared = createProfileStoreClient().load();
      return Promise.all([load(shared), shared, ebirformsWorkspace.loadCreatedReturns()]);
    });
    const data = { ...snapshot, access, profiles, loadFailed: false };
    if (!profiles.length) return data;

    return yield* synchronizeFilings(snapshot, profiles, workingReturnsLoaded).pipe(
      Effect.map(synced => ({ ...data, ...synced })),
      Effect.catchCause(() => Effect.succeed({ ...data, filingSyncFailed: true }))
    );
  }).pipe(Effect.catchCause(() => Effect.succeed({ access, workspace: null, profiles: [], loadFailed: true })));
}

function synchronizeFilings(
  { workspace, revision }: Awaited<ReturnType<typeof load>>,
  profiles: TaxpayerProfile[],
  workingReturnsLoaded: boolean
) {
  return Effect.gen(function* () {
    const profileIds = new Set(profiles.map(profile => profile.id));
    const matchProfile = createFiledReturnProfileMatcher(workspace.profiles.filter(profile => profileIds.has(profile.id)));
    let history: SubmittedReturn[] | null = [];
    if (isTauri()) {
      const request = createReturnHistoryClient().loadStored();
      history = yield* Effect.tryPromise(() => request).pipe(Effect.orElseSucceed(() => null));
    }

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
    const { workspace: next, hiddenSawtFilingIds } = syncFiledReturns(workspace, [...native, ...external], matchProfile);
    const qapSubmissions = qapHistory([...native, ...external]);
    const savedRevision = next === workspace ? revision : yield* Effect.tryPromise(() => persist(next, revision));
    return {
      workspace: next, revision: savedRevision, hiddenSawtFilingIds,
      ...(qapSubmissions.length && { qapSubmissions }),
      filingSyncFailed: history === null || !workingReturnsLoaded
    };
  });
}

function qapHistory(history: QapSubmission[]): QapSubmission[] {
  return history.filter(item => item.formCode === '0619E' || item.formCode === '1601EQ')
    .map(({ formCode, tin, returnPeriod }) => ({ formCode, tin, returnPeriod }));
}

export async function syncQapDrafts(
  workspace: Workspace, revision: string, target: Filing, profile: TaxpayerProfile, approved?: QapDraftPlan['code']
) {
  const [loaded, history, profiles] = await Promise.all([
    ebirformsWorkspace.loadCreatedReturns(), isTauri() ? createReturnHistoryClient().loadStored() : [],
    createProfileStoreClient().load()
  ]);
  const active = profiles.find(item => item.id === target.profileId);
  if (!loaded || !active || normalizeTinParts(active) !== normalizeTinParts(profile) ||
    ebirformsWorkspace.archivedTaxpayerIds.includes(target.profileId) ||
    (await readSuiteWorkspaceSnapshot('alphalist')).revision !== revision)
    throw new Error('Reload Alphalist and check the active taxpayer before syncing.');
  const returns = ebirformsWorkspace.createdReturns;
  const submitted = qapHistory([...history, ...externalFiledReturns(ebirformsWorkspace.recordedExternalFilings, returns)]);
  const plans = planQapDrafts(workspace, target, active, returns, submitted, approved);
  const changes = plans.flatMap(({ record, change }) => change ? [{
    id: record?.id ?? crypto.randomUUID(), status: 'Draft' as const, finalFlag: '0',
    ...record, ...change, updatedAt: Math.max(Date.now(), (record?.updatedAt ?? 0) + 1)
  }] : []);
  if (changes.length && !await ebirformsWorkspace.saveQapDrafts(changes))
    throw new Error('Check saved forms and try Sync drafts again.');
  return { submitted, plans };
}

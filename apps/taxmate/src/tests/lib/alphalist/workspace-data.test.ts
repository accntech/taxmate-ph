import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { annualYear } from '#lib/forms/carry-forward/withholding-payments.ts';
import { emptyWorkspace, type Filing, type Profile } from '#lib/alphalist/lib/domain.ts';
import { loadAlphalistWorkspace, loadAnnualRemittanceReview } from '#lib/alphalist/workspace-data.ts';

const io = vi.hoisted(() => ({
  invoke: vi.fn(), isTauri: vi.fn(), load: vi.fn(), persist: vi.fn(),
  profiles: vi.fn(), history: vi.fn(), working: vi.fn(), sync: vi.fn(),
  external: vi.fn(), match: vi.fn(), compensation: vi.fn(), expanded: vi.fn(),
  createdReturns: [
    { status: 'Submitted', submissionHistoryId: 'history-1', id: 'copy-1' },
    { status: 'Draft', submissionHistoryId: 'history-2', id: 'copy-2' }
  ]
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: io.invoke, isTauri: io.isTauri }));
vi.mock('#lib/alphalist/lib/storage.ts', () => ({ load: io.load, persist: io.persist }));
vi.mock('#lib/alphalist/lib/filed-returns.ts', () => ({
  syncFiledReturns: io.sync, externalFiledReturns: io.external, createFiledReturnProfileMatcher: io.match
}));
vi.mock('#lib/tauri/profile-store.ts', () => ({ createProfileStoreClient: () => ({ load: io.profiles }) }));
vi.mock('#lib/tauri/return-history.ts', () => ({ createReturnHistoryClient: () => ({ loadStored: io.history }) }));
vi.mock('#lib/ebirforms/ebirforms-workspace.svelte.ts', () => ({
  ebirformsWorkspace: {
    createdReturns: io.createdReturns, recordedExternalFilings: [],
    loadCreatedReturns: io.working, annualCompensationRemittanceReview: io.compensation,
    annualExpandedRemittanceReview: io.expanded
  }
}));

const employer: Profile = {
  id: 'employer', name: 'Employer', tin: '012345678', branch: '0001', rdo: '039',
  classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
};
const workspace = { ...emptyWorkspace(), profiles: [employer, { ...employer, id: 'other' }] };
const snapshot = { workspace, revision: 'old' };
const profiles = [{ id: employer.id }];
const access = { enabled: false, username: null, administrator: false, operators: [] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('navigator', { userAgent: 'Linux' });
  io.isTauri.mockReturnValue(false);
  io.load.mockResolvedValue(snapshot);
  io.profiles.mockResolvedValue(profiles);
  io.working.mockResolvedValue(true);
  io.external.mockReturnValue([]);
  io.history.mockResolvedValue([]);
  io.sync.mockReturnValue({ workspace, hiddenSawtFilingIds: ['hidden'] });
});

afterEach(() => vi.unstubAllGlobals());

describe('Alphalist workspace loading', () => {
  it('starts all three reads, shares one pending load, and reads again after settlement', async () => {
    let release!: (value: typeof snapshot) => void;
    io.load.mockReturnValueOnce(new Promise<typeof snapshot>(resolve => { release = resolve; }));
    const first = loadAlphalistWorkspace();
    const second = loadAlphalistWorkspace();
    expect(second).toBe(first);
    expect(io.load).toHaveBeenCalledTimes(1);
    expect(io.profiles).toHaveBeenCalledTimes(1);
    expect(io.working).toHaveBeenCalledTimes(1);
    release(snapshot);
    expect(await first).toEqual({
      ...snapshot, access, profiles, hiddenSawtFilingIds: ['hidden'], loadFailed: false, filingSyncFailed: false
    });
    expect(io.history).not.toHaveBeenCalled();
    expect(io.persist).not.toHaveBeenCalled();
    await loadAlphalistWorkspace();
    expect(io.load).toHaveBeenCalledTimes(2);
  });

  it('reads access on native Windows and stops before storage when locked', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows' });
    io.isTauri.mockReturnValue(true);
    const locked = { ...access, enabled: true };
    io.invoke.mockResolvedValue(locked);
    expect(await loadAlphalistWorkspace()).toEqual({ access: locked, workspace: null, profiles: [], loadFailed: false });
    expect(io.invoke).toHaveBeenCalledWith('alphalist_local_accounts', { request: { action: 'status' } });
    expect(io.load).not.toHaveBeenCalled();
  });

  it('retains access after a failed primary read and allows a fresh load', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows' });
    io.isTauri.mockReturnValue(true);
    const signedIn = { ...access, enabled: true, username: 'tester' };
    io.invoke.mockResolvedValue(signedIn);
    io.load.mockRejectedValueOnce(new Error('workspace unavailable'));
    expect(await loadAlphalistWorkspace()).toEqual({ access: signedIn, workspace: null, profiles: [], loadFailed: true });
    expect((await loadAlphalistWorkspace()).workspace).toBe(workspace);
  });

  it('returns the default access on failure to read Windows access', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows' });
    io.isTauri.mockReturnValue(true);
    io.invoke.mockRejectedValue(new Error('access unavailable'));
    expect(await loadAlphalistWorkspace()).toEqual({ access, workspace: null, profiles: [], loadFailed: true });
    expect(io.load).not.toHaveBeenCalled();
  });

  it('skips synchronization and omits its result flags when profiles are empty', async () => {
    io.profiles.mockResolvedValue([]);
    expect(await loadAlphalistWorkspace()).toEqual({ ...snapshot, access, profiles: [], loadFailed: false });
    expect(io.sync).not.toHaveBeenCalled();
  });

  it('joins submitted copies, filters matching profiles, and persists a changed workspace exactly once', async () => {
    io.isTauri.mockReturnValue(true);
    io.history.mockResolvedValue([{ id: 'history-1' }, { id: 'history-2' }]);
    io.external.mockReturnValue([{ id: 'external-1' }]);
    const matchProfile = () => employer;
    io.match.mockReturnValue(matchProfile);
    const next = { ...workspace, syncedReturnIds: ['history-1'] };
    io.sync.mockReturnValue({ workspace: next, hiddenSawtFilingIds: [] });
    io.persist.mockResolvedValue('new');
    const result = await loadAlphalistWorkspace();
    expect(io.match).toHaveBeenCalledWith([employer]);
    expect(io.sync).toHaveBeenCalledWith(workspace, [
      { id: 'history-1', sawtSourceId: 'return:copy-1' }, { id: 'history-2', sawtSourceId: undefined }, { id: 'external-1' }
    ], matchProfile);
    expect(io.persist).toHaveBeenCalledExactlyOnceWith(next, 'old');
    expect(result).toEqual({ workspace: next, revision: 'new', access, profiles, hiddenSawtFilingIds: [], loadFailed: false, filingSyncFailed: false });
  });

  it('continues to sync available sources when history or working returns are unavailable', async () => {
    io.isTauri.mockReturnValue(true);
    io.history.mockRejectedValue(new Error('history unavailable'));
    io.working.mockResolvedValue(false);
    expect(await loadAlphalistWorkspace()).toEqual({
      ...snapshot, access, profiles, hiddenSawtFilingIds: ['hidden'], loadFailed: false, filingSyncFailed: true
    });
    expect(io.sync).toHaveBeenCalledTimes(1);
    expect(io.external).not.toHaveBeenCalled();
  });

  it('returns the original snapshot after a sync defect or failed write', async () => {
    const fallback = { ...snapshot, access, profiles, loadFailed: false, filingSyncFailed: true };
    io.sync.mockImplementationOnce(() => { throw new Error('bad record'); });
    expect(await loadAlphalistWorkspace()).toEqual(fallback);
    const next = { ...workspace };
    io.sync.mockReturnValue({ workspace: next, hiddenSawtFilingIds: [] });
    io.persist.mockRejectedValue(new Error('revision mismatch'));
    expect(await loadAlphalistWorkspace()).toEqual(fallback);
    expect(io.persist).toHaveBeenCalledExactlyOnceWith(next, 'old');
  });
});

describe('annual remittance review', () => {
  const filing: Filing = { id: 'filing', profileId: employer.id, form: '1604C', year: 2018, month: 12, amended: false };

  it.each([{ form: '0619E' }, { profileId: 'other' }, { month: 11 }, { year: 2017 }])('rejects ineligible filing %j before I/O', async invalid => {
    await expect(loadAnnualRemittanceReview({ ...filing, ...invalid }, employer)).rejects.toThrow(
      'Select an annual 1604-C or 1604-E filing from 2018 or later.'
    );
    expect(io.profiles).not.toHaveBeenCalled();
  });

  it.each(['1604C', '1604E'])('loads and dispatches %s with the padded branch and annual period', async form => {
    const rows = [{ id: 'review' }];
    io.compensation.mockResolvedValue(rows);
    io.expanded.mockResolvedValue(rows);
    expect(await loadAnnualRemittanceReview({ ...filing, form }, employer)).toEqual({ form, rows });
    const context = {
      returnPeriod: '2018', tin: employer.tin, branch: '00001',
      values: { [annualYear]: '2018' }, formCode: form === '1604C' ? '1604C' : '1604Ev2018'
    };
    if (form === '1604C') expect(io.compensation).toHaveBeenCalledExactlyOnceWith(context, profiles);
    else expect(io.expanded).toHaveBeenCalledExactlyOnceWith(context, profiles, true);
  });

  it('propagates the original adapter rejection', async () => {
    const rejection = { message: 'storage offline' };
    io.profiles.mockRejectedValue(rejection);
    await expect(loadAnnualRemittanceReview(filing, employer)).rejects.toBe(rejection);
  });
});

describe('individual filing sources', () => {
  it('still supplies external filings when native history fails', async () => {
    io.isTauri.mockReturnValue(true);
    io.history.mockRejectedValue(new Error('history unavailable'));
    io.external.mockReturnValue([{ id: 'external-only' }]);
    const result = await loadAlphalistWorkspace();
    expect(result.filingSyncFailed).toBe(true);
    expect(io.sync.mock.calls[0][1]).toEqual([{ id: 'external-only' }]);
  });

  it('retains native history when working returns are unavailable', async () => {
    io.isTauri.mockReturnValue(true);
    io.history.mockResolvedValue([{ id: 'history-1' }]);
    io.working.mockResolvedValue(false);
    const result = await loadAlphalistWorkspace();
    expect(result.filingSyncFailed).toBe(true);
    expect(io.sync.mock.calls[0][1]).toEqual([{ id: 'history-1', sawtSourceId: 'return:copy-1' }]);
    expect(io.external).not.toHaveBeenCalled();
  });
});

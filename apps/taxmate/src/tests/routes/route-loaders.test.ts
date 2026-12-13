import { beforeEach, expect, it, vi } from 'vitest';
import { ssr } from '../../routes/+layout';
import { vatDirectoryData } from '#lib/vat-relief/routes.ts';

const api = vi.hoisted(() => ({
	readTaxpayerProfiles: vi.fn(), loadCreatedReturns: vi.fn(), loadTinLibrarySnapshot: vi.fn(),
	loadWorkspaceWithProfiles: vi.fn(), loadAlphalistWorkspace: vi.fn(), loadEbirformsList: vi.fn()
}));
vi.mock('#lib/ebirforms/ebirforms-workspace.svelte.ts', () => ({ ebirformsWorkspace: api }));
vi.mock('#lib/ebirforms/list-data.ts', () => ({ ebirformsListData: 'taxmate:ebirforms-list', loadEbirformsList: api.loadEbirformsList }));
vi.mock('#lib/alphalist/workspace-data.ts', () => ({ loadAlphalistWorkspace: api.loadAlphalistWorkspace }));
vi.mock('#lib/vat-relief/storage.ts', () => ({ loadWorkspaceWithProfiles: api.loadWorkspaceWithProfiles }));
vi.mock('#lib/profiles/tin-library.ts', () => ({ loadTinLibrarySnapshot: api.loadTinLibrarySnapshot }));

type Event = { depends: ReturnType<typeof vi.fn>; params: { id: string } };
const pages = import.meta.glob<{ load: (event: Event) => unknown }>('../../routes/**/*.ts');
async function load(path: string) {
	const event = { depends: vi.fn(), params: { id: 'owner' } };
	const module = await pages['../../routes/' + path + '.ts']();
	const value = await module.load(event);
	return { value, dependencies: event.depends.mock.calls.flat() };
}
beforeEach(() => vi.resetAllMocks());
it('uses the client-side app shell', () => expect(ssr).toBe(false));

it.each([
	['+page', 'directory'], ['taxpayers/new/+page', 'profile-new'], ['taxpayers/[id]/+page', 'profile-details'],
	['taxpayers/[id]/edit/+page', 'profile-edit'],
	['taxpayers/[id]/filings/+page', 'filings'],
	...['filings', 'taxpayers/[id]/filings'].flatMap(base => [
		[base + '/[filingId]/+page', 'detail'],
		[base + '/[filingId]/records/new/+page', 'record-new'], [base + '/[filingId]/records/[recordId]/edit/+page', 'record-edit']
	])
])('selects %s as %s', async (path, screen) => {
	expect(await load('alphalist/' + path)).toEqual({ value: { alphaScreen: screen }, dependencies: [] });
});
it.each([
	['filings', '/alphalist'], ['filings/new', '/alphalist'],
	['taxpayers/[id]/filings/new', '/alphalist/taxpayers/owner/filings']
])('redirects legacy filing route %s', async (base, location) => {
	await expect(load('alphalist/' + base + '/+page')).rejects.toMatchObject({ status: 308, location });
});
it('provides the Alphalist workspace through its owning layout', async () => {
	api.loadAlphalistWorkspace.mockResolvedValue('workspace');
	expect((await load('alphalist/+layout')).value).toEqual({ alphalist: 'workspace' });
});
it.each([['+page', {}], ['[id]/forms/+page', { taxpayerId: 'owner' }]])('exposes list data from %s', async (path, fields) => {
	api.loadEbirformsList.mockResolvedValue('list-data');
	expect(await load('ebirforms/taxpayers/' + path)).toEqual({ dependencies: ['taxmate:ebirforms-list'], value: { ...fields, list: 'list-data' } });
});
it('loads and recovers the VAT directory', async () => {
	const path = 'vat-relief/+page';
	api.loadWorkspaceWithProfiles.mockResolvedValue({ workspace: { owners: ['owner'] }, profiles: ['profile'] });
	expect(await load(path)).toEqual({ dependencies: [vatDirectoryData], value: { directory: { owners: ['owner'], profiles: ['profile'], error: null } } });
	expect(api.loadCreatedReturns).toHaveBeenCalledOnce();
	api.loadCreatedReturns.mockRejectedValue(Error('history unavailable'));
	expect((await load(path)).value).toMatchObject({ directory: { owners: [], profiles: [], error: expect.any(String) } });
});
it('finds the matching VAT taxpayer and preserves load errors', async () => {
	const path = 'vat-relief/taxpayers/[id]/+page';
	const profiles = [{ id: 'other' }, { id: 'owner', name: 'profile' }];
	const owners = [{ id: 'other' }, { id: 'owner', name: 'owner' }];
	api.loadWorkspaceWithProfiles.mockResolvedValue({ workspace: { owners }, profiles });
	expect(await load(path)).toEqual({ dependencies: ['taxmate:vat-relief-taxpayer'], value: { profile: profiles[1], owner: owners[1], profileError: null } });
	for (const cause of ['storage error', Error('storage error')]) {
		api.loadWorkspaceWithProfiles.mockRejectedValue(cause);
		expect((await load(path)).value).toEqual({ profile: undefined, owner: undefined, profileError: 'storage error' });
	}
});
it('preserves successful TIN library data and its two recovery paths', async () => {
	const path = 'tin-library/+page';
	const profileResult = { profiles: ['person'], error: null };
	api.readTaxpayerProfiles.mockResolvedValue(profileResult);
	api.loadTinLibrarySnapshot.mockResolvedValue({ entries: ['entry'], baseline: 1 });
	expect(await load(path)).toEqual({ dependencies: ['taxmate:tin-library'], value: { library: { profileResult, entries: ['entry'], baseline: 1, error: '' } } });
	expect(api.loadTinLibrarySnapshot).toHaveBeenCalledWith({ profiles: ['person'] });
	api.loadTinLibrarySnapshot.mockRejectedValue('snapshot error');
	expect((await load(path)).value).toEqual({ library: { profileResult, entries: [], baseline: null, error: 'snapshot error' } });
	api.loadTinLibrarySnapshot.mockResolvedValue(null);
	expect((await load(path)).value).toEqual({ library: { profileResult, entries: [], baseline: null, error: expect.stringContaining('TypeError') } });
	const failed = { profiles: [], error: { message: 'profile error' } };
	api.readTaxpayerProfiles.mockResolvedValue(failed);
	expect((await load(path)).value).toEqual({ library: { profileResult: failed, entries: [], baseline: null, error: 'profile error' } });
	expect(api.loadTinLibrarySnapshot).toHaveBeenCalledTimes(3);
});

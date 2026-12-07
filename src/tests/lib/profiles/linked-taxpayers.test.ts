import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TaxpayerProfile } from '$lib/profiles/profile';
import { alphaProfile, alphaSnapshot, linkAlphalist, linkRelief, reliefOwner, saveAlphaTaxpayer, reliefTaxpayerProfile, type ReliefWorkspace } from '$lib/profiles/linked-taxpayers';
import { alphaRecipients, blankTinEntry, collectTinEntries, importTinEntries, loadTinLibrary, saveTinEntry } from '$lib/profiles/tin-library';
import { emptyWorkspace } from '$lib/alphalist/lib/domain';
import { exportDat } from '$lib/alphalist/lib/dat';
import { parseBackup } from '$lib/vat-relief/relief.js';

const stores = vi.hoisted(() => ({ profiles: [] as TaxpayerProfile[], library: [] as unknown[], writes: 0 }));
vi.mock('$lib/tauri/profile-store', () => ({ createProfileStoreClient: () => ({
	load: async () => structuredClone(stores.profiles),
	save: async (p: TaxpayerProfile) => { stores.profiles = stores.profiles.filter(x => x.id !== p.id).concat(p); return { profile: p, path: '' }; }
}) }));
vi.mock('$lib/tauri/suite-workspaces', () => ({
	readSuiteWorkspace: async (kind: string) => kind === 'tin-library' ? stores.library : null,
	writeSuiteWorkspace: async (_kind: string, data: unknown[]) => { stores.library = data; stores.writes++; }
}));
const shared: TaxpayerProfile = {
	id: 'legacy-file-id', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'CURRENT NAME', taxpayerClassification: 'N', rdoCode: '17A',
	address: 'STREET', address2: 'CITY', zipCode: '1000', contactNumber: '123', email: 'test@example.com', category: 'P'
};
beforeEach(() => { stores.profiles = [structuredClone(shared)]; stores.library = []; stores.writes = 0; });

describe('shared taxpayer identity', () => {
	it('omits incomplete unused taxpayers from module snapshots but requires complete filing ownership', () => {
		const data = { ...emptyWorkspace(), profiles: [alphaProfile(shared), alphaProfile({ ...shared, id: 'incomplete', rdoCode: '' })] };
		expect(alphaSnapshot(data).profiles).toHaveLength(1);
		expect(data.profiles).toHaveLength(2);
		expect(() => alphaSnapshot({ ...data, filings: [{ id: 'f', profileId: 'incomplete', form: '1601EQ', year: 2026, month: 3, amended: false }] })).toThrow('Shared taxpayers');
	});
	it('preserves the branch when editing a historical VAT taxpayer', () => {
		expect(reliefTaxpayerProfile(reliefOwner(shared)).branchCode).toBe('00008');
	});
	it('rejects identity changes through a module profile editor', async () => {
		await expect(saveAlphaTaxpayer({ ...alphaProfile(shared), branch: '0009' })).rejects.toThrow('shared Taxpayers');
		expect(stores.profiles).toEqual([shared]);
	});
	it('maps source agent IDs to the existing taxpayer without overwriting current details', async () => {
		const old = { ...alphaProfile(shared), id: 'old-agent', name: 'OLD NAME', signatory: 'SIGNER' };
		const filing = { id: 'filing', profileId: old.id, form: '1601EQ', year: 2026, month: 3, amended: false };
		const result = await linkAlphalist({ ...emptyWorkspace(), profiles: [old], filings: [filing] }, true);
		expect(result.profiles).toHaveLength(1);
		expect(result.profiles[0]).toMatchObject({ id: shared.id, name: shared.taxpayerName, branch: '0008', signatory: 'SIGNER', rdo: '17A' });
		expect(result.filings[0].profileId).toBe(shared.id);
		expect(stores.profiles).toEqual([shared]);
	});
	it('maps branchless saved VAT taxpayers to a unique existing taxpayer and remaps month keys', async () => {
		const old = { ...reliefOwner(shared), id: 'a'.repeat(36), registered: 'OLD NAME', start: '4' };
		delete old.branch;
		const source: ReliefWorkspace = { version: 1, owners: [old], months: { [`${old.id}:2026-03:S`]: { rows: [], noncreditable: '0.00', archived: true } } };
		const result = await linkRelief(source);
		expect(result.owners).toHaveLength(1);
		expect(result.owners[0]).toMatchObject({ id: shared.id, registered: 'CURRENT NAME', start: '4', branch: '00008' });
		expect(result.months[`${shared.id}:2026-03:S`].archived).toBe(true);
		expect(parseBackup(JSON.stringify(result))).toEqual(result);
	});
	it('rejects ambiguous branchless saved VAT taxpayers and preserves both branches', async () => {
		stores.profiles.push({ ...shared, id: 'branch2', branchCode: '00009' });
		const old = { ...reliefOwner(shared), id: 'old-vat' }; delete old.branch;
		await expect(linkRelief({ version: 1, owners: [old], months: {} })).rejects.toThrow('multiple branches');
		expect(stores.profiles).toHaveLength(2);
	});
	it('keeps shared profile details that the source editor does not own', async () => {
		await saveAlphaTaxpayer({ ...alphaProfile(shared), name: 'UPDATED NAME' });
		expect(stores.profiles[0]).toMatchObject({ taxpayerName: 'UPDATED NAME', address: 'STREET', address2: 'CITY', email: shared.email, branchCode: '00008' });
	});
	it('keeps orphan filing snapshots without recreating a deleted shared taxpayer', async () => {
		stores.profiles = [];
		const old = alphaProfile(shared);
		const result = await linkAlphalist({ ...emptyWorkspace(), profiles: [old], filings: [{ id: 'f', profileId: old.id, form: '1601EQ', year: 2026, month: 3, amended: false }] });
		expect(result.profiles).toEqual([old]);
		expect(stores.profiles).toEqual([]);
	});
	it('never truncates a five-significant-digit branch for legacy DAT', () => {
		const p = alphaProfile({ ...shared, branchCode: '12345' });
		expect(p.branch).toBe('12345');
		expect(() => exportDat({ id: 'f', profileId: p.id, form: '1601EQ', year: 2026, month: 3, amended: false }, p,
			[{ id: 'row', filingId: 'f', schedule: 'D1', values: { tin: '999002222', branch_code: '0000', registered_name: 'PAYEE', atc_code: 'WI010', income_payment: '1000', tax_rate: '2', actual_amt_wthld: '20' } }])).toThrow('four-digit');
	});
});

describe('shared TIN Library', () => {
	it('deduplicates branch padding across source modules and retains certificate metadata', () => {
		const alpha = { ...emptyWorkspace(), recipients: [{ id: 'payee', values: { tin: '999002222', branch_code: '0000', registered_name: 'PAYEE', certificate_address: 'ADDRESS', certificate_birth_date: '1990-01-02' } }] };
		const relief: ReliefWorkspace = { version: 1, owners: [], months: { 'owner:2026-03:S': { archived: false, noncreditable: '0', rows: [{ id: 'row', tin: '999002222', registered: 'PAYEE', taxable: '100' }] } } };
		const entries = collectTinEntries(alpha, relief);
		expect(entries).toHaveLength(1);
		expect(entries[0].sources).toEqual(['Alphalist', 'VAT Relief']);
		expect(alphaRecipients(entries)[0].values).toMatchObject({ branch_code: '0000', certificate_address: 'ADDRESS', certificate_birth_date: '1990-01-02' });
	});
	it('collects known VAT counterparty branches as distinct TIN Library records', () => {
		const relief: ReliefWorkspace = { version: 1, owners: [], months: {
			'owner:2026-03:S': { archived: false, noncreditable: '0', rows: [
				{ id: 'one', tin: '999002222', branch: '00017', registered: 'PAYEE', address1: 'FIRST BRANCH' },
				{ id: 'two', tin: '999002222', branch: '00018', registered: 'PAYEE', address1: 'SECOND BRANCH' }
			] }
		} };
		const entries = collectTinEntries(null, relief);
		expect(entries.map(({ id, address }) => ({ id, address }))).toEqual([
			{ id: '999002222:00017', address: 'FIRST BRANCH' },
			{ id: '999002222:00018', address: 'SECOND BRANCH' }
		]);
	});
	it('manual edits override defaults without modifying historical entry values', async () => {
		const alpha = { ...emptyWorkspace(), entries: [{ id: 'entry', filingId: 'f', schedule: 'D1', values: { tin: '999002222', branch_code: '0000', registered_name: 'OLD NAME', certificate_address: 'OLD ADDRESS' } }] };
		await saveTinEntry({ ...blankTinEntry(), tin: '999002222', branch: '0000', name: 'NEW NAME' });
		const entries = await loadTinLibrary({ alpha });
		expect(entries.find(entry => entry.tin === '999002222')).toMatchObject({ name: 'NEW NAME', address: '' });
		expect(alpha.entries[0].values.registered_name).toBe('OLD NAME');
	});
	it('validates the entire backup before writing any directory entries', async () => {
		await expect(importTinEntries([{ ...blankTinEntry(), tin: '999002222', name: 'VALID' }, { ...blankTinEntry(), tin: 'invalid', name: 'INVALID' }])).rejects.toThrow();
		expect(stores.writes).toBe(0);
		expect(stores.library).toEqual([]);
	});
});

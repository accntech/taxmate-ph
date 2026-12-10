import { z } from 'zod';
import { readSuiteWorkspace, readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '$lib/tauri/suite-workspaces';
import { createProfileStoreClient } from '$lib/tauri/profile-store';
import type { Workspace } from '$lib/alphalist/lib/domain';
import type { ReliefWorkspace } from './linked-taxpayers';
import type { TaxpayerProfile } from './profile';

const entrySchema = z.object({
	id: z.string(), tin: z.string().regex(/^\d{9}$/), branch: z.string().regex(/^\d{3,5}$/),
	name: z.string().max(500), lastName: z.string().max(500), firstName: z.string().max(500), middleName: z.string().max(500),
	address: z.string().max(500), address2: z.string().max(500), birthDate: z.string().max(10),
	sources: z.array(z.string())
});
export type TinEntry = z.infer<typeof entrySchema>;
export const tinKey = (tin: string, branch = '00000') => `${tin}:${branch.padStart(5, '0')}`;
export const blankTinEntry = (): TinEntry => ({ id: '', tin: '', branch: '00000', name: '', lastName: '', firstName: '', middleName: '', address: '', address2: '', birthDate: '', sources: [] });
export const tinName = (entry: TinEntry) => entry.name || [entry.lastName, entry.firstName, entry.middleName].filter(Boolean).join(', ');

export function collectTinEntries(alpha: Workspace | null, relief: ReliefWorkspace | null, manual: TinEntry[] = []): TinEntry[] {
	const entries = new Map<string, TinEntry>();
	function add(value: Partial<TinEntry>, source: string) {
		if (!/^\d{9}$/.test(value.tin ?? '')) return;
		const candidate = { ...blankTinEntry(), ...value };
		candidate.branch = candidate.branch.padStart(5, '0');
		candidate.id = tinKey(candidate.tin, candidate.branch);
		const previous = entries.get(candidate.id);
		const merged = { ...candidate };
		if (previous && source !== 'TIN Library') for (const key of ['name', 'lastName', 'firstName', 'middleName', 'address', 'address2', 'birthDate'] as const) merged[key] = candidate[key] || previous[key];
		merged.sources = [...new Set([...(previous?.sources ?? []), ...candidate.sources, source])];
		entries.set(candidate.id, merged);
	}
	for (const p of alpha?.profiles ?? []) add({ tin: p.tin, branch: p.branch, name: p.classification === 'N' ? p.name : '', lastName: p.lastName, firstName: p.firstName, middleName: p.middleName, address: p.address }, 'Alphalist');
	for (const row of [...(alpha?.entries ?? []), ...(alpha?.recipients ?? [])]) {
		const v = row.values;
		add({ tin: v.tin, branch: v.branch_code || '00000', name: v.registered_name || '', lastName: v.last_name || '', firstName: v.first_name || '', middleName: v.middle_name || '', address: v.certificate_address || v.address || '', birthDate: v.certificate_birth_date || v.birth_date || '' }, 'Alphalist');
	}
	for (const p of relief?.owners ?? []) add({ tin: p.tin, branch: p.branch ?? '00000', name: p.registered, lastName: p.last, firstName: p.first, middleName: p.middle, address: p.address1, address2: p.address2 }, 'VAT Relief');
	for (const month of Object.values(relief?.months ?? {})) for (const v of month.rows) add({ tin: v.tin, branch: v.branch || '00000', name: v.registered || '', lastName: v.last || '', firstName: v.first || '', middleName: v.middle || '', address: v.address1 || '', address2: v.address2 || '' }, 'VAT Relief');
	for (const entry of manual) add(entry, entry.sources.includes('Taxpayers') ? 'Taxpayers' : 'TIN Library');
	return [...entries.values()].sort((a, b) => tinName(a).localeCompare(tinName(b)) || a.id.localeCompare(b.id));
}

type TinLibrarySources = { alpha?: Workspace; relief?: ReliefWorkspace; profiles?: readonly TaxpayerProfile[] };
export type TinLibraryBaseline = { entries: TinEntry[]; revision: string };

export async function loadTinLibrary(overrides: TinLibrarySources = {}): Promise<TinEntry[]> {
	return (await loadTinLibrarySnapshot(overrides)).entries;
}

export async function loadTinLibrarySnapshot(overrides: TinLibrarySources = {}) {
	const [alpha, relief, { data: manual, revision }, profiles] = await Promise.all([
		overrides.alpha ?? readSuiteWorkspace<Workspace>('alphalist'),
		overrides.relief ?? readSuiteWorkspace<ReliefWorkspace>('vat-relief'),
		readSuiteWorkspaceSnapshot<unknown>('tin-library'), overrides.profiles ?? createProfileStoreClient().load()
	]);
	const custom = z.array(entrySchema).parse(manual ?? []);
	const taxpayers: TinEntry[] = profiles.map(p => {
		const names = p.taxpayerName.split(',').map(value => value.trim());
		return { ...blankTinEntry(), id: p.id, tin: p.tin1 + p.tin2 + p.tin3, branch: p.branchCode,
			name: p.taxpayerClassification === 'I' ? '' : p.taxpayerName,
			lastName: p.taxpayerClassification === 'I' ? names[0] ?? '' : '', firstName: p.taxpayerClassification === 'I' ? names[1] ?? '' : '', middleName: p.taxpayerClassification === 'I' ? names[2] ?? '' : '',
			address: p.address, address2: p.address2, sources: ['Taxpayers'] };
	});
	return {
		entries: collectTinEntries(alpha, relief, [...taxpayers, ...custom]),
		baseline: { entries: custom, revision }
	};
}

export async function saveTinEntry(input: TinEntry, baseline: TinLibraryBaseline): Promise<void> {
	const entry = entrySchema.parse({ ...input, id: tinKey(input.tin, input.branch), branch: input.branch.padStart(5, '0'), sources: ['TIN Library'] });
	if (!tinName(entry).trim() || entry.tin === '000000000') throw new Error('Enter a name and a nonzero nine-digit TIN.');
	const updated = [...baseline.entries.filter(item => item.id !== entry.id), entry];
	await writeSuiteWorkspace('tin-library', updated, baseline.revision);
}

export function alphaRecipients(entries: TinEntry[]): Workspace['recipients'] {
	return entries.filter(entry => Number(entry.branch) <= 9999).map(entry => ({ id: entry.id, values: {
		tin: entry.tin, branch_code: String(Number(entry.branch)).padStart(4, '0'), registered_name: entry.name,
		last_name: entry.lastName, first_name: entry.firstName, middle_name: entry.middleName,
		certificate_address: [entry.address, entry.address2].filter(Boolean).join(', '), certificate_birth_date: entry.birthDate
	} }));
}

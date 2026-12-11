import { z } from 'zod';
import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { readSuiteWorkspace, readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '#lib/tauri/suite-workspaces.ts';
import { createProfileStoreClient } from '#lib/tauri/profile-store.ts';
import type { Workspace } from '#lib/alphalist/lib/domain.ts';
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

export function loadTinLibrary(overrides: TinLibrarySources = {}): Promise<TinEntry[]> {
	return runPromiseWithCause(Effect.map(readTinLibrary(overrides), snapshot => snapshot.entries));
}

export function loadTinLibrarySnapshot(overrides: TinLibrarySources = {}) {
	return runPromiseWithCause(readTinLibrary(overrides));
}

function readTinLibrary(overrides: TinLibrarySources) {
	return Effect.gen(function* () {
		const [alpha, relief, { data: manual, revision }, profiles] = yield* Effect.tryPromise(() => Promise.all([
			overrides.alpha ?? readSuiteWorkspace<Workspace>('alphalist'),
			overrides.relief ?? readSuiteWorkspace<ReliefWorkspace>('vat-relief'),
			readSuiteWorkspaceSnapshot<unknown>('tin-library'),
			overrides.profiles ?? createProfileStoreClient().load()
		]));
		return yield* Effect.try(() => {
			const custom = z.array(entrySchema).parse(manual ?? []);
			return {
				entries: collectTinEntries(alpha, relief, [...profiles.map(profileTinEntry), ...custom]),
				baseline: { entries: custom, revision }
			};
		});
	});
}

function profileTinEntry(profile: TaxpayerProfile): TinEntry {
	const individual = profile.taxpayerClassification === 'I';
	const [lastName = '', firstName = '', middleName = ''] = profile.taxpayerName.split(',').map(value => value.trim());
	return {
		...blankTinEntry(),
		id: profile.id, tin: profile.tin1 + profile.tin2 + profile.tin3, branch: profile.branchCode,
		name: individual ? '' : profile.taxpayerName,
		lastName: individual ? lastName : '', firstName: individual ? firstName : '', middleName: individual ? middleName : '',
		address: profile.address, address2: profile.address2, sources: ['Taxpayers']
	};
}

export function saveTinEntry(input: TinEntry, baseline: TinLibraryBaseline): Promise<void> {
	return runPromiseWithCause(Effect.asVoid(Effect.gen(function* () {
		const updated = yield* Effect.try(() => {
			const entry = entrySchema.parse({
				...input, id: tinKey(input.tin, input.branch), branch: input.branch.padStart(5, '0'), sources: ['TIN Library']
			});
			if (!tinName(entry).trim() || entry.tin === '000000000') throw new Error('Enter a name and a nonzero nine-digit TIN.');
			return [...baseline.entries.filter(item => item.id !== entry.id), entry];
		});
		return yield* Effect.tryPromise(() => writeSuiteWorkspace('tin-library', updated, baseline.revision));
	})));
}

export function alphaRecipients(entries: TinEntry[]): Workspace['recipients'] {
	return entries.filter(entry => Number(entry.branch) <= 9999).map(entry => ({ id: entry.id, values: {
		tin: entry.tin, branch_code: String(Number(entry.branch)).padStart(4, '0'), registered_name: entry.name,
		last_name: entry.lastName, first_name: entry.firstName, middle_name: entry.middleName,
		certificate_address: [entry.address, entry.address2].filter(Boolean).join(', '), certificate_birth_date: entry.birthDate
	} }));
}

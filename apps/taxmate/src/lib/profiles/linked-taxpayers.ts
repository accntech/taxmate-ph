import * as Effect from 'effect/Effect';
import { parseWorkspace, profileSchema, type Profile, type Workspace } from '#lib/alphalist/lib/domain.ts';
import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { createProfileStoreClient } from '#lib/tauri/profile-store.ts';
import { normalizeTinParts, type TaxpayerProfile } from './profile';

export type ReliefOwner = {
	id: string; tin: string; registered: string; last: string; first: string; middle: string;
	trade: string; address1: string; address2: string; rdo: string; start: string; branch?: string;
};
export type ReliefRow = Record<string, string>;
export type ReliefWorkspace = {
	version: number; owners: ReliefOwner[];
	months: Record<string, { rows: (ReliefRow & { id: string })[]; archived: boolean; noncreditable: string }>;
};
const tinOf = (p: TaxpayerProfile) => p.tin1 + p.tin2 + p.tin3;
const identity = (tin: string, branch = '0') => tin + branch.padStart(5, '0');
const blank = (tin: string, branch = '00000'): TaxpayerProfile => ({
	id: identity(tin, branch), tin1: tin.slice(0, 3), tin2: tin.slice(3, 6), tin3: tin.slice(6),
	branchCode: branch.padStart(5, '0'), taxpayerName: '', rdoCode: '', address: '', address2: '',
	zipCode: '', contactNumber: '', category: 'P', email: ''
});

export function alphaProfile(p: TaxpayerProfile, previous?: Profile): Profile {
	const branch = String(Number(p.branchCode || 0)).padStart(4, '0');
	const individual = p.taxpayerClassification === 'I';
	const names = p.taxpayerName.split(',').map(part => part.trim());
	return {
		id: p.id, tin: tinOf(p), branch, name: p.taxpayerName, rdo: p.rdoCode,
		classification: individual ? 'I' : 'N', address: [p.address, p.address2].filter(Boolean).join(', '),
		phone: p.contactNumber, signatory: previous?.signatory ?? '',
		lastName: individual ? names[0] ?? '' : '', firstName: individual ? names[1] ?? '' : '',
		middleName: individual ? names[2] ?? '' : ''
	};
}

export function alphaTaxpayerProfile(p: Profile): TaxpayerProfile {
	const name = p.classification === 'I' && p.lastName && p.firstName
		? [p.lastName, p.firstName, p.middleName].filter(Boolean).join(', ')
		: p.name;
	return {
		...blank(p.tin, p.branch), taxpayerName: name, taxpayerClassification: p.classification,
		rdoCode: p.rdo, address: p.address, contactNumber: p.phone
	};
}

export function reliefOwner(p: TaxpayerProfile, previous?: ReliefOwner): ReliefOwner {
	const individual = p.taxpayerClassification === 'I';
	const names = p.taxpayerName.split(',').map(part => part.trim());
	return {
		id: p.id, tin: tinOf(p), branch: p.branchCode, registered: individual ? '' : p.taxpayerName,
		last: individual ? names[0] ?? '' : '', first: individual ? names[1] ?? '' : '', middle: individual ? names[2] ?? '' : '',
		trade: p.tradeName ?? '', address1: p.address, address2: p.address2,
		rdo: p.rdoCode, start: previous?.start ?? '1'
	};
}

function findAlphaTaxpayer(profiles: TaxpayerProfile[], profile: Profile) {
	const profileIdentity = identity(profile.tin, profile.branch);
	return profiles.find(item => item.id === profile.id || normalizeTinParts(item) === profileIdentity);
}

export function saveAlphaTaxpayer(p: Profile): Promise<string> {
	return runPromiseWithCause(saveAlphaTaxpayerEffect(p));
}

function saveAlphaTaxpayerEffect(p: Profile) {
	return Effect.gen(function* () {
		const client = yield* Effect.try(createProfileStoreClient);
		const profiles = yield* Effect.tryPromise(() => client.load());
		const next = yield* Effect.try(() => {
			const existing = findAlphaTaxpayer(profiles, p);
			if (existing && normalizeTinParts(existing) !== identity(p.tin, p.branch)) {
				throw new Error('Change the taxpayer TIN or branch in the shared Taxpayers screen.');
			}
			const addressUnchanged = existing && [existing.address, existing.address2].filter(Boolean).join(', ') === p.address;
			return { ...(existing ?? blank(p.tin, p.branch)), taxpayerName: p.name,
				rdoCode: p.rdo, address: addressUnchanged ? existing.address : p.address, address2: addressUnchanged ? existing.address2 : '',
				contactNumber: p.phone, taxpayerClassification: p.classification };
		});
		yield* Effect.tryPromise(() => client.save(next, profiles.find(item => item.id === next.id) ?? null));
		return next.id;
	});
}

export function reliefTaxpayerProfile(p: ReliefOwner): TaxpayerProfile {
	return { ...blank(p.tin, p.branch), taxpayerName: p.registered || [p.last, p.first, p.middle].filter(Boolean).join(', '),
		taxpayerClassification: p.registered ? 'N' : 'I', rdoCode: p.rdo, address: p.address1, address2: p.address2, tradeName: p.trade };
}

function indexAlphaTaxpayers(profiles: TaxpayerProfile[]) {
	const byId = new Map<string, number>();
	const byIdentity = new Map<string, number>();
	for (const [index, profile] of profiles.entries()) {
		const key = normalizeTinParts(profile);
		if (!byId.has(profile.id)) byId.set(profile.id, index);
		if (!byIdentity.has(key)) byIdentity.set(key, index);
	}
	return (profile: Profile, identityOnly = false): TaxpayerProfile | undefined => {
		// Like findAlphaTaxpayer, take the first match in storage order across both keys.
		const idIndex = identityOnly ? profiles.length : byId.get(profile.id) ?? profiles.length;
		const tinIndex = byIdentity.get(identity(profile.tin, profile.branch)) ?? profiles.length;
		return profiles[Math.min(idIndex, tinIndex)];
	};
}

// Several historical IDs can resolve to one shared profile. Keep the first snapshot.
function firstSnapshotByTarget<T extends { id: string }>(records: T[], mapping: ReadonlyMap<string, string>) {
	const snapshots = new Map<string, T>();
	for (const record of records) {
		const target = mapping.get(record.id);
		if (target !== undefined && !snapshots.has(target)) snapshots.set(target, record);
	}
	return snapshots;
}

// Imports retain filing ownership by remapping source IDs to the shared taxpayer ID.
// Existing shared details win over backup snapshots.
export function linkAlphalist(data: Workspace, importing = false, shared?: TaxpayerProfile[]): Promise<Workspace> {
	return runPromiseWithCause(Effect.gen(function* () {
		const loadProfiles = Effect.tryPromise(() => createProfileStoreClient().load());
		let profiles = shared ?? (yield* loadProfiles);
		let match = yield* Effect.try(() => indexAlphaTaxpayers(profiles));
		const mapping = new Map<string, string>();
		for (const p of data.profiles) {
			let found = yield* Effect.try(() => match(p));
			if (!found && importing) {
				yield* saveAlphaTaxpayerEffect(p);
				profiles = yield* loadProfiles;
				match = yield* Effect.try(() => indexAlphaTaxpayers(profiles));
				found = yield* Effect.try(() => match(p, true));
			}
			if (found) mapping.set(p.id, found.id);
		}
		return yield* Effect.try(() => remapAlphaProfiles(data, profiles, mapping));
	}));
}

function remapAlphaProfiles(data: Workspace, profiles: TaxpayerProfile[], mapping: ReadonlyMap<string, string>): Workspace {
	const snapshots = firstSnapshotByTarget(data.profiles, mapping);
	const linked = profiles.map(p => alphaProfile(p, snapshots.get(p.id)));
	const filed = new Set(data.filings.map(f => f.profileId));
	// Retain orphan snapshots for existing filings; deleting a profile never deletes its filings.
	for (const p of data.profiles) if (!mapping.has(p.id) && filed.has(p.id)) linked.push(p);
	return { ...data, profiles: linked, filings: data.filings.map(f => ({ ...f, profileId: mapping.get(f.profileId) ?? f.profileId })) };
}

export function alphaSnapshot(data: Workspace): Workspace {
	const filed = new Set(data.filings.map(f => f.profileId));
	const profiles = data.profiles.filter(profile => {
		const valid = profileSchema.safeParse(profile).success;
		if (!valid && filed.has(profile.id)) {
			throw new Error(`Complete the TIN, branch, name and RDO for ${profile.name || 'this taxpayer'} in Shared taxpayers before saving its Alphalist filings.`);
		}
		return valid;
	});
	return parseWorkspace(JSON.stringify({ ...data, profiles }));
}

export function linkRelief(data: ReliefWorkspace, profiles?: TaxpayerProfile[]): Promise<ReliefWorkspace> {
	const read = profiles == null ? Effect.tryPromise(() => createProfileStoreClient().load()) : Effect.succeed(profiles);
	return runPromiseWithCause(Effect.flatMap(read, shared => Effect.try(() => remapReliefProfiles(data, shared))));
}

function remapReliefProfiles(data: ReliefWorkspace, profiles: TaxpayerProfile[]): ReliefWorkspace {
	const byId = new Map<string, TaxpayerProfile>();
	const byTin = new Map<string, TaxpayerProfile[]>();
	for (const profile of profiles) {
		if (!byId.has(profile.id)) byId.set(profile.id, profile);
		const tin = tinOf(profile);
		const branches = byTin.get(tin);
		if (branches) branches.push(profile);
		else byTin.set(tin, [profile]);
	}

	const mapping = new Map<string, string>();
	for (const owner of data.owners) {
		let found = byId.get(owner.id);
		if (!found) {
			const candidates = byTin.get(owner.tin);
			if (!candidates) continue;
			if (owner.branch) {
				const key = identity(owner.tin, owner.branch);
				found = candidates.find(p => normalizeTinParts(p) === key);
			} else {
				if (candidates.length > 1) throw new Error(`TIN ${formatTinValue(owner.tin)} has multiple branches. The saved VAT Relief taxpayer needs a branch code.`);
				found = candidates[0];
			}
		}
		if (found) mapping.set(owner.id, found.id);
	}
	const snapshots = firstSnapshotByTarget(data.owners, mapping);
	const owners = profiles.map(p => reliefOwner(p, snapshots.get(p.id)));
	const listed = new Set<string>();
	const months: ReliefWorkspace['months'] = {};
	for (const [key, month] of Object.entries(data.months)) {
		const [id, ...period] = key.split(':');
		listed.add(id);
		const target = [mapping.get(id) ?? id, ...period].join(':');
		if (months[target]) throw new Error('Two saved listings match the same taxpayer, month, and listing type.');
		months[target] = month;
	}
	for (const p of data.owners) if (!mapping.has(p.id) && listed.has(p.id)) owners.push(p);
	return { ...data, owners, months };
}

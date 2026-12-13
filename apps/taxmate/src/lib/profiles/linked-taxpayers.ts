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

function matchReliefTaxpayer(owner: ReliefOwner, profiles: TaxpayerProfile[]): TaxpayerProfile | undefined {
	const linked = profiles.find(p => p.id === owner.id);
	if (linked) return linked;
	const candidates = profiles.filter(p => tinOf(p) === owner.tin);
	if (owner.branch) return candidates.find(p => normalizeTinParts(p) === identity(owner.tin, owner.branch));
	if (candidates.length > 1) throw new Error(`TIN ${formatTinValue(owner.tin)} has multiple branches. The saved VAT Relief taxpayer needs a branch code.`);
	return candidates[0];
}

// Imports retain filing ownership by remapping source IDs to the shared taxpayer ID.
// Existing shared details win over backup snapshots.
export function linkAlphalist(data: Workspace, importing = false): Promise<Workspace> {
	return runPromiseWithCause(Effect.gen(function* () {
		const client = yield* Effect.try(createProfileStoreClient);
		const loadProfiles = Effect.tryPromise(() => client.load());
		let profiles = yield* loadProfiles;
		const mapping = new Map<string, string>();
		for (const p of data.profiles) {
			let found = yield* Effect.try(() => findAlphaTaxpayer(profiles, p));
			if (!found && importing) {
				yield* saveAlphaTaxpayerEffect(p);
				profiles = yield* loadProfiles;
				found = yield* Effect.try(() => {
					const profileIdentity = identity(p.tin, p.branch);
					return profiles.find(item => normalizeTinParts(item) === profileIdentity);
				});
			}
			if (found) mapping.set(p.id, found.id);
		}
		return yield* Effect.try(() => remapAlphaProfiles(data, profiles, mapping));
	}));
}

function remapAlphaProfiles(data: Workspace, profiles: TaxpayerProfile[], mapping: ReadonlyMap<string, string>): Workspace {
	const linked = profiles.map(p => alphaProfile(p, data.profiles.find(old => mapping.get(old.id) === p.id)));
	// Retain orphan snapshots for existing filings; deleting a profile never deletes its filings.
	for (const p of data.profiles) if (!mapping.has(p.id) && data.filings.some(f => f.profileId === p.id)) linked.push(p);
	return { ...data, profiles: linked, filings: data.filings.map(f => ({ ...f, profileId: mapping.get(f.profileId) ?? f.profileId })) };
}

export function alphaSnapshot(data: Workspace): Workspace {
	const profiles = data.profiles.filter(profile => {
		const valid = profileSchema.safeParse(profile).success;
		if (!valid && data.filings.some(filing => filing.profileId === profile.id)) {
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
	const mapping = new Map<string, string>();
	for (const p of data.owners) {
		const found = matchReliefTaxpayer(p, profiles);
		if (found) mapping.set(p.id, found.id);
	}
	const owners = profiles.map(p => reliefOwner(p, data.owners.find(old => mapping.get(old.id) === p.id)));
	for (const p of data.owners) if (!mapping.has(p.id) && Object.keys(data.months).some(key => key.startsWith(p.id + ':'))) owners.push(p);
	const months: ReliefWorkspace['months'] = {};
	for (const [key, month] of Object.entries(data.months)) {
		const [id, ...period] = key.split(':');
		const target = [mapping.get(id) ?? id, ...period].join(':');
		if (months[target]) throw new Error('Two saved listings match the same taxpayer, month, and listing type.');
		months[target] = month;
	}
	return { ...data, owners, months };
}

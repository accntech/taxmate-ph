import { invoke, isTauri } from '@tauri-apps/api/core';
import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import { filingChecklistKey } from './suite-workspaces';
import { createEffectTransport } from './effect-invoke';

export type SavedTaxpayerProfile = TaxpayerProfile;

export type TaxpayerProfileSaveReceipt = {
	profile: SavedTaxpayerProfile;
	path: string;
	needsReview?: boolean;
};

export type ProfileStoreError = {
	message: string;
};

export type ProfileStoreClient = {
	save: (profile: SavedTaxpayerProfile, previous?: SavedTaxpayerProfile | null) => Promise<TaxpayerProfileSaveReceipt>;
	load: () => Promise<SavedTaxpayerProfile[]>;
	delete: (id: string, previous?: SavedTaxpayerProfile | null) => Promise<void>;
};

type ProfilePersistenceFailure = {
	source: 'browser';
	cause: unknown;
};

function runProfileOperation<A>(operation: Effect.Effect<A, ProfilePersistenceFailure>): Promise<A> {
	return runPromisePreservingError(Effect.mapError(operation, failure => failure.cause));
}

function browserOperation<A>(operation: () => A) {
	return Effect.try({
		try: operation,
		catch: (cause): ProfilePersistenceFailure => ({ source: 'browser', cause })
	});
}

// Same-window writes do not trigger the browser storage event.
const taxpayerChanges = new EventTarget();

export function notifyTaxpayerChange() {
	taxpayerChanges.dispatchEvent(new Event('change'));
}

export function watchTaxpayerChanges(refresh: () => void) {
	taxpayerChanges.addEventListener('change', refresh);
	return () => taxpayerChanges.removeEventListener('change', refresh);
}

function createBrowserProfileStore(): ProfileStoreClient {
	const key = 'taxmate.taxpayer-profiles.v1';
	const load = browserOperation((): SavedTaxpayerProfile[] => {
		const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
		if (!Array.isArray(data)) throw new Error('Saved taxpayer profiles could not be read.');
		return data;
	});

	function update(change: (profiles: SavedTaxpayerProfile[]) => SavedTaxpayerProfile[]) {
		return Effect.flatMap(load, profiles =>
			browserOperation(() => localStorage.setItem(key, JSON.stringify(change(profiles))))
		);
	}

	return {
		load: () => runProfileOperation(load),
		save: profile => runProfileOperation(Effect.as(
			update(profiles => profiles.filter(item => item.id !== profile.id).concat(profile)),
			{ profile, path: 'browser storage' }
		)),
		delete: id => runProfileOperation(Effect.andThen(
			update(profiles => profiles.filter(item => item.id !== id)),
			browserOperation(() => {
				localStorage.removeItem(filingChecklistKey(id));
				notifyTaxpayerChange();
			})
		))
	};
}

export function createProfileStoreClient(
	call: typeof invoke = invoke
): ProfileStoreClient {
	const hasNativeBridge = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
	if (call === invoke && !isTauri() && !hasNativeBridge && typeof localStorage !== 'undefined') {
		return createBrowserProfileStore();
	}

	const send = createEffectTransport(call);
	return {
		save: (profile, previous) => send<TaxpayerProfileSaveReceipt>('save_taxpayer_profile', { profile, ...(previous === undefined ? {} : { baseline: { previous } }) }),
		load: () => send<SavedTaxpayerProfile[]>('list_taxpayer_profiles'),
		delete: (id, previous) => {
			const result = send<void>('delete_taxpayer_profile', { id, ...(previous === undefined ? {} : { baseline: { previous } }) });
			return call === invoke ? result.then(notifyTaxpayerChange) : result;
		}
	};
}

export function formatProfileStoreError(error: unknown): string {
	return isProfileStoreError(error) || error instanceof Error ? error.message : String(error);
}

function isProfileStoreError(error: unknown): error is ProfileStoreError {
	return (
		typeof error === 'object' &&
		error !== null &&
		'message' in error &&
		typeof error.message === 'string'
	);
}

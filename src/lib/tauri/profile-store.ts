import { invoke, isTauri } from '@tauri-apps/api/core';

import type { TaxpayerProfile } from '$lib/profiles/profile';

export type SavedTaxpayerProfile = TaxpayerProfile;

export type TaxpayerProfileSaveReceipt = {
	profile: SavedTaxpayerProfile;
	path: string;
};

export type ProfileStoreError = {
	message: string;
};

export type ProfileStoreClient = {
	save: (profile: SavedTaxpayerProfile) => Promise<TaxpayerProfileSaveReceipt>;
	load: () => Promise<SavedTaxpayerProfile[]>;
	delete: (id: string) => Promise<void>;
};

export function createProfileStoreClient(
	call: typeof invoke = invoke
): ProfileStoreClient {
	const hasNativeBridge = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
	if (call === invoke && !isTauri() && !hasNativeBridge && typeof localStorage !== 'undefined') {
		const key = 'taxmate.taxpayer-profiles.v1';
		const load = (): SavedTaxpayerProfile[] => {
			const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
			if (!Array.isArray(data)) throw new Error('Saved taxpayer profiles could not be read.');
			return data;
		};
		return {
			load: async () => load(),
			save: async profile => {
				const profiles = load().filter(item => item.id !== profile.id).concat(profile);
				localStorage.setItem(key, JSON.stringify(profiles));
				return { profile, path: 'browser storage' };
			},
			delete: async id => localStorage.setItem(key, JSON.stringify(load().filter(item => item.id !== id)))
		};
	}
	return {
		save: (profile) => call<TaxpayerProfileSaveReceipt>('save_taxpayer_profile', { profile }),
		load: () => call<SavedTaxpayerProfile[]>('list_taxpayer_profiles'),
		delete: (id) => call<void>('delete_taxpayer_profile', { id })
	};
}

export function formatProfileStoreError(error: unknown): string {
	if (isProfileStoreError(error)) {
		return error.message;
	}

	if (error instanceof Error) {
		return error.message;
	}

	return String(error);
}

function isProfileStoreError(error: unknown): error is ProfileStoreError {
	return (
		typeof error === 'object' &&
		error !== null &&
		'message' in error &&
		typeof (error as { message: unknown }).message === 'string'
	);
}

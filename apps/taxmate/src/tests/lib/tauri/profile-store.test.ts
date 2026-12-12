import { invoke, isTauri } from '@tauri-apps/api/core';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
	createProfileStoreClient,
	formatProfileStoreError,
	type SavedTaxpayerProfile,
	type TaxpayerProfileSaveReceipt
} from '#lib/tauri/profile-store.ts';

vi.mock('@tauri-apps/api/core', () => ({
	invoke: vi.fn(),
	isTauri: vi.fn(() => false)
}));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const profile: SavedTaxpayerProfile = {
	id: '1234567890000',
	tin1: '123',
	tin2: '456',
	tin3: '789',
	branchCode: '0000',
	rdoCode: '040',
	taxpayerName: 'Sample Taxpayer',
	address: '123 Sample Street',
	address2: 'Barangay Example, Makati City',
	zipCode: '1200',
	contactNumber: '09171234567',
	category: 'P',
	email: 'taxpayer@example.com'
};

describe('createProfileStoreClient', () => {
	test('saves taxpayer profiles through the Tauri profile command', async () => {
		const receipt: TaxpayerProfileSaveReceipt = {
			profile,
			path: '/tmp/profile/1234567890000.xml'
		};
		const calls: unknown[] = [];
		const client = createProfileStoreClient(async <T>(...args: [string, unknown?, unknown?]) => {
			calls.push(args);

			return receipt as T;
		});

		await expect(client.save(profile)).resolves.toEqual(receipt);
		expect(calls).toEqual([['save_taxpayer_profile', { profile }]]);
	});

	test('loads taxpayer profiles through the Tauri profile command', async () => {
		const profiles = [profile];
		const calls: unknown[] = [];
		const client = createProfileStoreClient(async <T>(...args: [string, unknown?, unknown?]) => {
			calls.push(args);

			return profiles as T;
		});

		await expect(client.load()).resolves.toEqual(profiles);
		expect(calls).toEqual([['list_taxpayer_profiles']]);
	});

	test('preserves a native delete rejection and attempts the write once', async () => {
		const failure = { message: 'cannot delete' };
		const call = vi.fn(async () => { throw failure; });

		await expect(createProfileStoreClient(call).delete(profile.id)).rejects.toBe(failure);
		expect(call.mock.calls).toEqual([['delete_taxpayer_profile', { id: profile.id }]]);
	});

	test('preserves a custom invocation Promise and synchronous throw', () => {
		const pending = Promise.resolve();
		const failure = new Error('custom transport threw');
		const call = vi.fn().mockReturnValueOnce(pending).mockImplementationOnce(() => { throw failure; });
		const client = createProfileStoreClient(call);

		expect(client.delete(profile.id)).toBe(pending);
		expect(() => client.delete(profile.id)).toThrow(failure);
	});

	test('uses the native bridge even when isTauri reports false', async () => {
		vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
		const getItem = vi.fn();
		vi.stubGlobal('localStorage', { getItem });
		vi.mocked(invoke).mockResolvedValueOnce([profile]);

		await expect(createProfileStoreClient().load()).resolves.toEqual([profile]);
		expect(isTauri).toHaveBeenCalledOnce();
		expect(invoke).toHaveBeenCalledExactlyOnceWith('list_taxpayer_profiles');
		expect(getItem).not.toHaveBeenCalled();
	});

	test('uses Effect-backed native writes without replacing the original rejection', async () => {
		vi.mocked(isTauri).mockReturnValueOnce(true);
		const receipt = { profile, path: 'native profile path' };
		const failure = { message: 'cannot delete' };
		vi.mocked(invoke).mockResolvedValueOnce(receipt).mockRejectedValueOnce(failure);
		const client = createProfileStoreClient();

		await expect(client.save(profile)).resolves.toBe(receipt);
		await expect(client.delete(profile.id)).rejects.toBe(failure);
		expect(vi.mocked(invoke).mock.calls).toEqual([
			['save_taxpayer_profile', { profile }],
			['delete_taxpayer_profile', { id: profile.id }]
		]);
	});

	test('loads legacy browser data, replaces a profile once, and deletes the requested ID', async () => {
		const other = { ...profile, id: 'another-id' };
		let raw = JSON.stringify([profile, other]);
		const getItem = vi.fn(() => raw);
		const setItem = vi.fn((_key: string, value: string) => { raw = value; });
		const removeItem = vi.fn();
		vi.stubGlobal('localStorage', { getItem, setItem, removeItem });
		const client = createProfileStoreClient();
		const amended = { ...profile, taxpayerName: 'Updated Name' };

		await expect(client.load()).resolves.toEqual([profile, other]);
		const save = client.save(amended);
		expect(setItem).toHaveBeenCalledExactlyOnceWith('taxmate.taxpayer-profiles.v1', JSON.stringify([other, amended]));
		await expect(save).resolves.toEqual({ profile: amended, path: 'browser storage' });
		await expect(client.delete(other.id)).resolves.toBeUndefined();
		expect(removeItem).toHaveBeenCalledExactlyOnceWith('taxmate.filing-checklist.v1.another-id');
		expect(setItem).toHaveBeenLastCalledWith('taxmate.taxpayer-profiles.v1', JSON.stringify([amended]));
		expect(setItem).toHaveBeenCalledTimes(2);
		expect(invoke).not.toHaveBeenCalled();
	});

	test.each([
		['invalid JSON', 'unparseable', SyntaxError],
		['non-array JSON', '{}', Error]
	] as const)('stops browser updates when stored profiles contain %s', async (_label, raw, errorType) => {
		const setItem = vi.fn();
		vi.stubGlobal('localStorage', { getItem: vi.fn(() => raw), setItem });
		const client = createProfileStoreClient();

		await expect(client.load()).rejects.toBeInstanceOf(errorType);
		await expect(client.save(profile)).rejects.toBeInstanceOf(errorType);
		await expect(client.delete(profile.id)).rejects.toBeInstanceOf(errorType);
		expect(setItem).not.toHaveBeenCalled();
	});
});

describe('formatProfileStoreError', () => {
	test.each([
		[{ message: 'message from Tauri' }, 'message from Tauri'],
		[new Error('message from JavaScript'), 'message from JavaScript'],
		[null, 'null'],
		['plain rejection', 'plain rejection'],
		[{ message: 12 }, '[object Object]']
	])('formats %s', (failure, expected) => {
		expect(formatProfileStoreError(failure)).toBe(expected);
	});
});

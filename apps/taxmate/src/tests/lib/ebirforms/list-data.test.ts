import { beforeEach, expect, it, vi } from 'vitest';
import { loadEbirformsList } from '#lib/ebirforms/list-data.ts';

const api = vi.hoisted(() => ({
	readTaxpayerProfiles: vi.fn(), ensureWorkingCopiesLoaded: vi.fn(), statusMessage: 'store unavailable'
}));
vi.mock('#lib/ebirforms/ebirforms-workspace.svelte.ts', () => ({ ebirformsWorkspace: api }));

beforeEach(() => { vi.resetAllMocks(); });

it.each([true, false])('starts profile and storage loads together and reports storage availability %s', async ready => {
	let finish!: (value: string) => void;
	api.readTaxpayerProfiles.mockReturnValue(new Promise(resolve => { finish = resolve; }));
	api.ensureWorkingCopiesLoaded.mockResolvedValue(ready);
	const result = loadEbirformsList();
	expect(api.readTaxpayerProfiles).toHaveBeenCalledOnce();
	expect(api.ensureWorkingCopiesLoaded).toHaveBeenCalledOnce();
	finish('profiles');
	await expect(result).resolves.toEqual({ profileResult: 'profiles', storageReady: ready, storageError: ready ? '' : api.statusMessage });
});
it('preserves list rejection identity', async () => {
	const failure = new Error('profile read');
	api.readTaxpayerProfiles.mockRejectedValue(failure);
	await expect(loadEbirformsList()).rejects.toBe(failure);
});

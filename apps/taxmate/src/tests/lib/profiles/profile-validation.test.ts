import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	ebirformsWorkspace as workspace,
	initialProfile
} from '#lib/ebirforms/ebirforms-workspace.svelte.ts';

const { save, load } = vi.hoisted(() => ({ save: vi.fn(), load: vi.fn() }));
vi.mock('#lib/tauri/profile-store.ts', () => ({
	createProfileStoreClient: () => ({ save, load }),
	notifyTaxpayerChange: vi.fn(),
	formatProfileStoreError: (error: Error) => error.message
}));

beforeEach(() => {
	save.mockReset().mockResolvedValue({ path: '/profiles/test.xml' });
	load.mockReset().mockResolvedValue([{ ...initialProfile }]);
	workspace.profiles = [{ ...initialProfile }];
	workspace.profile = { ...initialProfile };
	workspace.selectedProfileId = initialProfile.id;
});

describe('taxpayer profile save validation', () => {
	it('rejects a blank new profile without inserting or saving it', async () => {
		workspace.startNewTaxpayerProfile();
		const before = workspace.profiles.map((profile) => ({ ...profile }));
		await workspace.saveTaxpayerProfile();
		expect(save).not.toHaveBeenCalled();
		expect(workspace.profiles).toEqual(before);
		expect(workspace.selectedProfileId).toBe('');
	});

	it('rejects a TIN change that would overwrite another taxpayer file', async () => {
		const other = { ...initialProfile, id: '1244567870000', tin1: '124', tin3: '787', taxpayerName: 'Other taxpayer' };
		workspace.profiles = [{ ...initialProfile }, other];
		workspace.profile.tin1 = other.tin1;
		workspace.profile.tin3 = other.tin3;

		expect(await workspace.saveTaxpayerProfile('124-456-787-00000')).toBe(false);
		expect(save).not.toHaveBeenCalled();
		expect(workspace.profiles).toEqual([initialProfile, other]);
	});

	it('rejects an invalid update without overwriting the saved profile', async () => {
		workspace.profile.taxpayerName = '   ';
		await workspace.saveTaxpayerProfile();
		expect(save).not.toHaveBeenCalled();
		expect(workspace.profiles[0].taxpayerName).toBe(initialProfile.taxpayerName);
	});

	it.each([
		['incomplete TIN', { tin3: '78' }],
		['letters in TIN', { tin1: '12x' }],
		['all-zero TIN', { tin1: '000', tin2: '000', tin3: '000' }],
		['incomplete branch', { branchCode: '00' }],
		['missing RDO', { rdoCode: '' }],
		['malformed RDO', { rdoCode: '4x0' }],
		['placeholder RDO', { rdoCode: '000' }],
		['unknown RDO', { rdoCode: '999' }],
		['unsupported category', { category: 'X' }],
		['unsupported taxpayer size', { taxpayerSize: 'I' }],
		['nonnumeric PSIC code', { psicCode: '01AB' }],
		['malformed optional email', { email: 'name@' }],
		['email with a filename delimiter', { email: 'a#b@example.com' }],
		['malformed optional ZIP', { zipCode: '12345' }]
	])('rejects %s before saving', async (_name, fields) => {
		Object.assign(workspace.profile, fields);
		await workspace.saveTaxpayerProfile();
		expect(save).not.toHaveBeenCalled();
		expect(workspace.profiles).toEqual([initialProfile]);
	});

	it('allows correction and retry after an invalid save', async () => {
		workspace.profile.taxpayerName = '';
		await workspace.saveTaxpayerProfile();
		workspace.profile.taxpayerName = 'Updated taxpayer';
		await workspace.saveTaxpayerProfile();
		expect(save).toHaveBeenCalledTimes(1);
		expect(workspace.profiles[0].taxpayerName).toBe('Updated taxpayer');
	});

	it.each(['001', '17A', '21C', '93B', '43A', '43B', '113', '116', '132'])('saves a recognized RDO %s unchanged', async (rdoCode) => {
		workspace.profile.rdoCode = rdoCode;
		await workspace.saveTaxpayerProfile();
		expect(save).toHaveBeenCalledOnce();
		expect(workspace.profiles[0].rdoCode).toBe(rdoCode);
	});

	it('saves distinct four-character taxpayer and spouse RDO codes', async () => {
		Object.assign(workspace.profile, { rdoCode: '113a', spouse: { rdoCode: '113b' } });
		expect(await workspace.saveTaxpayerProfile()).toBe(true);
		expect(save).toHaveBeenCalledWith(expect.objectContaining({ rdoCode: '113A', spouse: { rdoCode: '113B' } }), initialProfile);
	});

	it.each(['123456788000001', '12345678800', '123abc4567890000'])(
		'rejects raw TIN %s instead of silently truncating it',
		async (rawTin) => {
			await workspace.saveTaxpayerProfile(rawTin);
			expect(save).not.toHaveBeenCalled();
			expect(workspace.profiles).toEqual([initialProfile]);
		}
	);
	it('allows a formatted TIN and a government profile with branch 00000', async () => {
		workspace.profile.category = 'G';
		workspace.profile.email = '';
		await workspace.saveTaxpayerProfile('123-456-788-00000');
		expect(save).toHaveBeenCalledTimes(1);
	});

	it('waits for an in-flight profile load before resolving another caller', async () => {
		let release!: (profiles: typeof workspace.profiles) => void;
		load.mockReturnValueOnce(
			new Promise<typeof workspace.profiles>((resolve) => {
				release = resolve;
			})
		);
		const first = workspace.loadTaxpayerProfiles();
		let secondFinished = false;
		const second = workspace.loadTaxpayerProfiles().then(() => {
			secondFinished = true;
		});
		await Promise.resolve();
		const finishedBeforeDisk = secondFinished;
		release([{ ...initialProfile, taxpayerName: 'Loaded taxpayer' }]);
		await Promise.all([first, second]);
		expect(finishedBeforeDisk).toBe(false);
		expect(load).toHaveBeenCalledTimes(1);
		expect(workspace.profiles[0].taxpayerName).toBe('Loaded taxpayer');
	});

	it('keeps a new profile as a draft when disk saving fails', async () => {
		workspace.startNewTaxpayerProfile();
		workspace.profile = { ...initialProfile, id: '', tin1: '987', tin3: '780' };
		save.mockRejectedValueOnce(new Error('Disk unavailable'));
		const result = await workspace.saveTaxpayerProfile();
		expect(result).toBe(false);
		expect(workspace.selectedProfileId).toBe('');
		expect(workspace.profiles).toEqual([initialProfile]);
		expect(workspace.profile.tin1).toBe('987');
	});

	it('saves a valid profile with optional fields left blank', async () => {
		await workspace.saveTaxpayerProfile();
		expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: initialProfile.id }), initialProfile);
	});
});

describe('taxpayer information for withholding forms', () => {
 it.each(['micro', 'small', 'medium', 'large'])(
  'saves %s size separately from individual classification and business', async (taxpayerSize) => {
   Object.assign(workspace.profile, { psicCode: '0123', taxpayerSize, lineOfBusiness: 'Accounting services', taxpayerClassification: 'N' });
   expect(await workspace.saveTaxpayerProfile()).toBe(true);
   expect(save).toHaveBeenCalledWith(expect.objectContaining({ psicCode: '0123', taxpayerSize, lineOfBusiness: 'Accounting services', taxpayerClassification: 'N' }), initialProfile);
  }
 );
 it('rejects an unsupported tax classification before saving', async () => {
  Object.assign(workspace.profile, { taxpayerClassification: 'X' });
  expect(await workspace.saveTaxpayerProfile()).toBe(false);
  expect(save).not.toHaveBeenCalled();
 });
 it('saves the business and tax classification with the taxpayer', async () => {
  Object.assign(workspace.profile, { lineOfBusiness: 'Accounting services', taxpayerClassification: 'N' });
  expect(await workspace.saveTaxpayerProfile()).toBe(true);
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ lineOfBusiness: 'Accounting services', taxpayerClassification: 'N' }), initialProfile);
 });
});

it('saves the selected legacy file when equivalent branch identities coexist', async () => {
 const first = { ...initialProfile, id: '123456788007', branchCode: '007', taxpayerName: 'First' };
 const second = { ...first, id: '1234567880007', branchCode: '0007', taxpayerName: 'Second' };
 workspace.profiles = [first, second];
 workspace.selectTaxpayerProfile(second.id);
 workspace.profile.taxpayerName = 'Updated second';
 expect(await workspace.saveTaxpayerProfile('123-456-788-0007')).toBe(true);
 expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: second.id, taxpayerName: 'Updated second', branchCode: '0007' }), second);
 expect(workspace.profiles[0]).toEqual(first);
 expect(workspace.selectedProfileId).toBe(second.id);
});

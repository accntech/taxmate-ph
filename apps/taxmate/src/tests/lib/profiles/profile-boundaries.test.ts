import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

import { emptyWorkspace } from '#lib/alphalist/lib/domain.ts';
import {
	alphaProfile,
	alphaTaxpayerProfile,
	linkAlphalist,
	linkRelief,
	reliefOwner,
	saveAlphaTaxpayer,
	type ReliefWorkspace
} from '#lib/profiles/linked-taxpayers.ts';
import { psicClassCode, psicOptionsForCode } from '#lib/profiles/psic.ts';
import { blankTinEntry, loadTinLibrarySnapshot, saveTinEntry } from '#lib/profiles/tin-library.ts';
import { formatFiveDigitBranchCode, validateTaxpayerProfile, type TaxpayerProfile } from '#lib/profiles/profile.ts';

const io = vi.hoisted(() => ({
	read: vi.fn(),
	readSnapshot: vi.fn(),
	write: vi.fn(),
	load: vi.fn(),
	save: vi.fn()
}));
vi.mock('#lib/tauri/profile-store.ts', () => ({ createProfileStoreClient: () => ({ load: io.load, save: io.save }) }));
vi.mock('#lib/tauri/suite-workspaces.ts', () => ({
	readSuiteWorkspace: io.read,
	readSuiteWorkspaceSnapshot: io.readSnapshot,
	writeSuiteWorkspace: io.write
}));

const shared: TaxpayerProfile = {
	id: 'legacy-owner', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
	taxpayerName: 'LAST, FIRST, MIDDLE', taxpayerClassification: 'I', rdoCode: '17A',
	address: 'STREET', address2: 'CITY', zipCode: '1000', contactNumber: '123',
	email: 'test@example.com', category: 'P'
};

const relief: ReliefWorkspace = { version: 1, owners: [], months: {} };

beforeEach(() => {
	vi.resetAllMocks();
	io.read.mockResolvedValue(null);
	io.readSnapshot.mockResolvedValue({ data: null, revision: 'old revision' });
	io.load.mockResolvedValue([shared]);
	io.save.mockResolvedValue({ profile: shared, path: 'test path' });
	io.write.mockResolvedValue('new revision');
});
afterEach(() => vi.useRealTimers());

describe('shared taxpayer persistence boundaries', () => {
	it('uses the supplied profile snapshot without another store read', async () => {
		const workspace = { ...emptyWorkspace(), profiles: [alphaProfile(shared)] };
		expect(await linkAlphalist(workspace, false, [])).toEqual(emptyWorkspace());
		expect(io.load).not.toHaveBeenCalled();
	});

	it('maps new individual Alphalist profile names and imports missing shared identities once', async () => {
		const input = { ...alphaProfile(shared), id: 'imported-id', name: 'OLDER NAME' };
		const converted = alphaTaxpayerProfile(input);
		expect(converted).toMatchObject({ taxpayerName: 'LAST, FIRST, MIDDLE', branchCode: '00008', taxpayerClassification: 'I' });
		io.load.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([shared]);
		const result = await linkAlphalist({ ...emptyWorkspace(), profiles: [input] }, true);
		expect(io.save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ taxpayerName: 'OLDER NAME', branchCode: '00008' }), null);
		expect(io.load).toHaveBeenCalledTimes(3);
		expect(result.profiles[0].id).toBe('legacy-owner');
	});

	it('propagates native load or save rejections without retrying or writing after a failed load', async () => {
		const failure = { message: 'native operation unavailable' };
		io.load.mockRejectedValueOnce(failure);
		await expect(saveAlphaTaxpayer(alphaProfile(shared))).rejects.toBe(failure);
		expect(io.save).not.toHaveBeenCalled();
		io.save.mockRejectedValueOnce(failure);
		await expect(saveAlphaTaxpayer(alphaProfile(shared))).rejects.toBe(failure);
		expect(io.save).toHaveBeenCalledTimes(1);
	});

	it('prefers a matching explicit VAT branch and rejects duplicate migrated listings', async () => {
		const second = { ...shared, id: 'second', branchCode: '00009' };
		const prior = { ...reliefOwner(shared), id: 'old-owner' };
		const month = { rows: [], archived: true, noncreditable: '0' };
		const source: ReliefWorkspace = {
			version: 1, owners: [prior],
			months: { 'old-owner:2026-01:S': month }
		};
		expect((await linkRelief(source, [second, shared])).months).toEqual({ 'legacy-owner:2026-01:S': month });
		expect(io.load).not.toHaveBeenCalled();
		await expect(linkRelief({
			...source, months: { ...source.months, 'legacy-owner:2026-01:S': month }
		}, [second, shared])).rejects.toThrow('Two saved listings match the same taxpayer, month, and listing type.');
	});

	it('retains a deleted taxpayer’s VAT listing and saved snapshot', async () => {
		const owner = reliefOwner(shared);
		const month = { rows: [], archived: true, noncreditable: '0' };
		const source = { version: 1, owners: [owner], months: { [`${owner.id}:2026-01:S`]: month } };
		const result = await linkRelief(source, []);
		expect(result).toEqual(source);
		expect(result.owners[0]).toBe(owner);
		expect(io.load).not.toHaveBeenCalled();
	});
});

describe('TIN Library persistence boundaries', () => {
	it('starts every original adapter in the calling turn and skips only provided sources', async () => {
		const first = loadTinLibrarySnapshot();
		expect(io.read.mock.calls).toEqual([['alphalist'], ['vat-relief']]);
		expect(io.readSnapshot).toHaveBeenCalledExactlyOnceWith('tin-library');
		expect(io.load).toHaveBeenCalledTimes(1);
		expect((await first).entries[0]).toMatchObject({ lastName: 'LAST', firstName: 'FIRST', middleName: 'MIDDLE' });

		io.read.mockClear();
		io.load.mockClear();
		await loadTinLibrarySnapshot({ alpha: emptyWorkspace(), relief, profiles: [] });
		expect(io.read).not.toHaveBeenCalled();
		expect(io.load).not.toHaveBeenCalled();
	});

	it('replaces only the selected saved TIN and passes the same workspace revision', async () => {
		const original = { ...blankTinEntry(), id: '001234563:00008', tin: '001234563', branch: '00008', name: 'old' };
		const unrelated = { ...original, id: '001234563:00009', branch: '00009' };
		const baseline = { entries: [original, unrelated], revision: 'existing revision' };
		const updated = { ...original, branch: '008', name: 'replacement' };
		await saveTinEntry(updated, baseline);
		expect(io.write).toHaveBeenCalledExactlyOnceWith('tin-library', [
			unrelated, { ...updated, branch: '00008', sources: ['TIN Library'] }
		], baseline.revision);
		expect(baseline.entries).toEqual([original, unrelated]);
	});

	it('preserves malformed workspace and write failures without partial writes', async () => {
		io.readSnapshot.mockResolvedValueOnce({ data: [{}], revision: 'invalid' });
		await expect(loadTinLibrarySnapshot()).rejects.toBeInstanceOf(ZodError);
		await expect(saveTinEntry({ ...blankTinEntry(), tin: '000000000' }, { entries: [], revision: 'invalid' }))
			.rejects.toThrow('Enter a name and a nonzero nine-digit TIN.');
		expect(io.write).not.toHaveBeenCalled();

		const failure = { message: 'stale revision' };
		io.write.mockRejectedValueOnce(failure);
		await expect(saveTinEntry({ ...blankTinEntry(), tin: '001234563', name: 'Entry' }, { entries: [], revision: 'stale' }))
			.rejects.toBe(failure);
		expect(io.write).toHaveBeenCalledTimes(1);
	});
});

it('retains old PSIC code labels and four-digit class filtering', () => {
	expect(psicClassCode(' 01111 ')).toBe('0111');
	expect(psicClassCode(' 0 ')).toBe('');
	const catalog = psicOptionsForCode();
	const known = catalog.find(entry => entry.value.length === 5)!;
	expect(psicOptionsForCode(known.value)).toBe(catalog);
	expect(psicOptionsForCode(known.value, true)[0]).toEqual({
		value: known.value, label: 'Previously saved code', secondary: known.value
	});
	expect(psicOptionsForCode(undefined, true).every(entry => entry.value.length === 4)).toBe(true);
	expect(psicOptionsForCode('old-code')[0].label).toBe('Previously saved code');
});

it('validates taxpayer type, occupation code, branch formatting and same-day birth dates', () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date(2026, 11, 10, 12));
	expect(formatFiveDigitBranchCode(' 008 ')).toBe('00008');
	expect(formatFiveDigitBranchCode(' 123456 ')).toBe(' 123456 ');
	const valid = { ...shared, birthDate: '2026-12-10', taxpayerType: 'professional', psocCode: ' 2521 ' } as const;
	expect(validateTaxpayerProfile(valid).psocCode).toBeUndefined();
	expect(validateTaxpayerProfile(valid).taxpayerType).toBeUndefined();
	expect(validateTaxpayerProfile(valid).birthDate).toBeUndefined();
	expect(validateTaxpayerProfile({
		...valid, taxpayerType: 'obsolete' as TaxpayerProfile['taxpayerType'], psocCode: '252', birthDate: '2026-12-11'
	})).toMatchObject({
		taxpayerType: 'Choose a supported taxpayer type.',
		psocCode: 'Enter a four-digit PSOC code.',
		birthDate: 'Enter a valid birth date on or before today.'
	});
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyWorkspace, type Entry, type Workspace } from './domain';
import { loadReturnWithholdingItems, openRelatedSawt, saveReturnWithholdingItems } from './related-sawt';

const { load, persist } = vi.hoisted(() => ({ load: vi.fn(), persist: vi.fn() }));
vi.mock('../workspace-data', () => ({ loadAlphalistWorkspace: load }));
vi.mock('./storage', () => ({ persist }));

const profile = {
  id: 'taxpayer', name: 'Example Business', tin: '123456789', branch: '0000', rdo: '123',
  classification: 'N' as const, address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: '',
};
const incomeReturn = [profile.id, '1701A', '2025', {}, 'draft-income'] as const;
const vatValues = {
  txtNameWithHoldingAgent30: 'Pine Trading', txtIncomePayment30: '1000', txtTotalTaxWithHeld30: '50',
};
const vatReturn = [profile.id, '2550Qv2024', '2025Q1', vatValues, 'draft-vat'] as const;
const itemValues = {
  registered_name: 'Cedar Trading', tin: '987654321', branch_code: '0000', atc_code: 'WI158',
  income_payment: '1000.00', tax_rate: '1.00', actual_amt_wthld: '10.00',
};
let saved: Workspace;

beforeEach(() => {
  vi.clearAllMocks();
  saved = { ...emptyWorkspace(), profiles: [profile] };
  load.mockImplementation(async () => ({ access: { enabled: false }, workspace: structuredClone(saved) }));
  persist.mockImplementation(async (workspace: Workspace) => { saved = structuredClone(workspace); });
});

describe('withholding items in a return draft', () => {
  it('keeps staged items out of storage until save and adds each item only once across a retry', async () => {
    const preview = await loadReturnWithholdingItems(...incomeReturn);
    const first: Entry = { id: 'first', filingId: preview.filing.id, schedule: 'D1', values: itemValues };
    const second: Entry = { ...first, id: 'second', values: { ...itemValues, registered_name: 'Birch Trading' } };
    expect(preview.entries).toEqual([]);
    expect(persist).not.toHaveBeenCalled();

    const changes = { upsert: [first, second], remove: [] };
    const result = await saveReturnWithholdingItems(...incomeReturn, changes);
    await saveReturnWithholdingItems(...incomeReturn, changes);
    expect(saved.filings.map(filing => filing.id)).toEqual([result.filing.id]);
    expect(saved.entries.map(entry => [entry.id, entry.filingId])).toEqual([
      ['first', result.filing.id], ['second', result.filing.id],
    ]);
    expect(await openRelatedSawt(...incomeReturn)).toBe(result.filing.id);
    await saveReturnWithholdingItems(...incomeReturn, { upsert: [], remove: [first] });
    expect(saved.entries.map(entry => entry.id)).toEqual(['second']);
  });

  it('adds tax details to the native SAWT row even when the preview and saved IDs differ', async () => {
    const preview = await loadReturnWithholdingItems(...vatReturn);
    const row = preview.entries[0];
    expect(row.sawtSource).toBeDefined();
    const completed = { ...row, values: { ...itemValues, ...row.values, atc_code: 'WV010', tax_rate: '5.00' } };
    const result = await saveReturnWithholdingItems(...vatReturn, { upsert: [completed], remove: [] });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].id).not.toBe(row.id);
    expect(result.entries[0]).toMatchObject({ values: completed.values, sawtSource: row.sawtSource });
    await expect(saveReturnWithholdingItems(...vatReturn, { upsert: [], remove: result.entries })).rejects.toThrow('schedule in the return');
    await openRelatedSawt(...vatReturn);
    expect(saved.entries).toEqual(result.entries);
  });

  it('rejects a cross-filing update so the other filing stays intact', async () => {
    const firstId = await openRelatedSawt(...incomeReturn);
    const first: Entry = { id: 'first', filingId: firstId, schedule: 'D1', values: itemValues };
    await saveReturnWithholdingItems(...incomeReturn, { upsert: [first], remove: [] });
    await expect(saveReturnWithholdingItems(profile.id, '1701A', '2024', {}, 'older-draft', {
      upsert: [first], remove: [],
    })).rejects.toThrow('different filing');
    expect(saved.entries).toEqual([first]);
    expect(saved.filings).toHaveLength(1);
  });

  it('tracks an unsaved projected claim when an earlier claim from the same agent is removed', async () => {
    const twoClaims = {
      ...vatValues,
      txtNameWithHoldingAgent31: 'Pine Trading', txtIncomePayment31: '2000', txtTotalTaxWithHeld31: '100',
    };
    const preview = await loadReturnWithholdingItems(profile.id, '2550Qv2024', '2025Q1', twoClaims, 'draft-vat');
    const second = preview.entries[1];
    const completed = { ...second, values: { ...itemValues, ...second.values, atc_code: 'WV010', tax_rate: '5.00' } };
    const remaining = { ...vatValues, txtIncomePayment30: '2000', txtTotalTaxWithHeld30: '100' };
    const result = await saveReturnWithholdingItems(profile.id, '2550Qv2024', '2025Q1', remaining, 'draft-vat', {
      upsert: [completed], remove: [],
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].values).toMatchObject({ tin: itemValues.tin, actual_amt_wthld: '100.00' });
  });

  it('returns archived entries read-only and rejects attempts to save them', async () => {
    const filingId = await openRelatedSawt(...incomeReturn);
    saved.filings[0].archived = true;
    expect((await loadReturnWithholdingItems(...incomeReturn)).filing.archived).toBe(true);
    await expect(saveReturnWithholdingItems(...incomeReturn, {
      upsert: [{ id: 'first', filingId, schedule: 'D1', values: itemValues }], remove: [],
    })).rejects.toThrow('Restore this SAWT filing');
  });

  it('respects Alphalist access and missing taxpayer details', async () => {
    load.mockResolvedValueOnce({ access: { enabled: true, username: null }, workspace: null });
    await expect(loadReturnWithholdingItems(...incomeReturn)).rejects.toThrow('Sign in to Alphalist');
    saved.profiles = [];
    await expect(loadReturnWithholdingItems(...incomeReturn)).rejects.toThrow('Complete the taxpayer name');
    expect(persist).not.toHaveBeenCalled();
  });
});

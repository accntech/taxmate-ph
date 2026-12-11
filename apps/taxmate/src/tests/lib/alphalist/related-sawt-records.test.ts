import { describe, expect, it } from 'vitest';
import { emptyWorkspace, type Filing } from '#lib/alphalist/lib/domain.ts';
import { mergeRelatedSawt } from '#lib/alphalist/lib/related-sawt-records.ts';

const details: Omit<Filing, 'id'> = {
  profileId: 'branch-a', form: 'SAWT', sawtReturn: '2550Q', year: 2025, month: 3, amended: false
};
const row = { key: 'first-claim', values: {
  registered_name: 'First Agency', income_payment: '1000.00', actual_amt_wthld: '20.00'
} };

describe('linked SAWT records', () => {
  it('keeps imported claims when another draft for the same filing has no rows', () => {
    const initial = mergeRelatedSawt(emptyWorkspace(), details, '2550Q', [row], true, 'return-a');
    const second = mergeRelatedSawt(initial.workspace, details, '2550Q', [], true, 'return-b');
    expect(second.filing.id).toBe(initial.filing.id);
    expect(second.workspace.entries).toEqual(initial.workspace.entries);
    expect(second.filing.linkedSawtSourceId).toBe('return-a');

    const cleared = mergeRelatedSawt(second.workspace, details, '2550Q', [], true, 'return-a');
    expect(cleared.workspace.entries).toHaveLength(0);
  });

  it('keeps original, amended, different periods and different taxpayer branches apart', () => {
    const initial = mergeRelatedSawt(emptyWorkspace(), details, '2550Q', [row], true, 'return-a');
    const amendment = mergeRelatedSawt(initial.workspace, { ...details, amended: true }, '2550Q', [], true, 'amendment');
    const quarter = mergeRelatedSawt(amendment.workspace, { ...details, month: 6 }, '2550Q', [], true, 'quarter');
    const branch = mergeRelatedSawt(quarter.workspace, { ...details, profileId: 'branch-b' }, '2550Q', [], true, 'branch');
    expect(new Set(branch.workspace.filings.map(filing => filing.id)).size).toBe(4);
    expect(branch.workspace.entries.map(entry => entry.filingId)).toEqual([initial.filing.id]);
  });

  it('updates a linked schedule from the same return after it is filed', () => {
    const initial = mergeRelatedSawt(emptyWorkspace(), details, '2550Q', [], true, 'return:vat');
    const filed = mergeRelatedSawt(initial.workspace, details, '2550Q', [row], false, 'return:vat');
    expect(filed.filing.id).toBe(initial.filing.id);
    expect(filed.workspace.entries.map(entry => entry.values)).toEqual([row.values]);
  });

  it('keeps the surviving claim and its ATC when a same-agent row is removed', () => {
    const first = { ...row, key: 'same-claim:1' };
    const second = { key: 'same-claim:2', values: { ...row.values, actual_amt_wthld: '30.00' } };
    const original = mergeRelatedSawt(emptyWorkspace(), details, '2550Q', [first, second], true, 'return:vat');
    const surviving = original.workspace.entries[1];
    surviving.values = { ...surviving.values, atc_code: 'WV010' };
    const edited = { ...second, key: first.key };
    const result = mergeRelatedSawt(original.workspace, details, '2550Q', [edited], true, 'return:vat');
    expect(result.workspace.entries).toMatchObject([{ id: surviving.id, values: { atc_code: 'WV010', actual_amt_wthld: '30.00' } }]);
  });
});

it('adopts a matched standalone claim, refreshes its linked amount and preserves it after clearing the return', () => {
  const filing = { ...details, id: 'manual' };
  const entry = { id: 'existing', filingId: filing.id, schedule: 'D1', values: row.values };
  const workspace = { ...emptyWorkspace(), filings: [filing], entries: [entry] };
  const adopted = mergeRelatedSawt(workspace, details, '2550Q', [row], true, 'source');
  expect(adopted.filing.linkedSawtSourceId).toBe('source');
  expect(adopted.workspace.entries[0].sawtSource?.adopted).toBe(true);
  const changed = { ...row, values: { ...row.values, actual_amt_wthld: '23.00' } };
  const updated = mergeRelatedSawt(adopted.workspace, details, '2550Q', [changed], true, 'source');
  expect(updated.workspace.entries).toMatchObject([{ id: entry.id, values: { actual_amt_wthld: '23.00' } }]);
  const cleared = mergeRelatedSawt(updated.workspace, details, '2550Q', [], true, 'source');
  expect(cleared.workspace.entries).toEqual([{ ...entry, values: changed.values }]);
});

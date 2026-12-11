import { describe, expect, it } from 'vitest';
import { annualPayeeImport, applyAnnualPayeeImport } from '#lib/alphalist/lib/annual-payee-import.ts';
import { exportDat, importDat } from '#lib/alphalist/lib/dat.ts';
import { emptyWorkspace, workspaceSchema, type Entry, type Filing, type Profile, type Workspace } from '#lib/alphalist/lib/domain.ts';

const destination: Filing = {
  id: 'annual', profileId: 'taxpayer', form: '1604E', year: 2025, month: 12, amended: false,
};
const agent: Profile = {
  id: destination.profileId, tin: '123456789', branch: '0001', name: 'ACME INC', rdo: '039', classification: 'N',
  firstName: '', lastName: '', middleName: '', address: '', phone: '', signatory: '',
};

function source(month: number, override: Partial<Filing> = {}): Filing {
  return { ...destination, id: `qap-${month}`, form: '1601EQ', month, ...override };
}

function row(filing: Filing, schedule: string, values: Entry['values'] = {}): Entry {
  return {
    id: `${filing.id}-${schedule}-${values.tin ?? 'default'}`,
    filingId: filing.id,
    schedule,
    values: { tin: '012345678', branch_code: '0001', registered_name: 'Example Payee', atc_code: 'WC158', ...values },
  };
}

function workspace(filings: Filing[], entries: Entry[]): Workspace {
  return { ...emptyWorkspace(), filings: [destination, ...filings], entries };
}

describe('annual payee import', () => {
  it('adds monthly amounts in cents using the amended source for its month', () => {
    const jan = source(1);
    const feb = source(2);
    const amended = source(2, { id: 'feb-amended', amended: true });
    const otherYear = source(3, { id: 'other-year', year: 2024 });
    const otherTaxpayer = source(4, { id: 'other-taxpayer', profileId: 'other' });
    const amounts = { income_payment: '100.20', actual_amt_wthld: '2.01', tax_rate: '2' };
    const data = workspace([jan, feb, amended, otherYear, otherTaxpayer], [
      row(jan, 'D1', amounts),
      row(feb, 'D1', { ...amounts, income_payment: '300', actual_amt_wthld: '6' }),
      row(amended, 'D1', { ...amounts, income_payment: '200.10', actual_amt_wthld: '4', tax_rate: '2.00' }),
      row(amended, 'D2', { income_payment: '149.95' }),
      row(otherYear, 'D1', amounts),
      row(otherTaxpayer, 'D1', amounts),
    ]);
    const result = annualPayeeImport(destination, data);

    expect(result.months).toEqual([1, 2]);
    expect(result.missingMonths).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(result.rows).toMatchObject([
      { schedule: 'D3', values: { tin: '012345678', tax_rate: '2.00', income_payment: '300.30', actual_amt_wthld: '6.01' } },
      { schedule: 'D4', values: { tin: '012345678', income_payment: '149.95' } },
    ]);
    const saved = workspaceSchema.parse(applyAnnualPayeeImport(destination, data));
    const annualEntries = saved.entries.filter(({ filingId }) => filingId === destination.id);
    const serialized = exportDat(destination, agent, annualEntries);
    expect(importDat(destination, agent, serialized)).toMatchObject([
      { schedule: 'D3', values: { tin: '012345678', tax_rate: '2.00', income_payment: '300.30', actual_amt_wthld: '6.01' } },
      { schedule: 'D4', values: { tin: '012345678', income_payment: '149.95' } },
    ]);
  });

  it('refreshes its own amounts when more records arrive and preserves changes to saved records', () => {
    const jan = source(1);
    const feb = source(2);
    const amounts = { income_payment: '100.00', actual_amt_wthld: '2.00', tax_rate: '2.00' };
    const first = applyAnnualPayeeImport(destination, workspace([jan], [row(jan, 'D1', amounts)]));
    const saved = first.entries.at(-1)!;
    saved.values.registered_name = 'Name confirmed by user';
    const current = { ...first, filings: [...first.filings, feb], entries: [...first.entries, row(feb, 'D1', amounts)] };

    expect(annualPayeeImport(destination, current)).toMatchObject({ rows: [], conflicts: 0, updates: [
      { id: saved.id, values: { income_payment: '200.00', actual_amt_wthld: '4.00' } },
    ] });
    const refreshed = applyAnnualPayeeImport(destination, current);
    expect(refreshed.entries.find(({ id }) => id === saved.id)?.values).toMatchObject({
      income_payment: '200.00', actual_amt_wthld: '4.00', registered_name: 'Name confirmed by user',
    });
    expect(applyAnnualPayeeImport(destination, refreshed)).toBe(refreshed);

    const edited = { ...current, entries: current.entries.map(entry => entry.id === saved.id
      ? { ...entry, values: { ...entry.values, actual_amt_wthld: '1.95' } }
      : entry) };
    expect(annualPayeeImport(destination, edited)).toMatchObject({ rows: [], updates: [], conflicts: 1 });
    expect(applyAnnualPayeeImport(destination, edited)).toBe(edited);
  });

  it('keeps distinct final tax rates, fringe benefits, and exempt payees in their own annual rows', () => {
    const annual = { ...destination, form: '1604F' };
    const jan = source(1, { form: '1601FQ' });
    const feb = source(2, { form: '1601FQ' });
    const final = { income_payment: '1000', actual_amt_wthld: '200', tax_rate: '20' };
    const fringe = { registered_name: '', last_name: 'Reyes', first_name: 'Anna', atc_code: 'WF360',
      fringe_benefit: '65', monetary_value: '100', actual_amt_wthld: '35' };
    const data = { ...emptyWorkspace(), filings: [annual, jan, feb], entries: [
      row(jan, 'D1', final),
      row(jan, 'D2', fringe),
      row(feb, 'D1', { ...final, actual_amt_wthld: '250', tax_rate: '25' }),
      row(feb, 'D2', fringe),
      row(feb, 'D3', { income_payment: '90', status_code: 'E' }),
    ] };

    const result = annualPayeeImport(annual, data);
    expect(result.missingStatus).toBe(2);
    expect(result.rows).toMatchObject([
      { schedule: 'D4', values: { income_payment: '1000.00', tax_rate: '20.00', actual_amt_wthld: '200.00' } },
      { schedule: 'D5', values: { fringe_benefit: '130.00', monetary_value: '200.00', actual_amt_wthld: '70.00' } },
      { schedule: 'D4', values: { income_payment: '1000.00', tax_rate: '25.00', actual_amt_wthld: '250.00' } },
      { schedule: 'D6', values: { income_payment: '90.00', status_code: 'E' } },
    ]);
    const saved = applyAnnualPayeeImport(annual, data);
    expect(annualPayeeImport(annual, saved)).toMatchObject({ rows: [], updates: [], conflicts: 0, existing: 4 });
  });

  it('does not reduce an imported amount when its source month becomes ambiguous', () => {
    const jan = source(1);
    const feb = source(2);
    const duplicate = source(2, { id: 'duplicate-feb' });
    const amounts = { income_payment: '100', actual_amt_wthld: '2', tax_rate: '2' };
    const initial = applyAnnualPayeeImport(destination, workspace([jan, feb], [row(jan, 'D1', amounts), row(feb, 'D1', amounts)]));
    const modified = { ...initial, filings: [...initial.filings, duplicate], entries: [...initial.entries, row(duplicate, 'D1', amounts)] };

    expect(annualPayeeImport(destination, modified)).toMatchObject({
      rows: [], updates: [], conflicts: 1, ambiguousMonths: [2], months: [1],
    });
    expect(applyAnnualPayeeImport(destination, modified)).toBe(modified);
  });
});

it('reports a changed source rate once for the stale annual row', () => {
  const jan = source(1);
  const amounts = { income_payment: '100.00', actual_amt_wthld: '2.00', tax_rate: '2.00' };
  const saved = applyAnnualPayeeImport(destination, workspace([jan], [row(jan, 'D1', amounts)]));
  const changed = { ...saved, entries: saved.entries.map(entry => entry.filingId === jan.id
    ? { ...entry, values: { ...entry.values, actual_amt_wthld: '3.00', tax_rate: '3.00' } }
    : entry) };
  expect(annualPayeeImport(destination, changed)).toMatchObject({ rows: [], updates: [], conflicts: 1 });
});

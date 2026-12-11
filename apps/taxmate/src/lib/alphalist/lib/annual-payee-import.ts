import * as Option from 'effect/Option';
import { cents, optionalCents, decimal, formFor, issues, uid, type Entry, type Filing, type Workspace } from './domain';

type ScheduleMapping = {
  schedule: string;
  amounts: readonly string[];
  discriminator?: 'tax_rate' | 'status_code';
};

const taxableAmounts = ['income_payment', 'actual_amt_wthld'];
const incomeOnly = ['income_payment'];

// BIR RMC 7-2021 Annex C describes annual generation from QAP. The source
// and destination columns are in RMC 25-2024 Annex A.
const expandedSchedules: Record<string, ScheduleMapping> = {
  D1: { schedule: 'D3', amounts: taxableAmounts, discriminator: 'tax_rate' },
  D2: { schedule: 'D4', amounts: incomeOnly },
};
const finalSchedules: Record<string, ScheduleMapping> = {
  D1: { schedule: 'D4', amounts: taxableAmounts, discriminator: 'tax_rate' },
  D2: { schedule: 'D5', amounts: ['fringe_benefit', 'monetary_value', 'actual_amt_wthld'] },
  D3: { schedule: 'D6', amounts: incomeOnly, discriminator: 'status_code' },
};

type Row = Pick<Entry, 'schedule' | 'values'>;
type ProposedRow = Row & Required<Pick<Entry, 'annualPayeeSource'>>;
type Group = { row: Row; mapping: ScheduleMapping; months: Set<number> };

function identity({ schedule, values }: Row) {
  return JSON.stringify([schedule, values.tin, values.branch_code, values.atc_code]);
}

function amount(value: string | undefined) {
  return Option.getOrUndefined(optionalCents(value ?? ''));
}

function discriminator(values: Row['values'], mapping: ScheduleMapping) {
  if (mapping.discriminator === 'tax_rate') return amount(values.tax_rate);
  return mapping.discriminator === 'status_code' ? values.status_code || undefined : undefined;
}

function sameAmounts(fields: readonly string[], first: Row['values'], second: Row['values']) {
  return fields.every(field => amount(first[field]) === amount(second[field]));
}

export function annualPayeeImport(filing: Filing, workspace: Pick<Workspace, 'filings' | 'entries'>) {
  const rows: ProposedRow[] = [], updates: Entry[] = [], months: number[] = [], missingMonths: number[] = [], ambiguousMonths: number[] = [];
  const conflictRows: { row: Row; saved: Entry[]; sourceAvailable: boolean }[] = [];
  let invalidRows = 0, existing = 0;
  const result = () => ({
    rows, updates, conflicts: conflictRows.length, conflictRows, months, missingMonths, ambiguousMonths, invalidRows, existing,
    missingStatus: filing.form === '1604F' ? [...rows, ...updates].filter(row =>
      (row.schedule === 'D4' || row.schedule === 'D6') && !row.values.status_code).length : 0,
  });
  if (filing.archived || (filing.form !== '1604E' && filing.form !== '1604F')) return result();

  const sourceForm = filing.form === '1604E' ? '1601EQ' : '1601FQ';
  const schedules = filing.form === '1604E' ? expandedSchedules : finalSchedules;
  const sources = workspace.filings.filter(source => !source.archived && source.profileId === filing.profileId
    && source.form === sourceForm && source.year === filing.year);
  const entriesByFiling = new Map<string, Entry[]>();
  for (const entry of workspace.entries) {
    const entries = entriesByFiling.get(entry.filingId);
    if (entries) entries.push(entry);
    else entriesByFiling.set(entry.filingId, [entry]);
  }
  const targetFields = new Map(formFor(filing).schedules.map(({ id, fields }) => [id, fields.map(({ key }) => key)]));
  const groups = new Map<string, Group>();
  const invalid = new Map<string, Set<string | number | undefined>>();

  for (let month = 1; month <= 12; month++) {
    const candidates = sources.filter(source => source.month === month);
    const amended = candidates.filter(source => source.amended);
    const selected = amended.length ? amended : candidates;
    if (selected.length > 1) {
      ambiguousMonths.push(month);
      continue;
    }
    const source = selected[0];
    const entries = source && entriesByFiling.get(source.id);
    if (!entries?.length) {
      missingMonths.push(month);
      continue;
    }
    months.push(month);
    for (const entry of entries) {
      const mapping = schedules[entry.schedule];
      if (!mapping) continue;
      const { schedule } = mapping;
      const fields = targetFields.get(schedule) ?? [];
      const values = Object.fromEntries(fields.flatMap(key => {
        const value = entry.values[key]?.trim();
        return value ? [[key, value]] : [];
      }));
      const row = { schedule, values };
      const base = identity(row);
      const variant = discriminator(values, mapping);
      const key = JSON.stringify([base, variant]);
      const previous = groups.get(key);
      const validSource = !issues(entry, source).length
        && (mapping.discriminator !== 'tax_rate' || variant !== undefined)
        && (!values.status_code || /^[A-G]$/.test(values.status_code))
        && mapping.amounts.every(field => amount(values[field]) !== undefined);
      if (validSource) {
        const combined = { ...previous?.row.values, ...values };
        if (mapping.discriminator === 'tax_rate') combined.tax_rate = decimal(Number(variant));
        for (const field of mapping.amounts) combined[field] = decimal((amount(previous?.row.values[field]) ?? 0) + cents(values[field]));
        if (mapping.amounts.every(field => Number(combined[field]) < 10 ** 11)) {
          const contributing = previous?.months ?? new Set<number>();
          contributing.add(month);
          groups.set(key, { row: { schedule, values: combined }, mapping, months: contributing });
          continue;
        }
      }
      invalidRows++;
      const variants = invalid.get(base) ?? new Set();
      variants.add(variant);
      invalid.set(base, variants);
    }
  }

  const saved = new Map<string, Entry[]>();
  const savedBySource = new Map<string, Entry[]>();
  const savedEntries = entriesByFiling.get(filing.id) ?? [];
  for (const entry of savedEntries) {
    const key = identity(entry);
    const matches = saved.get(key);
    if (matches) matches.push(entry);
    else saved.set(key, [entry]);
    const source = entry.annualPayeeSource;
    if (source) {
      const matches = savedBySource.get(source.key);
      if (matches) matches.push(entry);
      else savedBySource.set(source.key, [entry]);
    }
  }

  for (const [sourceKey, { row, mapping, months: contributing }] of groups) {
    const key = identity(row);
    const variant = discriminator(row.values, mapping);
    const invalidVariants = invalid.get(key);
    if (invalidVariants?.has(variant) || invalidVariants?.has(undefined)) continue;

    const savedForPayee = saved.get(key) ?? [];
    const exact = savedForPayee.filter(entry => discriminator(entry.values, mapping) === variant);
    const possible = savedForPayee.filter(entry => {
      const savedVariant = discriminator(entry.values, mapping);
      return variant === undefined || savedVariant === undefined;
    });
    const matches = [...new Set([...(savedBySource.get(sourceKey) ?? []), ...(exact.length ? exact : possible)])];
    const stale = savedForPayee.filter(entry => entry.annualPayeeSource && !groups.has(entry.annualPayeeSource.key));
    const amounts = Object.fromEntries(mapping.amounts.map(field => [field, row.values[field]]));
    const annualPayeeSource = { key: sourceKey, amounts, months: [...contributing] };
    if (!matches.length && !stale.length) {
      rows.push({ ...row, annualPayeeSource });
      continue;
    }
    const current = matches[0];
    const prior = current?.annualPayeeSource;
    const sameIdentity = current && identity(current) === key
      && (variant === undefined || discriminator(current.values, mapping) === variant);
    if (matches.length === 1 && sameIdentity && sameAmounts(mapping.amounts, current.values, row.values)) {
      existing++;
    } else if (matches.length === 1 && sameIdentity && prior?.key === sourceKey
      && prior.months.every(month => months.includes(month))
      && sameAmounts(mapping.amounts, current.values, prior.amounts)) {
      updates.push({ ...current, values: { ...current.values, ...amounts }, annualPayeeSource });
    } else {
      conflictRows.push({ row, saved: matches.length ? matches : stale, sourceAvailable: true });
    }
  }
  for (const entry of savedEntries) {
    const source = entry.annualPayeeSource;
    if (source && !groups.has(source.key) && !conflictRows.some(conflict => conflict.saved.includes(entry))) {
      conflictRows.push({ row: entry, saved: [entry], sourceAvailable: false });
    }
  }
  return result();
}

export function applyAnnualPayeeImport(filing: Filing, workspace: Workspace): Workspace {
  const target = workspace.filings.find(item => item.id === filing.id);
  if (!target) return workspace;
  const { rows, updates } = annualPayeeImport(target, workspace);
  if (!rows.length && !updates.length) return workspace;
  const replacement = new Map(updates.map(entry => [entry.id, entry]));
  return {
    ...workspace,
    entries: [
      ...workspace.entries.map(entry => replacement.get(entry.id) ?? entry),
      ...rows.map(row => ({ ...row, id: uid(), filingId: target.id })),
    ],
  };
}

import type { SawtReturnRow } from '#lib/forms/sawt-return-rows.ts';
import { cents, displayName, filingKey, uid, type Entry, type Filing, type Workspace } from './domain';

function sameAmount(first = '', second = ''): boolean {
  if (first === second) return true;
  try {
    return cents(first.replaceAll(',', '').trim()) === cents(second.replaceAll(',', '').trim());
  } catch {
    return false;
  }
}

function matchesClaim(values: Entry['values'], projected: Entry['values']): boolean {
  const name = projected.registered_name?.trim().toUpperCase();
  return !!name && displayName(values).trim().toUpperCase() === name
    && sameAmount(values.income_payment, projected.income_payment)
    && sameAmount(values.actual_amt_wthld, projected.actual_amt_wthld);
}

function claimGroup(key: string): string {
  return key.slice(0, key.lastIndexOf(':')) || key;
}

export function mergeRelatedSawt(workspace: Workspace, details: Omit<Filing, 'id'>, formCode: string, rows: SawtReturnRow[], fromReturn: boolean, sourceId: string) {
  const key = filingKey(details);
  const filings = workspace.filings.filter(filing => filingKey(filing) === key);
  const existing = filings.find(filing => !filing.archived) ?? filings[0];
  if (existing && (existing.archived || (existing.linkedSawtSourceId && !fromReturn && existing.linkedSawtSourceId !== sourceId))) {
    return { filing: existing, workspace };
  }
  const filing: Filing = existing ?? { ...details, id: uid() };
  const linkChanged = fromReturn && filing.linkedSawtSourceId !== sourceId && (!filing.linkedSawtSourceId || rows.length > 0);
  const target = linkChanged ? { ...filing, linkedSawtSourceId: sourceId } : filing;
  let entriesChanged = false;
  const claimed = new Set<string>();
  const entries = new Map(workspace.entries.map(entry => [entry.id, entry]));
  const filingEntries = workspace.entries.filter(entry => entry.filingId === filing.id && entry.schedule === 'D1');
  const imported = filingEntries.filter(entry => entry.sawtSource?.sourceId === sourceId);
  const importedIds = new Set(imported.map(entry => entry.id));
  const exact = new Map<string, Entry>();
  // Match existing amounts before row positions, which shift when an earlier item is removed.
  for (const row of rows) {
    const group = claimGroup(row.key);
    const match = imported.find(entry => {
      const source = entry.sawtSource!;
      return !claimed.has(entry.id) && claimGroup(source.key) === group && matchesClaim(source.values, row.values);
    });
    if (match) {
      exact.set(row.key, match);
      claimed.add(match.id);
    }
  }
  for (const row of rows) {
    const linked = exact.get(row.key) ?? imported.find(entry => !claimed.has(entry.id) && entry.sawtSource!.key === row.key);
    const match = linked ?? filingEntries.find(entry => !importedIds.has(entry.id)
      && !claimed.has(entry.id) && matchesClaim(entry.values, row.values));
    const previous = linked?.sawtSource;
    const source: NonNullable<Entry['sawtSource']> = { formCode, sourceId, key: row.key, values: row.values };
    if (match && (!match.sawtSource || match.sawtSource.adopted)) source.adopted = true;
    if (match) {
      const values = { ...match.values };
      if (previous) for (const [field, value] of Object.entries(row.values)) {
        // Keep changes made in Alphalist. Refresh values still owned by the return.
        if (values[field] === previous.values[field]) values[field] = value;
      }
      claimed.add(match.id);
      if (JSON.stringify(source) !== JSON.stringify(match.sawtSource)) {
        entries.set(match.id, { ...match, values, sawtSource: source });
        entriesChanged = true;
      }
    } else {
      const id = uid();
      entries.set(id, { id, filingId: filing.id, schedule: 'D1', values: row.values, sawtSource: source });
      entriesChanged = true;
    }
  }
  for (const entry of imported) {
    if (claimed.has(entry.id)) continue;
    entriesChanged = true;
    if (!entry.sawtSource!.adopted) entries.delete(entry.id);
    else {
      // Retain an independent Alphalist record when a matching return row is removed.
      const { sawtSource: _removedSource, ...standalone } = entry;
      entries.set(entry.id, standalone);
    }
  }
  if (target === existing && !entriesChanged) return { filing: target, workspace };
  const next: Workspace = {
    ...workspace,
    filings: !existing ? [...workspace.filings, target]
      : target === existing ? workspace.filings : workspace.filings.map(item => item.id === target.id ? target : item),
    entries: entriesChanged ? [...entries.values()] : workspace.entries
  };
  return { filing: target, workspace: next };
}


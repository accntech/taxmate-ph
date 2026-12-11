import { resolve } from '$app/paths';

export function alphaFilingsHref(id?: string) {
  return id ? resolve('/alphalist/taxpayers/[id]/filings', { id }) : resolve('/alphalist/filings');
}

export function alphaFilingHref(filingId: string, id?: string) {
  return id ? resolve('/alphalist/taxpayers/[id]/filings/[filingId]', { id, filingId })
    : resolve('/alphalist/filings/[filingId]', { filingId });
}

export function alphaRecordHref(filingId: string, { recordId, schedule, id }: {
  recordId?: string;
  schedule?: string;
  id?: string;
} = {}) {
  if (recordId) {
    return id ? resolve('/alphalist/taxpayers/[id]/filings/[filingId]/records/[recordId]/edit', { id, filingId, recordId })
      : resolve('/alphalist/filings/[filingId]/records/[recordId]/edit', { filingId, recordId });
  }
  const href = id ? resolve('/alphalist/taxpayers/[id]/filings/[filingId]/records/new', { id, filingId })
    : resolve('/alphalist/filings/[filingId]/records/new', { filingId });
  return schedule ? `${href}?${new URLSearchParams({ schedule })}` : href;
}

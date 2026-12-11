import type { SubmittedReturn } from '#lib/tauri/return-history.ts';
import type { CreatedReturn, ExternalFilingEvent } from '#lib/ebirforms/created-returns.ts';
import { calendarDate, quarterEnd } from '#lib/forms/business-tax/percentage/percentage-fields.ts';
import { getReturnAmended } from '#lib/forms/form-runtime.ts';
import { hasSawtReturnRows, sawtReturnRows } from '#lib/forms/sawt-return-rows.ts';
import { hasSawtWithholdingFields, reportedSawtWithholding } from '#lib/forms/sawt-withholding.ts';
import { filingKey, formFor, profileSchema, sawtReturns, uid, type Filing, type Profile, type Workspace } from './domain';
import { mergeRelatedSawt } from './related-sawt-records';
import { returnCode } from './return-data';

const withholdingAliases: Record<string, string> = {
  '1600PTv2018': '1600PT',
  '1600VTv2018': '1600VT',
  '1604Ev2018': '1604E'
};

// SAWT DAT uses the form family codes from the BIR Annex A file structure.
const sawtAliases: Record<string, (typeof sawtReturns)[number]> = {
  '1700v2018': '1700',
  '1701v2018': '1701',
  '1701A': '1701',
  '1701MS': '1701',
  '1701Qv2018': '1701Q',
  '1702Qv2008C': '1702Q',
  '1702Qv2018C': '1702Q',
  '1702EX': '1702',
  '1702EXv2018': '1702',
  '1702EXv2018C': '1702',
  '1702MX': '1702',
  '1702MXv2018': '1702',
  '1702MXv2018C': '1702',
  '1702RT': '1702',
  '1702RTv2018': '1702',
  '1702RTv2018C': '1702',
  '2550Qv2024': '2550Q',
  '2551': '2551Q',
  '2551Qv2018': '2551Q'
};

type FilingDetails = Omit<Filing, 'id' | 'archived'>;
type FiledReturnSource = Pick<SubmittedReturn,
  'id' | 'formCode' | 'returnPeriod' | 'periodEnd' | 'hasCreditableWithholding' | 'sawtRows' | 'amended' | 'tin' | 'submittedAt'> & {
  sawtFields?: Record<string, string>;
  sawtSourceId?: string;
};
const quarterlySawt = new Set(['1701Q', '1702Q', '2550Q', '2551Q', '2553']);
const monthlySawt = new Set(['2550M', '2551M']);

function fiscalQuarterPeriod(year: string, quarter: string, month: string) {
  const end = quarterEnd({ year, quarter, month }, 'year', 'month', 'quarter');
  if (end && end.getUTCFullYear() >= 1900) return { year: end.getUTCFullYear(), month: end.getUTCMonth() + 1 };
}

function filingPeriod(value: string, frequency: string) {
  const annual = frequency === 'year' && /^(\d{4})(?:-?(\d{2}))?$/.exec(value);
  if (annual) return { year: Number(annual[1]), month: Number(annual[2] ?? '12') };
  const monthly = frequency === 'month' && /^(\d{4})-?(\d{2})$/.exec(value);
  if (monthly) return { year: Number(monthly[1]), month: Number(monthly[2]) };
  if (frequency !== 'quarter') return;
  const calendar = /^(\d{4})-?Q?([1-4])$/.exec(value);
  if (calendar) return { year: Number(calendar[1]), month: Number(calendar[2]) * 3 };
  const fiscal = /^(\d{4})Q([1-4]) \(FY (\d{1,2})-\1\)$/.exec(value);
  if (fiscal) return fiscalQuarterPeriod(fiscal[1], fiscal[2], fiscal[3]);
  const dates = /^(\d{4})-(\d{2})-(\d{2}) to (\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dates && calendarDate(dates[1], dates[2], dates[3]) && calendarDate(dates[4], dates[5], dates[6])) {
    return { year: Number(dates[4]), month: Number(dates[5]) };
  }
}

export function sawtReturnCode(formCode: string) {
  return sawtAliases[formCode] ?? sawtReturns.find(value => value === formCode.toUpperCase());
}

export function sawtPeriodAllowed(filing: Pick<Filing, 'sawtReturn' | 'year'>): boolean {
  // RMC 55-2021 Annex A identifies January 2018 as the end of Form 2551M use.
  return filing.sawtReturn !== '2551M' || filing.year < 2018;
}

export function filingDetails(source: Pick<FiledReturnSource, 'formCode' | 'periodEnd' | 'returnPeriod' | 'amended'>, profileId: string): FilingDetails | undefined {
  const code = source.formCode.toUpperCase();
  const form = returnCode(withholdingAliases[source.formCode] ?? code);
  const sawtReturn = sawtReturnCode(source.formCode);
  if (!form && !sawtReturn) return;
  const frequency = form
    ? formFor({ form }).period
    : quarterlySawt.has(sawtReturn!) ? 'quarter' : monthlySawt.has(sawtReturn!) ? 'month' : 'year';
  const end = /^(\d{4})-(\d{2})-(\d{2})$/.exec(source.periodEnd ?? '');
  const period = sawtReturn && end && calendarDate(end[1], end[2], end[3])
    ? { year: Number(end[1]), month: Number(end[2]) }
    : filingPeriod(source.returnPeriod.trim(), frequency);
  if (!period || period.year < 1900 || period.year > 2100 || period.month < 1 || period.month > 12) return;
  if (form && frequency === 'year' && period.month !== 12) return;
  return { ...period, profileId, form: form ?? 'SAWT', amended: source.amended, sawtReturn };
}

export function createFiledReturnProfileMatcher(profiles: readonly Profile[]) {
  const profilesByTin = new Map<string, Profile>();
  for (const profile of profiles) {
    if (profileSchema.safeParse(profile).success) {
      profilesByTin.set(profile.tin + profile.branch.padStart(5, '0'), profile);
    }
  }
  return (tin: string) => /^\d{13,14}$/.test(tin)
    ? profilesByTin.get(tin.slice(0, 9) + tin.slice(9).padStart(5, '0'))
    : undefined;
}

type MatchProfile = ReturnType<typeof createFiledReturnProfileMatcher>;

function filedReturns(history: FiledReturnSource[], matchProfile: MatchProfile) {
  return [...history].sort((a, b) => b.submittedAt - a.submittedAt).flatMap(source => {
    const profile = matchProfile(source.tin);
    const details = profile && filingDetails(source, profile.id);
    if (!profile || !details) return [];
    const fiscalQuarter = unresolvedFiscalQuarter(source);
    return [{ source, details, fiscalQuarter }];
  });
}

export function unresolvedFiscalQuarter(source: Pick<FiledReturnSource, 'formCode' | 'periodEnd' | 'returnPeriod'>) {
  // Older corporate quarterly history only stored the year and quarter.
  if (!source.periodEnd && /^1702Q(?:v(?:2008|2018)C)?$/.test(source.formCode)) {
    return /^\d{4}-?Q([1-4])$/.exec(source.returnPeriod.trim())?.[1];
  }
}

function externalWithholding(event: ExternalFilingEvent, filedValues?: Record<string, string>): boolean | undefined {
  if (event.snapshot?.hasCreditableWithholding !== undefined) return event.snapshot.hasCreditableWithholding;
  if (!hasSawtWithholdingFields(event.formCode)) return;
  const end = event.snapshot?.periodEnd ?? event.returnPeriod;
  if (event.snapshot && reportedSawtWithholding(event.formCode, event.snapshot.fields, end)) return true;
  if (filedValues) return reportedSawtWithholding(event.formCode, filedValues, end);
}

export function externalFiledReturns(
  events: readonly ExternalFilingEvent[],
  returns: readonly CreatedReturn[]
): FiledReturnSource[] {
  const returnsById = new Map(returns.map(record => [record.id, record]));
  const originalIds = new Map<string, string>();
  // Corrections are appended to history and keep the original filing's sync identity.
  return events.map(event => {
    const originalId = (event.supersedesId && originalIds.get(event.supersedesId)) || event.id;
    originalIds.set(event.id, originalId);
    const record = returnsById.get(event.workingCopyId);
    // The working copy can have changed since the recorded filing.
    const filedValues = record?.status === 'Submitted' && record.submissionChannel === event.channel
      && record.submittedAt === event.submittedAt && record.formCode === event.formCode
      && record.returnPeriod === event.returnPeriod && getReturnAmended(record.formCode, record.values) === event.amended
      ? record.values : undefined;
    const hasCreditableWithholding = externalWithholding(event, filedValues);
    return {
      id: `external:${originalId}`,
      formCode: event.formCode,
      returnPeriod: event.returnPeriod,
      periodEnd: event.snapshot?.periodEnd,
      hasCreditableWithholding,
      sawtRows: event.snapshot?.sawtRows,
      sawtFields: hasSawtReturnRows(event.formCode) ? filedValues : undefined,
      sawtSourceId: (filedValues || event.snapshot?.sawtRows) ? `return:${event.workingCopyId}` : undefined,
      amended: event.amended,
      tin: event.tin + event.branch,
      submittedAt: event.submittedAt
    };
  });
}

export function syncFiledReturns(workspace: Workspace, history: FiledReturnSource[], matchProfile: MatchProfile) {
  const synced = new Set(workspace.syncedReturnIds);
  const existing = new Set(workspace.filings.map(filingKey));
  const additions: Filing[] = [];
  const sawtEligibility = new Map<string, boolean>();
  const filedSawtRows = new Map<string, { details: FilingDetails; source: FiledReturnSource }>();
  for (const { source, details, fiscalQuarter } of filedReturns(history, matchProfile)) {
    if (fiscalQuarter) continue;
    const key = filingKey(details);
    if (details.form === 'SAWT') {
      // Form 1700 salary withholding does not determine SAWT eligibility. Keep
      // a saved schedule visible when the return has no withholding flag.
      if (details.sawtReturn === '1700' && source.hasCreditableWithholding === undefined) continue;
      // Use only the latest filing, including when its row evidence is unavailable.
      if (!filedSawtRows.has(key)) filedSawtRows.set(key, { details, source });
      const allowed = sawtPeriodAllowed(details);
      const eligible = allowed && source.hasCreditableWithholding === true;
      if (source.hasCreditableWithholding !== undefined || !allowed) {
        sawtEligibility.set(key, eligible || sawtEligibility.get(key) === true);
      }
      if (!eligible) continue;
    }
    if (synced.has(source.id)) continue;
    synced.add(source.id);
    if (existing.has(key)) continue;
    additions.push({ ...details, id: uid() });
    existing.add(key);
  }
  const hiddenSawtFilingIds = workspace.filings
    .filter(filing => filing.form === 'SAWT' && (!filing.linkedSawtSourceId || !sawtPeriodAllowed(filing))
      && sawtEligibility.get(filingKey(filing)) === false)
    .map(filing => filing.id);
  // Keep source IDs so reloading history cannot recreate a permanently deleted filing.
  let next = synced.size === (workspace.syncedReturnIds?.length ?? 0)
    ? workspace
    : { ...workspace, filings: [...workspace.filings, ...additions.reverse()], syncedReturnIds: [...synced] };
  for (const [key, { details, source }] of filedSawtRows) {
    if (!existing.has(key) || !hasSawtReturnRows(source.formCode) || !sawtPeriodAllowed(details)) continue;
    const rows = source.hasCreditableWithholding === false ? [] : source.sawtRows
      ?? (source.sawtFields && sawtReturnRows(source.formCode, source.sawtFields, details.year));
    if (rows?.length || source.hasCreditableWithholding === false) {
      next = mergeRelatedSawt(next, details, source.formCode, rows ?? [], false, source.sawtSourceId ?? `filed:${source.id}`).workspace;
    }
  }
  return { workspace: next, hiddenSawtFilingIds };
}

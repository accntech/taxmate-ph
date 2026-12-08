import type { SubmittedReturn } from '$lib/tauri/return-history';
import { calendarDate, quarterEnd } from '$lib/forms/business-tax/percentage/percentage-fields';
import { formFor, sawtReturns, type Filing, type Profile } from './domain';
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

function filingDetails(source: SubmittedReturn, profileId: string): FilingDetails | undefined {
  const code = source.formCode.toUpperCase();
  const form = returnCode(withholdingAliases[source.formCode] ?? code);
  const sawtReturn = sawtAliases[source.formCode] ?? sawtReturns.find(value => value === code);
  if (!form && !sawtReturn) return;
  const frequency = form
    ? formFor({ form }).period
    : quarterlySawt.has(sawtReturn!) ? 'quarter' : monthlySawt.has(sawtReturn!) ? 'month' : 'year';
  const period = filingPeriod(source.returnPeriod.trim(), frequency);
  if (!period || period.year < 1900 || period.year > 2100 || period.month < 1 || period.month > 12) return;
  if (form && frequency === 'year' && period.month !== 12) return;
  return { ...period, profileId, form: form ?? 'SAWT', amended: source.amended, sawtReturn };
}

export function selectedFilingDetails(
  { details, fiscalQuarter }: { details: FilingDetails; fiscalQuarter?: string },
  month?: number
): FilingDetails | undefined {
  if (!fiscalQuarter) return { ...details, month: month ?? details.month };
  const period = month && fiscalQuarterPeriod(String(details.year), fiscalQuarter, String(month));
  if (period) return { ...details, ...period };
}

function filingKey(filing: FilingDetails): string {
  return JSON.stringify([filing.profileId, filing.form, filing.year, filing.month, filing.amended, filing.sawtReturn]);
}

export function matchingFiling(filings: Filing[], details: FilingDetails): Filing | undefined {
  const key = filingKey(details);
  return filings.find(filing => filingKey(filing) === key);
}

export function filedReturnOptions(history: SubmittedReturn[], profiles: Profile[]) {
  const profilesByTin = new Map(profiles.map(profile => [profile.tin + profile.branch.padStart(5, '0'), profile]));
  const seen = new Set<string>();
  return [...history].sort((a, b) => b.submittedAt - a.submittedAt).flatMap(source => {
    if (!/^\d{13,14}$/.test(source.tin)) return [];
    const profile = profilesByTin.get(source.tin.slice(0, 9) + source.tin.slice(9).padStart(5, '0'));
    const details = profile && filingDetails(source, profile.id);
    if (!profile || !details) return [];
    const key = filingKey(details);
    if (seen.has(key)) return [];
    seen.add(key);
    // Corporate quarterly return history stores the year and quarter without the year-end month.
    const fiscalQuarter = details.sawtReturn === '1702Q'
      ? /^\d{4}-?Q([1-3])$/.exec(source.returnPeriod.trim())?.[1] : undefined;
    return [{ source, details, profile, fiscalQuarter }];
  });
}

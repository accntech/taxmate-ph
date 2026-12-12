import { hasReturnUpload, type CreatedReturn } from '#lib/ebirforms/created-returns.ts';
import { calculateReturn, createInitialFormValues, getReturnAmended, getReturnPeriod, getReturnTin } from '#lib/forms/form-runtime.ts';
import { form1601EQRows } from '#lib/forms/withholding/form-1601-eq/form-1601-eq-rules.ts';
import { monthlyRemittanceDueDate } from '#lib/forms/withholding/withholding-rules.ts';
import { normalizeTinParts, type TaxpayerProfile } from '#lib/profiles/profile.ts';
import { cents, decimal, type Filing, type Workspace } from './domain';
import { returnAmounts, type ReturnRow } from './return-data';

type Code = '1601EQ' | '0619E';
type Fields = Record<string, string>;
export type QapSubmission = { formCode: string; returnPeriod: string; tin: string };
export type QapDraftPlan = {
  code: Code;
  label: string;
  record?: CreatedReturn;
  change?: Pick<CreatedReturn, 'formCode' | 'taxpayerId' | 'returnPeriod' | 'values' | 'qapSource'>;
  warning?: string;
  confirm?: boolean;
};

const eq = 'frm1601EQ:';
const monthly = 'frm0619E:';

function sameAmount(actual: string, expected: string) {
  return actual === expected || (actual && cents(actual.replaceAll(',', '')) === cents(expected));
}

// Only replace inputs still equal to the last sync. A manual edit requires review.
function releaseInputs(values: Fields, previous: Fields, quarterly: boolean) {
  for (const [key, value] of Object.entries(previous)) {
    const allowed = quarterly ? key === eq + 'optTaxesWithheld' || /^frm1601EQ:txt(ATC|TaxBase)1[3-8]$/.test(key)
      : key === monthly + 'optWithheld' || key === monthly + 'txtTax14';
    if (!allowed)
      throw new Error('Review the saved QAP link before syncing.');
    if (values[key] !== value && !(key.includes('txtTax') && sameAmount(values[key], value))) {
      throw new Error('A linked field was edited. Review the draft before syncing again.');
    }
    values[key] = '';
    if (key.startsWith(eq + 'txtATC')) values[eq + 'txtTaxRate' + key.slice(-2)] = '';
  }
}

function quarterlyFields(values: Fields, rows: ReturnRow[]): Fields {
  const fields: Fields = {};
  const available = form1601EQRows.filter(i => {
    const atc = values[eq + 'txtATC' + i];
    if (atc && rows.some(row => row.atc === atc))
      throw new Error(atc + ' is already in a manual row. Review the draft to avoid counting it twice.');
    return !atc && !values[eq + 'txtTaxBase' + i];
  });
  if (rows.length > available.length)
    throw new Error('The six ATC rows cannot fit all payments. Review the QAP and draft. No rows were copied.');
  if (new Set(rows.map(row => row.atc)).size !== rows.length)
    throw new Error('The same ATC has different rates. Review the QAP before syncing.');
  if (rows.length && values[eq + 'optTaxesWithheld'] === 'N')
    throw new Error('The draft says no taxes were withheld. Review this selection before syncing.');
  rows.forEach((row, index) => {
    const i = available[index];
    fields[eq + 'txtATC' + i] = row.atc;
    fields[eq + 'txtTaxBase' + i] = decimal(row.base);
  });
  Object.assign(values, fields);
  const choice = eq + 'optTaxesWithheld';
  if (!values[choice]) {
    fields[choice] = form1601EQRows.some(i => values[eq + 'txtATC' + i]) ? 'Y' : 'N';
    values[choice] = fields[choice];
  }
  const calculated = calculateReturn('1601EQ', values);
  rows.forEach((row, index) => {
    const i = available[index];
    const rate = calculated[eq + 'txtTaxRate' + i];
    if (!rate || cents(rate) !== row.rate)
      throw new Error(row.atc + ' does not match the return’s ATC rate. Review the QAP and taxpayer category.');
    const tax = calculated[eq + 'txtTaxWithheld' + i];
    if (cents(tax) !== row.tax)
      throw new Error(row.atc + ' withholding differs. QAP totals ' + decimal(row.tax) + ' and the return calculates ' + tax + '. Review rounding.');
  });
  // Monthly remittance credits are managed by the payment evidence workflow.
  for (const name of ['txtTotalTaxesWithheld', 'txtTotalRemittances', 'txtTaxStillDue', 'txtTotalPenalties',
    'txtTotalAmountDue', 'overpaymentOption', ...form1601EQRows.flatMap(i => ['txtTaxRate' + i, 'txtTaxWithheld' + i])]) {
    if (eq + name in calculated) values[eq + name] = calculated[eq + name];
  }
  return fields;
}

function monthlyFields(values: Fields, tax: number): Fields {
  const key = monthly + 'txtTax14';
  if (values[key] && !sameAmount(values[key], '0.00'))
    throw new Error('Item 14 already has a manual amount. Review it before syncing.');
  if (tax && values[monthly + 'optWithheld'] === 'N')
    throw new Error('The draft says no taxes were withheld. Review this selection before syncing.');
  const fields = { [key]: decimal(tax) };
  if (!values[monthly + 'optWithheld']) fields[monthly + 'optWithheld'] = tax ? 'Y' : 'N';
  Object.assign(values, fields);
  const calculated = calculateReturn('0619E', values);
  for (const name of ['txtTax16', 'txtTax17D', 'txtTax18']) values[monthly + name] = calculated[monthly + name];
  return fields;
}

function qapSources(workspace: Workspace, target: Filing, quarterly: boolean) {
  const selected = new Map<number, Filing>();
  for (const item of workspace.filings) {
    if (item.archived || item.profileId !== target.profileId || item.form !== '1601EQ' || item.year !== target.year ||
      (quarterly ? Math.ceil(item.month / 3) !== Math.ceil(target.month / 3) : item.month !== target.month)) continue;
    const current = selected.get(item.month);
    if (current?.amended === item.amended) throw new Error('Multiple QAP filings match this month. Review the filings before syncing.');
    if (!current || item.amended) selected.set(item.month, item);
  }
  return [...selected.values()];
}

export function planQapDrafts(
  workspace: Workspace, target: Filing, profile: TaxpayerProfile, returns: readonly CreatedReturn[],
  submitted: readonly QapSubmission[], approved?: Code
): QapDraftPlan[] {
  if (target.form !== '1601EQ' || profile.id !== target.profileId || target.year < 2018) return [];
  const tin = normalizeTinParts(profile);
  const year = String(target.year);
  const month = String(target.month).padStart(2, '0');
  const quarter = 'Q' + Math.ceil(target.month / 3);
  const codes: Code[] = target.month % 3 ? ['1601EQ', '0619E'] : ['1601EQ'];
  const plans: QapDraftPlan[] = [];
  for (const code of codes) {
    const quarterly = code === '1601EQ';
    const period = year + (quarterly ? quarter : month);
    const plan: QapDraftPlan = { code, label: quarterly ? '1601-EQ · ' + quarter + ' ' + year : '0619-E · ' + month + '/' + year };
    try {
      const matches = returns.filter(r => r.taxpayerId === profile.id && r.formCode === code && r.returnPeriod === period);
      const filed = matches.some(hasReturnUpload) || submitted.some(item =>
        item.formCode === code && item.returnPeriod.replace('-', '') === period &&
        item.tin.slice(0, 9) + item.tin.slice(9).padStart(5, '0') === tin);
      const candidates = matches.filter(r => !hasReturnUpload(r) && (!filed || getReturnAmended(code, r.values)));
      const sources = qapSources(workspace, target, quarterly);
      const amounts = sources.length ? returnAmounts(sources[0], { filings: sources, entries: workspace.entries }) : undefined;
      if (!amounts?.entries.length && !candidates.some(r => r.qapSource)) continue;
      if (candidates.length > 1) throw new Error('Multiple returns match. Review the saved forms before syncing.');
      const prior = candidates[0];
      if (prior?.archived) throw new Error('Restore the archived return before syncing.');
      if (prior && (normalizeTinParts(getReturnTin(code, prior.values, profile)) !== tin || getReturnPeriod(code, prior.values) !== period))
        throw new Error('The saved return has a different TIN, branch or period. Review the return.');
      plan.record = prior;
      if (prior && (prior.status !== 'Draft' || prior.finalFlag !== '0'))
        throw new Error('Only editable drafts can sync. This return was left unchanged.');
      if (filed && !prior && approved !== code) {
        plan.confirm = true;
        throw new Error('Already filed. Create an amended draft to include these payments.');
      }
      const values = prior ? { ...prior.values } : createInitialFormValues(profile, code);
      const amended = prior ? getReturnAmended(code, values) : filed;
      if (!prior) {
        Object.assign(values, quarterly ? {
          [eq + 'txtYear']: year, [eq + 'optQuarter']: quarter, [eq + 'optAmendedReturn']: amended ? 'Y' : 'N'
        } : {
          [monthly + 'txtYear']: year, [monthly + 'txtMonth']: month, [monthly + 'optAmend']: amended ? 'Y' : 'N',
          [monthly + 'dueDate']: monthlyRemittanceDueDate(year, month)
        });
      }
      const source = prior?.qapSource;
      if (source) {
        if (source.period !== period || source.tin !== tin || source.amended !== amended)
          throw new Error('The linked taxpayer, period or amendment changed. Review the draft.');
        releaseInputs(values, source.fields, quarterly);
      }
      const fields = quarterly ? quarterlyFields(values, amounts?.rows ?? []) : monthlyFields(values, amounts?.tax ?? 0);
      const qapSource = { tin, period, amended, fields };
      if (!source || Object.keys(source.fields).length !== Object.keys(fields).length ||
        Object.keys(fields).some(key => source.fields[key] !== fields[key]) ||
        Object.keys(values).some(key => values[key] !== prior?.values[key])) {
        plan.change = { taxpayerId: profile.id, formCode: code, returnPeriod: period, values, qapSource };
      }
    } catch (cause) {
      plan.warning = cause instanceof Error ? cause.message : 'Review the QAP before syncing.';
    }
    plans.push(plan);
  }
  return plans;
}

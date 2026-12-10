import { filingPeriodBounds } from '$lib/forms/carry-forward/resolve';
import { getReturnAmended } from '$lib/forms/form-runtime';
import { sawtReturnRows } from '$lib/forms/sawt-return-rows';
import { loadAlphalistWorkspace } from '../workspace-data';
import { issues, profileSchema, type Entry, type Filing, type Workspace } from './domain';
import { filingDetails, sawtPeriodAllowed, sawtReturnCode, unresolvedFiscalQuarter } from './filed-returns';
import { mergeRelatedSawt } from './related-sawt-records';
import { persist } from './storage';

export function isSawtReturnForm(formCode: string): boolean {
  return sawtReturnCode(formCode) !== undefined;
}

export function relatedSawtDetails(profileId: string, formCode: string, returnPeriod: string, values: Record<string, string>) {
  if (!isSawtReturnForm(formCode)) return;
  const periodEnd = filingPeriodBounds(formCode, returnPeriod, values)?.periodEnd;
  const source = { formCode, returnPeriod, periodEnd, amended: getReturnAmended(formCode, values) };
  if (unresolvedFiscalQuarter(source)) return;
  const details = filingDetails(source, profileId);
  if (details?.form === 'SAWT' && sawtPeriodAllowed(details)) return details;
}

export type ReturnWithholdingChanges = { upsert: Entry[]; remove: Entry[] };
export type ReturnWithholdingItems = { filing: Filing; entries: Entry[]; recipients: Workspace['recipients'] };

let currentTask = Promise.resolve();

function serialize<T>(run: () => Promise<T>): Promise<T> {
  const task = currentTask.then(run);
  currentTask = task.then(() => undefined, () => undefined);
  return task;
}

async function prepareRelatedSawt(profileId: string, formCode: string, returnPeriod: string, values: Record<string, string>, returnId: string) {
  const details = relatedSawtDetails(profileId, formCode, returnPeriod, values);
  if (!details) throw new Error('Set an eligible filing period for withholding items.');
  const data = await loadAlphalistWorkspace();
  if (data.access.enabled && !data.access.username) throw new Error('Sign in to Alphalist to access withholding items.');
  if (!data.workspace) throw new Error('Could not load the Alphalist workspace.');
  const taxpayer = data.workspace.profiles.find(profile => profile.id === profileId);
  if (!profileSchema.safeParse(taxpayer).success) throw new Error('Complete the taxpayer name, TIN, branch and RDO to access withholding items.');
  const merged = mergeRelatedSawt(data.workspace, details, formCode, sawtReturnRows(formCode, values, details.year), true, `return:${returnId}`);
  return { ...merged, original: data.workspace };
}

function withholdingItems(filing: Filing, workspace: Workspace): ReturnWithholdingItems {
  return {
    filing,
    entries: workspace.entries.filter(entry => entry.filingId === filing.id && entry.schedule === 'D1'),
    recipients: workspace.recipients,
  };
}

function findProjectedEntry(entries: Entry[], source: NonNullable<Entry['sawtSource']>): Entry | undefined {
  const candidates = entries.filter(({ sawtSource: other }) => other
    && other.formCode === source.formCode && other.sourceId === source.sourceId
    && other.key.split(':', 1)[0] === source.key.split(':', 1)[0]
    && Object.keys(other.values).length === Object.keys(source.values).length
    && Object.entries(source.values).every(([key, value]) => other.values[key] === value));
  // The occurrence can change when another claim from the same agent is removed.
  return candidates.find(entry => entry.sawtSource!.key === source.key) ?? (candidates.length === 1 ? candidates[0] : undefined);
}

function applyWithholdingChanges(workspace: Workspace, filing: Filing, changes: ReturnWithholdingChanges): Workspace {
  if (!changes.remove.length && !changes.upsert.length) return workspace;
  if (filing.archived) throw new Error('Restore this SAWT filing in Alphalist before editing its withholding items.');
  const entries = new Map(workspace.entries.map(entry => [entry.id, entry]));
  const filingEntries = withholdingItems(filing, workspace).entries;
  for (const removed of changes.remove) {
    const current = entries.get(removed.id);
    if (!current) continue;
    if (current.filingId !== filing.id || current.schedule !== 'D1') throw new Error('This withholding item belongs to a different filing.');
    if (current.sawtSource) throw new Error('Remove this withholding item from its schedule in the return.');
    entries.delete(current.id);
  }
  for (const edited of changes.upsert) {
    const source = edited.sawtSource;
    const byId = entries.get(edited.id);
    if (byId && (byId.filingId !== filing.id || byId.schedule !== 'D1')) throw new Error('This withholding item belongs to a different filing.');
    // Projected rows can receive their permanent ID during this save.
    const current = byId ?? (source && findProjectedEntry(filingEntries, source));
    if (source && !current?.sawtSource) throw new Error('This withholding item changed in the return schedule. Reload its current details and try again.');
    const values = { ...edited.values };
    if (source && current) {
      for (const [key, value] of Object.entries(source.values)) {
        if (values[key] !== value) continue;
        // A saved detail that still matches the old projection follows the current schedule.
        if (current.values[key] === undefined) delete values[key];
        else values[key] = current.values[key];
      }
    }
    const next: Entry = { ...current, id: current?.id ?? edited.id, filingId: filing.id, schedule: 'D1', values };
    if (edited.returnCreditField) next.returnCreditField = edited.returnCreditField;
    const validation = issues(next, filing);
    if (validation.length) throw new Error(validation[0]);
    entries.set(next.id, next);
  }
  return { ...workspace, entries: [...entries.values()] };
}

export function loadReturnWithholdingItems(profileId: string, formCode: string, returnPeriod: string, values: Record<string, string>, returnId: string): Promise<ReturnWithholdingItems> {
  return serialize(async () => {
    const { filing, workspace } = await prepareRelatedSawt(profileId, formCode, returnPeriod, values, returnId);
    return withholdingItems(filing, workspace);
  });
}

export function saveReturnWithholdingItems(profileId: string, formCode: string, returnPeriod: string, values: Record<string, string>, returnId: string, changes: ReturnWithholdingChanges): Promise<ReturnWithholdingItems> {
  return serialize(async () => {
    const { filing, workspace, original } = await prepareRelatedSawt(profileId, formCode, returnPeriod, values, returnId);
    const next = applyWithholdingChanges(workspace, filing, changes);
    if (next !== original) await persist(next);
    return withholdingItems(filing, next);
  });
}

export function openRelatedSawt(profileId: string, formCode: string, returnPeriod: string, values: Record<string, string>, returnId: string): Promise<string> {
  return serialize(async () => {
    const { filing, workspace, original } = await prepareRelatedSawt(profileId, formCode, returnPeriod, values, returnId);
    // Reopening an unchanged schedule also works when persistence is temporarily unavailable.
    if (workspace !== original) await persist(workspace);
    return filing.id;
  });
}

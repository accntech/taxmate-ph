import * as Effect from 'effect/Effect';
import type { AgentFileDelivery } from '#lib/agent-files.ts';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
import { toast } from '#lib/components/ui/toaster/index.ts';
import { vatListingHref, vatListingsHref } from './routes';
import type { ReliefOwner, ReliefWorkspace } from '#lib/profiles/linked-taxpayers.ts';
import { loadTinLibrary, type TinEntry } from '#lib/profiles/tin-library.ts';
import type { ListingEntry, ListingKind, VatListingView } from './listing-view';
import { buildLibroVatZip } from './libro-dat';
import {
  cents, cleanOwner, cleanRow, decimal, displayMonth, displayName, emptyMonth, encodeDat, exportDat,
  filename, freshWorkspace, isListingKind, isMonth, lists, localMonth, monthKey,
  peso, totals, validateDat,
} from './relief';
import { loadWorkspace, loadWorkspaceWithProfiles, printReport, saveDocument, saveWorkspace } from './storage';

type ReliefMonth = ReliefWorkspace['months'][string];
type ListingFeedback = App.PageState['vatListingFeedback'];
type ListingNavigation = { href: string; feedback?: ListingFeedback };
type EntryAction = { addEntry: true } | { editEntry: string };
type DialogAction = () => Promise<void | ListingNavigation | { focusListing: string }>;

type MountReliefOptions = {
  taxpayerId: string;
  listing?: { month: string; kind?: ListingKind; isNew: boolean };
  onCreateListing: (month: string) => void;
  onAddEntry: () => void;
  onEditEntry: (id: string) => void;
  onNavigate: (navigation: ListingNavigation) => void;
  onView: (view: VatListingView, search: string) => void;
  onFocus: (selector: string, entryId?: string, fallback?: string) => void;
  takeFeedback: () => ListingFeedback;
};

const htmlEntities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function errorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return String(error);
}

export function mountRelief(app: HTMLDivElement, {
  taxpayerId, listing, onCreateListing, onAddEntry, onEditEntry, onNavigate, onView, onFocus, takeFeedback,
}: MountReliefOptions) {
const controller = new AbortController();
let disposed = false;
let library: TinEntry[] = [];
const host = app.closest('.vat-workspace-host') ?? app;
const state = {
  workspace: freshWorkspace(), ownerId: taxpayerId, month: listing?.month ?? localMonth(), kind: listing?.kind ?? 'S',
  query: '', loading: true, loadError: '', busy: false,
};
let checklistId: string | undefined;
let savingListing = false;
let removedEntry: { row: ListingEntry; index: number } | null = null;
let routeError = '';
let routeErrorDetail = '';
let dialogAction: DialogAction | undefined;
let restoredEntryToast: ReturnType<typeof toast.success> | undefined;
const html = (value = '') => String(value).replace(/[&<>"']/g, character => htmlEntities[character]);
const icon = (name: string) => `<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><use href="#vat-relief-icon-${name}"></use></svg></span>`;
const owner = () => state.workspace.owners.find(({ id }) => id === state.ownerId);
const selectedKey = () => monthKey(requireOwner(), state.month, state.kind);
function requireOwner() {
  const current = owner();
  if (!current) throw new Error('Taxpayer not found');
  return current;
}
const currentMonth = () => owner() ? state.workspace.months[selectedKey()] ?? emptyMonth() : emptyMonth();
function dismissRestoredEntry() {
  if (restoredEntryToast) toast.dismiss(restoredEntryToast);
  restoredEntryToast = undefined;
}

function showDialogError(error: unknown) {
  const feedback = host.querySelector<HTMLElement>('#dialog[open] .dialog-error');
  if (!feedback) return;
  feedback.textContent = errorMessage(error);
  feedback.focus();
}

function render() {
  if (!app.firstElementChild) app.innerHTML = workbenchMarkup();
  onView(listingView(), state.query);
}

function workbenchMarkup() {
  return `<dialog id="dialog" aria-labelledby="dialog-title" aria-describedby="dialog-description"></dialog><div id="print-report"></div>`;
}

const taxpayerIdentifier = ({ tin, branch }: Pick<ReliefOwner, 'tin' | 'branch'>) => formatTinValue(tin + (branch ?? ''));

function taxpayerContext(taxpayer: ReliefOwner | undefined) {
  if (!taxpayer) return '<p>No taxpayer selected</p>';
  return `<p class="taxpayer-context"><strong data-record-text>${html(displayName(taxpayer))}</strong>
    <span>TIN ${html(formatTinValue(taxpayer.tin))}</span>${taxpayer.branch ? `<span>Branch ${html(taxpayer.branch)}</span>` : ''}</p>`;
}

function listingsForOwner(current: ReliefOwner) {
  return Object.entries(state.workspace.months)
    .filter(([key]) => key.startsWith(current.id + ':'))
    .sort(([a], [b]) => b.localeCompare(a));
}

function listingView(): VatListingView {
  if (state.loading) return { screen: 'loading' };
  const current = owner();
  if (state.loadError || routeError || !current) return {
    screen: 'error',
    heading: state.loadError ? 'Could not load VAT listings' : routeError || 'Taxpayer not found',
    detail: state.loadError || routeErrorDetail,
    retry: !!state.loadError,
  };
  const taxpayer = { name: displayName(current), identifier: taxpayerIdentifier(current) };
  if (!listing) return {
    screen: 'index',
    checklistId,
    taxpayer,
    fiscalYearStart: Number(current.start),
    saving: savingListing,
    rows: listingsForOwner(current).flatMap(([id, data]) => {
      const [, period, kind] = id.split(':');
      if (!isListingKind(kind)) return [];
      const vat = totals(kind, data.rows).vat;
      return [{
        id, period, kind, listing: lists[kind].title + ' · ' + displayMonth(period), listingType: lists[kind].title,
        status: data.archived ? 'Archived' : 'Saved',
        entries: data.rows.length, vat: decimal(vat), vatAmount: peso(vat), href: vatListingHref(current.id, period, kind),
      }];
    }),
  };
  const item = lists[state.kind];
  const data = currentMonth();
  const { net, vat, zero, exempt } = totals(state.kind, data.rows);
  return {
    screen: 'listing', taxpayer, kind: state.kind, title: item.summary, singular: item.singular,
    listingType: item.title, month: displayMonth(state.month),
    rows: data.rows, archived: data.archived, saving: savingListing,
    newListing: !Object.hasOwn(state.workspace.months, selectedKey()),
    fields: item.columns, counterparties: entryCounterparties(current.tin),
    removedLabel: removedEntry ? entryLabel(removedEntry.row) : undefined,
    statistics: [
      { label: state.kind === 'S' ? 'Sales excluding VAT' : 'Total excluding VAT', value: peso(net) },
      { label: state.kind === 'S' ? 'Output VAT' : state.kind === 'V' ? 'VAT remitted' : 'Input VAT', value: peso(vat) },
      { label: state.kind === 'I' ? 'Exempt importations' : state.kind === 'V' ? 'Entries with VAT' : 'Exempt & zero rated',
        value: state.kind === 'V' ? String(data.rows.filter(row => cents(row.vat) !== 0n).length) : peso(exempt + zero) },
    ],
  };
}

function entryReference(row: ListingEntry) {
  return (row.tin && formatTinValue(row.tin + (row.branch ?? ''))) || row.entry || row.receipt;
}

function entryLabel(row: ListingEntry) {
  return [displayName(row), entryReference(row)].filter(Boolean).join(' · ');
}

function entryCounterparties(taxpayerTin: string) {
  return library.filter(entry => entry.tin !== taxpayerTin).map(entry => {
    const identifier = formatTinValue(entry.tin + entry.branch);
    const name = entry.name || [entry.lastName, entry.firstName, entry.middleName].filter(Boolean).join(' ');
    return {
      id: entry.id,
      identifier,
      label: name ? `${name} · ${identifier}` : identifier,
      fields: {
        tin: entry.tin, branch: entry.branch, registered: entry.name, last: entry.lastName, first: entry.firstName,
        middle: entry.middleName, address1: entry.address, address2: entry.address2,
      },
    };
  });
}

function showDialog(title: string, content: string, label: string, onSubmit: DialogAction, { danger = false, irreversible = false } = {}) {
  const dialog = host.querySelector<HTMLDialogElement>('#dialog');
  if (!dialog) return;
  dialog.className = 'taxmate-native-modal taxmate-modal-panel';
  dialog.innerHTML = `<form id="dialog-form" novalidate>
    <div class="taxmate-modal-heading"><h2 id="dialog-title" class="taxmate-modal-title">${title}</h2>
      <button type="button" class="taxmate-modal-close" aria-label="Close dialog" data-action="close-dialog">${icon('close')}</button></div>
    <div class="taxmate-modal-body dialog-body">${content}<p class="dialog-error" role="alert" tabindex="-1"></p></div>
    <div class="taxmate-modal-footer">
      <button type="button" class="button taxmate-modal-action taxmate-modal-cancel" data-action="close-dialog">Cancel</button>
      <button type="submit" class="button taxmate-modal-action ${danger ? 'taxmate-destructive-action' : 'primary'}"${irreversible ? ' data-agent-confirm="delete"' : ''}>${label}</button></div>
    </form>`;
  dialogAction = onSubmit;
  dialog.oncancel = (event) => { if (state.busy) event.preventDefault(); };
  dialog.showModal();
}

function confirm(title: string, detail: string, label: string, onSubmit: DialogAction, options?: { danger: boolean; irreversible: boolean }) {
  const description = '<p id="dialog-description" class="taxmate-modal-description" data-taxmate-agent-read="Confirmation details">' + html(detail) + '</p>';
  showDialog(title, description, label, onSubmit, options);
}

async function updateWorkspace(next: ReliefWorkspace, revision: string) {
  const nextLibrary = await loadTinLibrary({ relief: next });
  await saveWorkspace(next, revision);
  state.workspace = next;
  state.loadError = '';
  library = nextLibrary;
}

async function saveMonth(key: string, data: ReliefMonth | null) {
  savingListing = true;
  render();
  try {
    const { workspace: latest, revision } = await loadWorkspaceWithProfiles();
    const saved = latest.months[key];
    const shown = state.workspace.months[key];
    if (!latest.owners.some(({ id }) => id === state.ownerId) ||
      saved?.archived !== shown?.archived || saved?.noncreditable !== shown?.noncreditable ||
      JSON.stringify(saved?.rows) !== JSON.stringify(shown?.rows)) {
      throw new Error('This listing changed elsewhere. Reload it before trying again.');
    }
    const months = { ...latest.months };
    if (data) months[key] = data;
    else delete months[key];
    await updateWorkspace({ ...latest, months }, revision);
  } finally {
    savingListing = false;
    if (owner()) render();
  }
}

function createListingHref(month: string, kind: string) {
  if (!isMonth(month)) throw new Error('Enter a valid taxable month.');
  if (!isListingKind(kind)) throw new Error('Choose a listing type.');
  return vatListingHref(taxpayerId, month, kind, true);
}

function whileBusy<A>(action: () => Promise<A>) {
  state.busy = true;
  const release = Effect.sync(() => { state.busy = false; });
  return runPromiseWithCause(Effect.ensuring(Effect.tryPromise(action), release));
}

async function downloadQuarter(year: string, quarter: string, deliver?: AgentFileDelivery) {
  if (state.busy) return false;
  return whileBusy(async () => {
    const latest = await loadWorkspace();
    const taxpayer = latest.owners.find(({ id }) => id === taxpayerId);
    if (!taxpayer) throw new Error('This taxpayer is no longer available.');
    if (taxpayer.start !== owner()?.start) throw new Error('The fiscal year start changed. Reload VAT listings and try again.');
    const { name, bytes } = await buildLibroVatZip(latest, taxpayer, year, quarter);
    if (deliver) {
      deliver(name, bytes);
      return true;
    }
    return await saveDocument(name, bytes);
  });
}

function datFile() {
  const data = currentMonth();
  if (disposed || !listing || state.loadError || !data.rows.length) {
    throw new Error('Open a VAT listing with entries before exporting a DAT file.');
  }
  const taxpayer = requireOwner();
  const name = filename(taxpayer.tin, state.month, state.kind);
  const content = exportDat(taxpayer, state.month, state.kind, data);
  const result = validateDat(content, name);
  if (result.errors.length) throw new Error(result.errors[0].message);
  return { name, bytes: encodeDat(content) };
}

async function updateEntry(values: Record<string, string>, existing?: ListingEntry) {
  const data = currentMonth();
  const row = { id: existing?.id ?? crypto.randomUUID(), ...cleanRow(state.kind, values, requireOwner().tin) };
  const rows = existing ? data.rows.map(item => item.id === row.id ? row : item) : [...data.rows, row];
  await saveMonth(selectedKey(), { ...data, rows });
  state.query = '';
  return row.id;
}

async function saveEntry(values: Record<string, string>, editId?: string) {
  const data = currentMonth();
  if (state.loading || state.busy || state.loadError || !listing || routeError || data.archived) return;
  const existing = editId === undefined ? undefined : data.rows.find(row => row.id === editId);
  if (editId !== undefined && !existing) throw new Error('This entry is no longer available to edit.');
  return whileBusy(async () => {
    cleanOwner(requireOwner());
    const id = await updateEntry(values, existing);
    render();
    return id;
  });
}

async function importEntries(rows: Record<string, string>[]) {
  const data = currentMonth();
  if (disposed || state.loading || state.busy || state.loadError || !listing || routeError || data.archived) {
    throw new Error('This listing is unavailable for import.');
  }
  return whileBusy(async () => {
    cleanOwner(requireOwner());
    const imported = rows.map(row => ({ ...row, id: crypto.randomUUID() }));
    await saveMonth(selectedKey(), { ...data, rows: [...data.rows, ...imported] });
    state.query = '';
    dismissRestoredEntry();
    render();
  });
}

function focusHeading() {
  onFocus('.vat-listing-screen h1');
}

function focusSavedListing(key: string) {
  onFocus(`[data-listing-key="${CSS.escape(key)}"] .vat-listing-menu-trigger`, undefined, '.vat-listing-screen h1');
}

async function handleAction(action: string, item?: string): Promise<EntryAction | undefined> {
  if (state.loadError && !['retry', 'close-dialog'].includes(action)) throw new Error('Reload the workspace before editing.');
  const data = currentMonth();
  const current = owner();
  switch (action) {
    case 'retry':
      await initialize();
      break;
    case 'listing-new':
      cleanOwner(requireOwner());
      onCreateListing(state.month);
      break;
    case 'listing-archive':
    case 'listing-restore':
    case 'listing-delete': {
      if (listing || !current || !item?.startsWith(`${current.id}:`) || !Object.hasOwn(state.workspace.months, item)) break;
      const monthData = state.workspace.months[item];
      const [, month, kind] = item.split(':');
      if (!isListingKind(kind)) break;
      const name = `${lists[kind].title} · ${displayMonth(month)}`;
      if (action === 'listing-restore' && monthData.archived) {
        await saveMonth(item, { ...monthData, archived: false });
        toast.success(`${name} restored.`);
        focusSavedListing(item);
      } else if (action === 'listing-archive' && !monthData.archived) {
        confirm('Archive listing', `Archive ${name}? You can restore it from VAT listings.`, 'Archive listing', async () => {
          await saveMonth(item, { ...monthData, archived: true });
          toast.success(`${name} archived.`);
          return { focusListing: item };
        });
      } else if (action === 'listing-delete') {
        confirm('Delete listing', `Permanently delete ${name} and all its entries?`, 'Delete listing', async () => {
          await saveMonth(item, null);
          toast.success(`${name} deleted.`);
        }, { danger: true, irreversible: true });
      }
      break;
    }
    case 'close-dialog':
      host.querySelector<HTMLDialogElement>('#dialog')?.close();
      break;
    case 'row-new':
      cleanOwner(requireOwner());
      return { addEntry: true };
    case 'row-edit': {
      if (listing && item !== undefined && !routeError && !data.archived && data.rows.some(({ id }) => id === item)) {
        cleanOwner(requireOwner());
        return { editEntry: item };
      }
      break;
    }
    case 'row-delete': {
      const index = data.rows.findIndex(({ id }) => id === item);
      const row = data.rows[index];
      if (!row) break;
      const rows = data.rows.filter(({ id }) => id !== item);
      const detail = 'Remove ' + entryLabel(row) + ' from this listing?' +
        (rows.length ? '' : ' Removing the last entry also removes the listing.');
      confirm('Remove entry', detail, 'Remove entry', async () => {
        const key = selectedKey();
        await saveMonth(key, rows.length ? { ...data, rows } : null);
        if (!rows.length) {
          removedEntry = null;
          return { href: vatListingsHref(taxpayerId), feedback: { key, message: 'Empty listing removed.' } };
        }
        removedEntry = { row, index };
        dismissRestoredEntry();
      }, { danger: true, irreversible: rows.length === 0 });
      break;
    }
    case 'row-undo': {
      if (!removedEntry) break;
      const { row, index } = removedEntry;
      const rows = data.rows.slice();
      rows.splice(index, 0, row);
      await saveMonth(selectedKey(), { ...data, rows });
      removedEntry = null;
      if (!Object.values(row).some(value => value.toLowerCase().includes(state.query.trim().toLowerCase()))) {
        state.query = '';
      }
      render();
      onFocus(`[data-vat-entry-actions="${CSS.escape(row.id)}"] .vat-row-menu-trigger`, row.id);
      dismissRestoredEntry();
      restoredEntryToast = toast.success(entryLabel(row) + ' restored.');
      break;
    }
    case 'export-dat': {
      const { name, bytes } = datFile();
      if (await saveDocument(name, bytes) && !disposed) toast.success('DAT file saved.');
      break;
    }
    case 'archive':
      if (!Object.hasOwn(state.workspace.months, selectedKey())) break;
      confirm('Archive listing', 'Lock this listing for editing? You can restore it from VAT listings.', 'Archive listing', async () => {
        const key = selectedKey();
        await saveMonth(key, { ...data, archived: true });
        return { href: vatListingsHref(taxpayerId), feedback: { key, message: 'Listing archived.' } };
      });
      break;
    case 'unarchive':
      await saveMonth(selectedKey(), { ...data, archived: false });
      render();
      focusHeading();
      toast.success('Listing available for editing.');
      break;
    case 'print-listing': {
      const listing = lists[state.kind].summary;
      const report = host.querySelector('#print-report');
      if (!report) break;
      report.innerHTML = `<h1>${listing}</h1>
        ${taxpayerContext(current)}
        ${printListing(data.rows)}`;
      await printReport();
      break;
    }
  }
  return undefined;
}

function printListing(rows: ListingEntry[]) {
  const total = totals(state.kind, rows);
  const partyHeading = state.kind === 'S' ? 'Customer' : state.kind === 'P' ? 'Supplier' : 'Counterparty';
  const identifierHeading = state.kind === 'S' || state.kind === 'P' ? 'TIN / branch' : 'TIN / reference';
  const entries = rows.map((row) => {
    const amount = totals(state.kind, [row]);
    return `<tr><td data-record-text>${html(displayName(row))}</td><td data-record-text>${html(entryReference(row) || '—')}</td>
      <td class="align-number">${peso(amount.base)}</td><td class="align-number">${peso(amount.exempt)}</td>
      <td class="align-number">${peso(amount.zero)}</td><td class="align-number">${peso(amount.vat)}</td></tr>`;
  });
  const lastEntry = entries.pop() ?? '';
  return `<p class="print-period">${html(displayMonth(state.month))}</p>
    <table><thead><tr><th>${partyHeading}</th><th>${identifierHeading}</th><th class="align-number">Taxable</th>
      <th class="align-number">Exempt</th><th class="align-number">Zero rated</th><th class="align-number">VAT</th></tr></thead>
      <tbody>${entries.join('')}</tbody>
      <tbody class="print-totals">${lastEntry}
      <tr><th scope="row" colspan="2">Monthly total</th><th class="align-number">${peso(total.base)}</th>
        <th class="align-number">${peso(total.exempt)}</th><th class="align-number">${peso(total.zero)}</th>
        <th class="align-number">${peso(total.vat)}</th></tr></tbody>
    </table>`;
}

app.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLElement>('[data-action]');
  if (button?.dataset.action !== undefined) await perform(button.dataset.action, button.dataset.item);
}, { signal: controller.signal });

async function perform(action: string, item?: string) {
  if (state.loading || state.busy) return;
  state.busy = true;
  let result;
  try {
    result = await handleAction(action, item);
  } catch (error) {
    if (!disposed) toast.error(errorMessage(error));
  } finally {
    state.busy = false;
  }
  if (!result) return;
  if ('addEntry' in result) onAddEntry();
  else onEditEntry(result.editEntry);
}

app.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.id !== 'dialog-form' || state.busy || !dialogAction) return;
  const dialog = host.querySelector<HTMLDialogElement>('#dialog');
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]');
  if (!dialog || !submit) return;
  state.busy = true;
  const controls = [...form.querySelectorAll('button')].map(control => [control, control.disabled] as const);
  for (const [control] of controls) control.disabled = true;
  submit.disabled = true;
  let result;
  try {
    result = await dialogAction();
    dialog.close();
    if (!result) {
      render();
      focusHeading();
    }
  } catch (error) {
    showDialogError(error);
  } finally {
    for (const [control, disabled] of controls) control.disabled = disabled;
    state.busy = false;
  }
  if (!result) return;
  if ('focusListing' in result) focusSavedListing(result.focusListing);
  else onNavigate(result);
}, { signal: controller.signal });

async function initialize() {
  state.loading = true;
  state.loadError = '';
  routeError = '';
  routeErrorDetail = '';
  removedEntry = null;
  render();
  try {
    const { workspace, profiles } = await loadWorkspaceWithProfiles();
    state.workspace = workspace;
    // Old listings retain owner snapshots even after a shared taxpayer is deleted.
    checklistId = profiles.find(profile => profile.id === taxpayerId)?.id;
    if (!owner()) routeError = 'Taxpayer not found';
    else if (listing) {
      if (!isMonth(listing.month) || !isListingKind(listing.kind)) {
        routeError = 'VAT listing not found';
      } else if (!Object.hasOwn(state.workspace.months, selectedKey())) {
        if (!listing.isNew) routeError = 'VAT listing not found';
        else {
          try {
            cleanOwner(requireOwner());
          } catch (error) {
            routeError = 'Could not create VAT listing';
            routeErrorDetail = errorMessage(error);
          }
        }
      }
      if (!routeError) library = await loadTinLibrary({ relief: state.workspace });
    }
  } catch (error) {
    state.loadError = 'The local workspace could not be loaded. ' + errorMessage(error);
  } finally {
    state.loading = false;
    if (!disposed) {
      const feedback = !state.loadError && !routeError ? takeFeedback() : undefined;
      render();
      if (feedback) {
        toast.success(feedback.message);
        if (Object.hasOwn(state.workspace.months, feedback.key)) focusSavedListing(feedback.key);
        else focusHeading();
      }
    }
  }
}
window.addEventListener('pageshow', event => {
  if (event.persisted) void initialize();
}, { signal: controller.signal });
void initialize();
return {
  action: perform,
  createListingHref,
  datFile,
  downloadQuarter,
  importEntries,
  ownerTin: () => owner()?.tin,
  setQuery: (value: string) => { state.query = value; },
  addEntry: (values: Record<string, string>) => saveEntry(values),
  editEntry: (id: string | null | undefined, values: Record<string, string>) => saveEntry(values, id ?? ''),
  discard: () => {
    host.querySelector<HTMLDialogElement>('dialog[open]')?.close();
  },
  busy: () => state.busy,
  editing: () => !!host.querySelector('dialog[open]'),
  destroy: () => { disposed = true; controller.abort(); app.replaceChildren(); }
};
}

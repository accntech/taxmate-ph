// @ts-nocheck
// Ported source module, covered by RELIEF compatibility tests.
import { formatTinValue } from '$lib/components/ui/tin-input/tin';
import { vatListingHref, vatListingsHref } from './routes';
import { loadTinLibrary } from '$lib/profiles/tin-library';
import { buildLibroVatZip } from './libro-dat';
import {
  cents, cleanOwner, cleanRow, decimal, displayMonth, displayName, emptyMonth, encodeDat, exportDat,
  filename, freshWorkspace, isMonth, lists, localMonth, monthKey,
  peso, totals, validateDat,
} from './relief.js';
import { loadWorkspace, printReport, saveDocument, saveWorkspace } from './storage.js';

export function mountRelief(app, { taxpayerId, listing, onCreateListing, onAddEntry, onEditEntry, onNavigate, onView, onFocus, feedback }) {
const controller = new AbortController();
let disposed = false;
let library = [];
const host = app.closest('.vat-workspace-host') ?? app;
const state = {
  workspace: freshWorkspace(), ownerId: taxpayerId, month: listing?.month ?? localMonth(), kind: listing?.kind ?? 'S',
  query: '', loading: true, loadError: '', message: null, busy: false,
};
let savingListing = false;
let removedEntry = null;
let routeError = '';
let routeErrorDetail = '';
let dialogAction;
let messageTimer;
const html = (value = '') => String(value).replace(/[&<>"']/g, (character) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const icon = (name) => `<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><use href="#vat-relief-icon-${name}"></use></svg></span>`;
const owner = () => state.workspace.owners.find(({ id }) => id === state.ownerId);
const selectedKey = () => monthKey(owner(), state.month, state.kind);
const currentMonth = () => owner() ? state.workspace.months[selectedKey()] ?? emptyMonth() : emptyMonth();
function toast(message, error = false) {
  clearTimeout(messageTimer);
  state.message = { message, error };
  const status = host.querySelector('#toast');
  if (status) status.innerHTML = toastContent();
  messageTimer = setTimeout(clearToast, error ? 12000 : 5000);
}

function clearToast() {
  clearTimeout(messageTimer);
  state.message = null;
  const status = host.querySelector('#toast');
  if (status) status.innerHTML = '';
}

function showDialogError(error) {
  const feedback = host.querySelector('#dialog[open] .dialog-error');
  feedback.textContent = error.message ?? String(error);
  feedback.focus();
}

function toastContent() {
  const feedback = state.message;
  return feedback ? `<div class="toast ${feedback.error ? 'error' : ''}">${icon(feedback.error ? 'warning' : 'check')}${html(feedback.message)}</div>` : '';
}

function render() {
  if (!app.firstElementChild) app.innerHTML = workbenchMarkup();
  onView(listingView(), state.query);
}

function workbenchMarkup() {
  return `<div id="toast" role="status" aria-live="polite">${toastContent()}</div>
    <dialog id="dialog" aria-labelledby="dialog-title"></dialog><div id="print-report"></div>`;
}

const taxpayerIdentifier = ({ tin, branch }) => formatTinValue(tin + (branch ?? ''));

function taxpayerContext(taxpayer) {
  if (!taxpayer) return '<p>No taxpayer selected</p>';
  return `<p class="taxpayer-context"><strong data-record-text>${html(displayName(taxpayer))}</strong>
    <span>TIN ${html(formatTinValue(taxpayer.tin))}</span>${taxpayer.branch ? `<span>Branch ${html(taxpayer.branch)}</span>` : ''}</p>`;
}

function listingsForOwner(current) {
  return current ? Object.entries(state.workspace.months)
    .filter(([key]) => key.startsWith(current.id + ':'))
    .sort(([a], [b]) => b.localeCompare(a)) : [];
}

function listingView() {
  if (state.loading) return { screen: 'loading' };
  if (state.loadError || routeError) return {
    screen: 'error',
    heading: state.loadError ? 'Could not load VAT listings' : routeError,
    detail: state.loadError || routeErrorDetail,
    retry: !!state.loadError,
  };
  const current = owner();
  const taxpayer = { name: displayName(current), identifier: taxpayerIdentifier(current) };
  if (!listing) return {
    screen: 'index',
    taxpayer,
    fiscalYearStart: Number(current.start),
    saving: savingListing,
    rows: listingsForOwner(current).map(([id, data]) => {
      const [, period, kind] = id.split(':');
      const vat = totals(kind, data.rows).vat;
      return {
        id, period, kind, listing: lists[kind].title + ' · ' + displayMonth(period), listingType: lists[kind].title,
        status: data.archived ? 'Archived' : 'Saved',
        entries: data.rows.length, vat: decimal(vat), vatAmount: peso(vat), href: vatListingHref(current.id, period, kind),
      };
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
    fields: item.columns, counterparties: entryCounterparties(),
    removedLabel: removedEntry ? entryLabel(removedEntry.row) : undefined,
    statistics: [
      { label: state.kind === 'S' ? 'Sales excluding VAT' : 'Total excluding VAT', value: peso(net) },
      { label: state.kind === 'S' ? 'Output VAT' : state.kind === 'V' ? 'VAT remitted' : 'Input VAT', value: peso(vat) },
      { label: state.kind === 'I' ? 'Exempt importations' : state.kind === 'V' ? 'Entries with VAT' : 'Exempt & zero rated',
        value: state.kind === 'V' ? String(data.rows.filter(row => cents(row.vat) !== 0n).length) : peso(exempt + zero) },
    ],
  };
}

function entryReference(row) {
  return (row.tin && formatTinValue(row.tin + (row.branch ?? ''))) || row.entry || row.receipt;
}

function entryLabel(row) {
  return [displayName(row), entryReference(row)].filter(Boolean).join(' · ');
}

function entryCounterparties() {
  const taxpayerTin = owner().tin;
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

function showDialog(title, content, label, onSubmit, { danger = false } = {}) {
  const dialog = host.querySelector('#dialog');
  dialog.className = 'taxmate-native-modal taxmate-modal-panel';
  dialog.innerHTML = `<form id="dialog-form" novalidate>
    <div class="taxmate-modal-heading"><h2 id="dialog-title" class="taxmate-modal-title">${title}</h2>
      <button type="button" class="taxmate-modal-close" aria-label="Close dialog" data-action="close-dialog">${icon('close')}</button></div>
    <div class="taxmate-modal-body dialog-body">${content}<p class="dialog-error" role="alert" tabindex="-1"></p></div>
    <div class="taxmate-modal-footer">
      <button type="button" class="button taxmate-modal-action taxmate-modal-cancel" data-action="close-dialog">Cancel</button>
      <button type="submit" class="button taxmate-modal-action ${danger ? 'taxmate-destructive-action' : 'primary'}">${label}</button></div>
    </form>`;
  dialogAction = onSubmit;
  dialog.oncancel = (event) => { if (state.busy) event.preventDefault(); };
  dialog.showModal();
}

function confirm(title, detail, label, onSubmit, danger = false) {
  showDialog(title, '<p class="taxmate-modal-description">' + html(detail) + '</p>', label, onSubmit, { danger });
}

async function updateWorkspace(next) {
  const nextLibrary = await loadTinLibrary({ relief: next });
  await saveWorkspace(next);
  state.workspace = next;
  state.loadError = '';
  library = nextLibrary;
}

async function saveMonth(key, data) {
  savingListing = true;
  render();
  try {
    const latest = await loadWorkspace();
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
    await updateWorkspace({ ...latest, months });
  } finally {
    savingListing = false;
    if (owner()) render();
  }
}

function createListingHref(month, kind) {
  if (!isMonth(month)) throw new Error('Enter a valid taxable month.');
  if (!Object.hasOwn(lists, kind)) throw new Error('Choose a listing type.');
  return vatListingHref(taxpayerId, month, kind, true);
}

/** @param {string} year @param {string} quarter */
async function downloadQuarter(year, quarter) {
  if (state.busy) return false;
  state.busy = true;
  try {
    const latest = await loadWorkspace();
    const taxpayer = latest.owners.find(({ id }) => id === taxpayerId);
    if (!taxpayer) throw new Error('This taxpayer is no longer available.');
    if (taxpayer.start !== owner()?.start) throw new Error('The fiscal year start changed. Reload VAT listings and try again.');
    const { name, bytes } = await buildLibroVatZip(latest, taxpayer, year, quarter);
    const saved = await saveDocument(name, bytes);
    if (saved) toast('VAT Relief ZIP saved.');
    return saved;
  } finally {
    state.busy = false;
  }
}

async function updateEntry(values, existing) {
  const data = currentMonth();
  const row = { id: existing?.id ?? crypto.randomUUID(), ...cleanRow(state.kind, values, owner().tin) };
  const rows = existing ? data.rows.map(item => item.id === row.id ? row : item) : [...data.rows, row];
  await saveMonth(selectedKey(), { ...data, rows });
  state.query = '';
  return row.id;
}

async function saveEntry(values, editId) {
  const data = currentMonth();
  if (state.loading || state.busy || state.loadError || !listing || routeError || data.archived) return;
  const existing = editId === undefined ? undefined : data.rows.find(row => row.id === editId);
  if (editId !== undefined && !existing) throw new Error('This entry is no longer available to edit.');
  state.busy = true;
  try {
    cleanOwner(owner());
    const id = await updateEntry(values, existing);
    render();
    return id;
  } finally {
    state.busy = false;
  }
}

/** @param {Record<string, string>[]} rows */
async function importEntries(rows) {
  const data = currentMonth();
  if (disposed || state.loading || state.busy || state.loadError || !listing || routeError || data.archived) {
    throw new Error('This listing is unavailable for import.');
  }
  state.busy = true;
  try {
    cleanOwner(owner());
    const imported = rows.map(row => ({ ...row, id: crypto.randomUUID() }));
    await saveMonth(selectedKey(), { ...data, rows: [...data.rows, ...imported] });
    state.query = '';
    clearToast();
    render();
  } finally {
    state.busy = false;
  }
}

function focusHeading() {
  onFocus('.vat-listing-screen h1');
}

function focusSavedListing(key) {
  onFocus(`[data-listing-key="${CSS.escape(key)}"] .vat-listing-menu-trigger`, undefined, '.vat-listing-screen h1');
}

async function handleAction(action, item) {
  if (state.loadError && !['retry', 'close-dialog'].includes(action)) throw new Error('Reload the workspace before editing.');
  const data = currentMonth();
  const current = owner();
  switch (action) {
    case 'retry':
      await initialize();
      break;
    case 'listing-new':
      cleanOwner(current);
      onCreateListing(state.month);
      break;
    case 'listing-archive':
    case 'listing-restore':
    case 'listing-delete': {
      if (listing || !current || !item?.startsWith(`${current.id}:`) || !Object.hasOwn(state.workspace.months, item)) break;
      const monthData = state.workspace.months[item];
      const [, month, kind] = item.split(':');
      const name = `${lists[kind].title} · ${displayMonth(month)}`;
      if (action === 'listing-restore' && monthData.archived) {
        await saveMonth(item, { ...monthData, archived: false });
        toast(`${name} restored.`);
        focusSavedListing(item);
      } else if (action === 'listing-archive' && !monthData.archived) {
        confirm('Archive listing', `Archive ${name}? You can restore it from VAT listings.`, 'Archive listing', async () => {
          await saveMonth(item, { ...monthData, archived: true });
          toast(`${name} archived.`);
          return { focusListing: item };
        });
      } else if (action === 'listing-delete') {
        confirm('Delete listing', `Permanently delete ${name} and all its entries?`, 'Delete listing', async () => {
          await saveMonth(item, null);
          toast(`${name} deleted.`);
        }, true);
      }
      break;
    }
    case 'close-dialog':
      host.querySelector('#dialog').close();
      break;
    case 'row-new':
      cleanOwner(current);
      return { addEntry: true };
    case 'row-edit': {
      if (listing && !routeError && !data.archived && data.rows.some(({ id }) => id === item)) {
        cleanOwner(current);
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
        clearToast();
      }, true);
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
      toast(entryLabel(row) + ' restored.');
      break;
    }
    case 'export-dat': {
      const name = filename(current.tin, state.month, state.kind);
      const content = exportDat(current, state.month, state.kind, data);
      const result = validateDat(content, name);
      if (result.errors.length) throw new Error(result.errors[0].message);
      if (await saveDocument(name, encodeDat(content))) toast('DAT file saved.');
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
      toast('Listing available for editing.');
      break;
    case 'print-listing': {
      const listing = lists[state.kind].summary;
      const report = host.querySelector('#print-report');
      report.innerHTML = `<h1>${listing}</h1>
        ${taxpayerContext(current)}
        ${printListing(data.rows)}`;
      await printReport();
      break;
    }
  }
}

function printListing(rows) {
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
  const button = event.target.closest('[data-action]');
  if (button) await perform(button.dataset.action, button.dataset.item);
}, { signal: controller.signal });

/** @param {string} action @param {string} [item] */
async function perform(action, item) {
  if (state.loading || state.busy) return;
  state.busy = true;
  let result;
  try {
    result = await handleAction(action, item);
  } catch (error) {
    toast(error.message ?? String(error), true);
  } finally {
    state.busy = false;
  }
  if (result?.addEntry) onAddEntry();
  else if (result?.editEntry) onEditEntry(result.editEntry);
  else if (result) onNavigate(result);
}

app.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (event.target.id !== 'dialog-form' || state.busy) return;
  state.busy = true;
  const dialog = host.querySelector('#dialog');
  const submit = event.target.querySelector('[type="submit"]');
  const controls = [...event.target.querySelectorAll('button')].map(control => [control, control.disabled]);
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
  if (result?.focusListing) focusSavedListing(result.focusListing);
  else if (result) onNavigate(result);
}, { signal: controller.signal });

async function initialize() {
  state.loading = true;
  state.loadError = '';
  routeError = '';
  routeErrorDetail = '';
  removedEntry = null;
  render();
  try {
    state.workspace = await loadWorkspace();
    if (!owner()) routeError = 'Taxpayer not found';
    else if (listing) {
      if (!isMonth(listing.month) || !listing.kind || !Object.hasOwn(lists, listing.kind)) {
        routeError = 'VAT listing not found';
      } else if (!Object.hasOwn(state.workspace.months, selectedKey())) {
        if (!listing.isNew) routeError = 'VAT listing not found';
        else {
          try {
            cleanOwner(owner());
          } catch (error) {
            routeError = 'Could not create VAT listing';
            routeErrorDetail = error.message ?? String(error);
          }
        }
      }
      if (!routeError) library = await loadTinLibrary({ relief: state.workspace });
    }
  } catch (error) {
    state.loadError = 'The local workspace could not be loaded. ' + (error.message ?? String(error));
  } finally {
    state.loading = false;
    if (!disposed) {
      if (feedback && !state.loadError && !routeError) toast(feedback.message);
      render();
      if (feedback) {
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
  downloadQuarter,
  importEntries,
  ownerTin: () => owner()?.tin,
  setQuery: (value) => { state.query = value; },
  addEntry: (values) => saveEntry(values),
  editEntry: (id, values) => saveEntry(values, id ?? ''),
  discard: () => {
    host.querySelector('dialog[open]')?.close();
  },
  busy: () => state.busy,
  editing: () => !!host.querySelector('dialog[open]'),
  destroy: () => { disposed = true; controller.abort(); clearTimeout(messageTimer); app.replaceChildren(); }
};
}

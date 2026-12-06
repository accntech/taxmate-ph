// @ts-nocheck
// Ported source module, covered by RELIEF compatibility tests.
import { loadTinLibrary } from '$lib/profiles/tin-library';
import { saveReliefTaxpayer } from '$lib/profiles/linked-taxpayers';
import grid from 'lucide/icons/layout-grid.svg?raw';
import list from 'lucide/icons/list-checks.svg?raw';
import chart from 'lucide/icons/chart-no-axes-column.svg?raw';
import folders from 'lucide/icons/archive.svg?raw';
import building from 'lucide/icons/building-2.svg?raw';
import arrowUpRight from 'lucide/icons/arrow-up-right.svg?raw';
import bag from 'lucide/icons/shopping-bag.svg?raw';
import truck from 'lucide/icons/truck.svg?raw';
import globe from 'lucide/icons/globe.svg?raw';
import plus from 'lucide/icons/plus.svg?raw';
import download from 'lucide/icons/download.svg?raw';
import upload from 'lucide/icons/upload.svg?raw';
import search from 'lucide/icons/search.svg?raw';
import check from 'lucide/icons/check.svg?raw';
import file from 'lucide/icons/file-text.svg?raw';
import arrow from 'lucide/icons/arrow-right.svg?raw';
import edit from 'lucide/icons/pencil.svg?raw';
import trash from 'lucide/icons/trash-2.svg?raw';
import close from 'lucide/icons/x.svg?raw';
import printer from 'lucide/icons/printer.svg?raw';
import warning from 'lucide/icons/circle-alert.svg?raw';
import {
  calculateVat, cents, cleanOwner, cleanRow, csvTemplate, decimal, displayMonth, displayName, emptyMonth, encodeDat, exportDat,
  filename, freshWorkspace, importCsv, isMonth, lists, localMonth, monthKey, monthNames, ownerFields, parseBackup,
  peso, quarterFor, totals, validateDat,
} from './relief.js';
import { findImportOwner, importLegacy } from './legacy.js';
import { loadWorkspace, openDocument, openLegacyTables, printReport, saveDocument, saveWorkspace, snapshotWorkspace } from './storage.js';

export function mountRelief(app) {
const controller = new AbortController();
let disposed = false;
let library = [];
const doc = { querySelector: (selector) => app.querySelector(selector), getElementById: (id) => app.querySelector('#' + CSS.escape(id)) };
const icons = { grid, list, chart, archive: folders, building, sales: arrowUpRight, purchases: bag,
  imports: truck, services: globe, plus, download, upload, search, check, file, arrow, edit, trash, close, printer, warning };
const nav = [
  ['workspace', 'Workspace', 'grid'], ['validator', 'DAT validator', 'list'],
  ['reports', 'Reports', 'chart'], ['data', 'Data & backups', 'archive'],
];
const state = {
  workspace: freshWorkspace(), ownerId: null, month: localMonth(), kind: 'S', page: 'workspace',
  query: '', validation: null, reportPeriod: 'quarter', loadError: '', message: null, busy: false,
};
let dialogAction;
let messageTimer;
const html = (value = '') => String(value).replace(/[&<>"']/g, (character) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const icon = (name) => `<span class="icon" aria-hidden="true">${icons[name]}</span>`;
const button = (label, action, glyph, style = '', disabled = false) =>
  `<button type="button" class="button ${style}" data-action="${action}" ${disabled ? 'disabled' : ''}>${glyph ? icon(glyph) : ''}${label}</button>`;
const iconButton = (label, action, glyph, item = '') =>
  `<button type="button" class="icon-button" data-action="${action}" data-item="${html(item)}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`;
const owner = () => state.workspace.owners.find(({ id }) => id === state.ownerId);
const selectedKey = () => monthKey(owner(), state.month, state.kind);
const currentMonth = () => owner() ? state.workspace.months[selectedKey()] ?? emptyMonth() : emptyMonth();
const fiscalQuarter = () => quarterFor(state.month, owner()?.start);

function toast(message, error = false) {
  clearTimeout(messageTimer);
  state.message = { message, error };
  const status = doc.querySelector('#toast');
  if (status) status.innerHTML = toastContent();
  messageTimer = setTimeout(() => {
    state.message = null;
    const status = doc.querySelector('#toast');
    if (status) status.innerHTML = '';
  }, error ? 12000 : 5000);
}

function toastContent() {
  const feedback = state.message;
  return feedback ? `<div class="toast ${feedback.error ? 'error' : ''}">${icon(feedback.error ? 'warning' : 'check')}${html(feedback.message)}</div>` : '';
}

function render() {
  const active = nav.find(([id]) => id === state.page);
  const current = owner();
  app.innerHTML = `
    <nav class="module-nav" aria-label="VAT Relief navigation">
      ${nav.map(([id, label, glyph]) => `<button type="button" data-action="nav" data-item="${id}" ${state.page === id ? 'aria-current="page"' : ''}>${icon(glyph)}${label}</button>`).join('')}
      <a href="/tin-library">TIN Library</a><a href="/ebirforms/taxpayers">Shared taxpayers</a>
    </nav>
    <div class="shell">
      <header class="topbar">
        <span class="crumb"><b>${active[1]}</b></span>
        <div class="owner-tools">
          ${icon('building')}
          <select id="owner-select" aria-label="Active taxpayer" ${current ? '' : 'disabled'}>
            ${current ? state.workspace.owners.map((item) => `<option value="${html(item.id)}" ${item.id === current.id ? 'selected' : ''}>${html(displayName(item))}${item.branch ? ' · ' + html(item.branch) : ''}</option>`).join('')
              : '<option>No taxpayer selected</option>'}
          </select>
          ${current ? iconButton('Edit taxpayer', 'owner-edit', 'edit') : ''}
          ${iconButton('Add taxpayer', 'owner-new', 'plus')}
        </div>
      </header>
      <div class="workspace-content" id="content">
        ${state.loadError ? `<div class="notice danger" role="alert">${icon('warning')}${html(state.loadError)}${button('Retry', 'retry', 'arrow')}</div>` : ''}
        ${({ workspace: workspaceView, validator: validatorView, reports: reportsView, data: dataView })[state.page]()}
      </div>
    </div>
    <div id="toast" role="status" aria-live="polite">${toastContent()}</div>
    <dialog id="dialog" aria-labelledby="dialog-title"></dialog><div id="print-report"></div>
  `;
}

const heading = (title, subtitle, actions = '') => `<div class="page-heading"><div><h1 tabindex="-1">${title}</h1>
  <p>${subtitle}</p></div><div class="heading-actions">${actions}</div></div>`;
const periodPicker = () => `<label class="period-field"><span>Taxable month</span>
    <input id="month-select" type="month" min="1900-01" max="2199-12" value="${html(state.month)}"></label>`;

function workspaceView() {
  const item = lists[state.kind];
  const data = currentMonth();
  const current = owner();
  const { net, vat, zero, exempt } = totals(state.kind, data.rows);
  const { number, months } = fiscalQuarter();
  const headingActions = current
    ? button('Export DAT', 'export-dat', 'download', '', !data.rows.length) +
      button('Add ' + item.singular, 'row-new', 'plus', 'primary', data.archived)
    : button('Add taxpayer', 'owner-new', 'plus', 'primary', !!state.loadError);
  const vatLabel = state.kind === 'S' ? 'Output VAT' : state.kind === 'V' ? 'VAT remitted' : 'Input VAT';
  return `${heading('VAT listings', 'Prepare monthly schedules for your quarterly RELIEF listings.', headingActions)}
    <section class="period-strip">
      ${periodPicker()}
      <div class="period-context">
        <strong>Quarter ${number}</strong><span>${html(displayMonth(months[0]))} – ${html(displayMonth(months[2]))}</span>
      </div>
      ${current ? `<div class="period-owner"><small>OWNER TIN</small><strong>${html(current.tin)}</strong></div>` : ''}
    </section>
    <div class="tabs" aria-label="Listing type">
      ${Object.entries(lists).map(([id, item]) => `<button type="button" data-action="kind" data-item="${id}"
        aria-pressed="${state.kind === id}">${icon(item.icon)}${item.title}</button>`).join('')}
    </div>
    <div class="metrics">
      ${metric(state.kind === 'S' ? 'Sales excluding VAT' : 'Total excluding VAT', peso(net), 'sales')}
      ${metric(vatLabel, peso(vat), 'file')}
      ${metric(state.kind === 'I' ? 'Exempt importations' : state.kind === 'V' ? 'Entries with VAT' : 'Exempt & zero rated',
        state.kind === 'V' ? String(data.rows.filter((row) => cents(row.vat) !== 0n).length) : peso(exempt + zero), 'list')}
    </div>
    <section class="card ledger">
      <div class="card-heading">
        <div><h2>${item.summary}</h2><p>${data.rows.length} ${data.rows.length === 1 ? 'entry' : 'entries'} · ${html(displayMonth(state.month))}
          ${data.archived ? '<span class="pill">Archived</span>' : ''}</p></div>
        <div class="card-actions">
          <label class="search">${icon('search')}<input id="query" aria-label="Search entries" placeholder="Search entries" value="${html(state.query)}" ${data.rows.length ? '' : 'disabled'}></label>
          ${button('Import CSV', 'import-csv', 'upload', '', !current || data.archived)}
        </div>
      </div>
      ${data.rows.length ? `<div class="table-wrap"><table><thead><tr><th>${state.kind === 'I' ? 'Foreign seller / Entry no.' : 'Counterparty'}</th>
        <th>${state.kind === 'I' ? 'Assessment date' : state.kind === 'V' ? 'Country' : 'TIN'}</th>
        <th class="align-number">Net amount</th><th class="align-number">VAT</th><th class="align-number">Actions</th></tr></thead>
        <tbody id="ledger-rows">${rowMarkup(data)}</tbody></table></div>` : `
        <div class="empty">
          <div class="empty-icon">${icon(item.icon)}</div>
          <h3>${current ? 'No ' + item.title.toLowerCase() + ' entries this month' : 'Set up your first taxpayer'}</h3>
          <p>${current ? 'Add an entry or import a CSV to start this listing.' : 'Enter the taxpayer details that will appear in each DAT header.'}</p>
          ${current ? button('Add ' + item.singular, 'row-new', 'plus', '', data.archived) : button('Add taxpayer', 'owner-new', 'plus', '', !!state.loadError)}
        </div>`}
      <div class="card-footer">
        ${button('CSV template', 'template', 'download', 'link-button')}
        ${data.rows.length ? button('Print listing', 'print-listing', 'printer', 'link-button') : ''}
        ${state.kind === 'P' && current && data.rows.length ? button('Input VAT split', 'vat-split', 'edit', 'link-button', data.archived) : ''}
        ${data.archived ? button('Restore month', 'unarchive', 'archive', 'link-button') : ''}
      </div>
    </section>`;
}

function metric(label, value, glyph) {
  return `<div class="metric"><div><span>${label}</span><strong>${value}</strong></div><div class="metric-icon">${icon(glyph)}</div></div>`;
}

function rowMarkup(data) {
  const query = state.query.trim().toLowerCase();
  const rows = data.rows.filter((row) => Object.values(row).some((value) => value.toLowerCase().includes(query)));
  return rows.map((row) => {
    const { net, vat } = totals(state.kind, [row]);
    const secondary = state.kind === 'I' ? row.assessment : state.kind === 'V' ? row.country : row.tin;
    return `<tr><td class="row-title"><strong>${html(displayName(row))}</strong>
        ${row.entry ? `<small>${html(row.entry)}</small>` : ''}</td>
      <td class="muted">${html(secondary || '—')}</td><td class="align-number">${peso(net)}</td>
      <td class="align-number">${peso(vat)}</td><td><div class="row-actions">
      ${data.archived ? '' : iconButton('Edit entry', 'row-edit', 'edit', row.id) + iconButton('Remove entry', 'row-delete', 'trash', row.id)}
      </div></td></tr>`;
  }).join('') || '<tr><td colspan="5" class="no-results">No entries match your search.</td></tr>';
}

function validatorView() {
  const result = state.validation;
  const canImport = result && !result.errors.length && !state.loadError;
  return `${heading('DAT validator', 'Check the structure, owner, taxable month and control totals of a RELIEF DAT file.',
    button('Open DAT', 'validate-open', 'upload', 'primary'))}
    <section class="card">
      ${result ? `<div class="card-heading"><div><h2>${html(result.name)}</h2>
        <p>${result.kind ? lists[result.kind].title : 'RELIEF DAT'}${result.month ? ' · ' + html(displayMonth(result.month)) : ''}</p></div>
        <span class="pill ${result.errors.length ? 'bad' : 'good'}">${result.errors.length ? result.errors.length + ' issues' : 'Local checks passed'}</span></div>
        <div class="validator-result">
          ${result.errors.length ? `<ul class="issue-list">${result.errors.slice(0, 250).map(({ line, message }) =>
            `<li><b>${line ? 'Record ' + line : 'File'}</b> ${html(message)}</li>`).join('')}</ul>
            ${result.errors.length > 250 ? '<p>Save the validation log for all issues.</p>' : ''}`
          : `<p>${result.rows.length} detail records. Header totals match the listing.</p>`}
          ${result.warnings.map((message) => `<p class="notice">${icon('warning')}${html(message)}</p>`).join('')}
          <p class="muted">The BIR validator remains the final compatibility check.</p>
        </div>
        <div class="card-footer">${button('Save validation log', 'validator-log', 'download', 'link-button')}
          ${canImport ? button('Import to workspace', 'validator-import', 'plus') : ''}</div>`
      : `<div class="empty"><div class="empty-icon">${icon('list')}</div><h3>Choose a DAT file</h3>
        <p>Review errors by record and save a validation log.</p>${button('Open DAT', 'validate-open', 'upload')}</div>`}
    </section>`;
}

function reportsView() {
  const current = owner();
  const fiscal = fiscalQuarter();
  const months = state.reportPeriod === 'quarter' ? fiscal.months : [state.month];
  const rows = months.flatMap((month) => Object.keys(lists).map((kind) => {
    const data = current ? state.workspace.months[monthKey(current, month, kind)] : undefined;
    return { month, kind, count: data?.rows.length ?? 0, archived: data?.archived, ...totals(kind, data?.rows ?? []) };
  }));
  const content = rows.map((row) => `<tr><td>${html(displayMonth(row.month))}</td><td>${lists[row.kind].title}
    ${row.archived ? '<span class="pill">Archived</span>' : ''}</td>
    <td class="align-number">${row.count}</td><td class="align-number">${peso(row.net)}</td>
    <td class="align-number">${peso(row.vat)}</td></tr>`).join('');
  return `${heading('Reports', 'Review the monthly or quarterly totals for the selected taxpayer.',
    button('Print report', 'print', 'printer', 'primary', !current))}
    <section class="period-strip">${periodPicker()}<label class="period-field"><span>Report range</span>
      <select id="report-period"><option value="month">Selected month</option>
      <option value="quarter" ${state.reportPeriod === 'quarter' ? 'selected' : ''}>Fiscal quarter</option></select></label></section>
    <section class="card"><div class="card-heading"><div><h2>${state.reportPeriod === 'quarter' ? 'Quarter ' + fiscal.number : 'Monthly summary'}</h2>
      <p>${current ? html(displayName(current)) : 'No taxpayer selected'}</p></div></div>
      ${current ? `<div class="table-wrap"><table><thead><tr><th>Month</th><th>Listing</th><th class="align-number">Entries</th>
        <th class="align-number">Net amount</th><th class="align-number">VAT</th></tr></thead><tbody>${content}</tbody></table></div>`
      : `<div class="empty"><h3>Add a taxpayer to view reports</h3>${button('Add taxpayer', 'owner-new', 'plus', '', !!state.loadError)}</div>`}
    </section>`;
}

function dataView() {
  const current = owner();
  const archives = Object.entries(state.workspace.months)
    .filter(([key, data]) => current && key.startsWith(current.id + ':') && data.archived)
    .sort(([a], [b]) => b.localeCompare(a));
  const data = currentMonth();
  return `${heading('Data & backups', 'Save a portable workspace backup or manage archived months.')}
    <div class="utility-grid">
      <section class="card utility"><div class="empty-icon">${icon('download')}</div><h2>Back up workspace</h2>
        <p>Save all taxpayers, entries and archives to a JSON file.</p>${button('Save backup', 'backup', 'download', '', !!state.loadError)}</section>
      <section class="card utility"><div class="empty-icon">${icon('upload')}</div><h2>Restore backup</h2>
        <p>Open a RELIEF Desktop backup and replace the local workspace.</p>${button('Choose backup', 'restore-backup', 'upload')}</section>
      <section class="card utility"><div class="empty-icon">${icon('archive')}</div><h2>Archive a listing</h2>
        <p>Archive ${lists[state.kind].title.toLowerCase()} for ${html(displayMonth(state.month))} to lock entries for editing.</p>
        ${button('Archive listing', 'archive', 'archive', '', !data.rows.length || data.archived)}</section>
      <section class="card utility"><div class="empty-icon">${icon('file')}</div><h2>Import legacy tables</h2>
        <p>Select REG_TAXP.DBF and the listing tables from the same RELIEF DATA folder.</p>
        ${button('Choose DBF tables', 'import-legacy', 'upload', '', !!state.loadError)}</section>
    </div>
    <section class="card archive-list">
      <div class="card-heading"><div><h2>Archived listings</h2><p>${current ? html(displayName(current)) : 'No taxpayer selected'}</p></div></div>
      ${archives.length ? '<div class="table-wrap"><table><thead><tr><th>Month</th><th>Listing</th><th>Entries</th><th>Actions</th></tr></thead><tbody>' +
        archives.map(([key, data]) => {
          const [, month, kind] = key.split(':');
          return `<tr><td>${html(displayMonth(month))}</td><td>${lists[kind].title}</td><td>${data.rows.length}</td>
            <td>${iconButton('View archived listing', 'archive-view', 'arrow', key)}</td></tr>`;
        }).join('') + '</tbody></table></div>' : '<p class="simple-empty">No archived listings for this taxpayer.</p>'}
    </section>`;
}

function fieldMarkup({ key, label, type, max }, values) {
  const value = values[key] ?? '';
  if (type === 'month') {
    return `<label class="field"><span>${label}</span><select name="${key}">
      ${monthNames.map((name, index) => `<option value="${index + 1}" ${String(value) === String(index + 1) ? 'selected' : ''}>${name}</option>`).join('')}
      </select></label>`;
  }
  const mode = { amount: 'decimal', tin: 'numeric' }[type];
  return `<label class="field"><span>${label}</span><input name="${key}" type="${type === 'date' ? 'date' : 'text'}"
    value="${html(value)}" ${mode ? 'inputmode="' + mode + '"' : ''} maxlength="${max}"
    ${type === 'amount' ? 'placeholder="0.00"' : ''}></label>`;
}

function showDialog(title, content, label, onSubmit, { danger = false, wide = false } = {}) {
  const dialog = doc.querySelector('#dialog');
  dialog.className = wide ? 'wide' : '';
  dialog.innerHTML = `<form id="dialog-form" novalidate>
    <div class="dialog-head"><h2 id="dialog-title">${title}</h2>${iconButton('Close dialog', 'close-dialog', 'close')}</div>
    <div class="dialog-body">${content}<p class="dialog-error" role="alert"></p></div>
    <div class="dialog-footer">${button('Cancel', 'close-dialog', null)}
      <button type="submit" class="button ${danger ? 'destructive' : 'primary'}">${label}</button></div>
    </form>`;
  dialogAction = onSubmit;
  dialog.oncancel = (event) => { if (state.busy) event.preventDefault(); };
  dialog.showModal();
}

function confirm(title, detail, label, onSubmit, danger = false) {
  showDialog(title, '<p>' + html(detail) + '</p>', label, onSubmit, { danger });
}

async function updateWorkspace(next, importing = false) {
  const nextLibrary = await loadTinLibrary({ relief: next });
  await saveWorkspace(next, importing);
  state.workspace = next;
  state.loadError = '';
  library = nextLibrary;
}

async function updateMonth(next) {
  await updateWorkspace({ ...state.workspace, months: { ...state.workspace.months, [selectedKey()]: next } });
}

function ownerDialog(existing) {
  if (state.loadError) throw new Error('Restore a valid backup before editing the workspace.');
  const initial = existing ?? { start: '1' };
  showDialog(existing ? 'Edit taxpayer' : 'Add taxpayer', `
    <p class="form-note">Use the taxpayer’s 9-digit TIN and registered details.</p>
    <div class="form-grid">${ownerFields.map((item) => fieldMarkup(item, initial)).join('')}</div>`, 'Save taxpayer',
  async (values) => {
    const saved = cleanOwner(values);
    if (!existing && state.workspace.owners.some((item) => item.tin === saved.tin)) {
      throw new Error('A taxpayer with that TIN already exists.');
    }
    if (existing && existing.tin !== saved.tin) {
      for (const [key, data] of Object.entries(state.workspace.months)) {
        if (key.startsWith(existing.id + ':') && data.rows.some((row) => row.tin === saved.tin)) {
          throw new Error('This TIN already appears as a counterparty for this taxpayer.');
        }
      }
    }
    const record = { id: existing?.id ?? crypto.randomUUID(), ...saved };
    const oldId = record.id;
    record.id = await saveReliefTaxpayer(record);
    if (existing && oldId !== record.id) throw new Error("Taxpayer identity changed. Reload the workspace.");
    const owners = existing ? state.workspace.owners.map((item) => item.id === record.id ? record : item)
      : [...state.workspace.owners, record];
    await updateWorkspace({ ...state.workspace, owners });
    state.ownerId = record.id;
    state.query = '';
    toast('Taxpayer saved.');
  }, { wide: true });
}

function entryDialog(existing) {
  cleanOwner(owner());
  const { columns, singular } = lists[state.kind];
  const choices = (state.kind === 'S' || state.kind === 'P') ? `<label class="field"><span>Fill from TIN Library</span><select id="library-select"><option value="">Choose a saved counterparty…</option>${library.filter(p => p.tin !== owner().tin).map(p => `<option value="${html(p.id)}">${html(p.name || [p.lastName,p.firstName,p.middleName].filter(Boolean).join(' '))} · ${html(p.tin)}</option>`).join('')}</select></label>` : '';
  const note = state.kind === 'S' || state.kind === 'P'
    ? 'Enter amounts excluding VAT. Enter the actual VAT as a separate amount.'
    : 'Use the dates and amounts on your supporting documents.';
  showDialog((existing ? 'Edit ' : 'Add ') + singular,
    `<p class="form-note">${note}</p>${choices}<div class="form-grid">${columns.map((column) => fieldMarkup(column, existing ?? {})).join('')}</div>
      <div class="amount-tools">
        ${fieldMarkup({ key: 'vatRate', label: 'VAT rate (%)', type: 'amount', max: 6 }, { vatRate: '12' })}
        ${button('Calculate VAT', 'calculate-vat', null)}
      </div>`,
    'Save entry', async (values) => {
      const data = currentMonth();
      const row = { id: existing?.id ?? crypto.randomUUID(), ...cleanRow(state.kind, values, owner().tin) };
      const rows = existing ? data.rows.map((item) => item.id === row.id ? row : item) : [...data.rows, row];
      await updateMonth({ ...data, rows });
      state.query = '';
      toast('Entry saved.');
    }, { wide: true });
}

async function handleAction(action, item) {
  if (state.loadError && !['nav', 'retry', 'restore-backup', 'template'].includes(action)) throw new Error('Reload the workspace or restore a valid backup before editing.');
  const data = currentMonth();
  const current = owner();
  switch (action) {
    case 'retry':
      await initialize();
      break;
    case 'nav':
      state.page = item;
      render();
      doc.querySelector('[aria-current="page"]')?.focus();
      break;
    case 'kind':
      state.kind = item;
      state.query = '';
      render();
      doc.querySelector('[data-action="kind"][aria-pressed="true"]')?.focus();
      break;
    case 'close-dialog':
      doc.querySelector('#dialog').close();
      break;
    case 'calculate-vat': {
      const form = doc.querySelector('#dialog-form');
      const values = Object.fromEntries(new FormData(form));
      const feedback = form.querySelector('.dialog-error');
      try {
        form.elements.vat.value = calculateVat(state.kind, values, values.vatRate);
        feedback.textContent = '';
        form.elements.vat.focus();
      } catch (error) {
        feedback.textContent = error.message;
      }
      break;
    }
    case 'owner-new':
      ownerDialog();
      break;
    case 'owner-edit':
      ownerDialog(current);
      break;
    case 'row-new':
      entryDialog();
      break;
    case 'row-edit':
      entryDialog(data.rows.find(({ id }) => id === item));
      break;
    case 'row-delete':
      confirm('Remove entry', 'Remove this entry from the current listing?', 'Remove entry', async () => {
        await updateMonth({ ...data, rows: data.rows.filter(({ id }) => id !== item) });
        toast('Entry removed.');
      }, true);
      break;
    case 'vat-split': {
      const { vat } = totals('P', data.rows);
      showDialog('Input VAT split', `<p>Total input VAT is ${peso(vat)}. The remainder after the noncreditable amount is creditable.</p>
        ${fieldMarkup({ key: 'noncreditable', label: 'Noncreditable input VAT', type: 'amount', max: 16 }, data)}`,
      'Save split', async (values) => {
        const noncreditable = cents(values.noncreditable);
        if (noncreditable < 0n || noncreditable > (vat > 0n ? vat : 0n)) {
          throw new Error('Enter a noncreditable amount between zero and the positive VAT total.');
        }
        await updateMonth({ ...data, noncreditable: decimal(noncreditable) });
        toast('Input VAT split saved.');
      });
      break;
    }
    case 'template':
      if (await saveDocument('relief-' + state.kind.toLowerCase() + '-template.csv', csvTemplate(state.kind))) toast('CSV template saved.');
      break;
    case 'import-csv': {
      const file = await openDocument('Comma or tab separated listings', ['csv', 'tsv']);
      if (!file) break;
      const rows = importCsv(file.text, state.kind, current.tin);
      if (!rows.length) throw new Error('No listing entries were found in this file.');
      confirm('Import CSV entries', 'Add ' + rows.length + ' entries to ' + lists[state.kind].title +
        ' for ' + displayMonth(state.month) + '?', 'Import entries', async () => {
        await updateMonth({ ...data, rows: [...data.rows, ...rows.map((row) => ({ id: crypto.randomUUID(), ...row }))] });
        toast(rows.length + ' entries imported.');
      });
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
    case 'validate-open': {
      const source = await openDocument('RELIEF data files', ['dat', 'txt', 'csv']);
      if (!source) break;
      state.validation = { ...validateDat(source.text, source.name), name: source.name };
      render();
      break;
    }
    case 'validator-log': {
      const { name, errors, warnings } = state.validation;
      const status = errors.length ? errors.length + ' issue(s)' : 'Local checks passed';
      const log = [name, status, ...errors.map(({ line, message }) => 'Record ' + line + ': ' + message), ...warnings];
      if (await saveDocument('relief-validation.txt', log.join('\r\n') + '\r\n')) toast('Validation log saved.');
      break;
    }
    case 'validator-import': {
      const { owner: profile, kind, month, rows, noncreditable } = state.validation;
      const existing = findImportOwner(state.workspace.owners, profile.tin, state.ownerId);
      const taxpayer = existing ?? { id: crypto.randomUUID(), ...profile };
      const key = monthKey(taxpayer, month, kind);
      if (state.workspace.months[key]?.archived) throw new Error('Restore the archived listing before importing this DAT.');
      if (state.workspace.months[key]?.rows.length) throw new Error('This taxpayer already has entries for that month and listing.');
      confirm('Import validated DAT', 'Import ' + rows.length + ' entries for ' + displayName(taxpayer) +
        ' into ' + lists[kind].title + ' for ' + displayMonth(month) + '?', 'Import DAT', async () => {
        const next = { ...state.workspace, owners: existing ? state.workspace.owners : [...state.workspace.owners, taxpayer],
          months: { ...state.workspace.months, [key]: { archived: false, noncreditable,
            rows: rows.map((row) => ({ id: crypto.randomUUID(), ...row })) } } };
        await updateWorkspace(next, true);
        Object.assign(state, { ownerId: findImportOwner(state.workspace.owners, taxpayer.tin, taxpayer.id)?.id, kind, month, query: '', page: 'workspace' });
        toast('DAT imported.');
      });
      break;
    }
    case 'archive':
      confirm('Archive listing', 'Lock this listing for editing? You can reopen it from Data & backups.', 'Archive listing', async () => {
        await updateMonth({ ...data, archived: true });
        toast('Listing archived.');
      });
      break;
    case 'archive-view': {
      const [, month, kind] = item.split(':');
      Object.assign(state, { month, kind, query: '', page: 'workspace' });
      render();
      break;
    }
    case 'unarchive':
      await updateMonth({ ...data, archived: false });
      render();
      toast('Listing available for editing.');
      break;
    case 'backup':
      if (await saveDocument('relief-workspace-' + localMonth() + '.json', JSON.stringify(snapshotWorkspace(state.workspace), null, 2))) toast('Workspace backup saved.');
      break;
    case 'import-legacy': {
      const files = await openLegacyTables();
      if (!files.length) break;
      const imported = importLegacy(files, state.workspace, state.ownerId);
      confirm('Import legacy database tables', 'Import ' + displayName(imported.owner) +
        ' and ' + imported.count + ' entries? Review any noncreditable input VAT splits after import.', 'Import tables', async () => {
        await updateWorkspace(imported.workspace, true);
        state.ownerId = findImportOwner(state.workspace.owners, imported.owner.tin, imported.owner.id)?.id;
        toast('Legacy tables imported.');
      });
      break;
    }
    case 'restore-backup': {
      const file = await openDocument('RELIEF Desktop backup', ['json']);
      if (!file) break;
      const replacement = parseBackup(file.text);
      confirm('Replace local workspace', 'Restore ' + file.name + '? This replaces VAT listings and archives. Shared taxpayer profiles and TIN Library entries are kept.',
        'Restore backup', async () => {
          await updateWorkspace(replacement, true);
          state.ownerId = replacement.owners[0]?.id ?? null;
          state.query = '';
          toast('Workspace restored.');
        }, true);
      break;
    }
    case 'print':
    case 'print-listing': {
      const detail = action === 'print-listing';
      const listing = lists[state.kind].summary;
      const report = doc.querySelector('#print-report');
      report.innerHTML = `<h1>${detail ? listing : 'RELIEF listings report'}</h1>
        <p>${html(displayName(current))} · TIN ${html(current.tin)}</p>
        ${detail ? printListing(data.rows) : doc.querySelector('#content section.card').innerHTML}`;
      await printReport();
      break;
    }
  }
}

function printListing(rows) {
  const total = totals(state.kind, rows);
  return `<p class="print-period">${html(displayMonth(state.month))}</p>
    <table><thead><tr><th>Counterparty</th><th>TIN / reference</th><th class="align-number">Taxable</th>
      <th class="align-number">Exempt</th><th class="align-number">Zero rated</th><th class="align-number">VAT</th></tr></thead>
      <tbody>${rows.map((row) => {
        const amount = totals(state.kind, [row]);
        return `<tr><td>${html(displayName(row))}</td><td>${html(row.tin || row.entry || row.receipt || '—')}</td>
          <td class="align-number">${peso(amount.base)}</td><td class="align-number">${peso(amount.exempt)}</td>
          <td class="align-number">${peso(amount.zero)}</td><td class="align-number">${peso(amount.vat)}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><th colspan="2">Monthly total</th><th class="align-number">${peso(total.base)}</th>
        <th class="align-number">${peso(total.exempt)}</th><th class="align-number">${peso(total.zero)}</th>
        <th class="align-number">${peso(total.vat)}</th></tr></tfoot>
    </table>`;
}

app.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || state.busy) return;
  state.busy = true;
  try {
    await handleAction(button.dataset.action, button.dataset.item);
  } catch (error) {
    toast(error.message ?? String(error), true);
  } finally {
    state.busy = false;
  }
}, { signal: controller.signal });

app.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (event.target.id !== 'dialog-form' || state.busy) return;
  state.busy = true;
  const dialog = doc.querySelector('#dialog');
  const submit = event.target.querySelector('[type="submit"]');
  const values = Object.fromEntries(new FormData(event.target));
  const controls = [...event.target.querySelectorAll('button,input,select,textarea')].map(control => [control, control.disabled]);
  for (const [control] of controls) control.disabled = true;
  submit.disabled = true;
  try {
    await dialogAction(values);
    dialog.close();
    render();
    doc.querySelector('.workspace-content h1')?.focus();
  } catch (error) {
    dialog.querySelector('.dialog-error').textContent = error.message ?? String(error);
  } finally {
    for (const [control, disabled] of controls) control.disabled = disabled;
    state.busy = false;
  }
}, { signal: controller.signal });

app.addEventListener('input', (event) => {
  if (event.target.id !== 'query') return;
  state.query = event.target.value;
  doc.querySelector('#ledger-rows').innerHTML = rowMarkup(currentMonth());
}, { signal: controller.signal });

app.addEventListener('change', ({ target }) => {
  if (state.busy) return;
  if (target.id === 'library-select') {
    const entry = library.find(p => p.id === target.value);
    if (entry) {
      const form = doc.querySelector('#dialog-form');
      for (const [key, value] of Object.entries({ tin: entry.tin, registered: entry.name, last: entry.lastName, first: entry.firstName, middle: entry.middleName, address1: entry.address, address2: entry.address2 })) if (form.elements[key]) form.elements[key].value = value;
    }
    return;
  }
  if (target.id === 'month-select') {
    if (isMonth(target.value)) state.month = target.value;
    state.query = '';
  } else if (target.id === 'owner-select') {
    state.ownerId = target.value;
    state.query = '';
  } else if (target.id === 'report-period') {
    state.reportPeriod = target.value;
  } else {
    return;
  }
  render();
  doc.getElementById(target.id)?.focus();
}, { signal: controller.signal });

async function initialize() {
state.loadError = '';
try {
  state.workspace = await loadWorkspace();
  library = await loadTinLibrary({ relief: state.workspace });
  state.ownerId = state.workspace.owners[0]?.id ?? null;
} catch (error) {
  state.loadError = 'The local workspace could not be loaded. ' + (error.message ?? String(error));
}
if (!disposed) render();
}
void initialize();
return { busy: () => state.busy, editing: () => !!doc.querySelector('dialog[open]'), destroy: () => { disposed = true; controller.abort(); clearTimeout(messageTimer); app.replaceChildren(); } };
}

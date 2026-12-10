<script lang="ts">
	import { ErrorState } from '$lib/components/ui/error-state';
  import * as stylex from '@stylexjs/stylex';
  import AddCircle from '@solar-icons/svelte/category/ui/Linear/AddCircle.svelte';
  import Icon from '$lib/components/ui/icon/icon.svelte';
  import { glyphs } from '$lib/components/ui/icons';
  import TaxpayerDirectory, { taxpayerDirectoryRow } from '$lib/ebirforms/taxpayer-directory.svelte';
  import TaxpayerDeleteDialog from '$lib/ebirforms/taxpayer-delete-dialog.svelte';
  import TaxpayerRowMenu from '$lib/ebirforms/taxpayer-row-menu.svelte';
  import TaxpayerProfileEditor from '$lib/ebirforms/taxpayer-profile-editor.svelte';
  import TaxpayerDetails from '$lib/profiles/taxpayer-details.svelte';
  import { styles as directoryStyles } from '$lib/ebirforms/taxpayer-directory.styles';
  import { ebirformsWorkspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
  import type { TaxpayerProfile } from '$lib/profiles/profile';
  import { createReturnHistoryClient, type SubmittedReturn } from '$lib/tauri/return-history';
  import { filedReturnOptions, matchingFiling, selectedFilingDetails } from './lib/filed-returns';
  import { loadAlphalistWorkspace, type AlphalistWorkspaceData } from './workspace-data';
  import { useTaxpayerBreadcrumb } from '$lib/apps/taxpayer-breadcrumb';
  import { useMobileBack } from '$lib/apps/mobile-back';
  import { onMount, tick, untrack } from "svelte";
  import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
  import { page as route } from '$app/state';
  import { resolve } from '$app/paths';
  import RecordTable, { type RecordColumn } from '$lib/ebirforms/record-table.svelte';
  import { alphaFilingHref, alphaFilingsHref, alphaRecordHref } from './routes';
  import { formatTinValue } from '$lib/components/ui/tin-input/tin';
  import { formatRecordLabel } from '$lib/settings.svelte';
  import { Badge, Button, ButtonLink, CheckboxInput, Input, Menu, MenuItem, Page, Select } from '$lib/components/ui';
  import { alphaProfile, alphaTaxpayerProfile } from '$lib/profiles/linked-taxpayers';
  import './workspace.css';
  import { isTauri } from "@tauri-apps/api/core";
  import LocalAccounts, { type LocalAccess } from "./local-accounts.svelte";
  import Add from "@solar-icons/svelte-v2/linear/add";
  import Download from "@solar-icons/svelte-v2/linear/download";
  import Upload from "@solar-icons/svelte-v2/linear/upload";
  import CheckCircle from "@solar-icons/svelte-v2/linear/check-circle";
  import DangerCircle from "@solar-icons/svelte-v2/linear/danger-circle";
  import Close from "@solar-icons/svelte-v2/linear/close";
  import CloseSquare from "@solar-icons/svelte-v2/linear/close-square";
  import TrashBin from "@solar-icons/svelte-v2/linear/trash-bin-trash";
  import Pen from "@solar-icons/svelte-v2/linear/pen";
  import ArrowLeft from "@solar-icons/svelte-v2/linear/arrow-left";
  import ShieldCheck from "@solar-icons/svelte-v2/linear/shield-check";
  import Calculator from "@solar-icons/svelte-v2/linear/calculator-minimalistic";
  import FileCheck from "@solar-icons/svelte-v2/linear/file-check";
  import MenuDots from "@solar-icons/svelte-v2/linear/menu-dots";
  import Printer from "@solar-icons/svelte-v2/linear/printer";
  import {
    forms,
    emptyWorkspace,
    uid,
    formFor,
    filingLabel,
    displayName,
    currency,
    totals,
    issues,
    exportCsv,
    importCsv,
    sawtReturns,
    calculatedTax,
    type Workspace,
    type Profile,
    type Filing,
    type Entry,
  } from "./lib/domain";
  import { datFilename, exportDat, importDat } from "./lib/dat";
  import { persist, download, upload, uploadBytes } from "./lib/storage";
  import { certificateOptions, type CertificateKind } from "./lib/certificate-options";
  import birLookups from "./lib/bir-lookups.json";
  import { calculateCompensationTotals } from "./lib/payroll";
  import { compensationEntrySections } from "./lib/compensation-entry-layout";
  import { paymentEntrySections, type EntrySection } from "./lib/payment-entry-layout";
  import { returnCode, returnNames, returnPeriod } from "./lib/return-data";
  import { referenceRate } from "./lib/reference-rate";
  import { submissionDraft, supportsEmailDraft } from "./lib/submission";
  import { importLegacyDetails } from "./lib/legacy-dbf";

  let { initialWorkspace }: { initialWorkspace: AlphalistWorkspaceData } = $props();
  // The workspace owns edits across Alphalist's child routes.
  const initial = untrack(() => initialWorkspace);
  let data = $state<Workspace>(initial.workspace ?? emptyWorkspace());
  const screen = $derived(route.data.alphaScreen);
  const activeProfile = $derived(route.params.id);
  const currentId = $derived(route.params.filingId);
  const recordId = $derived(route.params.recordId);
  const editor = $derived(screen === 'filing-new' ? 'filing'
    : screen === 'record-new' || screen === 'record-edit' ? 'entry' : '');
  const filingGroups = ["MAP", "QAP", "SAWT", "Annual"] as const;
  const filingFormOptions = ["QAP", "MAP", "SAWT", "Annual"].flatMap(group =>
    forms.filter(form => form.group === group).map(({ id, title }) => ({
      value: id,
      label: `${id} · ${title}`,
      group
    }))
  );
  const sawtReturnOptions = sawtReturns.map(code => ({ value: code, label: code }));
  const quarterOptions = [3, 6, 9, 12].map(month => ({ value: String(month), label: `Q${month / 3}` }));
  const monthName = new Intl.DateTimeFormat('en', { month: 'long' });
  const monthOptions = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: monthName.format(new Date(2026, index, 1))
  }));
  const requiredSawtReturn = "Select the return this SAWT is attached to.";
  const filingGroup = $derived(filingGroups.find(group => group === route.url.searchParams.get('group')) ?? null);
  const filingsHref = $derived(alphaFilingsHref(activeProfile));
  const editorBack = $derived(editor === 'entry' && currentId ? withFilingGroup(alphaFilingHref(currentId, activeProfile))
    : editor === 'filing' ? filingsHref : resolve('/alphalist'));
  let initializedEditor = $state('');
  let editorHeading = $state<HTMLHeadingElement>();
  let editorError = $state<HTMLDivElement>();
  let editorOrigin: string | undefined;
  let leavingEditor = false;
  let query = $state('');
  let schedule = $state('All');
  let ready = $state(true),
    busy = $state(false),
    loadFailed = $state(initial.loadFailed),
    error = $state(""),
    toast = $state(""),
    showValidation = $state(false);
  let modal = $state(""),
    modalError = $state(""),
    dialog = $state<HTMLDialogElement>();
  const operation = $derived(modal || editor);
  let returnHistory = $state.raw<SubmittedReturn[]>([]);
  let historyState = $state<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  let manualFiling = $state(false);
  let filedReturnId = $state('');
  let filedMonth = $state<number>();
  const eligibleReturns = $derived(filedReturnOptions(returnHistory, data.profiles)
    .filter(({ details }) => (!activeProfile || details.profileId === activeProfile)
      && (!filingGroup || formFor(details).group === filingGroup)));
  const useFiledReturn = $derived(eligibleReturns.length > 0 && !manualFiling && historyState === 'loaded');
  const selectedReturn = $derived(eligibleReturns.find(({ source }) => source.id === filedReturnId));
  const linkedFiling = $derived(selectedReturn && selectedFilingDetails(selectedReturn, filedMonth));
  let filingDraft = $state<Filing>(newFiling()),
    entryDraft = $state<Entry>(newEntry());
  let entryValues = $state<Record<string, string>>({}),
    deleteType = $state(""),
    deleteId = $state("");
  let pendingEntries = $state<Entry[]>([]);
  let archiveFilingId = $state('');
  let prefillReturn = $state(false),
    inactiveReturnMonths = $state(false),
    noReturnTreaty = $state(false);
  let access = $state(initial.access);
  const accountLocked = $derived(access.enabled && !access.username);
  beforeNavigate(navigation => {
    if (busy) navigation.cancel();
  });
  afterNavigate(({ from, to }) => {
    if (!to) return;
    leavingEditor = false;
    editorOrigin = from?.url?.href;
    if (screen === 'profile-new' && from?.route.id !== to.route.id) signatory = '';
    initializeEditor();
    if (from?.params?.filingId !== to.params?.filingId || from?.params?.id !== to.params?.id) {
      schedule = 'All';
      query = '';
      showValidation = false;
    }
    if (modal) closeModal();
    if (screen === 'filings' && from?.route.id?.endsWith('/filings/new')) {
      void tick().then(() => document.getElementById('alpha-new-filing')?.focus());
    }
    const returningToFiling = screen === 'detail' && from?.params
      && from.params.filingId === to.params?.filingId && from.params.id === to.params?.id;
    if (returningToFiling && from?.params && (from.params.recordId || from.route?.id?.endsWith('/records/new'))) {
      const selector = from.params.recordId
        ? `[data-alpha-edit="${CSS.escape(from.params.recordId)}"] .alpha-row-menu-trigger`
        : '#alpha-add-record';
      void tick().then(() => {
        (document.querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>('#alpha-filing-heading'))?.focus();
      });
    }
  });
  let sharedProfiles = $state.raw<TaxpayerProfile[]>(initial.profiles);
  let taxpayerToDelete = $state<{ id: string; name: string }>();
  let taxpayerNotice = $state<{ id: string; name: string; archived: boolean }>();
  let taxpayerActionError = $state('');
  let changingTaxpayerArchive = $state(false);
  const sharedProfilesById = $derived(new Map(sharedProfiles.map(profile => [profile.id, profile])));
  const archivedIds = $derived(new Set(ebirformsWorkspace.archivedTaxpayerIds));
  const filingColumns = $derived<RecordColumn[]>([
    { key: 'label', label: 'Filing', locked: true, minWidth: '200px' },
    { key: 'group', label: 'Group' },
    ...(!activeProfile ? [{ key: 'agent', label: 'Withholding agent', minWidth: '9rem' }] : []),
    { key: 'period', label: 'Period' },
    { key: 'status', label: 'Status' },
    { key: 'count', label: 'Records', numeric: true }
  ]);
  const filingFilters = [
    { key: 'group', label: 'Group', options: filingGroups.map(group => ({ value: group, label: group })) },
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'Original', label: 'Original' },
        { value: 'Amended', label: 'Amended' },
        { value: 'Archived', label: 'Archived' }
      ]
    }
  ];
  const entryColumns: RecordColumn[] = [
    { key: 'name', label: 'Recipient / employee', locked: true, minWidth: '9rem' },
    { key: 'tin', label: 'TIN / branch', minWidth: '9rem' },
    { key: 'schedule', label: 'Schedule' },
    { key: 'atc', label: 'ATC' },
    { key: 'income', label: 'Income', numeric: true },
    { key: 'tax', label: 'Withheld', numeric: true }
  ];
  const directoryRows = $derived(data.profiles.map(profile => {
    const shared = sharedProfilesById.get(profile.id);
    if (shared) return taxpayerDirectoryRow(shared, archivedIds.has(shared.id));
    return {
      id: profile.id,
      name: profile.name,
      tin: formatTinValue(profile.tin + profile.branch),
      rdo: profile.rdo || '—',
      category: '—',
      email: '—',
      status: 'Historical'
    };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.tin.localeCompare(b.tin)));
  const filingRows = $derived(data.filings.filter(f => !activeProfile || f.profileId === activeProfile).reverse().map(f => {
    const owner = agent(f);
    return {
      id: f.id, label: `${f.form} · ${formFor(f).title}`, agent: owner?.name ?? '—',
      tin: owner ? formatTinValue(owner.tin + owner.branch) : '',
      period: filingLabel(f), status: f.archived ? 'Archived' : f.amended ? 'Amended' : 'Original',
      group: formFor(f).group, count: data.entries.filter(e => e.filingId === f.id).length
    };
  }));
  const filing = $derived(data.filings.find(f => f.id === currentId && (!activeProfile || f.profileId === activeProfile)));
  const filingAgent = $derived(filing ? agent(filing) : undefined);
  const filingTin = $derived(filingAgent ? formatTinValue(filingAgent.tin + filingAgent.branch) : '');
  const form = $derived(filing ? formFor(filing) : null);
  const officialReturn = $derived(filing ? returnCode(filing.form) : undefined);
  const officialPeriod = $derived(filing && officialReturn ? returnPeriod(filing, data.filings) : undefined);
  const returnMonthName = (month: number) =>
    new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1)));
  const records = $derived(
    data.entries.filter((e) => e.filingId === currentId),
  );
  const entryRows = $derived(records.filter(entry => schedule === 'All' || entry.schedule === schedule).map(entry => {
    const { income, tax } = totals([entry]);
    return {
      id: entry.id, name: displayName(entry.values), tin: formatTinValue(entry.values.tin + (entry.values.branch_code ?? '')),
      schedule: entry.schedule, atc: entry.values.atc_code || '—',
      income: Number(income), tax: Number(tax), incomeDisplay: currency(income), taxDisplay: currency(tax)
    };
  }));
  const detailTotals = $derived(totals(records));
  const invalidRecords = $derived(
    filing ? records.filter((e) => issues(e, filing).length) : [],
  );
  const fields = $derived(
    filing
      ? formFor(filing).schedules.find((s) => s.id === entryDraft.schedule)
          ?.fields || []
      : [],
  );
  const fieldSections = $derived(filing?.form === "1604C"
    ? compensationEntrySections(entryDraft.schedule, fields)
    : paymentEntrySections(filing?.form || "", entryDraft.schedule, fields));
  const suggestedRate = $derived(filing
    ? referenceRate(filing.form, entryDraft.schedule, entryValues.atc_code?.trim().toUpperCase() || "")
    : undefined);
  const recipientFields = [
    { key: "tin", label: "TIN", maxLength: 9 },
    { key: "branch_code", label: "Branch code", maxLength: 4 },
    { key: "registered_name", label: "Registered name", maxLength: 120 },
    { key: "last_name", label: "Last name", maxLength: 120 },
    { key: "first_name", label: "First name", maxLength: 120 },
    { key: "middle_name", label: "Middle name", maxLength: 120 },
  ];
  const atcCodes = Object.entries(birLookups.atcs).sort(([a], [b]) => a.localeCompare(b));
  const filingAgentOptions = $derived(data.profiles.map(profile => ({
    value: profile.id,
    label: `${formatTinValue(profile.tin + profile.branch)} · ${formatRecordLabel(profile.name)}`
  })));
  const activeAgent = $derived(
    data.profiles.find((p) => p.id === activeProfile),
  );
  useTaxpayerBreadcrumb(() => {
    if (!ready || loadFailed || accountLocked || screen === 'profile-details') return;
    const taxpayer = currentId ? filingAgent : activeAgent;
    if (!taxpayer) return;
    return {
      label: formatTinValue(taxpayer.tin + taxpayer.branch),
      href: resolve('/alphalist/taxpayers/[id]', { id: taxpayer.id })
    };
  });
  const editingTaxpayerId = $derived(screen === 'profile-edit' ? activeProfile : undefined);
  const showTaxpayerEditor = $derived(ready && !loadFailed && !accountLocked
    && (screen === 'profile-new' || (editingTaxpayerId && activeAgent)));
  const historicalProfile = $derived(editingTaxpayerId && activeAgent && !sharedProfilesById.has(editingTaxpayerId)
    ? alphaTaxpayerProfile(activeAgent) : undefined);
  const detailsProfile = $derived(screen === 'profile-details' && ready && !loadFailed && !accountLocked && activeAgent
    ? sharedProfilesById.get(activeAgent.id) ?? alphaTaxpayerProfile(activeAgent)
    : undefined);
  let signatory = $derived(editingTaxpayerId ? activeAgent?.signatory ?? '' : '');
  const recordsById = $derived(new Map(records.map(entry => [entry.id, entry])));
  const currentEntry = $derived(recordId ? recordsById.get(recordId) : undefined);
  const missing = $derived(
    activeProfile && !activeAgent ? screen === 'profile-edit' ? 'Taxpayer not found' : 'Withholding agent not found'
      : currentId && !filing ? 'Filing not found'
        : recordId && !currentEntry ? 'Record not found' : ''
  );
  const editorKey = $derived(editor ? route.url.pathname + route.url.search : '');
  const editorTitle = $derived(editor === 'filing' ? useFiledReturn ? 'Load from filed return' : 'Create a filing'
    : recordId ? 'Edit record' : 'Add record');
  const pageTitle = $derived(
    missing || (editor ? editorTitle
      : screen === 'profile-details' ? 'Taxpayer'
        : screen === 'filings' ? activeAgent ? 'Filings' : 'All filings'
        : filing ? `${filing.form} · ${filingLabel(filing)}` : '')
  );
  const entrySubmit = $derived(editor === 'entry' && !recordId ? 'Add record' : 'Save');
  const filingToDelete = $derived(deleteType === 'filing' ? data.filings.find(item => item.id === deleteId) : undefined);
  const filingToArchive = $derived(data.filings.find(item => item.id === archiveFilingId));
  const deleteSubject = $derived(deleteType === "entry"
    ? displayName(recordsById.get(deleteId)?.values ?? {}) || "Unnamed record"
    : filingToDelete ? `${filingToDelete.form} · ${filingLabel(filingToDelete)}` : '');
  const newFilingHref = $derived(!data.profiles.length ? resolve('/alphalist/taxpayers/new')
    : activeProfile ? resolve('/alphalist/taxpayers/[id]/filings/new', { id: activeProfile }) : resolve('/alphalist/filings/new'));

  function withFilingGroup(href: string, group: string | null = filingGroup) {
    return group ? `${href}${href.includes('?') ? '&' : '?'}${new URLSearchParams({ group })}` : href;
  }
  function leaveEditor(destination: string = editorBack) {
    if (busy || leavingEditor) return;
    leavingEditor = true;
    if (editorOrigin && new URL(destination, route.url).href === editorOrigin) history.back();
    else void goto(destination, { replaceState: true }).finally(() => { leavingEditor = false; });
  }
  useMobileBack(() => {
    if (editor) {
      const href = editor === 'filing' ? withFilingGroup(filingsHref) : editorBack;
      return { href, disabled: busy, onBack: () => leaveEditor(href) };
    }
    if (screen === 'detail' && filing) return { href: withFilingGroup(filingsHref) };
  });
  async function showRequiredReturnError(event: Event) {
    // The shared Select validates via a hidden textarea while Year validates in place.
    if (editor !== 'filing' || filingDraft.form !== 'SAWT' || filingDraft.sawtReturn
      || !(event.target instanceof HTMLTextAreaElement) || !event.target.validity.valueMissing) return;
    event.preventDefault();
    modalError = requiredSawtReturn;
    await tick();
    editorError?.focus();
  }
  const addRecordHref = $derived(currentId ? withFilingGroup(alphaRecordHref(currentId, {
    id: activeProfile,
    schedule: schedule === 'All' ? undefined : schedule
  })) : '');

  function initializeEditor() {
    if (!ready || loadFailed || accountLocked || missing || editorKey === initializedEditor) return;
    initializedEditor = editorKey;
    modalError = '';
    if (!editorKey) return;
    if (editor === 'filing') {
      manualFiling = !!route.url.searchParams.get('form');
      filedReturnId = '';
      filedMonth = undefined;
      if (isTauri()) void loadFiledReturns();
      const draft = newFiling();
      const selectedForm = route.url.searchParams.get('form');
      filingDraft = {
        ...draft,
        profileId: activeProfile ?? data.profiles[0]?.id ?? '',
        form: forms.find(form => form.id === selectedForm && (!filingGroup || form.group === filingGroup))?.id
          ?? forms.find(form => form.group === filingGroup)?.id
          ?? draft.form
      };
    } else if (editor === 'entry' && filing && form) {
      const selectedSchedule = route.url.searchParams.get('schedule');
      entryDraft = currentEntry ? structuredClone($state.snapshot(currentEntry)) : {
        ...newEntry(),
        filingId: filing.id,
        schedule: form.schedules.find(item => item.id === selectedSchedule)?.id ?? form.schedules[0].id
      };
      entryValues = { branch_code: '0000', ...entryDraft.values };
    }
    void tick().then(() => editorHeading?.focus());
  }
  async function setManualFiling(manual: boolean) {
    manualFiling = manual;
    modalError = '';
    await tick();
    editorHeading?.focus();
  }
  async function loadFiledReturns() {
    if (historyState === 'loading') return;
    historyState = 'loading';
    try {
      returnHistory = await createReturnHistoryClient().load();
      historyState = 'loaded';
    } catch {
      returnHistory = [];
      historyState = 'error';
    }
  }
  function newFiling(): Filing {
    return {
      id: "",
      profileId: "",
      form: "1601EQ",
      year: 2026,
      month: 12,
      amended: false,
    };
  }
  function newEntry(): Entry {
    return { id: "", filingId: "", schedule: "D1", values: {} };
  }
  function agent(f: Filing) {
    return data.profiles.find((p) => p.id === f.profileId);
  }
  function inform(message: string) {
    toast = message;
    setTimeout(() => {
      if (toast === message) toast = "";
    }, 4500);
  }
  function closeModal() {
    if (busy) return;
    dialog?.close();
    modal = "";
    modalError = "";
  }
  async function openModal(kind: string) {
    modal = kind;
    modalError = "";
    await tick();
    dialog?.showModal();
    if (kind === 'delete') dialog?.querySelector<HTMLButtonElement>('.taxmate-modal-cancel')?.focus();
  }
  async function commit(next: Workspace, message: string) {
    if (loadFailed)
      throw new Error(
        "Saved data could not be loaded. Retry before saving changes.",
      );
    busy = true;
    try {
      await persist(next);
      data = next;
      inform(message);
    } finally {
      busy = false;
    }
  }
  function validateTaxpayer(profile: TaxpayerProfile) {
    const { classification, firstName, lastName } = alphaProfile(profile);
    if (classification === 'I' && (!firstName || !lastName)) {
      return 'Enter the individual’s name as last name, first name, and optional middle name.';
    }
  }
  async function taxpayerSaved() {
    const profile = alphaProfile(ebirformsWorkspace.profile);
    profile.signatory = signatory.trim();
    const previousId = editingTaxpayerId;
    const next = structuredClone($state.snapshot(data));
    if (previousId && previousId !== profile.id) {
      next.filings = next.filings.map(filing => filing.profileId === previousId
        ? { ...filing, profileId: profile.id } : filing);
    }
    next.profiles = next.profiles.filter(item => item.id !== previousId && item.id !== profile.id).concat(profile);
    await commit(next, 'Taxpayer saved');
    sharedProfiles = ebirformsWorkspace.profiles;
  }
  async function changeTaxpayerArchive(id: string, name: string, archived: boolean) {
    if (changingTaxpayerArchive) return;
    changingTaxpayerArchive = true;
    taxpayerActionError = '';
    try {
      if (archived) await ebirformsWorkspace.loadTaxpayerProfiles();
      const saved = archived
        ? ebirformsWorkspace.profileLoadState === 'loaded' && await ebirformsWorkspace.archiveTaxpayerProfile(id)
        : await ebirformsWorkspace.restoreTaxpayerProfile(id);
      if (saved) taxpayerNotice = { id, name, archived };
      else taxpayerActionError = `Could not ${archived ? 'archive' : 'restore'} ${name}. Try again.`;
    } finally {
      changingTaxpayerArchive = false;
    }
  }

  function undoTaxpayerArchive() {
    if (taxpayerNotice?.archived) void changeTaxpayerArchive(taxpayerNotice.id, taxpayerNotice.name, false);
  }

  function taxpayerDeleted(id: string) {
    const name = sharedProfilesById.get(id)?.taxpayerName;
    if (taxpayerNotice?.id === id) taxpayerNotice = undefined;
    taxpayerActionError = '';
    inform(`${name || 'Taxpayer'} deleted. Saved filings were kept.`);
    void loadWorkspace();
  }

  function confirmDelete(type: string, id: string) {
    deleteType = type;
    deleteId = id;
    openModal("delete");
  }
  function confirmArchive(id: string) {
    archiveFilingId = id;
    void openModal('archive-filing');
  }

  async function focusFilingRow(id?: string) {
    await tick();
    const trigger = id ? document.querySelector<HTMLElement>(`[data-filing-actions="${CSS.escape(id)}"] .alpha-row-menu-trigger`) : null;
    (trigger ?? document.getElementById('alpha-filings-heading'))?.focus();
  }

  async function changeFilingArchive(id: string, archived: boolean) {
    const next = structuredClone($state.snapshot(data));
    const target = next.filings.find(item => item.id === id);
    if (!target || Boolean(target.archived) === archived) return;
    target.archived = archived;
    await commit(next, `${target.form} · ${filingLabel(target)} ${archived ? 'archived' : 'restored'}.`);
  }

  async function saveOperation(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    modalError = "";
    const isEditorSave = !!editor && !modal;
    const isDelete = modal === "delete";
    try {
      if (operation === 'archive-filing' && filingToArchive) {
        const id = filingToArchive.id;
        await changeFilingArchive(id, true);
        closeModal();
        await focusFilingRow(id);
        return;
      }
      if (filing?.archived && (operation === 'entry' || operation === 'import' || (isDelete && deleteType === 'entry')))
        throw new Error('Restore this filing before changing its records.');
      if (operation === "official-return") {
        busy = true;
        let saved = false;
        try {
          saved = await saveOfficialReturn();
        } finally {
          busy = false;
        }
        if (saved) closeModal();
        return;
      }
      let destination: string | undefined;
      const next = structuredClone($state.snapshot(data));
      if (operation === "filing") {
        if (historyState === 'loading' && !manualFiling) return;
        const source = useFiledReturn ? linkedFiling : filingDraft;
        if (!source) throw new Error('Select a filed return.');
        const f: Filing = {
          ...source,
          id: uid(),
          year: Number(source.year),
          month: Number(source.month),
        };
        if (!next.profiles.some(profile => profile.id === f.profileId))
          throw new Error("Select a withholding agent.");
        if (f.form !== "SAWT") delete f.sawtReturn;
        if (f.form === "SAWT" && !f.sawtReturn)
          throw new Error(requiredSawtReturn);
        const spec = formFor(f);
        if (spec.period === "year") f.month = 12;
        const existing = matchingFiling(next.filings, f);
        if (existing && !useFiledReturn)
          throw new Error("A filing already exists for this form and period.");
        if (!existing) {
          next.filings.push(f);
          await commit(next, "Filing created");
        }
        destination = withFilingGroup(alphaFilingHref(existing?.id ?? f.id, activeProfile), filingGroup ? spec.group : null);
      } else if (operation === "entry") {
        const e: Entry = {
          ...entryDraft,
          id: entryDraft.id || uid(),
          values: {
            ...entryValues,
            tin: (entryValues.tin || "").replace(/[-\s]/g, ""),
            atc_code: (entryValues.atc_code || "").toUpperCase(),
          },
        };
        const errors = issues(e, filing!);
        if (errors.length) throw new Error(errors.join("\n"));
        next.entries = next.entries.filter((x) => x.id !== e.id).concat(e);
        const values = Object.fromEntries(
          recipientFields.map((f) => [f.key, e.values[f.key] || ""]),
        );
        if (
          !next.recipients.some(
            (r) =>
              r.values.tin === values.tin &&
              r.values.branch_code === values.branch_code,
          )
        )
          next.recipients.push({ id: uid(), values });
        await commit(next, "Record saved");
        destination = editorBack;
      } else if (operation === "delete") {
        if (deleteType === "entry")
          next.entries = next.entries.filter((e) => e.id !== deleteId);
        if (deleteType === "recipient")
          next.recipients = next.recipients.filter((e) => e.id !== deleteId);
        if (deleteType === "filing") {
          if (currentId === deleteId) destination = filingsHref;
          next.filings = next.filings.filter((f) => f.id !== deleteId);
          next.entries = next.entries.filter((e) => e.filingId !== deleteId);
        }
        if (deleteType === "profile") {
          const ids = next.filings
            .filter((f) => f.profileId === deleteId)
            .map((f) => f.id);
          next.profiles = next.profiles.filter((p) => p.id !== deleteId);
          next.filings = next.filings.filter((f) => f.profileId !== deleteId);
          next.entries = next.entries.filter((e) => !ids.includes(e.filingId));
        }
        await commit(next, "Deleted");
        // An unlinked agent's snapshot goes away with its last filing.
        if (deleteType === 'filing' && activeProfile && !activeAgent) destination = resolve('/alphalist');
      } else if (operation === "import") {
        next.entries.push(...pendingEntries);
        await commit(next, `${pendingEntries.length} records imported`);
        pendingEntries = [];
      }
      if (!isEditorSave) closeModal();
      if (destination && isEditorSave) leaveEditor(destination);
      else if (destination) await goto(destination, { replaceState: isDelete });
      else if (isDelete && deleteType === 'filing') await focusFilingRow();
    } catch (e) {
      modalError = e instanceof Error ? e.message : String(e);
      if (isEditorSave) {
        await tick();
        editorError?.focus();
      }
    }
  }
  async function action(fn: () => Promise<unknown>) {
    error = "";
    try {
      await fn();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
  async function exportRecords(kind: "csv" | "dat") {
    if (!filing) return;
    const p = agent(filing)!;
    const text =
      kind === "csv"
        ? exportCsv(filing, records)
        : exportDat(filing, p, records);
    if (
      await download(
        kind === "dat"
          ? datFilename(filing, p)
          : `${p.tin}${p.branch}${String(filing.month).padStart(2, "0")}${filing.year}${filing.form}.csv`,
        text,
      )
    )
      inform("File exported");
  }
  async function saveCertificate(kind: CertificateKind, entry: Entry) {
    if (!filing) return;
    const selected = filing;
    const profile = agent(selected)!;
    const [{ buildCertificate }, { certificateTemplate }] = await Promise.all([
      import("./lib/certificate-pdf"), import("./lib/certificate-templates"),
    ]);
    const metadata = data.recipients.find(({ values }) => values.tin === entry.values.tin && values.branch_code === entry.values.branch_code)?.values;
    const pdf = await buildCertificate(await certificateTemplate(kind), kind, selected, profile, entry, metadata);
    if (await download(`${kind}-${selected.year}-${profile.tin}-${entry.values.tin}-${entry.values.branch_code}.pdf`, pdf))
      inform(`Form ${kind} exported`);
  }
  async function saveFilingReport() {
    if (!filing) return;
    const selected = filing;
    const profile = agent(selected)!;
    const rows = $state.snapshot(records);
    const { buildFilingReport } = await import("./lib/filing-report");
    const pdf = await buildFilingReport(selected, profile, rows);
    const tag = selected.sawtReturn || selected.form;
    const date = `${selected.year}-${String(selected.month).padStart(2, "0")}`;
    if (await download(`Alphalist-${tag}-${profile.tin}-${date}-report.pdf`, pdf))
      inform("Filing report exported");
  }
  async function openOfficialReturn() {
    if (!filing || !officialPeriod) return;
    prefillReturn = officialPeriod.frequency === "month";
    inactiveReturnMonths = false;
    noReturnTreaty = false;
    await openModal("official-return");
  }
  async function saveOfficialReturn() {
    if (!filing || !officialReturn || !officialPeriod) return false;
    const selected = filing;
    const code = officialReturn;
    const label = officialPeriod.label;
    const profile = agent(selected)!;
    const [{ buildReturnPdf }, { returnTemplate }] = await Promise.all([
      import("./lib/return-pdf"), import("./lib/return-templates"),
    ]);
    const pdf = await buildReturnPdf(await returnTemplate(code), code, selected, profile, $state.snapshot(data), {
      prefill: prefillReturn,
      missingMonthsInactive: inactiveReturnMonths,
      noTreaty: noReturnTreaty,
    });
    const saved = await download(`BIR-${returnNames[code]}-${label}-${profile.tin}${profile.branch}${selected.amended ? "-amended" : ""}.pdf`, pdf);
    if (saved) inform(`BIR Form ${returnNames[code]} exported`);
    return saved;
  }
  async function saveWorksheet() {
    if (!filing) return;
    const selected = filing;
    const rows = $state.snapshot(records);
    const { exportWorksheet } = await import("./lib/worksheets");
    const filename = `${selected.sawtReturn || selected.form}-${selected.year}-${String(selected.month).padStart(2, "0")}`;
    if (await download(`${filename}-${rows.length ? "records" : "template"}.xlsx`, exportWorksheet(selected, rows)))
      inform("Worksheet exported");
  }
  const dbfFile = { name: "Alphalist DBF table", extensions: ["dbf"] };
  const workbookFile = { name: "Excel workbook", extensions: ["xlsx", "xls"] };
  async function importRecords(kind: "csv" | "dat" | "dbf" | "worksheet") {
    if (!filing || filing.archived) return;
    const selected = filing;
    const profile = agent(selected)!;
    if (kind === "dbf") {
      const bytes = await uploadBytes(dbfFile);
      if (!bytes || currentId !== selected.id) return;
      pendingEntries = importLegacyDetails(selected, profile, bytes);
    } else if (kind === "worksheet") {
      const bytes = await uploadBytes(workbookFile);
      if (!bytes || currentId !== selected.id) return;
      const { importWorksheet } = await import("./lib/worksheets");
      pendingEntries = importWorksheet(selected, bytes);
    } else {
      const text = await upload("." + kind);
      if (text === null || currentId !== selected.id) return;
      pendingEntries = kind === "csv" ? importCsv(selected, text) : importDat(selected, profile, text);
    }
    if (!pendingEntries.length)
      throw new Error("The file contains no records.");
    openModal("import");
  }
  async function checkDat() {
    if (!filing) return;
    const selected = filing;
    const profile = agent(selected)!;
    const text = await upload(".dat");
    if (text === null || currentId !== selected.id) return;
    const checked = importDat(selected, profile, text);
    inform(`DAT field and control checks passed for ${checked.length} records`);
  }
  async function saveEmailDraft() {
    if (!filing || !supportsEmailDraft(filing)) return;
    const selected = filing;
    const profile = agent(selected)!;
    const bytes = await uploadBytes({ name: "BIR DAT file", extensions: ["dat"] });
    if (!bytes || currentId !== selected.id) return;
    const draft = submissionDraft(selected, profile, bytes);
    if (await download(draft.filename, draft.message)) inform("eSubmission email draft saved");
  }
  function canUseDat(filing: Filing) {
    return filing.form !== "SAWT" || !!filing.sawtReturn;
  }
  async function setSawtReturn(value: string) {
    if (!filing || filing.archived || busy) return;
    const code = sawtReturns.find((item) => item === value);
    if (!code) return;
    if (
      data.filings.some(
        (item) =>
          item.id !== filing!.id &&
          item.form === "SAWT" &&
          item.profileId === filing!.profileId &&
          item.year === filing!.year &&
          item.month === filing!.month &&
          item.amended === filing!.amended &&
          item.sawtReturn === code,
      )
    )
      throw new Error(
        "A SAWT filing already exists for that return and period.",
      );
    const next = structuredClone($state.snapshot(data));
    const target = next.filings.find((item) => item.id === filing!.id)!;
    target.sawtReturn = code;
    await commit(next, "SAWT return form saved");
  }
  function useRecipient(event: Event) {
    const r = data.recipients.find(
      (r) => r.id === (event.target as HTMLSelectElement).value,
    );
    if (r) entryValues = { ...entryValues, ...r.values };
  }
  function calculate() {
    try {
      entryValues.actual_amt_wthld = calculatedTax(
        entryValues.income_payment || "0",
        entryValues.tax_rate || "0",
      );
      modalError = "";
    } catch (e) {
      modalError = String(e);
    }
  }
  function totalCompensation() {
    try {
      Object.assign(entryValues, calculateCompensationTotals(entryValues, entryDraft.schedule));
      modalError = "";
    } catch (e) {
      modalError = String(e);
    }
  }
  async function loadWorkspace() {
    loadFailed = false; error = ""; ready = false;
    const { access: nextAccess, workspace, profiles, loadFailed: failed } = await loadAlphalistWorkspace();
    access = nextAccess;
    if (workspace) {
      data = workspace;
      sharedProfiles = profiles;
    }
    loadFailed = failed;
    ready = true;
    initializeEditor();
  }
  async function accountStatusChanged(status: LocalAccess) {
    const wasLocked = access.enabled && !access.username;
    access = status;
    if (status.enabled && !status.username) {
      data = emptyWorkspace();
      window.location.reload();
    } else if (wasLocked) {
      await loadWorkspace();
    }
  }
  onMount(initializeEditor);
</script>

<svelte:head>
  {#if !showTaxpayerEditor}<title>{pageTitle ? `${pageTitle} | Alphalist` : "Alphalist"} | TaxMate PH</title>{/if}
</svelte:head>
{#if detailsProfile && activeAgent}
  <TaxpayerDetails
    profile={detailsProfile}
    recordsHref={filingsHref}
    recordsLabel="Alphalist filings"
    editHref={resolve('/alphalist/taxpayers/[id]/edit', { id: activeAgent.id })}
  />
{:else if showTaxpayerEditor}
  {#key editingTaxpayerId}
    <TaxpayerProfileEditor
      alphalist
      profileId={editingTaxpayerId}
      fallbackProfile={historicalProfile}
      validateAdditional={validateTaxpayer}
      onSaved={taxpayerSaved}
    >
      {#snippet additionalFields()}
        <Input label="Authorized representative / signatory" maxlength={120} bind:value={signatory} />
      {/snippet}
    </TaxpayerProfileEditor>
  {/key}
{:else}
<Page><div class="alphalist-workspace">
{#if accountLocked}
  <LocalAccounts {access} onstatus={accountStatusChanged} />
{:else}
{#snippet mobileViews()}
  <nav class="alpha-mobile-views" aria-label="Alphalist views">
    <a href={resolve('/alphalist')} aria-current={screen === 'directory' ? 'page' : undefined}>Taxpayers</a>
    <a href={resolve('/alphalist/filings')} aria-current={screen === 'filings' ? 'page' : undefined}>All filings</a>
  </nav>
{/snippet}
<div class={["workspace-content", { "alpha-directory": screen === 'directory' && ready && !loadFailed }]} inert={busy && !editor}>
      {#if error && !loadFailed}
        <ErrorState variant="inline" description={error}>
          {#snippet actions()}
            <Button variant="ghost" size="sm" onclick={() => (error = "")}>Dismiss error</Button>
          {/snippet}
        </ErrorState>
      {/if}
      {#if !ready}
        <p class="alpha-feedback" role="status">Opening your workspace…</p>
      {:else if loadFailed}
        <ErrorState variant="page" title="Your saved workspace needs attention"
          description="Alphalist couldn’t read the saved workspace. Try loading it again before making changes."
          onRetry={loadWorkspace} />
      {:else if missing}
        <ErrorState variant="page" title={missing} announce={false}
          description={missing === 'Record not found' ? 'This record is no longer available in this filing.'
            : missing === 'Filing not found' ? 'This filing is no longer available at this address.'
            : screen === 'profile-edit' ? 'This taxpayer is no longer available.'
            : 'This withholding agent is no longer available.'}
          backHref={currentId && filing ? withFilingGroup(alphaFilingHref(currentId, activeProfile)) : activeProfile && !activeAgent ? resolve('/alphalist') : filingsHref}
          backLabel={currentId && filing ? 'Back to filing' : activeProfile && !activeAgent ? 'Back to taxpayers' : 'Back to filings'} />
      {:else if editor === 'entry' && filing?.archived}
        <section class="alpha-missing">
          <h1>This filing is archived</h1>
          <p>Restore it from Filings to change recipient records.</p>
          <ButtonLink href={withFilingGroup(alphaFilingHref(filing.id, activeProfile))} variant="secondary">Back to filing</ButtonLink>
        </section>
      {:else if editor === 'filing' && !data.profiles.length}
        <section class="alpha-missing">
          <h1>Create a taxpayer first</h1>
          <ButtonLink href={resolve('/alphalist/taxpayers/new')}>New taxpayer</ButtonLink>
        </section>
      {:else if editor}
        {#if editorKey === initializedEditor}
          <div class={['alpha-editor', { 'alpha-filing-editor': editor === 'filing' }]}>
            <Button class="mobile-inline-back" variant="ghost" size="sm" disabled={busy} onclick={() => leaveEditor()}>
              <ArrowLeft size={16} aria-hidden="true" /> {editor === 'entry' ? 'Back to filing' : 'Back to filings'}
            </Button>
            <form
              aria-labelledby="alpha-editor-title"
              aria-busy={busy}
              data-record-editor
              oninvalidcapture={showRequiredReturnError}
              onsubmit={saveOperation}
            >
              <header>
                <h1 id="alpha-editor-title" tabindex="-1" bind:this={editorHeading}>{editorTitle}</h1>
                {#if editor === 'entry' && filing}
                  <p class="alpha-context">
                    <strong data-record-text>{filingAgent?.name}</strong>
                    <span class="font-mono">{filingTin}</span>
                    <span>{filing.form} · {filingLabel(filing)}</span>
                  </p>
                {:else if activeAgent}
                  <p class="alpha-context">
                    <strong data-record-text>{activeAgent.name}</strong>
                    <span class="font-mono">{formatTinValue(activeAgent.tin + activeAgent.branch)}</span>
                  </p>
                {/if}
              </header>
              <fieldset class="alpha-editor-fields" disabled={busy}>
                {#if modalError}<ErrorState variant="inline" description={modalError} bind:element={editorError} />{/if}
                {@render editorFields()}
              </fieldset>
              <footer class="alpha-editor-actions">
                <Button variant="secondary" disabled={busy} onclick={() => leaveEditor()}>Cancel</Button>
                <Button type="submit" disabled={busy || (editor === 'filing' && !manualFiling &&
                  (historyState === 'loading' || (useFiledReturn && !linkedFiling)))}>
                  {busy ? 'Saving…' : editor === 'filing' ? useFiledReturn ? 'Open Alphalist' : 'Create filing' : entrySubmit}
                </Button>
              </footer>
            </form>
          </div>
        {/if}
      {:else if screen === 'directory'}
        <TaxpayerDirectory
          title="Alphalist"
          description="Select a withholding agent to prepare and manage filings."
          rows={directoryRows}
          {ready}
          stateKey="alphalist-taxpayers"
        >
          {#snippet newTaxpayer()}
            <div class="alpha-directory-actions">
              {@render mobileViews()}
              <ButtonLink href={resolve('/alphalist/taxpayers/new')}>
                <AddCircle size={18} color="currentColor" />New taxpayer
              </ButtonLink>
            </div>
          {/snippet}
          {#snippet taxpayerName(row)}
            <a href={alphaFilingsHref(row.id)} class={stylex.attrs(directoryStyles.taxpayerLink).class}>{row.name}</a>
          {/snippet}
          {#snippet beforeTable()}
            {#if taxpayerActionError}
              <ErrorState variant="inline" description={taxpayerActionError} />
            {/if}
            {#if taxpayerNotice}
              <div class={stylex.attrs(directoryStyles.archiveNotice).class}>
                <p role="status" class={stylex.attrs(directoryStyles.status).class}>
                  {taxpayerNotice.name} {taxpayerNotice.archived ? 'archived. Saved filings were kept.' : 'restored.'}
                </p>
                {#if taxpayerNotice.archived}
                  <Button variant="secondary" size="sm" disabled={changingTaxpayerArchive} onclick={undoTaxpayerArchive}>Undo archive</Button>
                {/if}
              </div>
            {/if}
          {/snippet}
          {#snippet actions(row)}
            {@const name = String(row.name)}
            {@const links = {
              name,
              openHref: alphaFilingsHref(row.id),
              editHref: resolve('/alphalist/taxpayers/[id]/edit', { id: row.id }),
              editLabel: `Edit profile for ${name} · ${row.tin}`
            }}
            {#if row.status === 'Historical'}
              <TaxpayerRowMenu {...links} />
            {:else}
              <TaxpayerRowMenu
                {...links}
                archived={row.status === 'Archived'}
                onArchive={() => void changeTaxpayerArchive(row.id, name, true)}
                onRestore={() => void changeTaxpayerArchive(row.id, name, false)}
                onDelete={() => { taxpayerToDelete = { id: row.id, name }; }}
              />
            {/if}
          {/snippet}
        </TaxpayerDirectory>
        {#if access.enabled}
          <LocalAccounts {access} onstatus={accountStatusChanged} />
        {/if}
      {:else if screen === 'filings'}
        {#if activeAgent}
          <ButtonLink class="mobile-inline-back" href={resolve('/alphalist')} variant="ghost" size="sm"><ArrowLeft size={16} />Back to withholding agents</ButtonLink>
        {/if}
        <header class="page-heading alpha-heading">
          <div>
            <h1 id="alpha-filings-heading" tabindex="-1">{activeAgent ? 'Filings' : 'All filings'}</h1>
            {#if activeAgent}
              <p class="alpha-context">
                <strong data-record-text>{activeAgent.name}</strong>
                <span class="alpha-tin font-mono">{formatTinValue(activeAgent.tin + activeAgent.branch)}</span>
              </p>
            {/if}
          </div>
          {#if !activeProfile}{@render mobileViews()}{/if}
          <ButtonLink id="alpha-new-filing" href={newFilingHref}><Add size={18} />New filing</ButtonLink>
        </header>
        {#if filingRows.length}
          <div class="alpha-table">
            {#key activeProfile}
              <RecordTable
                rows={filingRows}
                columns={filingColumns}
                filters={filingFilters}
                label="Filings"
                stateKey={activeProfile ? `alphalist-filings-${activeProfile}` : 'alphalist-filings'}
                identifierKeys={['tin']}
                searchKeys={['label', 'agent', 'tin', 'period', 'group']}
                searchPlaceholder={activeProfile ? 'Search form or period' : 'Search filings'}
                emptyMessage="No saved filings"
                mobileSummary={{ primary: 'label', secondary: activeProfile ? 'period' : 'agent', status: 'status' }}
                compactActions
              >
                {#snippet cell(row, key)}
                  {#if key === 'label'}
                    {@const ownerDetails = activeProfile ? '' : ` · ${row.agent}${row.tin ? ` · ${row.tin}` : ''}`}
                    <a
                      class="alpha-filing-link"
                      href={alphaFilingHref(row.id, activeProfile)}
                      aria-label={`${row.label} for ${row.period} · ${row.status}${ownerDetails}`}
                    >
                      {row.label}
                    </a>
                  {:else if key === 'agent'}
                    <span class="alpha-agent-cell">
                      <span data-record-text>{row.agent}</span>
                      {#if row.tin}
                        <span class={['alpha-tin', stylex.attrs(directoryStyles.tin).class]}>{row.tin}</span>
                      {/if}
                      <span class="alpha-summary-period">{row.period}</span>
                    </span>
                  {:else if key === 'status'}
                    <Badge size="sm">{row.status}</Badge>
                  {:else}
                    <span class={stylex.attrs(directoryStyles.mutedCell).class}>{row[key]}</span>
                  {/if}
                {/snippet}
                {#snippet actions(row)}
                  {@const archived = row.status === 'Archived'}
                  {@const label = `${row.label} for ${row.period}${activeProfile ? '' : ` · ${row.agent}`}`}
                  <div data-filing-actions={row.id}>
                    <Menu label={`More actions for ${label}`} tooltip="More actions" align="right" disabled={busy}
                      triggerClass="alpha-row-menu-trigger" panelClass="alpha-menu-panel alpha-row-menu-panel">
                      {#snippet trigger()}
                        <span class="alpha-directory-icon alpha-row-menu-icon"><Icon icon={glyphs.more} /></span>
                      {/snippet}
                      {#snippet content({ close })}
                        <MenuItem href={alphaFilingHref(row.id, activeProfile)} variant="ghost" size="compact"
                          aria-label={`${archived ? 'View' : 'Open'} ${label}`} onSelect={close}>
                          <span class="alpha-directory-icon"><Icon icon={archived ? glyphs.folder : glyphs.open} /></span>{archived ? 'View' : 'Open'}
                        </MenuItem>
                        <MenuItem variant="ghost" size="compact" onSelect={() => {
                          close();
                          if (archived) void action(async () => { await changeFilingArchive(row.id, false); await focusFilingRow(row.id); });
                          else confirmArchive(row.id);
                        }}>
                          <span class="alpha-directory-icon"><Icon icon={archived ? glyphs.refresh : glyphs.archive} /></span>{archived ? 'Restore' : 'Archive'}
                        </MenuItem>
                        <div class="alpha-menu-separator" role="separator"></div>
                        <MenuItem variant="destructive-soft" size="compact" onSelect={() => { close(); confirmDelete('filing', row.id); }}>
                          <TrashBin size={16} aria-hidden="true" />Delete
                        </MenuItem>
                      {/snippet}
                    </Menu>
                  </div>
                {/snippet}
              </RecordTable>
            {/key}
          </div>
        {:else}
          <section class="alpha-feedback" aria-labelledby="alpha-no-filings">
            <h2 id="alpha-no-filings">No saved filings</h2>
            <p>Create a filing to start adding recipient or employee records.</p>
          </section>
        {/if}
      {:else if screen === "detail" && filing && form}
        <ButtonLink class="mobile-inline-back" href={filingsHref} variant="ghost" size="sm">
          <ArrowLeft size={16} />Back to filings
        </ButtonLink>
        <header class="page-heading alpha-heading">
          <div>
            <h1 id="alpha-filing-heading" tabindex="-1">{filing.form} <span class="heading-light">{form.title}</span></h1>
            <p class="alpha-context">
              <strong data-record-text>{filingAgent?.name}</strong>
              <span class="alpha-tin font-mono">{filingTin}</span>
              <span>{filingLabel(filing)} · {filing.amended ? "Amended" : "Original"}</span>
            </p>
          </div>
          <div class="alpha-actions">
            {#if !filing.archived}<ButtonLink id="alpha-add-record" href={addRecordHref}><Add size={18} />Add record</ButtonLink>{/if}
            <Button variant="secondary" disabled={!records.length || !canUseDat(filing)}
              onclick={() => action(() => exportRecords("dat"))}><Download size={16} />Export DAT</Button>
            {@render filingActions(filing)}
          </div>
        </header>
        {#if filing.archived}<p class="alpha-feedback" role="status">This archived filing is read-only.</p>{/if}
        {#if filing.form === "SAWT"}
          <section class="alpha-sawt" aria-labelledby="alpha-sawt-heading">
            <h2 id="alpha-sawt-heading">Attached return</h2>
            <label class="alpha-sawt-control">
              <span>Return form</span>
              <select value={filing.sawtReturn ?? ""} disabled={busy || filing.archived} onchange={(event) => {
                const select = event.currentTarget;
                const chosen = select.value;
                select.value = filing?.sawtReturn ?? "";
                void action(() => setSawtReturn(chosen));
              }}>
                <option value="" disabled>Select return form</option>
                {#each sawtReturns as code (code)}<option value={code}>{code}</option>{/each}
              </select>
            </label>
            {#if !filing.sawtReturn}<p>Select the return this SAWT is attached to before using DAT files.</p>{/if}
          </section>
        {/if}
        <div class="alpha-ledger">
          <aside class="alpha-summary" aria-labelledby="alpha-summary-heading">
            <h2 id="alpha-summary-heading">Filing totals</h2>
            <dl>
              <div><dt>Records</dt><dd>{records.length}</dd></div>
              <div><dt>Recorded income</dt><dd>{currency(detailTotals.income)}</dd></div>
              <div><dt>Tax withheld</dt><dd>{currency(detailTotals.tax)}</dd></div>
            </dl>
            <Button variant="secondary" size="sm" aria-expanded={showValidation} aria-controls="alpha-record-checks"
              onclick={() => (showValidation = !showValidation)}>
              {#if invalidRecords.length}<DangerCircle size={16} />{:else}<CheckCircle size={16} />{/if}
              {invalidRecords.length ? `${invalidRecords.length} to review` : 'Record checks'}
            </Button>
          </aside>
          <div class="alpha-entries">
            <section id="alpha-record-checks" class="validation-panel" hidden={!showValidation}>
              <h2>Record checks</h2>
              {#if !invalidRecords.length}
                <p>{records.length ? "All records pass the implemented field checks." : filing.archived ? "This filing has no records to check." : "Add records to run field checks."}</p>
              {:else}
                {#each invalidRecords as entry (entry.id)}
                  {#snippet issue()}
                    <DangerCircle size={17} />
                    <span>
                      <strong data-record-text>{displayName(entry.values) || "Unnamed record"}</strong>
                      {issues(entry, filing!).join(" ")}
                    </span>
                  {/snippet}
                  {#if filing.archived}
                    <div class="validation-item">{@render issue()}</div>
                  {:else}
                    <a class="validation-item" href={withFilingGroup(alphaRecordHref(filing.id, { recordId: entry.id, id: activeProfile }))}>
                      {@render issue()}<Pen size={16} />
                    </a>
                  {/if}
                {/each}
              {/if}
            </section>
            <section class="records-panel">
              <div class="alpha-records-heading">
                <h2>Recipient records</h2>
                <label class="alpha-schedule-control">
                  <span>Schedule</span>
                  <select bind:value={schedule} aria-label="Filter by schedule">
                    <option value="All">All schedules</option>
                    {#each form.schedules as item (item.id)}
                      <option value={item.id}>{item.id} · {item.title}</option>
                    {/each}
                  </select>
                </label>
              </div>
              {#if entryRows.length}
                <div class="alpha-table">
                {#key filing.id}
                <RecordTable rows={entryRows} columns={entryColumns} label="Recipient records"
                  stateKey={`alphalist-records-${filing.id}`} identifierKeys={['tin']}
                  searchKeys={['name', 'tin', 'atc']} searchValue={query} onsearch={value => (query = value)}
                  searchPlaceholder="Search name, TIN, or ATC"
                  mobileSummary={{ primary: 'name', secondary: 'tin', status: 'income' }}
                  compactActions>
                  {#snippet toolbarActions()}{@render recordFiles()}{/snippet}
                  {#snippet cell(row, key)}
                    {#if key === 'name'}
                      {#if filing.archived}<span data-record-text>{row.name}</span>
                      {:else}<a class="alpha-record-link" data-record-text href={withFilingGroup(alphaRecordHref(filing.id, { recordId: row.id, id: activeProfile }))}>{row.name}</a>{/if}
                    {:else if key === 'tin'}
                      <span class="alpha-tin font-mono">{row.tin}</span>
                    {:else if key === 'income' || key === 'tax'}
                      {row[`${key}Display`]}
                    {:else}
                      {row[key]}
                    {/if}
                  {/snippet}
                  {#snippet actions(row)}
                    {@const record = recordsById.get(row.id)!}
                    {@const certificates = certificateOptions(filing, record)}
                    {#if !filing.archived || certificates.length}
                    <div data-alpha-edit={row.id}>
                      <Menu label={`More actions for ${row.name}`} tooltip="More actions" align="right"
                        triggerClass="alpha-row-menu-trigger" panelClass="alpha-menu-panel alpha-row-menu-panel">
                        {#snippet trigger()}
                          <span class="alpha-directory-icon alpha-row-menu-icon"><Icon icon={glyphs.more} /></span>
                        {/snippet}
                        {#snippet content({ close })}
                          {#if !filing.archived}
                          <MenuItem href={withFilingGroup(alphaRecordHref(filing.id, { recordId: row.id, id: activeProfile }))}
                            variant="ghost" size="compact" aria-label={`Edit ${row.name}`} onSelect={close}>
                            <Pen size={16} aria-hidden="true" />Edit
                          </MenuItem>
                          {/if}
                          {#each certificates as certificate (certificate)}
                            <MenuItem variant="ghost" size="compact" aria-label={`Generate Form ${certificate} for ${row.name}`}
                              title={`Save unsigned BIR Form ${certificate} PDF`}
                              onSelect={() => { close(); void action(() => saveCertificate(certificate, record)); }}>
                              <FileCheck size={16} aria-hidden="true" />Generate Form {certificate}
                            </MenuItem>
                          {/each}
                          {#if !filing.archived}
                          <div class="alpha-menu-separator" role="separator"></div>
                          <MenuItem variant="destructive-soft" size="compact" aria-label={`Delete ${row.name}`}
                            onSelect={() => { close(); confirmDelete("entry", row.id); }}>
                            <TrashBin size={16} aria-hidden="true" />Delete
                          </MenuItem>
                          {/if}
                        {/snippet}
                      </Menu>
                    </div>
                    {/if}
                  {/snippet}
                </RecordTable>
                {/key}
                </div>
              {:else}
                <div class="alpha-feedback">
                  <h3>{records.length ? 'No records in this schedule' : 'No recipient records yet'}</h3>
                  {#if !filing.archived}<p>Add a recipient record or import records from the Record files menu.</p>{/if}
                  {@render recordFiles()}
                </div>
              {/if}
            </section>
          </div>
        </div>
      {/if}
</div>
<TaxpayerDeleteDialog bind:taxpayer={taxpayerToDelete} keepFilings onDeleted={taxpayerDeleted} />
{#if toast}<div class="toast" role="status">
    <CheckCircle size={18} />{toast}
  </div>{/if}

<dialog
  class="taxmate-native-modal taxmate-modal-panel alphalist-dialog"
  aria-labelledby="alphalist-dialog-title"
  aria-describedby={modal === 'delete' ? 'alpha-delete-impact' : modal === 'archive-filing' ? 'alpha-archive-impact' : undefined}
  bind:this={dialog}
  oncancel={(event) => {
    if (busy) { event.preventDefault(); return; }
    modal = "";
    modalError = "";
  }}
>
  <form data-record-editor onsubmit={saveOperation}>
    <div class="taxmate-modal-heading">
      <h2 id="alphalist-dialog-title" class="taxmate-modal-title">
        {modal === "archive-filing" ? "Archive filing?"
          : modal === "delete" ? deleteType === "filing" ? "Delete filing?" : "Delete record?"
          : modal === "official-return" && officialReturn ? `BIR Form ${returnNames[officialReturn]}`
            : modal === "import" ? "Review import" : ""}
      </h2>
      <button
        class="taxmate-modal-close"
        type="button"
        aria-label="Close dialog"
        disabled={busy}
        onclick={closeModal}
      >
        <CloseSquare size={16} aria-hidden="true" />
      </button>
    </div>
    <div class="taxmate-modal-body" inert={busy}>
      {#if modalError}<ErrorState variant="inline" description={modalError} />{/if}
      {#if modal === "official-return" && officialPeriod && filing}
        <div class="form-fields">
          <p class="span-two"><span data-record-text>{agent(filing)?.name}</span> · {officialPeriod.label} · {filing.amended ? "Amended" : "Original"}</p>
          {#if officialPeriod.frequency === "year"}
            <p class="span-two">The PDF includes the agent and return year. Replace the default zero amounts and enter payment references using your filed returns and receipts.</p>
          {:else}
            {#if officialPeriod.frequency === "quarter"}
              <ul class="span-two">
                {#each officialPeriod.sources as source (source.month)}
                  <li>{returnMonthName(source.month)}: {source.filing ? `${source.filing.amended ? "Amended" : "Original"} monthly file` : "No monthly file"}</li>
                {/each}
              </ul>
            {/if}
            <label class="span-two checkbox-label">
              <input type="checkbox" bind:checked={prefillReturn} />
              Fill the tax computation from the saved records
            </label>
            {#if prefillReturn && officialPeriod.missing.length}
              <label class="span-two checkbox-label">
                <input type="checkbox" bind:checked={inactiveReturnMonths} />
                Confirm no activity in months without a filing
              </label>
            {/if}
            {#if filing.form === "1601FQ"}
              <p class="span-two">This return uses the final-tax payees. Fringe benefits are reported on Form 1603Q.</p>
              {#if prefillReturn}
                <label class="span-two checkbox-label">
                  <input type="checkbox" bind:checked={noReturnTreaty} />
                  Confirm no payees qualify for treaty or special-law relief
                </label>
              {/if}
            {/if}
            <p class="span-two">Review the computation and replace default zeros with the actual amounts where applicable. Complete the payment details and sign the return. The DAT attachment is exported separately.</p>
          {/if}
        </div>
      {:else if modal === 'archive-filing' && filingToArchive}
        <p id="alpha-archive-impact">Archive {filingToArchive.form} · {filingLabel(filingToArchive)}? You can view it and export its records while it is archived.</p>
      {:else if modal === "delete"}
        <div class="confirmation alpha-delete-confirmation">
          {#if deleteSubject}<p><strong data-record-text>{deleteSubject}</strong></p>{/if}
          <p id="alpha-delete-impact">
            {deleteType === "filing"
              ? "This also deletes every record in this filing."
              : "This record will be removed from the filing and its totals will be updated."}
            This cannot be undone.
          </p>
        </div>
      {:else if modal === "import"}<div class="confirmation">
          <h3>{pendingEntries.length} records ready to import</h3>
          <p>
            The records passed the implemented field checks. They will be
            appended to this filing. Importing the same file again creates
            duplicates.
          </p>
          <p class="subtle">
            Existing records: {records.length} → after import: {records.length +
              pendingEntries.length}
          </p>
        </div>
      {/if}
    </div>
    <div class="taxmate-modal-footer">
      <Button
        variant="secondary"
        class="taxmate-modal-action taxmate-modal-cancel"
        type="button"
        disabled={busy}
        onclick={closeModal}
      >
        Cancel
      </Button>
      <Button
        variant={modal === "delete" ? "danger" : "primary"}
        class="taxmate-modal-action"
        type="submit"
        disabled={busy || (modal === "official-return" && (
          (prefillReturn && !!officialPeriod?.missing.length && !inactiveReturnMonths) ||
          (prefillReturn && filing?.form === "1601FQ" && !noReturnTreaty)
        ))}
      >
        {busy
          ? "Saving…"
          : modal === 'archive-filing' ? 'Archive filing'
          : modal === "delete"
            ? "Delete permanently"
            : modal === "import"
              ? "Import records"
                : modal === "official-return"
                  ? "Save return PDF"
                : "Save"}
      </Button>
    </div>
  </form>
</dialog>
{/if}

</div></Page>
{/if}

{#snippet editorFields()}
      {#if editor === "filing"}
        {@const period = formFor(filingDraft).period}
        {@const endMonth = Math.ceil(filingDraft.month / 3) * 3}
        {#if historyState === 'loading' && !manualFiling}
          <p role="status">Loading filed returns…</p>
        {:else if useFiledReturn}
          <fieldset class="alpha-editor-group">
            <legend>Load from eBIRForms</legend>
            <div class="alpha-filing-details">
              <Select
                label="Filed return"
                placeholder="Select a filed return"
                options={eligibleReturns.map(({ source, details, profile }) => ({
                  value: source.id,
                  label: [source.formCode, source.returnPeriod, details.amended ? 'Amended' : 'Original',
                    formFor(details).group, ...(!activeProfile ? [profile.name, formatTinValue(profile.tin + profile.branch)] : [])].join(' · ')
                }))}
                value={filedReturnId}
                onchange={id => {
                  filedReturnId = id;
                  filedMonth = undefined;
                  modalError = '';
                }}
                wrapLabels
              />
              {#if selectedReturn?.fiscalQuarter}
                <Select
                  label="Tax year-end month"
                  placeholder="Select the tax year-end month"
                  options={monthOptions}
                  value={filedMonth === undefined ? '' : String(filedMonth)}
                  onchange={value => (filedMonth = Number(value))}
                />
              {:else if selectedReturn?.details.sawtReturn === '1701' && /^\d{4}$/.test(selectedReturn.source.returnPeriod)}
                <Select
                  label="Period end month"
                  options={monthOptions}
                  value={String(filedMonth ?? selectedReturn.details.month)}
                  onchange={value => (filedMonth = Number(value))}
                />
              {:else if selectedReturn && formFor(selectedReturn.details).group === 'QAP'}
                {@const quarterEndMonth = selectedReturn.details.month}
                <Select
                  label="Return month"
                  options={monthOptions.slice(quarterEndMonth - 3, quarterEndMonth)}
                  value={String(filedMonth ?? quarterEndMonth)}
                  onchange={value => (filedMonth = Number(value))}
                />
              {/if}
              <div>
                <Button variant="ghost" size="sm" onclick={() => setManualFiling(true)}>
                  Enter filing details manually
                </Button>
              </div>
            </div>
          </fieldset>
        {:else}
          {#if historyState === 'error'}
            <ErrorState variant="inline" description="Filed returns could not be loaded." onRetry={loadFiledReturns} />
          {:else if eligibleReturns.length}
            <div>
              <Button variant="ghost" size="sm" onclick={() => setManualFiling(false)}>
                Load from filed return
              </Button>
            </div>
          {/if}
          <fieldset class="alpha-editor-group">
            <legend>Filing details</legend>
            <div class="alpha-filing-details">
              {#if !activeProfile}
                <Select
                  label="Withholding agent"
                  options={filingAgentOptions}
                  bind:value={filingDraft.profileId}
                  disabled={busy}
                  wrapLabels
                />
              {/if}
              <Select
                label="Form"
                options={filingFormOptions}
                bind:value={filingDraft.form}
                onchange={() => {
                  filingDraft.month = 12;
                  if (modalError === requiredSawtReturn) modalError = "";
                }}
                disabled={busy}
                wrapLabels
              />
              {#if filingDraft.form === "SAWT"}
                <Select
                  label="Return form"
                  placeholder="Select return form"
                  options={sawtReturnOptions}
                  value={filingDraft.sawtReturn ?? ""}
                  onchange={code => {
                    filingDraft.sawtReturn = sawtReturns.find(option => option === code);
                    if (modalError === requiredSawtReturn) modalError = "";
                  }}
                  invalid={modalError === requiredSawtReturn}
                  disabled={busy}
                  required
                />
              {/if}
            </div>
          </fieldset>
          <fieldset class="alpha-editor-group">
            <legend>Reporting period</legend>
            <div class="alpha-filing-period">
              <Input
                label="Year"
                type="number"
                inputmode="numeric"
                min={1900}
                max={2100}
                value={Number.isNaN(filingDraft.year) ? "" : String(filingDraft.year)}
                oninput={event => (filingDraft.year = event.currentTarget.valueAsNumber)}
                disabled={busy}
                required
              />
              {#if period === "quarter"}
                <Select
                  label="Quarter"
                  options={quarterOptions}
                  value={String(endMonth)}
                  onchange={value => (filingDraft.month = Number(value))}
                  disabled={busy}
                />
              {/if}
              {#if period === "quarter" || period === "month"}
                <Select
                  label={period === "quarter" ? "Return month" : "Month"}
                  options={period === "quarter" ? monthOptions.slice(endMonth - 3, endMonth) : monthOptions}
                  value={String(filingDraft.month)}
                  onchange={value => (filingDraft.month = Number(value))}
                  disabled={busy}
                />
              {/if}
            </div>
            <CheckboxInput label="Amended return" bind:checked={filingDraft.amended} disabled={busy} />
          </fieldset>
        {/if}
      {:else if editor === "entry" && filing && form}
        <div class="form-fields">
          <label class="span-two">
            Schedule<select bind:value={entryDraft.schedule}>
              {#each form.schedules as s (s.id)}<option value={s.id}>
                  {s.id} · {s.title}
                </option>{/each}
            </select>
          </label><label class="span-two">
            Fill from TIN library<select onchange={useRecipient}>
              <option value="">
                Choose a saved recipient…
              </option>{#each data.recipients as r (r.id)}<option value={r.id}>
                  {formatRecordLabel(displayName(r.values))} · {r.values.tin}
                </option>{/each}
            </select>
          </label>
        </div>
        {#if filing.form === "1604C"}
          <div class="calculation">
            <p>Recalculate the compensation subtotals from the amounts entered for this employee.</p>
            <button class="secondary" type="button" onclick={totalCompensation}>
              <Calculator size={16} />Calculate compensation totals
            </button>
          </div>
        {/if}
        {#snippet sectionFields(section: EntrySection)}
          {#if section.description}<p class="entry-section-description">{section.description}</p>{/if}
          {#each section.groups as group (group.fields[0]?.key)}
            <div class="entry-field-group">
              {#if group.title}<h4>{group.title}</h4>{/if}
              <div class="form-fields">
              {#each group.fields as field (field.key)}
                <label class={{ 'span-two': field.key === "registered_name" }}>
                  {group.title && field.label.startsWith(`${group.title} · `)
                    ? field.label.slice(group.title.length + 3)
                    : field.label}
                  <input
                    name={field.key}
                    aria-label={field.label}
                    type={field.type === "date" ? "date" : "text"}
                    inputmode={field.type === "amount"
                      ? "decimal"
                      : /tin|branch_code/.test(field.key)
                        ? "numeric"
                        : "text"}
                    maxlength={field.maxLength}
                    bind:value={entryValues[field.key]}
                    list={field.key === "atc_code" ? "tax-codes" : undefined}
                    placeholder={field.type === "amount"
                      ? "0.00"
                      : field.key === "atc_code"
                        ? "e.g. WI010"
                        : ""}
                  />
                </label>
              {/each}
              </div>
            </div>
          {/each}
        {/snippet}
        {#each fieldSections as section (entryDraft.schedule + section.id)}
          {@const collapsibleCompensation = filing.form === "1604C" && ["non-taxable", "taxable", "other-items"].includes(section.id)}
          {#if section.collapsed || collapsibleCompensation}
            <details
              class={collapsibleCompensation ? 'entry-compensation' : 'entry-additional'}
              aria-labelledby={`entry-section-${section.id}`}
              open={collapsibleCompensation ? section.id === "non-taxable" : section.groups.some((group) => group.fields.some((field) => {
              const value = entryDraft.values[field.key];
              return value && value !== "0" && value !== "0.00";
              }))}
            >
              <summary>
                {#if collapsibleCompensation}
                  <h3 id={`entry-section-${section.id}`}>{section.title}</h3>
                {:else}
                  <span id={`entry-section-${section.id}`}>{section.title}</span>
                {/if}
              </summary>
              {@render sectionFields(section)}
            </details>
          {:else}
            <section class="entry-section" aria-labelledby={`entry-section-${section.id}`}>
              <h3 class="form-section" id={`entry-section-${section.id}`}>{section.title}</h3>
              {@render sectionFields(section)}
            </section>
          {/if}
        {/each}
        {#if fields.some((field) => field.key === "atc_code")}
          <datalist id="tax-codes">
            {#each atcCodes as [code, description] (code)}<option value={code} label={description}></option>{/each}
          </datalist>
        {/if}
        {#if !(filing.form === "1604F" && entryDraft.schedule === "D6") && fields.some((f) => f.key === "tax_rate") && fields.some((f) => f.key === "actual_amt_wthld")}<div
            class="calculation"
          >
            <p>Calculate withholding from the income and rate you entered.</p>
            <div class="actions">
              {#if suggestedRate}
                <button class="secondary" type="button"
                  title="Use the reference rate from the BIR 7.4 table after confirming it applies"
                  onclick={() => (entryValues.tax_rate = suggestedRate ?? "")}>
                  Use BIR rate ({suggestedRate}%)
                </button>
              {/if}
              <button class="secondary" type="button" onclick={calculate}>
                <Calculator size={16} />Calculate withholding
              </button>
            </div>
          </div>{/if}
      {/if}
{/snippet}

{#snippet filingActions(target: Filing)}
  <Menu label="More filing actions" tooltip="More filing actions" align="right" triggerClass="alpha-menu-icon" panelClass="alpha-menu-panel">
    {#snippet trigger()}<MenuDots size={18} aria-hidden="true" />{/snippet}
    {#snippet content({ close })}
      {#if !target.archived}
        <MenuItem variant="ghost" size="compact" disabled={!canUseDat(target)}
          onSelect={() => { close(); void action(() => importRecords("dat")); }}><Upload size={16} />Import DAT</MenuItem>
        <MenuItem variant="ghost" size="compact" disabled={!canUseDat(target)} title="Import matching records from ALPHADTL.DBF"
          onSelect={() => { close(); void action(() => importRecords("dbf")); }}><Upload size={16} />Import DBF</MenuItem>
      {/if}
      <MenuItem variant="ghost" size="compact" disabled={!canUseDat(target)}
        onSelect={() => { close(); void action(checkDat); }}><ShieldCheck size={16} />Check DAT</MenuItem>
      <MenuItem variant="ghost" size="compact" disabled={!records.length}
        onSelect={() => { close(); void action(saveFilingReport); }}><Printer size={16} />Filing report</MenuItem>
      {#if officialReturn}
        <MenuItem variant="ghost" size="compact" onSelect={() => { close(); void openOfficialReturn(); }}><Printer size={16} />BIR return PDF</MenuItem>
      {/if}
      {#if supportsEmailDraft(target)}
        <MenuItem variant="ghost" size="compact" title="Choose a DAT that has passed the BIR validator"
          onSelect={() => { close(); void action(saveEmailDraft); }}><FileCheck size={16} />eSubmission draft</MenuItem>
      {/if}
      <div class="alpha-menu-separator" role="separator"></div>
      <MenuItem variant="destructive-soft" size="compact" onSelect={() => { close(); confirmDelete("filing", target.id); }}>
        <TrashBin size={16} />Delete filing
      </MenuItem>
    {/snippet}
  </Menu>
{/snippet}

{#snippet recordFiles()}
  <Menu label="Record files" align="right" triggerClass="alpha-menu-label" panelClass="alpha-menu-panel">
    {#snippet trigger()}<FileCheck size={16} />Record files{/snippet}
    {#snippet content({ close })}
      {#if !filing?.archived}
        <MenuItem variant="ghost" size="compact" onSelect={() => { close(); void action(() => importRecords("csv")); }}>Import CSV</MenuItem>
        <MenuItem variant="ghost" size="compact" onSelect={() => { close(); void action(() => importRecords("worksheet")); }}>Import Excel</MenuItem>
      {/if}
      <MenuItem variant="ghost" size="compact" onSelect={() => { close(); void action(() => exportRecords("csv")); }}>{records.length ? "Export CSV" : "CSV template"}</MenuItem>
      <MenuItem variant="ghost" size="compact" onSelect={() => { close(); void action(saveWorksheet); }}>{records.length ? "Export Excel" : "Excel template"}</MenuItem>
    {/snippet}
  </Menu>
{/snippet}

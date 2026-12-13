<script lang="ts">
  import type { SavedTaxpayerProfile } from "#lib/tauri/profile-store.ts";
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import * as stylex from '@stylexjs/stylex';
  import AddCircle from '@solar-icons/svelte/linear/add-circle';
  import Icon from '#lib/components/ui/icon/icon.svelte';
  import DisclosureChevron from '#lib/components/ui/disclosure-chevron/disclosure-chevron.svelte';
  import { glyphs } from '#lib/components/ui/icons.ts';
  import FilingDeadlines from '#lib/ebirforms/filing-deadlines.svelte';
  import TaxpayerDirectory, { taxpayerDirectoryRow } from '#lib/ebirforms/taxpayer-directory.svelte';
  import TaxpayerDeleteDialog from '#lib/ebirforms/taxpayer-delete-dialog.svelte';
  import TaxpayerRowMenu from '#lib/ebirforms/taxpayer-row-menu.svelte';
  import TaxpayerProfileEditor from '#lib/ebirforms/taxpayer-profile-editor.svelte';
  import TaxpayerDetails from '#lib/profiles/taxpayer-details.svelte';
  import { styles as directoryStyles } from '#lib/ebirforms/taxpayer-directory.styles.ts';
  import { ebirformsWorkspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
  import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
  import QapDraftLinks from './qap-draft-links.svelte';
  import { planQapDrafts, type QapDraftPlan } from './lib/qap-drafts';
  import { loadAlphalistWorkspace, loadAnnualRemittanceReview, syncQapDrafts, type AlphalistWorkspaceData } from './workspace-data';
  import { useTaxpayerBreadcrumb } from '#lib/apps/taxpayer-breadcrumb.ts';
  import { isSameUrlStateUpdate, useMobileBack } from '#lib/apps/mobile-back.ts';
  import { onMount, tick, untrack } from "svelte";
  import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
  import { page as route } from '$app/state';
  import { resolve } from '$app/paths';
  import RecordTable, { type RecordColumn } from '#lib/ebirforms/record-table.svelte';
  import { alphaFilingHref, alphaFilingsHref, alphaRecordHref } from './routes';
  import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
  import { toast } from '#lib/components/ui/toaster/index.ts';
  import SdkModal from '#lib/components/ui/dialog/sdk-modal.svelte';
  import { formatRecordLabel } from '#lib/settings.svelte.ts';
  import Qap2307Dialog from './qap-2307-dialog.svelte';
  import { Badge, Button, ButtonLink, Dialog, ImportDialog, Input, Menu, MenuItem, Page, Select, type ImportDialogFileInput, Tooltip } from '#lib/components/ui/index.ts';
  import { alphaProfile, alphaTaxpayerProfile } from '#lib/profiles/linked-taxpayers.ts';
  import './workspace.css';
  import LocalAccounts, { type LocalAccess } from "./local-accounts.svelte";
  import Download from "@solar-icons/svelte/linear/download";
  import Upload from "@solar-icons/svelte/linear/upload";
  import CheckCircle from "@solar-icons/svelte/linear/check-circle";
  import Close from "@solar-icons/svelte/linear/close";
  import CloseSquare from "@solar-icons/svelte/linear/close-square";
  import TrashBin from "@solar-icons/svelte/linear/trash-bin-trash";
  import Pen from "@solar-icons/svelte/linear/pen";
  import ArrowLeft from "@solar-icons/svelte/linear/arrow-left";
  import Calculator from "@solar-icons/svelte/linear/calculator-minimalistic";
  import FileCheck from "@solar-icons/svelte/linear/file-check";
  import {
    emptyWorkspace,
    uid,
    formFor,
    filingLabel,
    displayName,
    currency,
    totals,
    issues,
    sawtReturns,
    calculatedTax,
    type Workspace,
    type Profile,
    type Filing,
    type Entry,
  } from "./lib/domain";
  import { persist, download, downloadCertificatePdf, type SavedPdfFile } from "./lib/storage";
  import GeneratedZipDialog from '#lib/components/generated-zip-dialog.svelte';
  import { saveGeneratedZip } from '#lib/tauri/zip-export.ts';
  import GeneratedPdfDialog from '#lib/printing/generated-pdf-dialog.svelte';
  import { formatPdfExportError, openGeneratedPdf } from '#lib/tauri/pdf-export.ts';
  import { agentFileExport, type AgentFileDelivery } from "#lib/agent-files.ts";
  import { isTauri } from "@tauri-apps/api/core";
  import { certificateImportKind, certificateOptions, qapFor2307, type CertificateKind } from "./lib/certificate-options";
  import { buildFilingZip, recipientCertificate } from "./lib/filing-zip";
  import birLookups from "./lib/bir-lookups.json";
  import { calculateCompensationTotals, compensationComputedKeys } from "./lib/payroll";
  import CompensationRecordFields from "./compensation-record-fields.svelte";
  import PaymentRecordFields from "./payment-record-fields.svelte";
  import { paymentEntrySections, withholdingScheduleFields, type EntrySection } from "./lib/payment-entry-layout";
  import { referenceRate } from "./lib/reference-rate";
  import { annualPayeeImport, applyAnnualPayeeImport } from "./lib/annual-payee-import";

  let { initialWorkspace }: { initialWorkspace: AlphalistWorkspaceData } = $props();
  // The workspace owns edits across Alphalist's child routes.
  const initial = untrack(() => initialWorkspace);
  let data = $state<Workspace>(initial.workspace ?? emptyWorkspace());
  let workspaceRevision = initial.revision;
  let hiddenSawtFilingIds = $state.raw(initial.hiddenSawtFilingIds ?? []);
  const screen = $derived(route.data.alphaScreen);
  const activeProfile = $derived(route.params.id);
  const currentId = $derived(route.params.filingId);
  const recordId = $derived(route.params.recordId);
  const creating2307 = $derived(screen === 'qap-2307');
  const editor = $derived(creating2307 || screen === 'record-new' || screen === 'record-edit' ? 'entry' : '');
  const filingGroups = ["MAP", "QAP", "SAWT", "Annual"] as const;
  const filingGroup = $derived(filingGroups.find(group => group === route.url.searchParams.get('group')) ?? null);
  const filingsHref = $derived(alphaFilingsHref(activeProfile));
  const editorBack = $derived(creating2307 ? withFilingGroup(route.url.searchParams.get('from') === 'all' ? alphaFilingsHref() : filingsHref)
    : editor === 'entry' && currentId ? withFilingContext(alphaFilingHref(currentId, activeProfile))
    : resolve('/alphalist'));
  let initializedEditor = $state('');
  let editorError = $state<HTMLDivElement>();
  let compensationEditor = $state.raw<ReturnType<typeof CompensationRecordFields>>();
  let compensationErrors = $state<Record<string, string>>({});
  let editorOrigin: string | undefined;
  let leavingEditor = false;
  let entryBaseline: Pick<Entry, 'schedule' | 'values'> | undefined;
  let pendingEditorExit = $state<(() => void) | null>(null);
  type SavedCertificatePdf = SavedPdfFile & { kind: CertificateKind };
  let pendingConfirmation: { href: string; message: string; pdf?: SavedCertificatePdf } | undefined;
  let certificatePdf = $state.raw<SavedCertificatePdf>();
  let certificateTrigger: HTMLElement | null = null;
  let query = $state('');
  let recipientTable = $state.raw<ReturnType<typeof RecordTable>>();
  let ready = $state(true),
    busy = $state(false),
    loadFailed = $state(initial.loadFailed),
    error = $state("");
  let modal = $state(""),
    modalError = $state(""),
    modalForm = $state<HTMLFormElement>();
  const operation = $derived(modal || editor);
  let entryDraft = $state<Entry>(newEntry());
  let entryValues = $state<Record<string, string>>({}),
    deleteType = $state(""),
    deleteId = $state("");
  let sawtReturnDraft = $state("");
  let importDialogOpen = $state(false);
  let remittanceReview = $state.raw<Awaited<ReturnType<typeof loadAnnualRemittanceReview>> | null>();
  let remittanceRequest = 0;
  let generating = $state(false);
  let savedZipPath = $state<string>();
  let archiveFilingId = $state('');
  let access = $state(initial.access);
  const accountLocked = $derived(access.enabled && !access.username);
  beforeNavigate(navigation => {
    if (isSameUrlStateUpdate(navigation)) return;
    const { cancel, from, to, type, willUnload } = navigation;
    if (busy) {
      cancel();
      return;
    }
    if (!hasEntryEdits() || (to && from?.url.href === to.url.href)) return;
    cancel();
    // The browser supplies its own confirmation for reloads and tab closes.
    if (type === 'leave' || !to || pendingEditorExit) return;
    const destination = to.url;
    pendingEditorExit = () => {
      if (type === 'popstate') history.go(navigation.delta);
      else if (willUnload) window.location.assign(destination);
      else void goto(destination);
    };
  });
  afterNavigate((navigation) => {
    if (isSameUrlStateUpdate(navigation)) return;
    const { from, to, type } = navigation;
    if (!to) return;
    const confirmation = pendingConfirmation;
    pendingConfirmation = undefined;
    savedZipPath = undefined;
    certificatePdf = confirmation?.href === to.url.href ? confirmation.pdf : undefined;
    certificateTrigger = certificatePdf ? document.getElementById('alpha-filing-heading') : null;
    if (confirmation?.href === to.url.href) toast.success(confirmation.message);
    importDialogOpen = false;
    leavingEditor = false;
    // Browser Back and multi-entry jumps don't tell us which URL is immediately behind the editor.
    editorOrigin = type === 'link' || (type === 'popstate' && navigation.delta === 1)
      ? from?.url.href : undefined;
    if (screen === 'profile-new' && from?.route.id !== to.route.id) signatory = '';
    initializeEditor();
    if (from?.params?.filingId !== to.params?.filingId || from?.params?.id !== to.params?.id) {
      query = '';
    }
    if (modal) closeModal();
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
  let taxpayerToDelete = $state<{ id: string; name: string; previous?: SavedTaxpayerProfile }>();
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
    { key: 'name', label: 'Recipient', locked: true, minWidth: '9rem' },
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
  const qapAgents = $derived(directoryRows.filter(row => row.status === 'Active' && (!activeProfile || row.id === activeProfile)));
  function open2307(id: string, period: string) {
    const path = resolve('/alphalist/taxpayers/[id]/filings/2307/new', { id });
    const params = new URLSearchParams({ period });
    if (!activeProfile) params.set('from', 'all');
    return goto(withFilingGroup(path + '?' + params));
  }
  const hiddenSawtFilings = $derived(new Set(hiddenSawtFilingIds));
  const filingRows = $derived(data.filings
    .filter(f => !hiddenSawtFilings.has(f.id) && (!activeProfile || f.profileId === activeProfile))
    .reverse().map(f => {
    const owner = agent(f);
    return {
      id: f.id, label: `${f.form} · ${formFor(f).title}`, agent: owner?.name ?? '—',
      tin: owner ? formatTinValue(owner.tin + owner.branch) : '',
      period: filingLabel(f), status: f.archived ? 'Archived' : f.amended ? 'Amended' : 'Original',
      group: formFor(f).group, count: data.entries.filter(e => e.filingId === f.id).length
    };
  }));
  const filing = $derived.by(() => {
    if (creating2307) {
      if (!activeProfile || !qapAgents.length) return;
      return qapFor2307(data.filings, activeProfile, route.url.searchParams.get('period') ?? '');
    }
    return data.filings.find(f => f.id === currentId && (!activeProfile || f.profileId === activeProfile));
  });
  const returnHref = $derived(filing?.form === 'SAWT' ? savedReturnHref(filing.profileId) : undefined);
  const filingAgent = $derived(filing ? agent(filing) : undefined);
  const filingTin = $derived(filingAgent ? formatTinValue(filingAgent.tin + filingAgent.branch) : '');
  const form = $derived(filing ? formFor(filing) : null);
  const entryFilters = $derived(form ? [{
    key: 'schedule',
    label: 'Schedule',
    options: form.schedules.map(({ id, title }) => ({ value: id, label: `${id} · ${title}` }))
  }] : []);
  const records = $derived(
    data.entries.filter((e) => e.filingId === currentId),
  );
  const entryRows = $derived(records.map(entry => {
    const { income, tax } = totals([entry]);
    return {
      id: entry.id, name: displayName(entry.values) || 'Unnamed record',
      tin: entry.values.tin ? formatTinValue(entry.values.tin + (entry.values.branch_code ?? '')) : '',
      schedule: entry.schedule, atc: entry.values.atc_code || '—',
      income: Number(income), tax: Number(tax), incomeDisplay: currency(income), taxDisplay: currency(tax)
    };
  }));
  const detailTotals = $derived(totals(records));
  const canUseRelatedFilings = $derived(filing?.form === '1604E' || filing?.form === '1604F');
  const annualPreview = $derived(modal === 'annual-payees' && filing ? annualPayeeImport(filing, data) : undefined);
  const annualChangeCount = $derived(annualPreview ? annualPreview.rows.length + annualPreview.updates.length : 0);
  const annualSubmitLabel = $derived(annualPreview?.updates.length
    ? `Apply ${annualChangeCount} ${annualChangeCount === 1 ? 'change' : 'changes'}`
    : `Add ${annualChangeCount} ${annualChangeCount === 1 ? 'record' : 'records'}`);
  const canReviewAnnualRemittances = $derived(
    (filing?.form === '1604E' || filing?.form === '1604C') && filing.year >= 2018 && filing.month === 12
  );
  const remittanceFormName = $derived(filing?.form === '1604C' ? '1604-C' : '1604-E');
  const compensationReviewOpen = $derived(modal === 'annual-remittances' && filing?.form === '1604C');
  const reconciledRemittanceCount = $derived(remittanceReview?.rows.filter(row => row.status === 'reconciled').length ?? 0);
  const hasReconciledRemittances = $derived(reconciledRemittanceCount > 0);
  const shortMonth = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' });
  const fullMonth = new Intl.DateTimeFormat('en-PH', { month: 'long', timeZone: 'UTC' });
  const listMonths = (months: number[]) => months.map(month => shortMonth.format(Date.UTC(2020, month - 1, 1))).join(', ');
  const formatRemittance = (amount: number) => currency(Math.round(amount * 100));
  const fields = $derived(
    filing
      ? formFor(filing).schedules.find((s) => s.id === entryDraft.schedule)
          ?.fields || []
      : [],
  );
  const fieldSections = $derived(paymentEntrySections(filing?.form || "", entryDraft.schedule, fields));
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
      : creating2307 && !filing ? 'Form 2307 unavailable'
      : currentId && !filing ? 'Filing not found'
        : recordId && !currentEntry ? 'Record not found' : ''
  );
  const missingBack = $derived(activeProfile && !activeAgent
    ? { href: resolve('/alphalist'), label: 'Taxpayers' }
    : filing ? { href: withFilingContext(alphaFilingHref(filing.id, activeProfile)), label: 'Filing' }
      : { href: withFilingGroup(filingsHref), label: activeProfile ? 'Filings' : 'All filings' });
  const editorKey = $derived(editor ? route.url.pathname + route.url.search : '');
  const editorTitle = $derived(creating2307 ? 'Create Form 2307' : recordId ? 'Edit record' : 'Add record');
  const pageTitle = $derived(
    missing || (editor ? editorTitle
      : screen === 'profile-details' ? 'Taxpayer'
        : screen === 'filings' ? activeAgent ? 'Filings' : 'All filings'
        : filing ? `${filing.form} · ${filingLabel(filing)}` : '')
  );
  const entrySubmit = $derived(creating2307 ? 'Save and download 2307' : editor === 'entry' && !recordId ? 'Add record' : 'Save');
  const filingToDelete = $derived(deleteType === 'filing' ? data.filings.find(item => item.id === deleteId) : undefined);
  const filingToArchive = $derived(data.filings.find(item => item.id === archiveFilingId));
  const deleteSubject = $derived(deleteType === "entry"
    ? displayName(recordsById.get(deleteId)?.values ?? {}) || "Unnamed record"
    : filingToDelete ? `${filingToDelete.form} · ${filingLabel(filingToDelete)}` : '');
  let filingSyncFailed = $state(initial.filingSyncFailed ?? false);

  function withFilingGroup(href: string) {
    return filingGroup ? `${href}${href.includes('?') ? '&' : '?'}${new URLSearchParams({ group: filingGroup })}` : href;
  }
  function savedReturnHref(profileId: string) {
    const value = route.url.searchParams.get('returnTo');
    if (!value?.startsWith('/') || value.startsWith('//')) return;
    let url: URL;
    try {
      url = new URL(value, route.url.href);
    } catch {
      return;
    }
    if (url.origin !== route.url.origin) return;
    const returnId = url.searchParams.get('return');
    const record = ebirformsWorkspace.createdReturns.find(item => item.id === returnId && item.taxpayerId === profileId);
    if (!record) return;
    const pathname = resolve('/ebirforms/taxpayers/[id]/forms/[formCode]', { id: profileId, formCode: record.formCode });
    if (url.pathname !== pathname) return;
    const params = new URLSearchParams({ return: record.id });
    const page = url.searchParams.get('page');
    if (page && /^[1-9]\d*$/.test(page)) params.set('page', page);
    return `${pathname}?${params}`;
  }
  function withFilingContext(href: string) {
    const grouped = withFilingGroup(href);
    if (!returnHref) return grouped;
    return `${grouped}${grouped.includes('?') ? '&' : '?'}${new URLSearchParams({ returnTo: returnHref })}`;
  }
  function leaveEditor(destination: string = editorBack) {
    if (busy || leavingEditor) return;
    leavingEditor = true;
    if (editorOrigin && new URL(destination, route.url.href).href === editorOrigin) history.back();
    else void goto(destination, { replaceState: true }).finally(() => { leavingEditor = false; });
  }
  function hasEntryEdits() {
    if (!editor || editorKey !== initializedEditor || !entryBaseline) return false;
    const { schedule, values } = entryBaseline;
    return entryDraft.schedule !== schedule || Object.keys({ ...values, ...entryValues })
      .some(key => (entryValues[key] ?? '') !== (values[key] ?? ''));
  }
  function requestEditorExit() {
    if (hasEntryEdits()) pendingEditorExit ??= () => leaveEditor();
    else leaveEditor();
  }
  function discardEntryAndLeave() {
    const leave = pendingEditorExit;
    pendingEditorExit = null;
    if (!leave) return;
    entryBaseline = undefined;
    leave();
  }
  useMobileBack(() => {
    if (editor && missing) return { ...missingBack, disabled: busy, replaceState: true };
    if (editor) return { href: editorBack, disabled: busy, onBack: requestEditorExit };
    if (screen === 'detail' && filing) return returnHref
      ? { href: returnHref, label: 'Back to return' }
      : { href: withFilingGroup(filingsHref) };
  });
  const filteredSchedules = $derived(recipientTable?.getFilterValues('schedule') ?? []);
  const addRecordHref = $derived(currentId ? withFilingContext(alphaRecordHref(currentId, {
    id: activeProfile,
    schedule: filteredSchedules.length === 1 ? filteredSchedules[0] : undefined
  })) : '');

  function initializeEditor() {
    if (!ready || loadFailed || accountLocked || missing || editorKey === initializedEditor) return;
    initializedEditor = editorKey;
    entryBaseline = undefined;
    modalError = '';
    if (!editorKey) return;
    if (filing && form) {
      const selectedSchedule = route.url.searchParams.get('schedule');
      entryDraft = currentEntry ? structuredClone($state.snapshot(currentEntry)) : {
        ...newEntry(),
        filingId: filing.id,
        schedule: creating2307 ? 'D1' : form.schedules.find(item => item.id === selectedSchedule)?.id ?? form.schedules[0].id
      };
      entryValues = { branch_code: '0000', ...entryDraft.values };
      if (!currentEntry && filing.form === '1621') {
        const rate = referenceRate(filing.form, entryDraft.schedule, '');
        if (rate) entryValues.tax_rate = rate;
      }
      entryBaseline = { schedule: entryDraft.schedule, values: { ...entryValues } };
      compensationErrors = {};
    }
  }
  function newEntry(): Entry {
    return { id: "", filingId: "", schedule: "D1", values: {} };
  }
  function agent(f: Filing) {
    return data.profiles.find((p) => p.id === f.profileId);
  }
  function closeModal() {
    if (busy) return;
    modal = "";
    modalError = "";
  }
  async function openModal(kind: string) {
    modal = kind;
    modalError = "";
    await tick();
  }
  let qapSubmissions = $state.raw(initial.qapSubmissions ?? []);
  let draftSyncFailed = $state(initial.filingSyncFailed ?? false);
  const qapProfile = $derived(filing?.form === '1601EQ' && !filing.archived && !archivedIds.has(filing.profileId)
    ? sharedProfilesById.get(filing.profileId) : undefined);
  const draftPlans = $derived(filing && qapProfile && !draftSyncFailed && screen === 'detail'
    ? planQapDrafts(data, filing, qapProfile, ebirformsWorkspace.createdReturns, qapSubmissions) : []);

  async function updateDrafts(target: Filing, approved?: QapDraftPlan['code'], manual = false) {
    const profile = sharedProfilesById.get(target.profileId);
    if (!profile || archivedIds.has(target.profileId) || workspaceRevision === undefined) return;
    try {
      const { submitted, plans } = await syncQapDrafts(data, workspaceRevision, target, profile, approved);
      qapSubmissions = submitted;
      draftSyncFailed = false;
      const warning = plans.find(plan => plan.warning);
      if (warning && (manual || target.archived || !data.filings.some(item => item.id === target.id)))
        toast.error(warning.label + ' · ' + warning.warning);
      else if (manual) toast.success('QAP drafts synced');
    } catch (cause) {
      draftSyncFailed = true;
      error = (manual ? '' : 'QAP saved. ') + 'Could not sync drafts. ' + (cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function retryDrafts(approved?: QapDraftPlan['code']) {
    if (busy || !filing || !qapProfile) return;
    busy = true;
    error = '';
    try {
      await updateDrafts(filing, approved, true);
    } finally {
      busy = false;
    }
  }

  async function commit(next: Workspace, message?: string, target?: Filing) {
    if (loadFailed || workspaceRevision === undefined)
      throw new Error(
        "Saved data could not be loaded. Retry before saving changes.",
      );
    busy = true;
    try {
      workspaceRevision = await persist(next, workspaceRevision);
      data = next;
      if (target?.form === '1601EQ' && target.year >= 2018) await updateDrafts(target);
      if (message) toast.success(message);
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
    await commit(next);
    pendingConfirmation = { href: new URL(resolve('/alphalist'), route.url.href).href, message: 'Taxpayer saved' };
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
    toast.success(`${name || 'Taxpayer'} deleted. Saved filings were kept.`);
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
    await commit(next, `${target.form} · ${filingLabel(target)} ${archived ? 'archived' : 'restored'}.`, target);
  }

  async function saveOperation(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    modalError = "";
    const isEditorSave = !!editor && !modal;
    if (isEditorSave) compensationErrors = {};
    const isDelete = modal === "delete";
    try {
      if (operation === "sawt-return") {
        await setSawtReturn(sawtReturnDraft);
        closeModal();
        return;
      }
      if (operation === 'archive-filing' && filingToArchive) {
        const id = filingToArchive.id;
        await changeFilingArchive(id, true);
        closeModal();
        await focusFilingRow(id);
        return;
      }
      if (filing?.archived && (operation === 'entry' || (isDelete && deleteType === 'entry')))
        throw new Error('Restore this filing before changing its records.');
      if (operation === 'annual-payees') {
        if (!filing || filing.archived || !annualChangeCount) return;
        await commit(applyAnnualPayeeImport($state.snapshot(filing), $state.snapshot(data)), 'Related filing records saved');
        closeModal();
        return;
      }
      if (operation === 'annual-remittances') {
        await saveAnnualRemittancePdf();
        return;
      }
      let destination: string | undefined;
      let confirmation: string | undefined;
      let pdf: SavedCertificatePdf | undefined;
      const next = structuredClone($state.snapshot(data));
      if (operation === "entry") {
        const e: Entry = {
          ...entryDraft,
          id: entryDraft.id || uid(),
          values: {
            ...entryValues,
            tin: (entryValues.tin || "").replace(/[-\s]/g, ""),
            atc_code: (entryValues.atc_code || "").toUpperCase(),
          },
        };
        if (filing?.form === "1604C") {
          e.values.branch_code ||= "0000";
          if (filing.year >= 2010) {
            const inputValues = Object.fromEntries(Object.entries(e.values)
              .filter(([key]) => !compensationComputedKeys.has(key)));
            const inputErrors = issues({ ...e, values: inputValues }, filing, compensationErrors);
            if (inputErrors.length) throw new Error(inputErrors.join("\n"));
            Object.assign(e.values, calculateCompensationTotals(e.values, e.schedule, filing.year));
          }
        }
        if ((filing?.form === "1604E" && e.schedule === "D4") ||
          (filing?.form === "1601EQ" && e.schedule === "D2")) {
          delete e.values.tax_rate;
          delete e.values.actual_amt_wthld;
        }
        if (filing?.form === "1601FQ") {
          for (const key of [...withholdingScheduleFields, "status_code"]) {
            if (!fields.some((field) => field.key === key)) delete e.values[key];
          }
        }
        const isFringe = (filing?.form === "1601FQ" && e.schedule === "D2") ||
          (filing?.form === "1604F" && e.schedule === "D5");
        if (isFringe && currentEntry?.schedule !== e.schedule) delete e.values.registered_name;
        const errors = issues(e, filing!, filing?.form === "1604C" ? compensationErrors : undefined);
        if (errors.length) throw new Error(errors.join("\n"));
        if (creating2307 && filing && !filing.id) {
          e.filingId = uid();
          next.filings.push({ ...filing, id: e.filingId });
        }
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
        await commit(next, undefined, e.schedule === 'D1' || currentEntry?.schedule === 'D1'
          ? next.filings.find(item => item.id === e.filingId) : undefined);
        destination = editorBack;
        confirmation = "Record saved";
        if (creating2307) {
          destination = withFilingGroup(alphaFilingHref(e.filingId, activeProfile));
          busy = true;
          try {
            pdf = await saveCertificate('2307', e);
            confirmation = pdf ? 'QAP record saved and Form 2307 exported' : 'QAP record saved';
          } catch (cause) {
            confirmation = undefined;
            error = 'QAP record saved. Retry Generate Form 2307 from the payee menu. ' +
              (cause instanceof Error ? cause.message : String(cause));
          } finally {
            busy = false;
          }
        }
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
        await commit(next, undefined, filingToDelete ?? (deleteType === 'entry' &&
          data.entries.find(item => item.id === deleteId)?.schedule === 'D1' ? filing : undefined));
        confirmation = "Deleted";
        // An unlinked agent's snapshot goes away with its last filing.
        if (deleteType === 'filing' && activeProfile && !activeAgent) destination = resolve('/alphalist');
      }
      if (!isEditorSave) closeModal();
      if (confirmation) {
        if (destination) pendingConfirmation = { href: new URL(destination, route.url.href).href, message: confirmation, pdf };
        else toast.success(confirmation);
      }
      if (destination && isEditorSave) {
        entryBaseline = undefined;
        leaveEditor(destination);
      } else if (destination) await goto(destination, { replaceState: isDelete });
      else if (isDelete && deleteType === 'filing') await focusFilingRow();
    } catch (e) {
      if (isEditorSave && compensationEditor && Object.keys(compensationErrors).length) {
        await tick();
        if (compensationEditor.focusFirstError()) return;
      }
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
  function writeExport(name: string, content: string | Uint8Array, deliver?: AgentFileDelivery) {
    if (!deliver) return download(name, content);
    deliver(name, content);
    return true;
  }
  async function saveAnnualRemittancePdf(deliver?: AgentFileDelivery) {
    if (busy || filing?.form !== '1604E' || remittanceReview?.form !== '1604E' || !hasReconciledRemittances) return;
    const profile = agent(filing);
    if (!profile) return;
    const target = $state.snapshot(filing);
    const agentProfile = $state.snapshot(profile);
    const workspace = $state.snapshot(data);
    const rows = remittanceReview.rows;
    busy = true;
    let saved: boolean;
    try {
      const { buildAnnualRemittancePdf } = await import('./lib/return-pdf');
      const pdf = await buildAnnualRemittancePdf(target, agentProfile, workspace, rows);
      saved = await writeExport(pdf.name, pdf.bytes, deliver);
    } finally {
      busy = false;
    }
    if (saved && !deliver) {
      await tick();
      closeModal();
      toast.success('1604-E PDF saved');
    }
  }
  async function dismissCertificatePdf() {
    const trigger = certificateTrigger;
    certificatePdf = undefined;
    certificateTrigger = null;
    await tick();
    trigger?.focus({ preventScroll: true });
  }

  async function openCertificatePdf() {
    const saved = certificatePdf;
    if (!saved || busy) return;
    busy = true;
    try {
      if ('jobId' in saved) {
        await openGeneratedPdf(saved.jobId);
      } else {
        // Use the click's user activation. Browsers don't expose download destinations.
        const viewer = window.open('about:blank', '_blank');
        if (!viewer) throw new Error('Allow pop-ups to preview this PDF.');
        viewer.opener = null;
        const url = URL.createObjectURL(saved.blob);
        viewer.location.replace(url);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (cause) {
      toast.error(`Could not open Form ${saved.kind}. ${formatPdfExportError(cause)} The PDF was saved as ${saved.path}.`);
    } finally {
      busy = false;
      await dismissCertificatePdf();
    }
  }

  async function saveCertificate(kind: CertificateKind, entry: Entry, deliver?: AgentFileDelivery) {
    if (!filing) return;
    const origin = route.url;
    const { name, content } = await recipientCertificate(filing, agent(filing)!, data, kind, entry);
    if ((kind === '2307' || kind === '2316') && !deliver) {
      const file = await downloadCertificatePdf(name, content);
      if (!file) return;
      const saved = { ...file, kind };
      if (creating2307 || route.url !== origin) return saved;
      if (kind === '2307' && qapProfile && draftPlans.some(plan => plan.change)) await retryDrafts();
      certificateTrigger = document.querySelector<HTMLElement>(`[data-alpha-edit="${CSS.escape(entry.id)}"] .alpha-row-menu-trigger`);
      certificatePdf = saved;
      return saved;
    }
    if (await writeExport(name, content, deliver) && !deliver && route.url === origin)
      toast.success(`Form ${kind} exported`);
  }
  async function generateFiling(target: Filing, deliver?: AgentFileDelivery) {
    if (generating || busy) return;
    const origin = route.url;
    generating = true;
    try {
      const zip = await buildFilingZip($state.snapshot(target), $state.snapshot(data));
      const saved = await saveGeneratedZip(zip.name, zip.bytes, deliver);
      if (saved && route.url === origin) {
        if (saved.path) savedZipPath = saved.path;
        else toast.success("Alphalist ZIP saved");
      }
    } finally {
      generating = false;
    }
  }
  async function downloadImportTemplate(target: Filing, deliver?: AgentFileDelivery) {
    const { exportWorksheet } = await import("./lib/worksheets");
    await writeExport(`${target.sawtReturn || target.form}-template.xlsx`, await exportWorksheet(target, []), deliver);
  }
  async function downloadPayrollTemplate(target: Filing, deliver?: AgentFileDelivery) {
    const { exportCertificateWorksheet } = await import('./lib/certificate-import');
    await writeExport('form-2316-import-template.xlsx', await exportCertificateWorksheet(target), deliver);
  }
  async function reviewAnnualRemittances(target: Filing) {
    const profile = agent(target);
    if (!profile) return;
    const request = ++remittanceRequest;
    remittanceReview = undefined;
    if (modal === 'annual-payees') {
      modal = 'annual-remittances';
      modalError = '';
      await tick();
      modalForm?.querySelector<HTMLButtonElement>('.taxmate-modal-cancel')?.focus();
    } else await openModal('annual-remittances');
    try {
      const review = await loadAnnualRemittanceReview(target, profile);
      if (modal === 'annual-remittances' && request === remittanceRequest) remittanceReview = review;
    } catch (cause) {
      if (modal === 'annual-remittances' && request === remittanceRequest) {
        remittanceReview = null;
        modalError = cause instanceof Error ? cause.message : String(cause);
      }
    }
  }
  async function previewExcelImport(target: Filing, { buffer }: ImportDialogFileInput) {
    try {
      if (buffer.byteLength > 32 * 1024 * 1024) throw new Error("File exceeds 32 MB.");
      const [{ previewWorksheet }, { readAlphalistWorkbook }] = await Promise.all([
        import("./lib/worksheets"), import("./lib/worksheet-columns"),
      ]);
      const profile = agent(target);
      const certificates = profile && certificateImportKind(target) ? await import('./lib/certificate-import') : undefined;
      const workbook = await readAlphalistWorkbook(buffer, certificates?.certificateSheetNames);
      const certificatePreview = certificates && profile
        ? certificates.previewCertificateWorksheet(target, profile, workbook, data.entries)
        : undefined;
      const { entries, errors, totalRows } = certificatePreview ?? previewWorksheet(target, workbook);
      return {
        entries, totalRows, willCreate: errors.length ? 0 : entries.length,
        willSkipDuplicate: certificatePreview?.willSkipDuplicate ?? 0,
        errors: totalRows ? errors : [{ rowNumber: 2, field: "Workbook", message: "Add at least one recipient record." }],
        canImport: errors.length === 0 && entries.length > 0,
      };
    } catch (cause) {
      return {
        entries: [], totalRows: 0, willCreate: 0, willSkipDuplicate: 0, canImport: false,
        errors: [{ rowNumber: 1, field: "Workbook", message: cause instanceof Error ? cause.message : String(cause) }],
      };
    }
  }
  async function commitExcelImport(target: Filing, input: ImportDialogFileInput) {
    const preview = await previewExcelImport(target, input);
    if (!preview.canImport) return { kind: "invalid", preview } as const;
    if (screen !== "detail" || filing?.id !== target.id || filing.archived || busy || !importDialogOpen)
      throw new Error("Open the active filing before importing recipient records.");
    const next = $state.snapshot(data);
    next.entries.push(...preview.entries);
    await commit(next, undefined, preview.entries.some(item => item.schedule === 'D1') ? target : undefined);
    return {
      kind: "committed",
      summary: { filename: input.filename, created: preview.entries.length, skippedDuplicates: preview.willSkipDuplicate },
    } as const;
  }
  async function setSawtReturn(value: string) {
    if (!filing || filing.form !== 'SAWT' || filing.sawtReturn || filing.archived || busy) return;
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
  async function loadWorkspace() {
    loadFailed = false; error = ""; ready = false;
    const {
      access: nextAccess, workspace, revision, profiles, loadFailed: failed,
      filingSyncFailed: syncFailed, hiddenSawtFilingIds: hiddenIds, qapSubmissions: submissions
    } = await loadAlphalistWorkspace();
    access = nextAccess;
    workspaceRevision = revision;
    if (workspace) {
      data = workspace;
      sharedProfiles = profiles;
    }
    loadFailed = failed;
    filingSyncFailed = syncFailed ?? false;
    draftSyncFailed = filingSyncFailed;
    qapSubmissions = submissions ?? [];
    hiddenSawtFilingIds = hiddenIds ?? [];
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
      getAdditionalValue={() => signatory}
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
            : missing === 'Form 2307 unavailable' ? 'Choose an active withholding agent and a valid payment month from Filings.'
            : missing === 'Filing not found' ? 'This filing is no longer available at this address.'
            : screen === 'profile-edit' ? 'This taxpayer is no longer available.'
            : 'This withholding agent is no longer available.'}
          backHref={missingBack.href}
          backLabel={missingBack.label === 'All filings' ? 'Back to filings' : `Back to ${missingBack.label.toLowerCase()}`} />
      {:else if editor === 'entry' && filing?.archived}
        <section class="alpha-missing">
          <h1>This filing is archived</h1>
          <p>Restore it from Filings to change recipient records.</p>
          <ButtonLink href={withFilingContext(alphaFilingHref(filing.id, activeProfile))} variant="secondary">Back to filing</ButtonLink>
        </section>
      {:else if editor}
        {#if editorKey === initializedEditor}
          {@const isCompensationEntry = filing?.form === '1604C'}
          {@const isPaymentEntry = filing && ['SAWT', '1601EQ', '1601FQ', '1604E', '1604F', '1621', '1600VT', '1600PT'].includes(filing.form)}
          {@const isPaperEditor = isCompensationEntry || isPaymentEntry}
          <div class={["alpha-editor", { "alpha-paper-editor": isPaperEditor }]}>
            <Button class="mobile-inline-back" variant="ghost" size="sm" disabled={busy} onclick={requestEditorExit}>
              <ArrowLeft size={16} aria-hidden="true" /> {creating2307 ? 'Back to filings' : 'Back to filing'}
            </Button>
            <form
              aria-labelledby="alpha-editor-title"
              aria-busy={busy}
              data-record-editor
              onsubmit={saveOperation}
            >
              <header>
                <h1 id="alpha-editor-title">{editorTitle}</h1>
                {#if filing}
                  <p class="alpha-context">
                    <strong data-record-text>{filingAgent?.name}</strong>
                    <span class="font-mono">{filingTin}</span>
                    <span>{filing.form} · {filingLabel(filing)}{creating2307 ? filing.amended ? ' · Amended QAP' : ' · Original QAP' : ''}</span>
                  </p>
                {/if}
              </header>
              <fieldset class="alpha-editor-fields" disabled={busy}>
                {#if modalError}<ErrorState variant="inline" description={modalError} bind:element={editorError} />{/if}
                {#if isCompensationEntry && filing && form}
                  <CompensationRecordFields bind:this={compensationEditor} year={filing.year} {form}
                    recipients={data.recipients} bind:errors={compensationErrors}
                    bind:schedule={entryDraft.schedule} bind:values={entryValues} />
                {:else if isPaymentEntry && filing && form}
                  {#key editorKey}
                    <PaymentRecordFields {form} period={filing} sections={fieldSections} recipients={data.recipients}
                      disabled={busy} fixedSchedule={creating2307} preserveWithholding={filing.form === 'SAWT' && !!entryDraft.sawtSource}
                      bind:schedule={entryDraft.schedule} bind:values={entryValues} />
                  {/key}
                {:else}
                  {@render editorFields()}
                {/if}
              </fieldset>
              <footer class="alpha-editor-actions">
                {#snippet cancelAction()}
                  <Button variant="secondary" disabled={busy} onclick={requestEditorExit}>
                    Cancel
                  </Button>
                {/snippet}
                {#if !isPaperEditor}{@render cancelAction()}{/if}
                <Button type="submit" disabled={busy}>
                  {busy ? 'Saving…' : entrySubmit}
                </Button>
                {#if isPaperEditor}{@render cancelAction()}{/if}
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
                onDelete={() => { taxpayerToDelete = { id: row.id, name, previous: $state.snapshot(sharedProfilesById.get(row.id)) }; }}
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
          {#if qapAgents.length}
            <div class="alpha-actions">
              <Qap2307Dialog agents={qapAgents} filings={data.filings} disabled={busy} oncontinue={open2307} />
            </div>
          {/if}
        </header>
        {#if activeAgent && sharedProfilesById.has(activeAgent.id)}
          {#key activeAgent.id}
            <FilingDeadlines taxpayerId={activeAgent.id}
              checklistHref={withFilingGroup(resolve('/ebirforms/taxpayers/[id]/checklist?from=alphalist', { id: activeAgent.id }))} />
          {/key}
        {/if}
        {#if filingSyncFailed}
          <ErrorState variant="inline" description="Filings from eBIRForms could not be synced." onRetry={loadWorkspace} />
        {/if}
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
            <p>{#if qapAgents.length}Create Form 2307 to start a QAP, or submit an eligible return in eBIRForms.
              {:else}Submit an eligible return in eBIRForms to create its Alphalist filing automatically.{/if}</p>
          </section>
        {/if}
      {:else if screen === "detail" && filing && form}
        <ButtonLink class="mobile-inline-back" href={returnHref ?? filingsHref} variant="ghost" size="sm">
          <ArrowLeft size={16} />{returnHref ? 'Back to return' : 'Back to filings'}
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
          {#if !filing.archived}
            <div class="alpha-actions">
              <ButtonLink id="alpha-add-record" href={addRecordHref}>
                <AddCircle size={18} color="currentColor" />Add record
              </ButtonLink>
            </div>
          {/if}
        </header>
        {#if filing.archived}<p class="alpha-feedback" role="status">This archived filing is read-only.</p>{/if}
        <div class="alpha-ledger">
          <aside class="alpha-summary" aria-labelledby="alpha-summary-heading">
            <h2 id="alpha-summary-heading">Filing totals</h2>
            <dl>
              <div><dt>Records</dt><dd>{records.length}</dd></div>
              <div><dt>Recorded income</dt><dd>{currency(detailTotals.income)}</dd></div>
              <div><dt>Tax withheld</dt><dd>{currency(detailTotals.tax)}</dd></div>
            </dl>
            {#if qapProfile && filing.year >= 2018 && (draftPlans.length || draftSyncFailed)}
              <QapDraftLinks plans={draftPlans} failed={draftSyncFailed} {busy} onsync={retryDrafts} />
            {/if}
          </aside>
          <div class="alpha-entries">
            <section class="records-panel">
              <div class="alpha-records-heading">
                <h2>Recipient records</h2>
              </div>
              <div class="alpha-table">
                {#key filing.id}
                <RecordTable bind:this={recipientTable} rows={entryRows} columns={entryColumns} filters={entryFilters}
                  label="Recipient records"
                  emptyMessage={filing.archived ? 'No recipient records yet' : 'Add a recipient record or use Import.'}
                  stateKey={`alphalist-records-${filing.id}`} identifierKeys={['tin']}
                  searchKeys={['name', 'tin', 'atc']} searchValue={query} onsearch={value => (query = value)}
                  searchPlaceholder="Search name, TIN, or ATC"
                  mobileSummary={{ primary: 'name', secondary: 'tin', status: 'income' }}
                  compactActions>
                  {#snippet toolbarActions()}
                    {#if filing.form === '1604C' && canReviewAnnualRemittances}
                      <Button variant="secondary" size="sm" disabled={busy} onclick={() => reviewAnnualRemittances(filing)}>
                        <FileCheck size={16} aria-hidden="true" />Review
                      </Button>
                    {/if}
                    {#if !filing.archived}
                      {#if canUseRelatedFilings}
                        <Button variant="secondary" size="sm" disabled={busy} onclick={() => openModal('annual-payees')}>
                          Use related filings
                        </Button>
                      {/if}
                      <Button variant="secondary" size="sm" disabled={busy} onclick={() => (importDialogOpen = true)}>
                        <Upload size={16} />Import
                      </Button>
                    {/if}
                    <Button variant="secondary" size="sm" disabled={busy}
                      aria-disabled={generating} aria-busy={generating}
                      data-agent-native-dialog={isTauri() ? '' : undefined}
                      {@attach agentFileExport(deliver => generateFiling(filing, deliver))}
                      onclick={() => action(() => generateFiling(filing))}>
                      <Download size={16} />{generating ? "Generating…" : "Generate"}
                    </Button>
                  {/snippet}
                  {#snippet cell(row, key)}
                    {#if key === 'name'}
                      {#if filing.archived}<span data-record-text>{row.name}</span>
                      {:else}<a class="alpha-record-link" data-record-text href={withFilingContext(alphaRecordHref(filing.id, { recordId: row.id, id: activeProfile }))}>{row.name}</a>{/if}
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
                          <MenuItem href={withFilingContext(alphaRecordHref(filing.id, { recordId: row.id, id: activeProfile }))}
                            variant="ghost" size="compact" aria-label={`Edit ${row.name}`} onSelect={close}>
                            <Pen size={16} aria-hidden="true" />Edit
                          </MenuItem>
                          {/if}
                          {#each certificates as certificate (certificate)}
                            <Tooltip label={`Save unsigned BIR Form ${certificate} PDF`} placement="left" floating>
                              <MenuItem variant="ghost" size="compact" aria-label={`Generate Form ${certificate} for ${row.name}`}
                                data-agent-native-dialog={isTauri() ? '' : undefined}
                                {@attach agentFileExport(async deliver => { await saveCertificate(certificate, record, deliver); })}
                                onSelect={() => { close(); void action(() => saveCertificate(certificate, record)); }}>
                                <FileCheck size={16} aria-hidden="true" />Generate Form {certificate}
                              </MenuItem>
                            </Tooltip>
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
            </section>
          </div>
        </div>
      {/if}
</div>
<TaxpayerDeleteDialog bind:taxpayer={taxpayerToDelete} keepFilings onDeleted={taxpayerDeleted} />
{#if screen === "detail" && filing && !filing.archived}
  {@const target = filing}
  {@const certificateKind = certificateImportKind(target)}
  {@const hasPayrollTemplate = certificateKind === '2316'}
  {@const sawtReturn = target.form === 'SAWT' ? target.sawtReturn : undefined}
  {@const needsSawtSetup = target.form === 'SAWT' && !sawtReturn}
  {#key target.id}
    <ImportDialog
      bind:open={importDialogOpen}
      title="Import records"
      description={`Add recipients to ${target.form} · ${filingLabel(target)}. Reimporting the standard Alphalist workbook appends its records again.`}
      templateLabel={sawtReturn ? `Download ${sawtReturn} SAWT template` : undefined}
      duplicateNote={certificateKind ? 'Certificate imports check for records already in this filing.' : undefined}
      formatImportLabel={count => `Import ${count} ${count === 1 ? 'record' : 'records'}`}
      downloadImportTemplate={() => downloadImportTemplate(target)}
      exportImportTemplate={deliver => downloadImportTemplate(target, deliver)}
      previewImport={input => previewExcelImport(target, input)}
      commitImport={input => commitExcelImport(target, input)}
    >
      {#snippet otherFormats({ close })}
        {#if hasPayrollTemplate || needsSawtSetup}
          <div class="alpha-inline-actions" role="group" aria-label="Import options">
            {#if hasPayrollTemplate}
              <Button variant="ghost" size="sm" data-agent-native-dialog={isTauri() ? '' : undefined}
                {@attach agentFileExport(deliver => downloadPayrollTemplate(target, deliver))}
                onclick={() => void action(() => downloadPayrollTemplate(target))}>
                Download 2316 / payroll template
              </Button>
            {:else}
              <Button variant="ghost" size="sm" onclick={() => {
                close();
                sawtReturnDraft = "";
                void openModal("sawt-return");
              }}>Set return form</Button>
            {/if}
          </div>
        {/if}
      {/snippet}
    </ImportDialog>
  {/key}
{/if}
<GeneratedZipDialog bind:path={savedZipPath} />
{#if certificatePdf}
  <GeneratedPdfDialog path={certificatePdf.path} previewForm={'blob' in certificatePdf ? certificatePdf.kind : undefined} {busy}
    ondismiss={dismissCertificatePdf} onopen={openCertificatePdf} />
{/if}
<Dialog open={!!pendingEditorExit} onOpenChange={(open) => { if (!open) pendingEditorExit = null; }} hideCloseButton
  title="Discard unsaved changes?"
  description="Your changes to this recipient record will be lost if you leave without saving.">
  {#snippet footer()}
    <Button variant="secondary" onclick={() => pendingEditorExit = null}>Keep editing</Button>
    <Button variant="danger" onclick={discardEntryAndLeave}>Discard changes</Button>
  {/snippet}
</Dialog>
<SdkModal
  class={['taxmate-native-modal taxmate-modal-panel alphalist-dialog', { 'alpha-remittance-dialog': modal === 'annual-remittances' }]}
  aria-labelledby="alphalist-dialog-title"
  aria-describedby={modal === 'delete' ? 'alpha-delete-impact'
    : modal === 'archive-filing' ? 'alpha-archive-impact'
    : modal === 'annual-remittances' ? 'alpha-remittance-description' : undefined}
  open={!!modal}
  closedByBackdrop={false}
  closedByEscape={!busy}
  initialFocus={modal === 'delete' || modal === 'annual-payees' || modal === 'annual-remittances'
    ? '.taxmate-modal-cancel' : '.taxmate-modal-close'}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <form bind:this={modalForm} data-record-editor onsubmit={saveOperation}>
    <div class="taxmate-modal-heading">
      <h2 id="alphalist-dialog-title" class="taxmate-modal-title">
        {modal === "archive-filing" ? "Archive filing?"
          : modal === "sawt-return" ? "Set SAWT return form"
          : modal === "delete" ? deleteType === "filing" ? "Delete filing?" : "Delete record?"
          : modal === "annual-payees" ? "Review related filing records"
          : modal === "annual-remittances" ? `Review ${remittanceFormName} remittances` : ""}
      </h2>
      {#if modal === 'annual-remittances'}
        <p id="alpha-remittance-description" class="taxmate-modal-description">
          {compensationReviewOpen
            ? 'Review monthly payments against filed Forms 1601-C.'
            : 'The editable PDF fills in verified quarters.'}
        </p>
      {/if}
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
    <div class={['taxmate-modal-body', { 'alpha-related-review': modal === 'annual-payees' }]} inert={busy}>
      {#if modalError}<ErrorState variant="inline" description={modalError} />{/if}
      {#if modal === "sawt-return"}
        <Select label="Return form" placeholder="Select return form" bind:value={sawtReturnDraft}
          options={sawtReturns.map((code) => ({ value: code, label: code }))}
          help="Select the return this SAWT is attached to before using DAT files." />
      {:else if modal === 'archive-filing' && filingToArchive}
        <p id="alpha-archive-impact" data-taxmate-agent-read="Confirmation details">Archive {filingToArchive.form} · {filingLabel(filingToArchive)}? You can view it and export its records while it is archived.</p>
      {:else if modal === "delete"}
        <div class="confirmation alpha-delete-confirmation" data-taxmate-agent-read="Confirmation details">
          {#if deleteSubject}<p><strong data-record-text>{deleteSubject}</strong></p>{/if}
          <p id="alpha-delete-impact">
            {deleteType === "filing"
              ? "This also deletes every record in this filing."
              : "This record will be removed from the filing and its totals will be updated."}
            This cannot be undone.
          </p>
        </div>
      {:else if modal === 'annual-payees' && filing && annualPreview}
        <p data-taxmate-agent-read="Related filing review">Use saved {filing.form === '1604E' ? '1601-EQ' : '1601-FQ'} payee records for this taxpayer and year.</p>
        {#if annualPreview.missingMonths.length}
          <p data-taxmate-agent-read="Related filing review">No saved payee records for {listMonths(annualPreview.missingMonths)}.</p>
        {/if}
        {#if annualPreview.ambiguousMonths.length}
          <p data-taxmate-agent-read="Related filing review">Multiple source filings need review for {listMonths(annualPreview.ambiguousMonths)}.</p>
        {/if}
        {#if annualPreview.invalidRows}
          <p data-taxmate-agent-read="Related filing review">Correct {annualPreview.invalidRows} {annualPreview.invalidRows === 1 ? 'source record' : 'source records'} before importing the affected groups.</p>
        {/if}
        {#if annualPreview.missingStatus}
          <p data-taxmate-agent-read="Related filing review">{annualPreview.missingStatus} {annualPreview.missingStatus === 1 ? 'record needs' : 'records need'} a residence and nationality status from the source records.</p>
        {/if}
        {#if annualPreview.conflicts}
          <details>
            <summary data-taxmate-agent-read="Related filing conflicts">{annualPreview.conflicts} {annualPreview.conflicts === 1 ? 'group needs' : 'groups need'} manual review</summary>
            <ul>
              {#each annualPreview.conflictRows as { row, saved, sourceAvailable } (row)}
                <li data-taxmate-agent-read={`Related filing conflict · ${displayName(row.values) || row.values.tin}`}>
                  <strong>{displayName(row.values) || row.values.tin}</strong>
                  <span> · {row.schedule} · {row.values.atc_code}</span>
                  {#if sourceAvailable}
                    {#if row.values.income_payment}<span> · Source income {row.values.income_payment}</span>{/if}
                    {#if row.values.actual_amt_wthld}<span> · Source withholding {row.values.actual_amt_wthld}</span>{/if}
                  {:else}
                    <span> · Source record unavailable</span>
                  {/if}
                  {#each saved as entry (entry.id)}
                    {#if entry.values.income_payment}<span> · Saved income {entry.values.income_payment}</span>{/if}
                    {#if entry.values.actual_amt_wthld}<span> · Saved withholding {entry.values.actual_amt_wthld}</span>{/if}
                  {/each}
                </li>
              {/each}
            </ul>
          </details>
        {/if}
        {#if annualPreview.existing}
          <p data-taxmate-agent-read="Related filing review">Matching groups already in this filing: {annualPreview.existing}.</p>
        {/if}
        {#if annualChangeCount}
          <p data-taxmate-agent-read="Related filing review">{annualPreview.rows.length} to add · {annualPreview.updates.length} to refresh</p>
          <ul>
            {#each [...annualPreview.rows, ...annualPreview.updates].slice(0, 20) as row (row)}
              <li data-taxmate-agent-read={`Related filing review · ${displayName(row.values) || row.values.tin}`}>
                <strong>{displayName(row.values) || row.values.tin}</strong>
                <span> · {row.schedule} · {row.values.atc_code}</span>
                {#if 'id' in row}<span> · Refresh</span>{/if}
                {#if row.values.income_payment}<span> · Income {row.values.income_payment}</span>{/if}
                {#if row.values.actual_amt_wthld}<span> · Withheld {row.values.actual_amt_wthld}</span>{/if}
              </li>
            {/each}
          </ul>
          {#if annualChangeCount > 20}<p data-taxmate-agent-read="Related filing review">Showing the first 20 records.</p>{/if}
        {:else}
          <p data-taxmate-agent-read="Related filing review">No new records to add.</p>
        {/if}
        {#if canReviewAnnualRemittances}
          <Button variant="secondary" size="sm" type="button" onclick={() => reviewAnnualRemittances(filing)}>
            <FileCheck size={16} aria-hidden="true" />Review
          </Button>
        {/if}
      {:else if modal === 'annual-remittances'}
        {#if remittanceReview === undefined}
          <p role="status">Checking filing history…</p>
        {:else if remittanceReview}
          <p class="alpha-remittance-count" role="status" data-taxmate-agent-read="Remittance review summary">
            {reconciledRemittanceCount} of {remittanceReview.rows.length}
            {remittanceReview.form === '1604C' ? 'months' : 'quarters'} verified
          </p>
          <table class="alpha-remittance-table" aria-label="Remittance periods">
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {#each remittanceReview.rows as row ('month' in row ? row.month : row.quarter)}
                {@const period = 'month' in row ? fullMonth.format(Date.UTC(2020, row.month - 1, 1)) : `Quarter ${row.quarter}`}
                <tr data-taxmate-agent-read={`Remittance review · ${period}`}>
                  <th scope="row">
                    {period}
                  </th>
                  <td>
                    {#if row.status === 'reconciled'}
                      <div class="alpha-remittance-verified">
                        <CheckCircle size={16} aria-hidden="true" />Verified
                      </div>
                      <dl class="alpha-remittance-amounts">
                        <div>
                          <dt>{'month' in row ? 'Tax paid' : 'Tax'}</dt>
                          <dd>{formatRemittance(row.recordedPrincipal ?? 0)}</dd>
                        </div>
                        <div>
                          <dt>Penalties</dt>
                          <dd>{formatRemittance(row.recordedPenalties ?? 0)}</dd>
                        </div>
                        {#if 'month' in row}
                          <div>
                            <dt>Withheld</dt>
                            <dd>{formatRemittance(row.declaredWithholding ?? 0)}</dd>
                          </div>
                          <div>
                            <dt>Adjustment</dt>
                            <dd>{formatRemittance(row.adjustment ?? 0)}</dd>
                          </div>
                        {/if}
                      </dl>
                      {#if 'month' in row && row.receipts.length === 1}
                        {@const receipt = row.receipts[0]}
                        <p class="alpha-remittance-receipt">
                          {[receipt.paidOn, receipt.bank, receipt.reference].filter(Boolean).join(' · ')}
                        </p>
                      {/if}
                    {:else if row.status === 'review'}
                      <details class="alpha-remittance-issues">
                        <summary>
                          <DisclosureChevron />
                          <span>Needs review</span>
                        </summary>
                        <ul>
                          {#each row.issues as issue, index (index)}
                            <li>{issue}</li>
                          {/each}
                        </ul>
                      </details>
                    {:else}
                      <span class="alpha-remittance-unavailable">{row.issues.join(' ')}</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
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
        {compensationReviewOpen ? 'Done' : 'Cancel'}
      </Button>
      {#if !compensationReviewOpen}
        <Button
          variant={modal === "delete" ? "danger" : "primary"}
          class="taxmate-modal-action"
          type="submit"
          data-agent-native-dialog={modal === 'annual-remittances' && isTauri() ? '' : undefined}
          {@attach agentFileExport(modal === 'annual-remittances' ? saveAnnualRemittancePdf : undefined)}
          data-agent-confirm={modal === 'delete' ? 'delete' : undefined}
          disabled={busy || (modal === "sawt-return" && !sawtReturnDraft) ||
            (modal === 'annual-payees' && !annualChangeCount) ||
            (modal === 'annual-remittances' && !hasReconciledRemittances)}
        >
          {#if modal === 'annual-remittances' && !busy}
            <Download size={16} aria-hidden="true" />
          {/if}
          {busy
            ? "Saving…"
            : modal === 'archive-filing' ? 'Archive filing'
            : modal === 'annual-payees' ? annualSubmitLabel
            : modal === 'annual-remittances' ? 'Download 1604-E PDF'
            : modal === "delete" ? "Delete permanently" : "Save"}
        </Button>
      {/if}
    </div>
  </form>
</SdkModal>
{/if}

</div></Page>
{/if}

{#snippet editorFields()}
      {#if filing && form}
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
          {#if section.collapsed}
            <details
              class="entry-additional"
              aria-labelledby={`entry-section-${section.id}`}
              open={section.groups.some((group) => group.fields.some((field) => {
              const value = entryDraft.values[field.key];
              return value && value !== "0" && value !== "0.00";
              }))}
            >
              <summary>
                <DisclosureChevron />
                <span id={`entry-section-${section.id}`}>{section.title}</span>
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
        {#if fields.some((f) => f.key === "tax_rate") && fields.some((f) => f.key === "actual_amt_wthld")}<div
            class="calculation"
          >
            <p>Calculate withholding from the income and rate you entered.</p>
            <div class="alpha-inline-actions">
              {#if suggestedRate}
                <Tooltip label="Use the reference rate from the BIR 7.4 table after confirming it applies">
                  <button class="secondary" type="button"
                    onclick={() => (entryValues.tax_rate = suggestedRate ?? "")}>
                    Use BIR rate ({suggestedRate}%)
                  </button>
                </Tooltip>
              {/if}
              <button class="secondary" type="button" onclick={calculate}>
                <Calculator size={16} />Calculate withholding
              </button>
            </div>
          </div>{/if}
      {/if}
{/snippet}

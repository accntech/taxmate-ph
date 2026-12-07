<script lang="ts">
  import { onMount, tick } from "svelte";
  import { beforeNavigate, goto } from '$app/navigation';
  import { formatRecordLabel } from '$lib/settings.svelte';
  import { Page } from '$lib/components/ui';
  import { alphaSnapshot, saveAlphaTaxpayer } from '$lib/profiles/linked-taxpayers';
  import './workspace.css';
  import { invoke, isTauri } from "@tauri-apps/api/core";
  import LocalAccounts, { type LocalAccess } from "./local-accounts.svelte";
  import ArchiveTools from "./archive-tools.svelte";
  import Widget from "@solar-icons/svelte-v2/linear/widget";
  import Documents from "@solar-icons/svelte-v2/linear/documents";
  import Buildings from "@solar-icons/svelte-v2/linear/buildings-2";
  import UserId from "@solar-icons/svelte-v2/linear/user-id";
  import Tuning from "@solar-icons/svelte-v2/linear/tuning-2";
  import Add from "@solar-icons/svelte-v2/linear/add";
  import ArrowRightUp from "@solar-icons/svelte-v2/linear/arrow-right-up";
  import Magnifier from "@solar-icons/svelte-v2/linear/minimalistic-magnifier";
  import AltArrowRight from "@solar-icons/svelte-v2/linear/alt-arrow-right";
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
  import FileSpreadsheet from "@solar-icons/svelte-v2/linear/file-spreadsheet";
  import Calculator from "@solar-icons/svelte-v2/linear/calculator-minimalistic";
  import FolderOpen from "@solar-icons/svelte-v2/linear/folder-open";
  import FileCheck from "@solar-icons/svelte-v2/linear/file-check";
  import Printer from "@solar-icons/svelte-v2/linear/printer";
  import {
    forms,
    emptyWorkspace,
    uid,
    formFor,
    period,
    filingLabel,
    displayName,
    currency,
    totals,
    issues,
    profileSchema,
    parseWorkspace,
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
  import { load, persist, download, upload, uploadBytes } from "./lib/storage";
  import { certificateOptions, type CertificateKind } from "./lib/certificate-options";
  import birLookups from "./lib/bir-lookups.json";
  import { calculateCompensationTotals } from "./lib/payroll";
  import { compensationEntrySections } from "./lib/compensation-entry-layout";
  import { paymentEntrySections, type EntrySection } from "./lib/payment-entry-layout";
  import { returnCode, returnNames, returnPeriod } from "./lib/return-data";
  import { referenceRate } from "./lib/reference-rate";
  import { submissionDraft, supportsEmailDraft } from "./lib/submission";
  import { importLegacyDetails, importLegacyProfiles, importLegacyRecipients } from "./lib/legacy-dbf";

  let data = $state<Workspace>(emptyWorkspace());
  let page = $state("overview"),
    activeProfile = $state(""),
    currentId = $state(""),
    query = $state(""),
    family = $state("All"),
    schedule = $state("All");
  let ready = $state(false),
    busy = $state(false),
    loadFailed = $state(false),
    error = $state(""),
    toast = $state(""),
    mobileMenu = $state(false),
    showValidation = $state(false);
  let modal = $state(""),
    modalError = $state(""),
    dialog = $state<HTMLDialogElement>();
  let profileDraft = $state<Profile>(newProfile()),
    filingDraft = $state<Filing>(newFiling()),
    entryDraft = $state<Entry>(newEntry());
  let entryValues = $state<Record<string, string>>({}),
    recipientId = $state(""),
    deleteType = $state(""),
    deleteId = $state("");
  let pendingEntries = $state<Entry[]>([]),
    pendingRestore = $state<Workspace | null>(null);
  let prefillReturn = $state(false),
    inactiveReturnMonths = $state(false),
    noReturnTreaty = $state(false);
  let access = $state<LocalAccess>({ enabled: false, username: null, administrator: false, operators: [] });
  beforeNavigate(navigation => { if (busy || (modal && !window.confirm('Discard the open editor?'))) navigation.cancel(); });
  const windowsDesktop = isTauri() && navigator.userAgent.includes("Windows");
  let pendingDirectory = $state<
    { type: "agents"; items: Profile[] } | { type: "recipients"; items: Workspace["recipients"] } | null
  >(null);
  const navigation = [
    { id: "overview", label: "Overview", icon: Widget },
    { id: "filings", label: "Filings", icon: Documents },
    { id: "profiles", label: "Withholding agents", icon: Buildings },

    { id: "utilities", label: "Backup & tools", icon: Tuning },
  ];
  const allFilings = $derived(
    data.filings.filter((f) => !activeProfile || f.profileId === activeProfile),
  );
  const listedFilings = $derived(
    allFilings.filter(
      (f) =>
        (family === "All" || formFor(f).group === family) &&
        `${f.form} ${filingLabel(f)} ${agent(f)?.name}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    ),
  );
  const filing = $derived(data.filings.find((f) => f.id === currentId));
  const form = $derived(filing ? formFor(filing) : null);
  const officialReturn = $derived(filing ? returnCode(filing.form) : undefined);
  const officialPeriod = $derived(filing && officialReturn ? returnPeriod(filing, data.filings) : undefined);
  const returnMonthName = (month: number) =>
    new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1)));
  const records = $derived(
    data.entries.filter((e) => e.filingId === currentId),
  );
  const visibleRecords = $derived(
    records.filter(
      (e) =>
        (schedule === "All" || e.schedule === schedule) &&
        `${displayName(e.values)} ${e.values.tin} ${e.values.atc_code}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    ),
  );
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
  const districtCodes = Object.entries(birLookups.rdos).sort(([a], [b]) => a.localeCompare(b));
  const activeAgent = $derived(
    data.profiles.find((p) => p.id === activeProfile),
  );
  const overviewEntries = $derived(
    data.entries.filter((e) => allFilings.some((f) => f.id === e.filingId)),
  );
  const overviewTotals = $derived(totals(overviewEntries));
  function newProfile(): Profile {
    return {
      id: "",
      name: "",
      tin: "",
      branch: "0000",
      rdo: "",
      classification: "N",
      address: "",
      signatory: "",
      phone: "",
      firstName: "",
      lastName: "",
      middleName: "",
    };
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
  function navigate(target: string) {
    page = target;
    query = "";
    family = "All";
    mobileMenu = false;
    showValidation = false;
  }
  function openFiling(f: Filing) {
    currentId = f.id;
    schedule = "All";
    navigate("detail");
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
  }
  async function commit(next: Workspace, message: string, importing = false) {
    if (loadFailed)
      throw new Error(
        "Saved data could not be loaded. Restore a valid backup first.",
      );
    busy = true;
    try {
      await persist(next, importing);
      data = next;
      inform(message);
    } finally {
      busy = false;
    }
  }
  function editProfile(p?: Profile) {
    profileDraft = p ? structuredClone($state.snapshot(p)) : newProfile();
    openModal("profile");
  }
  function addFiling() {
    if (!data.profiles.length) {
      editProfile();
      return;
    }
    filingDraft = newFiling();
    filingDraft.profileId = activeProfile || data.profiles[0].id;
    openModal("filing");
  }
  function editRecord(e?: Entry) {
    if (!filing) return;
    entryDraft = e
      ? structuredClone($state.snapshot(e))
      : {
          ...newEntry(),
          filingId: filing.id,
          schedule: schedule === "All" ? form!.schedules[0].id : schedule,
        };
    entryValues = { branch_code: "0000", ...entryDraft.values };
    openModal("entry");
  }
  function editRecipient(id?: string) {
    const r = data.recipients.find((r) => r.id === id);
    recipientId = r?.id || "";
    entryValues = r ? { ...r.values } : { branch_code: "0000" };
    openModal("recipient");
  }
  function confirmDelete(type: string, id: string) {
    deleteType = type;
    deleteId = id;
    openModal("delete");
  }
  async function saveModal(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    modalError = "";
    try {
      if (modal === "official-return") {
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
      const next = structuredClone($state.snapshot(data));
      if (modal === "profile") {
        const p = {
          ...profileDraft,
          id: profileDraft.id || uid(),
          tin: profileDraft.tin.replace(/[-\s]/g, ""),
          name: profileDraft.name.trim(),
        };
        if (p.classification === "I") {
          if (!p.firstName.trim() || !p.lastName.trim())
            throw new Error("Enter the individual’s first and last names.");
          p.name = [p.lastName, p.firstName, p.middleName]
            .filter(Boolean)
            .join(", ");
        }
        if (!profileSchema.safeParse(p).success)
          throw new Error(
            "Enter a name, a 9-digit TIN, a 4- or 5-digit branch code and a 3-character RDO code.",
          );
        if (
          next.profiles.some(
            (x) => x.id !== p.id && x.tin === p.tin && x.branch === p.branch,
          )
        )
          throw new Error("This TIN and branch already exist.");
        const oldId = p.id;
        busy = true;
        try {
          p.id = await saveAlphaTaxpayer(p);
        } finally {
          busy = false;
        }
        next.filings = next.filings.map(f => f.profileId === oldId ? { ...f, profileId: p.id } : f);
        next.profiles = next.profiles.filter((x) => x.id !== oldId && x.id !== p.id).concat(p);
        await commit(next, "Withholding agent saved");
        activeProfile = p.id;
      } else if (modal === "filing") {
        const f: Filing = {
          ...filingDraft,
          id: uid(),
          year: Number(filingDraft.year),
          month: Number(filingDraft.month),
        };
        if (f.form !== "SAWT") delete f.sawtReturn;
        if (f.form === "SAWT" && !f.sawtReturn)
          throw new Error("Select the return this SAWT is attached to.");
        const spec = formFor(f);
        if (spec.period === "year") f.month = 12;
        if (
          next.filings.some(
            (x) =>
              x.profileId === f.profileId &&
              x.form === f.form &&
              x.year === f.year &&
              x.month === f.month &&
              x.amended === f.amended &&
              x.sawtReturn === f.sawtReturn,
          )
        )
          throw new Error("A filing already exists for this form and period.");
        next.filings.push(f);
        await commit(next, "Filing created");
        openFiling(f);
      } else if (modal === "entry") {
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
      } else if (modal === "recipient") {
        const values: Record<string, string> = {
          ...entryValues,
          tin: (entryValues.tin || "").replace(/[-\s]/g, ""),
        };
        if (
          !/^\d{9}$/.test(values.tin) ||
          !/^\d{4}$/.test(values.branch_code || "") ||
          !displayName(values).trim()
        )
          throw new Error(
            "Enter a name, a 9-digit TIN and a 4-digit branch code.",
          );
        if (
          next.recipients.some(
            (r) =>
              r.id !== recipientId &&
              r.values.tin === values.tin &&
              r.values.branch_code === values.branch_code,
          )
        )
          throw new Error("This TIN and branch already exist.");
        next.recipients = next.recipients
          .filter((x) => x.id !== recipientId)
          .concat({ id: recipientId || uid(), values });
        await commit(next, "TIN library updated");
      } else if (modal === "delete") {
        if (deleteType === "entry")
          next.entries = next.entries.filter((e) => e.id !== deleteId);
        if (deleteType === "recipient")
          next.recipients = next.recipients.filter((e) => e.id !== deleteId);
        if (deleteType === "filing") {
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
        if (deleteType === "profile" && activeProfile === deleteId)
          activeProfile = "";
        if (deleteType === "filing" && currentId === deleteId)
          navigate("filings");
      } else if (modal === "import") {
        next.entries.push(...pendingEntries);
        await commit(next, `${pendingEntries.length} records imported`);
        pendingEntries = [];
      } else if (modal === "directory" && pendingDirectory) {
        const { type, items } = pendingDirectory;
        if (type === "agents") next.profiles.push(...items);
        else next.recipients.push(...items);
        await commit(next, `${items.length} ${type} imported`, true);
        pendingDirectory = null;
      } else if (modal === "restore" && pendingRestore) {
        busy = true;
        try {
          await persist(pendingRestore, true);
          data = pendingRestore;
          loadFailed = false;
          error = "";
          activeProfile = "";
          navigate("overview");
          inform("Backup restored");
        } finally {
          busy = false;
        }
      }
      closeModal();
    } catch (e) {
      modalError = e instanceof Error ? e.message : String(e);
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
    if (!filing) return;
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
  async function importDirectory(type: "agents" | "recipients") {
    const bytes = await uploadBytes(dbfFile);
    if (!bytes) return;
    const preview = type === "agents"
      ? { type, items: importLegacyProfiles(bytes, data.profiles) }
      : { type, items: importLegacyRecipients(bytes, data.recipients) };
    if (!preview.items.length) throw new Error(`There are no new ${type} to import.`);
    pendingDirectory = preview;
    openModal("directory");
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
  async function openOriginalValidator() {
    await invoke("alphalist_open_bir_validator");
    inform("BIR validator opened");
  }
  async function setSawtReturn(value: string) {
    if (!filing || busy) return;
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
  async function restore() {
    const text = await upload(".json");
    if (text === null) return;
    pendingRestore = parseWorkspace(text);
    openModal("restore");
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
    try {
      data = await load();
    } catch (e) {
      loadFailed = true;
      error = String(e);
    } finally {
      ready = true;
    }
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
  onMount(async () => {
    if (windowsDesktop) {
      try {
        access = await invoke<LocalAccess>("alphalist_local_accounts", { request: { action: "status" } });
      } catch (reason) {
        loadFailed = true;
        error = String(reason);
        ready = true;
        return;
      }
      if (access.enabled && !access.username) return;
    }
    await loadWorkspace();
  });
</script>

<svelte:head><title>Alphalist | TaxMate PH</title></svelte:head>
<Page size="full"><div class="alphalist-workspace">
{#if windowsDesktop && access.enabled && !access.username}
  <LocalAccounts {access} onstatus={accountStatusChanged} />
{:else}
<div class="module-shell" inert={busy}>
  <nav class="module-nav" aria-label="Alphalist navigation">
    {#each navigation as item}
      <button class:active={page === item.id || (item.id === 'filings' && page === 'detail')} disabled={busy} onclick={() => navigate(item.id)}><item.icon size={18} />{item.label}</button>
    {/each}
    <a href="/tin-library">TIN Library</a><a href="/ebirforms/taxpayers">Shared taxpayers</a>
  </nav>
  <div class="main-shell">
    <div class="workspace-content">
      {#if error}<div class="alert error" role="alert">
          <DangerCircle size={18} />
          <div>{error}</div>
          <button
            class="icon-button"
            aria-label="Dismiss error"
            onclick={() => (error = "")}
          >
            <Close size={17} />
          </button>
        </div>{/if}
      {#if !ready}<div class="empty-state">
          <div class="empty-icon"><FolderOpen /></div>
          <h2>Opening your workspace…</h2>
        </div>
      {:else if loadFailed}<div class="empty-state">
          <DangerCircle size={32} />
          <h2>Your saved workspace needs attention</h2>
          <p>The saved file could not be read. It has not been replaced.</p>
          <button class="secondary" onclick={loadWorkspace}>Retry</button>
          <button class="primary" onclick={() => action(restore)}>
            Restore a backup
          </button>
        </div>
      {:else if page === "overview"}
        <div class="page-heading">
          <div>
            <div class="eyebrow">A CLEAR VIEW OF YOUR RECORDS</div>
            <h1>Your filing workspace</h1>
            <p>
              Prepare, organize, and review your alphalists. All in one place.
            </p>
          </div>
          <button class="primary" onclick={addFiling}>
            <Add size={18} /> New filing
          </button>
        </div>
        <div class="context-bar">
          <Buildings size={17} /><label for="agent-filter">
            Withholding agent
          </label><select id="agent-filter" bind:value={activeProfile}>
            <option value="">
              All withholding agents
            </option>{#each data.profiles as p}<option value={p.id}>
                {formatRecordLabel(p.name)}
              </option>{/each}
          </select><span class="context-note">Shared taxpayers · Offline</span>
        </div>
        <div class="stats">
          <div class="stat">
            <span>Total filings <Documents size={17} /></span><strong>
              {allFilings.length}
            </strong><small>Across all return periods</small>
          </div>
          <div class="stat">
            <span>Recipient records <UserId size={17} /></span><strong>
              {overviewEntries.length}
            </strong><small>In your selected workspace</small>
          </div>
          <div class="stat">
            <span>Recorded income <FileSpreadsheet size={17} /></span><strong
              class="money"
            >
              {currency(overviewTotals.income)}
            </strong><small>Payments / net taxable compensation</small>
          </div>
          <div class="stat">
            <span>Tax withheld <ShieldCheck size={17} /></span><strong
              class="money"
            >
              {currency(overviewTotals.tax)}
            </strong><small>Actual / present employer withholding</small>
          </div>
        </div>
        <section class="panel">
          <div class="section-heading">
            <div>
              <h2>Recent filings</h2>
              <p>Pick up where you left off.</p>
            </div>
            <button class="text-button" onclick={() => navigate("filings")}>
              View all filings <ArrowRightUp size={17} />
            </button>
          </div>
          {#if !allFilings.length}<div class="empty-state">
              <div class="empty-icon"><Documents size={28} /></div>
              <h3>
                {data.profiles.length
                  ? "Your first filing starts here"
                  : "Let’s set up your workspace"}
              </h3>
              <p>
                {data.profiles.length
                  ? "Choose a form and return period, then add your recipient records."
                  : "Add a withholding agent, then create a filing for the return period you need."}
              </p>
              <button
                class="primary"
                onclick={data.profiles.length ? addFiling : () => editProfile()}
              >
                <Add size={17} />{data.profiles.length
                  ? "Create a filing"
                  : "Add withholding agent"}
              </button>
            </div>
          {:else}<div class="filing-list">
              {#each [...allFilings].reverse().slice(0, 5) as f}<button
                  class="filing-row"
                  onclick={() => openFiling(f)}
                >
                  <span class="form-icon">
                    <FileSpreadsheet size={21} />
                  </span><span class="filing-row-title">
                    <strong>
                      {f.form} <span class="tag">{formFor(f).group}</span>
                    </strong><small data-record-text>{agent(f)?.name}</small>
                  </span><span class="filing-row-period">
                    {filingLabel(f)}<small>
                      {data.entries.filter((e) => e.filingId === f.id).length} records
                    </small>
                  </span><span class="tag muted">
                    {f.amended ? "Amended" : "Original"}
                  </span><AltArrowRight size={18} />
                </button>{/each}
            </div>{/if}
        </section>
        <div class="section-heading form-section-title">
          <div>
            <h2>Choose your return</h2>
            <p>The familiar forms, in a workspace that moves with you.</p>
          </div>
          <span class="subtle">
            {forms.length} forms · {forms.reduce(
              (count, item) => count + item.schedules.length,
              0,
            )} schedules
          </span>
        </div>
        <div class="form-grid">
          {#each [{ group: "QAP", title: "Quarterly alphalists", desc: "1601EQ · 1601FQ · 1621", color: "green" }, { group: "MAP", title: "Monthly payees", desc: "1600VT · 1600PT", color: "blue" }, { group: "Annual", title: "Annual alphalists", desc: "1604C · 1604E · 1604F", color: "ochre" }, { group: "SAWT", title: "Withholding tax credits", desc: "Summary alphalist", color: "purple" }] as group}<button
              class="form-card"
              onclick={() => {
                navigate("filings");
                family = group.group;
              }}
            >
              <span class="form-card-top">
                <span class={`form-icon ${group.color}`}>
                  <FileSpreadsheet size={22} />
                </span><ArrowRightUp size={18} />
              </span><span class="eyebrow">{group.group}</span><strong>
                {group.title}
              </strong><span>{group.desc}</span>
            </button>{/each}
        </div>
      {:else if page === "filings"}
        <div class="page-heading">
          <div>
            <div class="eyebrow">PREPARE & REVIEW</div>
            <h1>Filings</h1>
            <p>Manage return periods and the records behind each alphalist.</p>
          </div>
          <button class="primary" onclick={addFiling}>
            <Add size={18} />New filing
          </button>
        </div>
        <div class="toolbar">
          <div class="search">
            <Magnifier size={17} /><input
              aria-label="Search filings"
              placeholder="Search form, agent, or period…"
              bind:value={query}
            />
          </div>
          <select
            aria-label="Filter withholding agent"
            bind:value={activeProfile}
          >
            <option value="">
              All withholding agents
            </option>{#each data.profiles as p}<option value={p.id}>
                {formatRecordLabel(p.name)}
              </option>{/each}
          </select>
        </div>
        <div class="tabs">
          {#each ["All", "QAP", "MAP", "Annual", "SAWT"] as group}<button
              class:selected={family === group}
              onclick={() => (family = group)}
            >
              {group}
            </button>{/each}
        </div>
        <div class="filing-grid">
          {#each [...listedFilings].reverse() as f}<button
              class="filing-card"
              onclick={() => openFiling(f)}
            >
              <span class="filing-card-header">
                <span class="form-icon">
                  <FileSpreadsheet size={22} />
                </span><span class="tag">{formFor(f).group}</span>
              </span><strong>{f.form}</strong><span>{formFor(f).title}</span>
              <div class="card-agent" data-record-text>{agent(f)?.name}</div>
              <div class="card-footer">
                <span>
                  {filingLabel(f)} · {f.amended ? "Amended" : "Original"}
                </span><AltArrowRight size={16} />
              </div>
              <small>
                {data.entries.filter((e) => e.filingId === f.id).length} records
              </small>
            </button>{/each}
        </div>
        {#if !listedFilings.length}<section class="panel empty-state">
            <FolderOpen size={30} />
            <h3>{query ? "No matching filings" : "No filings yet"}</h3>
            <p>
              {query
                ? "Try another form, agent name, or return period."
                : "Create a filing to start entering records."}
            </p>
            <button class="primary" onclick={addFiling}>
              <Add size={17} />New filing
            </button>
          </section>{/if}
      {:else if page === "profiles"}
        <div class="page-heading">
          <div>
            <div class="eyebrow">YOUR REGISTERED DETAILS</div>
            <h1>Withholding agents</h1>
            <p>
              Keep each taxpayer’s filings and registration details together.
            </p>
          </div>
          <div class="actions">
            <button class="secondary" onclick={() => action(() => importDirectory("agents"))} title="Import REG_TAXP.DBF">
              <Upload size={16} />Import DBF
            </button>
            <button class="primary" onclick={() => editProfile()}>
              <Add size={18} />Add agent
            </button>
          </div>
        </div>
        <div class="filing-grid">
          {#each data.profiles as p}<section class="panel profile-card">
              <div class="section-heading">
                <span class="form-icon"><Buildings size={24} /></span>
                <div class="actions">
                  <button
                    class="icon-button"
                    aria-label={`Edit ${p.name}`}
                    onclick={() => editProfile(p)}
                  >
                    <Pen size={17} />
                  </button><button
                    class="icon-button"
                    aria-label={`Manage shared taxpayer ${p.name}`}
                    onclick={() => goto(`/ebirforms/taxpayers/${encodeURIComponent(p.id)}/edit`)}
                  >
                    <ArrowRightUp size={17} />
                  </button>
                </div>
              </div>
              <h2 data-record-text>{p.name}</h2>
              <p class="mono">{p.tin} · {p.branch}</p>
              <dl>
                <div>
                  <dt>RDO</dt>
                  <dd>{p.rdo}</dd>
                </div>
                <div>
                  <dt>Classification</dt>
                  <dd>
                    {p.classification === "N" ? "Non-individual" : "Individual"}
                  </dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>{p.address || "—"}</dd>
                </div>
              </dl>
              <button
                class="secondary full-width"
                onclick={() => {
                  activeProfile = p.id;
                  navigate("filings");
                }}
              >
                View filings<ArrowRightUp size={16} />
              </button>
            </section>{/each}
        </div>
        {#if !data.profiles.length}<section class="panel empty-state">
            <div class="empty-icon"><Buildings size={28} /></div>
            <h3>Add your withholding agent</h3>
            <p>Start with the registered name, TIN, branch code, and RDO.</p>
            <button class="primary" onclick={() => editProfile()}>
              <Add size={17} />Add agent
            </button>
          </section>{/if}
      {:else if page === "detail" && filing && form}
        <button class="back-link" onclick={() => navigate("filings")}>
          <ArrowLeft size={16} />All filings
        </button>
        <div class="page-heading">
          <div>
            <div class="eyebrow">
              {form.group} <span> / </span>
              {filingLabel(filing)}
            </div>
            <h1>
              {filing.form} <span class="heading-light">{form.title}</span>
            </h1>
            <p>
              <span data-record-text>{agent(filing)?.name}</span> · TIN {agent(filing)?.tin} · {filing.amended
                ? "Amended"
                : "Original"} return
            </p>
          </div>
          <div class="actions">
            {#if officialReturn}
              <button class="secondary" onclick={openOfficialReturn}>
                <Printer size={16} />BIR return PDF
              </button>
            {/if}
            <button class="primary" onclick={() => editRecord()}>
              <Add size={18} />Add record
            </button>
          </div>
        </div>
        <div class="stats detail-stats">
          <div class="stat">
            <span>Records</span><strong>{records.length}</strong>
          </div>
          <div class="stat">
            <span>Recorded income</span><strong class="money">
              {currency(detailTotals.income)}
            </strong>
          </div>
          <div class="stat">
            <span>Tax withheld</span><strong class="money">
              {currency(detailTotals.tax)}
            </strong>
          </div>
          <button
            class="stat validation-stat"
            onclick={() => (showValidation = !showValidation)}
          >
            <span>
              Record checks {#if invalidRecords.length}<DangerCircle
                  size={18}
                />{:else}<CheckCircle size={18} />{/if}
            </span><strong>
              {invalidRecords.length
                ? `${invalidRecords.length} to review`
                : records.length
                  ? "All checked"
                  : "No records"}
            </strong><small>Field checks · not filing certification</small>
          </button>
        </div>
        {#if showValidation}<div class="validation-panel">
            <h3>Record checks</h3>
            {#if !invalidRecords.length}<p>
                {records.length
                  ? "All records pass the implemented field checks."
                  : "Add records to run field checks."}
              </p>{/if}{#each invalidRecords as e}<button
                class="validation-item"
                onclick={() => editRecord(e)}
              >
                <DangerCircle size={17} /><span>
                  <strong>
                    <span data-record-text>{displayName(e.values) || "Unnamed record"}</span>
                  </strong>{issues(e, filing).join(" ")}
                </span><Pen size={16} />
              </button>{/each}
          </div>{/if}
        <section class="panel records-panel">
          <div class="section-heading">
            <div>
              <h2>Recipient records</h2>
              <p>Select a schedule to focus your list.</p>
            </div>
            <span class="tag muted">{records.length} total</span>
          </div>
          <div class="schedule-tabs tabs">
            <button
              class:selected={schedule === "All"}
              onclick={() => (schedule = "All")}
            >
              All schedules
            </button>{#each form.schedules as s}<button
                class:selected={schedule === s.id}
                onclick={() => (schedule = s.id)}
              >
                {s.id} · {s.title}
              </button>{/each}
          </div>
          <div class="toolbar records-toolbar">
            <div class="search">
              <Magnifier size={17} /><input
                aria-label="Search records"
                placeholder="Search name, TIN, or ATC…"
                bind:value={query}
              />
            </div>
            <div class="actions">
              <button
                class="secondary"
                onclick={() => action(() => importRecords("csv"))}
              >
                <Upload size={16} />Import CSV
              </button><button
                class="secondary"
                onclick={() => action(() => exportRecords("csv"))}
              >
                <Download size={16} />{records.length
                  ? "Export CSV"
                  : "CSV template"}
              </button>
              <button class="secondary" onclick={() => action(() => importRecords("worksheet"))}>
                <Upload size={16} />Import Excel
              </button>
              <button class="secondary" onclick={() => action(saveWorksheet)}>
                <Download size={16} />{records.length ? "Export Excel" : "Excel template"}
              </button>
            </div>
          </div>
          {#if visibleRecords.length}<div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Recipient / employee</th><th>TIN · branch</th><th>
                      Schedule
                    </th><th>ATC</th><th class="numeric">Income</th><th
                      class="numeric"
                    >
                      Withheld
                    </th><th><span class="sr-only">Actions</span></th>
                  </tr>
                </thead><tbody>
                  {#each visibleRecords as e}<tr>
                      <td>
                        <button
                          class="record-name"
                          onclick={() => editRecord(e)}
                        >
                          <span data-record-text>{displayName(e.values)}</span>
                        </button>
                      </td><td class="mono">
                        {e.values.tin}<small>{e.values.branch_code}</small>
                      </td><td>
                        <span class="tag muted">{e.schedule}</span>
                      </td><td>{e.values.atc_code || "—"}</td><td
                        class="numeric"
                      >
                        {currency(totals([e]).income)}
                      </td><td class="numeric">
                        {currency(totals([e]).tax)}
                      </td><td>
                        <div class="actions">
                          <button
                            class="icon-button"
                            aria-label={`Edit ${displayName(e.values)}`}
                            onclick={() => editRecord(e)}
                          >
                            <Pen size={16} />
                          </button>{#each certificateOptions(filing, e) as certificate}<button
                            class="secondary"
                            aria-label={`Generate Form ${certificate} for ${displayName(e.values)}`}
                            title={`Save unsigned BIR Form ${certificate} PDF`}
                            onclick={() => action(() => saveCertificate(certificate, e))}
                          >
                            <FileCheck size={15} />{certificate}
                          </button>{/each}<button
                            class="icon-button taxmate-destructive-action"
                            aria-label={`Delete ${displayName(e.values)}`}
                            onclick={() => confirmDelete("entry", e.id)}
                          >
                            <TrashBin size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>{/each}
                </tbody>
              </table>
            </div>
          {:else}<div class="empty-state">
              <div class="empty-icon"><UserId size={27} /></div>
              <h3>
                {query ? "No matching records" : "Ready for your first record"}
              </h3>
              <p>
                {query
                  ? "Try a different name, TIN, or ATC."
                  : "Add a recipient or import records using the CSV template."}
              </p>
              <button class="primary" onclick={() => editRecord()}>
                <Add size={17} />Add record
              </button>
            </div>{/if}
        </section>
        <section class="export-strip">
          <div>
            <h3>BIR DAT</h3>
            {#if filing.form === "SAWT"}
              <label>
                Return form
                <select
                  value={filing.sawtReturn ?? ""}
                  disabled={busy}
                  onchange={(event) => {
                    const select = event.currentTarget;
                    const chosen = select.value;
                    select.value = filing?.sawtReturn ?? "";
                    void action(() => setSawtReturn(chosen));
                  }}
                >
                  <option value="" disabled>Select return form</option>
                  {#each sawtReturns as code}<option value={code}>
                      {code}
                    </option>{/each}
                </select>
              </label>
            {/if}
            <p>
              Import records into this filing or export all its schedules as a
              DAT file.
            </p>
          </div>
          <div class="actions">
            <button class="secondary" disabled={!records.length} onclick={() => action(saveFilingReport)}>
              <Printer size={16} />Filing report
            </button>
            <button class="secondary" disabled={filing.form === "SAWT" && !filing.sawtReturn}
              onclick={() => action(() => importRecords("dbf"))} title="Import matching records from ALPHADTL.DBF">
              <Upload size={16} />Import DBF
            </button>
            <button class="secondary" disabled={filing.form === "SAWT" && !filing.sawtReturn} onclick={() => action(checkDat)}>
              <ShieldCheck size={16} />Check DAT
            </button>
            {#if supportsEmailDraft(filing)}
              <button class="secondary" onclick={() => action(saveEmailDraft)}
                title="Choose a DAT that has passed the BIR validator and save a draft for your email client">
                <FileCheck size={16} />eSubmission draft
              </button>
            {/if}
            <button
              class="secondary"
              disabled={filing.form === "SAWT" && !filing.sawtReturn}
              onclick={() => action(() => importRecords("dat"))}
            >
              Import DAT
            </button><button
              class="primary"
              disabled={!records.length ||
                (filing.form === "SAWT" && !filing.sawtReturn)}
              onclick={() => action(() => exportRecords("dat"))}
            >
              <Download size={16} />Export DAT
            </button><button
              class="icon-button taxmate-destructive-action"
              aria-label="Delete filing"
              onclick={() => confirmDelete("filing", filing.id)}
            >
              <TrashBin size={18} />
            </button>
          </div>
        </section>
      {:else if page === "utilities"}
        <div class="page-heading">
          <div>
            <div class="eyebrow">KEEP A COPY</div>
            <h1>Backup & tools</h1>
            <p>Move your workspace between devices with a portable backup.</p>
          </div>
        </div>
        <section class="panel utility-panel">
          <div class="utility-row">
            <span class="form-icon"><Download size={24} /></span>
            <div>
              <h2>Export workspace backup</h2>
              <p>
                All agents, filings, entries, and TIN library records in one
                JSON file.
              </p>
            </div>
            <button
              class="primary"
              onclick={() =>
                action(async () => {
                  if (
                    await download(
                      "alphalist-backup.json",
                      JSON.stringify(alphaSnapshot(data), null, 2),
                    )
                  )
                    inform("Backup exported");
                })}
            >
              Export backup
            </button>
          </div>
          <div class="utility-row">
            <span class="form-icon"><Upload size={24} /></span>
            <div>
              <h2>Restore a backup</h2>
              <p>Review a backup before replacing this device’s workspace.</p>
            </div>
            <button class="secondary" onclick={() => action(restore)}>
              Choose backup
            </button>
          </div>
          {#if windowsDesktop}
            <div class="utility-row">
              <span class="form-icon"><ShieldCheck size={24} /></span>
              <div>
                <h2>BIR Alphalist validator</h2>
                <p>Open the installed BIR tool and select your exported DAT for official checks and reports.</p>
              </div>
              <button class="secondary" onclick={() => action(openOriginalValidator)}>
                Open BIR validator
              </button>
            </div>
          {/if}
        </section>
        <ArchiveTools workspace={data} windows={windowsDesktop} />
        {#if windowsDesktop}
          <LocalAccounts {access} onstatus={accountStatusChanged} />
        {/if}
        <section class="panel coverage">
          <h2>Alphalist formats</h2>
          <p>
            Prepare current withholding schedules, generate return sheets and
            certificates, or work with historical filing formats.
          </p>
          <div class="coverage-grid">
            <div>
              <CheckCircle size={19} /><strong>Available</strong>
              <p>
                Nine DAT formats, 16 entry schedules, eight official return sheets,
                four certificate types, and CSV, Excel and FoxPro imports.
              </p>
            </div>
            <div>
              <ShieldCheck size={19} /><strong>Review and submit</strong>
              <p>
                Use the BIR validator for official DAT checks. Save an eSubmission
                draft from a validated DAT when your filing uses email attachments.
              </p>
            </div>
          </div>
          <p class="subtle">
            This is an independent recreation, not an official BIR application.
            Field checks do not certify a return. Backups contain your records
            as plain text; keep them in a private location.
          </p>
        </section>
      {/if}
      <footer>
        <span>Alphalist workspace</span><span>
          Stored locally. Ready when you are.
        </span>
      </footer>
    </div>
  </div>
</div>
{#if toast}<div class="toast" role="status">
    <CheckCircle size={18} />{toast}
  </div>{/if}

<dialog
  class="taxmate-native-modal taxmate-modal-panel alphalist-dialog"
  aria-labelledby="alphalist-dialog-title"
  bind:this={dialog}
  oncancel={(event) => {
    if (busy) { event.preventDefault(); return; }
    modal = "";
    modalError = "";
  }}
>
  <form data-record-editor onsubmit={saveModal}>
    <div class="taxmate-modal-heading">
      <h2 id="alphalist-dialog-title" class="taxmate-modal-title">
        {modal === "profile"
          ? profileDraft.id
            ? "Edit withholding agent"
            : "Add withholding agent"
          : modal === "filing"
            ? "Create a filing"
            : modal === "entry"
              ? entryDraft.id
                ? "Edit record"
                : "Add record"
              : modal === "recipient"
                ? "Recipient details"
                : modal === "delete"
                  ? "Confirm deletion"
                  : modal === "official-return" && officialReturn
                    ? `BIR Form ${returnNames[officialReturn]}`
                  : modal === "import" || modal === "directory"
                    ? "Review import"
                    : "Restore workspace"}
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
      {#if modalError}<div class="alert error" role="alert">
          <DangerCircle size={18} />
          <div class="preserve-lines">{modalError}</div>
        </div>{/if}
      {#if modal === "official-return" && officialPeriod && filing}
        <div class="form-fields">
          <p class="span-two"><span data-record-text>{agent(filing)?.name}</span> · {officialPeriod.label} · {filing.amended ? "Amended" : "Original"}</p>
          {#if officialPeriod.frequency === "year"}
            <p class="span-two">The PDF includes the agent and return year. Enter the remittances, payment references and adjustments from your filed returns and receipts.</p>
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
            <p class="span-two">Review the computation, complete remittances and penalties, and sign the return. The DAT attachment is exported separately.</p>
          {/if}
        </div>
      {:else if modal === "profile"}
        <div class="form-fields">
          <label class="span-two">
            Classification<select bind:value={profileDraft.classification}>
              <option value="N">Non-individual / business</option><option
                value="I"
              >
                Individual
              </option>
            </select>
          </label>{#if profileDraft.classification === "N"}<label
              class="span-two"
            >
              Registered name<input
                required
                maxlength="120"
                bind:value={profileDraft.name}
                placeholder="Registered business name"
              />
            </label>{:else}<label>
              Last name<input required bind:value={profileDraft.lastName} />
            </label><label>
              First name<input required bind:value={profileDraft.firstName} />
            </label><label>
              Middle name<input bind:value={profileDraft.middleName} />
            </label>{/if}<label>
            TIN<input
              required
              inputmode="numeric"
              maxlength="11"
              bind:value={profileDraft.tin}
              readonly={!!profileDraft.id}
              placeholder="123456789"
            />
          </label><label>
            Branch code<input
              required
              inputmode="numeric"
              maxlength="5"
              bind:value={profileDraft.branch}
              readonly={!!profileDraft.id}
            />
          </label><label>
            RDO code<input
              required
              inputmode="numeric"
              maxlength="3"
              bind:value={profileDraft.rdo}
              placeholder="000"
              list="district-codes"
            />
            <datalist id="district-codes">
              {#each districtCodes as [code, name]}<option value={code} label={name}></option>{/each}
            </datalist>
          </label><label>
            Telephone<input maxlength="30" bind:value={profileDraft.phone} />
          </label><label class="span-two">
            Registered address<textarea
              rows="2"
              maxlength="300"
              bind:value={profileDraft.address}></textarea>
          </label><label class="span-two">
            Authorized representative / signatory<input
              maxlength="120"
              bind:value={profileDraft.signatory}
            />
          </label>
        </div>
      {:else if modal === "filing"}
        <div class="form-fields">
          <label class="span-two">
            Withholding agent<select bind:value={filingDraft.profileId}>
              {#each data.profiles as p}<option value={p.id}>
                  {formatRecordLabel(p.name)}
                </option>{/each}
            </select>
          </label><label class="span-two">
            Form<select
              bind:value={filingDraft.form}
              onchange={() => (filingDraft.month = 12)}
            >
              {#each forms as f}<option value={f.id}>
                  {f.id} · {f.title}
                </option>{/each}
            </select>
          </label>{#if filingDraft.form === "SAWT"}<label class="span-two">
              Return form<select bind:value={filingDraft.sawtReturn} required>
                <option value={undefined} disabled>Select return form</option>
                {#each sawtReturns as code}<option value={code}>
                    {code}
                  </option>{/each}
              </select>
            </label>{/if}<label>
            Year<input
              type="number"
              min="1900"
              max="2100"
              required
              bind:value={filingDraft.year}
            />
          </label>
          {#if formFor(filingDraft).period === "quarter"}
            {@const endMonth = Math.ceil(filingDraft.month / 3) * 3}
            <label>
              Quarter
              <select
                value={endMonth}
                onchange={(event) =>
                  (filingDraft.month = Number(event.currentTarget.value))}
              >
                {#each [3, 6, 9, 12] as month}<option value={month}>
                    Q{month / 3}
                  </option>{/each}
              </select>
            </label>
            <label>
              Return month
              <select bind:value={filingDraft.month}>
                {#each [endMonth - 2, endMonth - 1, endMonth] as month}<option
                    value={month}
                  >
                    {new Date(2026, month - 1, 1).toLocaleString("en", {
                      month: "long",
                    })}
                  </option>{/each}
              </select>
            </label>
          {:else if formFor(filingDraft).period === "month"}
            <label>
              Month
              <select bind:value={filingDraft.month}>
                {#each Array.from({ length: 12 }, (_, index) => index + 1) as month}<option
                    value={month}
                  >
                    {new Date(2026, month - 1, 1).toLocaleString("en", {
                      month: "long",
                    })}
                  </option>{/each}
              </select>
            </label>
          {/if}
          <label class="checkbox-label span-two">
            <input type="checkbox" bind:checked={filingDraft.amended} />Amended
            return
          </label>
        </div>
      {:else if modal === "entry" && filing && form}
        <div class="form-fields">
          <label class="span-two">
            Schedule<select bind:value={entryDraft.schedule}>
              {#each form.schedules as s}<option value={s.id}>
                  {s.id} · {s.title}
                </option>{/each}
            </select>
          </label><label class="span-two">
            Fill from TIN library<select onchange={useRecipient}>
              <option value="">
                Choose a saved recipient…
              </option>{#each data.recipients as r}<option value={r.id}>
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
          {#each section.groups as group}
            <div class="entry-field-group">
              {#if group.title}<h4>{group.title}</h4>{/if}
              <div class="form-fields">
              {#each group.fields as field}
                <label class:span-two={field.key === "registered_name"}>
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
              class:entry-additional={!collapsibleCompensation}
              class:entry-compensation={collapsibleCompensation}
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
            {#each atcCodes as [code, description]}<option value={code} label={description}></option>{/each}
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
      {:else if modal === "recipient"}<div class="form-fields">
          {#each recipientFields as field}<label
              class:span-two={field.key === "registered_name"}
            >
              {field.label}<input
                maxlength={field.maxLength}
                bind:value={entryValues[field.key]}
              />
            </label>{/each}
        </div>
        <h3 class="form-section">Certificate details</h3>
        <div class="form-fields">
          <label class="span-two">Registered address<input maxlength="120" bind:value={entryValues.certificate_address} /></label>
          <label>Date of birth<input type="date" bind:value={entryValues.certificate_birth_date} /></label>
        </div>
        <p class="subtle">
          Editing the library does not change records already saved in filings.
        </p>
      {:else if modal === "delete"}<div class="confirmation">
          <div class="empty-icon danger-text"><TrashBin size={27} /></div>
          <h3>
            Delete this {deleteType === "profile"
              ? "withholding agent"
              : deleteType}?
          </h3>
          <p>
            {deleteType === "profile"
              ? "This also removes all of the agent’s filings and their records."
              : deleteType === "filing"
                ? "This also removes every record in this filing."
                : "This removes the selected item from this workspace."} This cannot
            be undone.
          </p>
        </div>
      {:else if modal === "import"}<div class="confirmation">
          <div class="empty-icon"><Upload size={27} /></div>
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
      {:else if modal === "directory" && pendingDirectory}
        <div class="confirmation">
          <div class="empty-icon"><Upload size={27} /></div>
          <h3>{pendingDirectory.items.length} {pendingDirectory.type} ready to import</h3>
          <p>Existing TIN and branch combinations are skipped.</p>
        </div>
      {:else if modal === "restore" && pendingRestore}<div class="confirmation">
          <div class="empty-icon"><FolderOpen size={27} /></div>
          <h3>Replace this workspace?</h3>
          <p>
            This backup contains {pendingRestore.profiles.length} agents, {pendingRestore
              .filings.length} filings, and {pendingRestore.entries.length} records.
          </p>
          <p>
            Alphalist filings and records will be replaced. Shared taxpayer
            profiles and TIN Library edits are kept. Export a backup first if
            you need to keep the current filings.
          </p>
        </div>{/if}
    </div>
    <div class="taxmate-modal-footer">
      <button
        class="secondary taxmate-modal-action taxmate-modal-cancel"
        type="button"
        disabled={busy}
        onclick={closeModal}
      >
        Cancel
      </button><button
        class:taxmate-destructive-action={modal === "delete" || modal === "restore"}
        class="primary taxmate-modal-action"
        disabled={busy || (modal === "official-return" && (
          (prefillReturn && !!officialPeriod?.missing.length && !inactiveReturnMonths) ||
          (prefillReturn && filing?.form === "1601FQ" && !noReturnTreaty)
        ))}
      >
        {busy
          ? "Saving…"
          : modal === "delete"
            ? "Delete permanently"
            : modal === "import"
              ? "Import records"
              : modal === "directory"
                ? "Import entries"
              : modal === "restore"
                ? "Replace workspace"
                : modal === "official-return"
                  ? "Save return PDF"
                : modal === "filing"
                  ? "Create filing"
                  : "Save"}
      </button>
    </div>
  </form>
</dialog>
{/if}

</div></Page>

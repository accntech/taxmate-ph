<script lang="ts">
  import { formatRecordLabel } from '$lib/settings.svelte';
  import { invoke } from "@tauri-apps/api/core";
  import Download from "@solar-icons/svelte-v2/linear/download";
  import FileSpreadsheet from "@solar-icons/svelte-v2/linear/file-spreadsheet";
  import { archiveTabs, archiveTaxes, archivedSelection, archivedSources, archiveTemplateNames } from "./lib/archive-filings";
  import type { ArchiveTab, ArchiveTemplate } from "./lib/archived-workbook";
  import { archivedExcelMaps } from "./lib/archived-excel-maps";
  import { cents, displayName, filingLabel, parseCsv, type Workspace } from "./lib/domain";
  import { download, upload, uploadBytes } from "./lib/storage";
  import {
    exportLegacyCfDat, legacyCfCsvTemplate, legacyCfFromSaved, legacyCfSchedules,
    readLegacyCfCsv, readLegacyCfDbf, type LegacyCfRecord, type LegacyCfSchedule,
  } from "./lib/legacy-cf";
  import { legacyCfTextColumn } from "./lib/legacy-cf-layouts";

  let { workspace, windows }: { workspace: Workspace; windows: boolean } = $props();
  let template = $state<ArchiveTemplate>("1604cf");
  let selectionId = $state("");
  let regularRates = $state(false);
  let profileId = $state("");
  let year = $state(2017);
  let amended = $state(false);
  let oldHeader = $state(false);
  let sheets = $state(0);
  let schedule = $state<LegacyCfSchedule>("D5");
  let pending = $state<Record<string, LegacyCfRecord[]>>({});
  let compensationId = $state("");
  let finalId = $state("");
  let classifications = $state<Record<string, LegacyCfSchedule>>({});
  let task = $state("");
  let workbookStatus = $state("");
  let datStatus = $state("");
  let workbookError = $state("");
  let datError = $state("");

  const matchingFilings = $derived(archivedSources(template, workspace.filings));
  const chosenFiling = $derived(matchingFilings.find((filing) => filing.id === selectionId) ?? matchingFilings[0]);
  const selectedFilings = $derived(chosenFiling
    ? archivedSelection(template, chosenFiling, workspace.filings) : []);
  const chosenProfile = $derived(workspace.profiles.find((profile) => profile.id === profileId) ?? workspace.profiles[0]);
  const batchKey = $derived(`${chosenProfile?.id ?? ""}/${year}/${amended}`);
  const staged = $derived(pending[batchKey] ?? []);
  const annualFilings = $derived(workspace.filings.filter((filing) =>
    filing.profileId === chosenProfile?.id && filing.year === year && filing.amended === amended &&
    (filing.form === "1604C" || filing.form === "1604F")));
  const compensation = $derived(annualFilings.find((filing) => filing.id === compensationId && filing.form === "1604C"));
  const finalWithholding = $derived(annualFilings.find((filing) => filing.id === finalId && filing.form === "1604F"));
  const employees = $derived(workspace.entries.filter((entry) => entry.filingId === compensation?.id && entry.schedule === "D1"));

  const scheduleLabels: Record<LegacyCfSchedule, string> = {
    D5: "5 · Final-tax payees",
    D6: "6 · Fringe benefits",
    "D7.1": "7.1 · Employees terminated before December 31",
    "D7.2": "7.2 · Compensation exempt from withholding",
    "D7.3": "7.3 · Employees with no previous employer",
    "D7.4": "7.4 · Employees with a previous employer",
    "D7.5": "7.5 · Minimum wage earners",
  };

  const filingName = (filing: Workspace["filings"][number]) =>
    `${filing.form} · ${filingLabel(filing)} · ${filing.amended ? "Amended" : "Original"} · ${formatRecordLabel(workspace.profiles.find((agent) => agent.id === filing.profileId)?.name ?? "")}`;

  async function run(section: "workbook" | "DAT", operation: () => Promise<string | void>) {
    if (task) return;
    task = section;
    if (section === "workbook") workbookStatus = workbookError = "";
    else datStatus = datError = "";
    try {
      const status = await operation();
      if (section === "workbook") workbookStatus = status ?? "";
      else datStatus = status ?? "";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (section === "workbook") workbookError = message;
      else datError = message;
    } finally {
      task = "";
    }
  }

  async function copyTemplate() {
    const bytes = await invoke<ArrayBuffer>("alphalist_legacy_template", { name: template });
    if (await download(`${template}.xlt`, new Uint8Array(bytes))) return "Original Excel template saved.";
  }

  async function exportWorkbook() {
    if (!chosenFiling) return;
    const filing = chosenFiling;
    const profile = workspace.profiles.find((item) => item.id === filing.profileId);
    if (!profile) throw new Error("Choose a filing with a saved withholding agent.");
    const filings = selectedFilings;
    const { fillArchivedWorkbook } = await import("./lib/archived-workbook");
    const monthly = !!archivedExcelMaps[template].month;
    const amounts = monthly && (template !== "1601f" || regularRates) ? archiveTaxes(filings, workspace) : undefined;
    const period = { year: filing.year, month: monthly ? filing.month : undefined, amended: filing.amended };
    const bytes = await fillArchivedWorkbook(template, profile, period, archiveTabs(filings, workspace.entries), amounts);
    const month = monthly ? `-${String(filing.month).padStart(2, "0")}` : "";
    const suffix = filing.amended ? "-amended" : "";
    if (await download(`${template.toUpperCase()}-${profile.tin}${profile.branch}-${filing.year}${month}${suffix}.xlsx`, bytes)) {
      const slots = archivedExcelMaps[template].calculation;
      return slots && amounts && amounts.length > slots.lastRow - slots.firstRow + 1
        ? "Workbook saved. The full calculation is on the Tax computation tab."
        : "Filled Excel workbook saved.";
    }
  }

  function stage(batch: LegacyCfRecord[], replaced: LegacyCfSchedule[] = [...new Set(batch.map((row) => row.schedule))]) {
    pending[batchKey] = [...staged.filter((row) => !replaced.includes(row.schedule)), ...batch];
    return `${batch.length} historical records loaded. ${pending[batchKey].length} ready to export.`;
  }

  async function importCsv() {
    const target = schedule;
    const file = await upload(".csv");
    if (file === null) return;
    return stage(readLegacyCfCsv(target, file), [target]);
  }

  async function importDbf() {
    if (!chosenProfile || !year) return;
    const file = await uploadBytes({ name: "Alphalist DBF table", extensions: ["dbf"] });
    if (!file) return;
    return stage(readLegacyCfDbf(chosenProfile, year, file));
  }

  async function loadSaved() {
    const batch: LegacyCfRecord[] = [];
    const replaced: LegacyCfSchedule[] = [];
    if (compensation) {
      batch.push(...legacyCfFromSaved(compensation, workspace.entries.filter((entry) =>
        entry.filingId === compensation?.id), classifications));
      replaced.push("D7.1", "D7.2", "D7.3", "D7.4", "D7.5");
    }
    if (finalWithholding) {
      batch.push(...legacyCfFromSaved(finalWithholding, workspace.entries.filter((entry) =>
        entry.filingId === finalWithholding?.id && entry.schedule !== "D6")));
      replaced.push("D5", "D6");
    }
    if (!batch.length) throw new Error("The selected filings have no matching historical schedules.");
    return stage(batch, replaced);
  }

  async function saveHistoricalDat() {
    if (!chosenProfile || !year) return;
    const { filename, text } = exportLegacyCfDat(chosenProfile, {
      year,
      amended,
      sheets,
      header: oldHeader ? "data-entry" : "published",
    }, staged);
    if (await download(filename, text)) return `Historical 1604-CF DAT saved with ${staged.length} records.`;
  }

  async function saveHistoricalWorkbook() {
    if (!chosenProfile || !year) return;
    const { fillArchivedWorkbook } = await import("./lib/archived-workbook");
    const tabs: ArchiveTab[] = legacyCfSchedules.flatMap((code) => {
      const records = staged.filter((row) => row.schedule === code);
      if (!records.length) return [];
      const fields = parseCsv(legacyCfCsvTemplate(code))[0].slice(1);
      return [{
        name: `Schedule ${code.slice(1)}`,
        columns: fields.map((field) => ({ tin: "TIN", atc_code: "ATC", branch_code: "Branch code" })[field] ?? field.replaceAll("_", " ")),
        rows: records.map((row) => fields.map((field) => {
          const value = row.values[field];
          if (!value) return null;
          return legacyCfTextColumn(field) ? value : cents(value) / 100;
        })),
      }];
    });
    const bytes = await fillArchivedWorkbook("1604cf", chosenProfile, { year, amended }, tabs);
    if (await download(`1604-CF-${chosenProfile.tin}${chosenProfile.branch}-${year}${amended ? "-amended" : ""}.xlsx`, bytes))
      return "Historical 1604-CF workbook saved.";
  }
</script>

<section class="panel archive-tool">
  <h2><FileSpreadsheet size={21} />Archived Excel templates</h2>
  <p>Fill the original return layout and add the selected filing’s records on separate Excel tabs.</p>
  <fieldset disabled={!!task}>
    <div class="form-fields">
      <label>
        Template
        <select bind:value={template} onchange={() => { workbookStatus = workbookError = ""; regularRates = false; }}>
          {#each Object.entries(archiveTemplateNames) as [id, title]}
            <option value={id}>{title}</option>
          {/each}
        </select>
      </label>
      <label>
        Source filing
        <select value={chosenFiling?.id ?? ""} onchange={(event) => (selectionId = event.currentTarget.value)}>
          {#if !chosenFiling}<option value="">No matching saved filing</option>{/if}
          {#each matchingFilings as filing (filing.id)}<option value={filing.id}>{filingName(filing)}</option>{/each}
        </select>
      </label>
      {#if selectedFilings.length > 1}
        <p class="span-two">Includes {selectedFilings.map((filing) => filing.form).join(" and ")} for the same agent, period and revision.</p>
      {/if}
      {#if template === "1601f"}
        <label class="checkbox-label span-two">
          <input type="checkbox" bind:checked={regularRates} />
          Fill the regular-rate computation. All selected payment rows qualify for regular rates.
        </label>
      {/if}
    </div>
    <div class="actions">
      <button class="primary" disabled={!chosenFiling} onclick={() => run("workbook", exportWorkbook)}>
        <Download size={16} />Save filled workbook
      </button>
      {#if windows}
        <button class="secondary" onclick={() => run("workbook", copyTemplate)}>Save blank original</button>
      {/if}
    </div>
  </fieldset>
  {#if workbookError}<p class="alert error" role="alert">{workbookError}</p>{/if}
  {#if workbookStatus}<p role="status">{workbookStatus}</p>{/if}
  {#if task === "workbook"}<p role="status">Preparing workbook…</p>{/if}
</section>

<section class="panel archive-tool">
  <h2><FileSpreadsheet size={21} />Historical 1604-CF</h2>
  <p>Load historical schedules to produce the combined DAT and a filled 1604-CF workbook.</p>
  <fieldset disabled={!!task}>
    <div class="form-fields">
      <label>
        Withholding agent
        <select value={chosenProfile?.id ?? ""} onchange={(event) => (profileId = event.currentTarget.value)}>
          {#if !chosenProfile}<option value="">Add a withholding agent first</option>{/if}
          {#each workspace.profiles as profile (profile.id)}<option value={profile.id}>{formatRecordLabel(profile.name)}</option>{/each}
        </select>
      </label>
      <label>Historical return year<input type="number" min="1900" max="2100" bind:value={year} /></label>
      <label class="checkbox-label">
        <input type="checkbox" bind:checked={amended} />
        Amended return
      </label>
      <label class="checkbox-label">
        <input type="checkbox" bind:checked={oldHeader} />
        Use the original Data Entry header
      </label>
      {#if oldHeader}
        <label>Sheets attached<input type="number" min="0" max="999" bind:value={sheets} /></label>
      {/if}
    </div>
    <div class="form-fields archive-input">
      <label>
        Historical schedule
        <select bind:value={schedule}>
          {#each legacyCfSchedules as item}<option value={item}>{scheduleLabels[item]}</option>{/each}
        </select>
      </label>
      <div class="actions">
        <button class="secondary" onclick={() => run("DAT", async () => {
          await download(`1604-CF-${schedule}.csv`, legacyCfCsvTemplate(schedule));
        })}>CSV template</button>
        <button class="secondary" disabled={!chosenProfile || !year} onclick={() => run("DAT", importCsv)}>Load schedule CSV</button>
        <button class="secondary" disabled={!chosenProfile || !year} onclick={() => run("DAT", importDbf)}>Load ALPHADTL.DBF</button>
      </div>
    </div>
    {#if annualFilings.length}
      <details class="archive-input">
        <summary>Use saved annual records</summary>
        <div class="form-fields">
          <label>1604-C source
            <select value={compensation?.id ?? ""} onchange={(event) => (compensationId = event.currentTarget.value)}>
              <option value="">Choose compensation filing</option>
              {#each annualFilings.filter((filing) => filing.form === "1604C") as filing (filing.id)}
                <option value={filing.id}>{filingName(filing)}</option>
              {/each}
            </select>
          </label>
          <label>1604-F source
            <select value={finalWithholding?.id ?? ""} onchange={(event) => (finalId = event.currentTarget.value)}>
              <option value="">Choose final withholding filing</option>
              {#each annualFilings.filter((filing) => filing.form === "1604F") as filing (filing.id)}
                <option value={filing.id}>{filingName(filing)}</option>
              {/each}
            </select>
          </label>
          {#each employees as entry (entry.id)}
            <label class="span-two">
              {displayName(entry.values)} · {entry.values.tin}
              <select bind:value={classifications[entry.id]}>
                <option value={undefined}>Choose historical compensation schedule</option>
                {#each legacyCfSchedules.slice(2, 6) as item}<option value={item}>{scheduleLabels[item]}</option>{/each}
              </select>
            </label>
          {/each}
        </div>
        {#if finalWithholding}<p>Includes final-tax payees and fringe benefits. The exempt-payee schedule belongs to the separate 1604-F format.</p>{/if}
        <button class="secondary archive-input" disabled={!compensation && !finalWithholding || employees.some((entry) => !classifications[entry.id])}
          onclick={() => run("DAT", loadSaved)}>Load selected annual schedules</button>
      </details>
    {/if}
    {#if staged.length}
      <p>{staged.length} records ready for {year}. Reloading a schedule replaces its staged records.</p>
      <ul>
        {#each legacyCfSchedules as item}
          {@const count = staged.filter((row) => row.schedule === item).length}
          {#if count}<li>{scheduleLabels[item]} · {count}</li>{/if}
        {/each}
      </ul>
    {/if}
    <div class="actions">
      <button class="primary" disabled={!staged.length} onclick={() => run("DAT", saveHistoricalDat)}><Download size={16} />Save 1604-CF DAT</button>
      <button class="secondary" disabled={!staged.length} onclick={() => run("DAT", saveHistoricalWorkbook)}>Save 1604-CF workbook</button>
    </div>
  </fieldset>
  {#if datError}<p class="alert error" role="alert">{datError}</p>{/if}
  {#if datStatus}<p role="status">{datStatus}</p>{/if}
  {#if task === "DAT"}<p role="status">Preparing historical export…</p>{/if}
</section>

<style>
  .archive-tool { padding: 1.25rem; margin: 1rem 0; }
  .archive-tool h2 { display: flex; align-items: center; gap: 0.65rem; margin: 0; }
  .archive-tool p { margin: 0.6rem 0 0.9rem; }
  .archive-tool fieldset { padding: 0; margin: 0; border: 0; min-inline-size: 0; }
  .archive-tool .actions { justify-content: flex-start; margin-top: 0.8rem; }
  .archive-tool select { width: 100%; }
  .archive-input { margin-top: 1rem; }
  details .form-fields { margin-top: 0.75rem; }
  summary { cursor: pointer; }
</style>

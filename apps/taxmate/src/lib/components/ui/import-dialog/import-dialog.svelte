<script
  lang="ts"
  generics="Preview extends ImportDialogPreview, Summary extends ImportDialogSummary"
>
  import { ErrorState } from "../error-state";
  import { FormMessage } from "../form-message";
  import type { Snippet } from "svelte";
  import { Icon as SolarIcon } from "../icon/base";

  import { glyphs } from "../glyphs";

  import { importDialog } from "./import-dialog.styles";

  import * as stylex from "@stylexjs/stylex";
  import { Button } from "../button/base";
  import type {
    ImportDialogCommitResult,
    ImportDialogFileInput,
    ImportDialogPreview,
    ImportDialogSummary,
    ImportDialogTemplateResult,
  } from ".";
  import { Dialog } from "../dialog/base";
  import { saveBlob, XLSX_MIME } from "./save-as";
  import { agentFileExport, agentFileImport, type AgentFileDelivery } from "#lib/agent-files.ts";
  import { isTauri } from "@tauri-apps/api/core";

  type Props = {
    open: boolean;
    title: string;
    description?: string;
    templateLabel?: string;
    duplicateNote?: string;
    otherFormats?: Snippet<[{ close: () => void }]>;
    formatImportLabel: (count: number) => string;
    downloadImportTemplate: () => Promise<ImportDialogTemplateResult | void>;
    exportImportTemplate?: (deliver: AgentFileDelivery) => Promise<void>;
    previewImport: (input: ImportDialogFileInput) => Promise<Preview>;
    commitImport: (
      input: ImportDialogFileInput,
    ) => Promise<ImportDialogCommitResult<Preview, Summary>>;
  };

  let {
    open = $bindable(false),
    title,
    description,
    templateLabel = "Download blank template",
    duplicateNote,
    otherFormats,
    formatImportLabel,
    downloadImportTemplate,
    exportImportTemplate,
    previewImport,
    commitImport,
  }: Props = $props();

  type Stage = "chooser" | "previewing" | "preview" | "committing" | "success";
  let stage = $state<Stage>("chooser");
  let file = $state<File | null>(null);
  let preview = $state<Preview | null>(null);
  let summary = $state<Summary | null>(null);
  let templateDownloading = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);
  let dragging = $state(false);
  let fileError = $state("");
  let templateError = $state("");
  let commitError = $state("");
  let previewChanged = $state(false);
  let operationVersion = 0;

  function reset() {
    operationVersion += 1;
    stage = "chooser";
    file = null;
    preview = null;
    summary = null;
    fileError = "";
    templateError = "";
    templateDownloading = false;
    commitError = "";
    previewChanged = false;
    dragging = false;
    if (fileInput) fileInput.value = "";
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
  }

  function closeDialog() {
    handleOpenChange(false);
    open = false;
  }

  async function handleTemplateDownload() {
    if (templateDownloading) return;
    const version = operationVersion;
    templateError = "";
    templateDownloading = true;
    try {
      const template = await downloadImportTemplate();
      if (open && version === operationVersion && template) {
        saveBlob(new Blob([template.buffer], { type: XLSX_MIME }), template.filename);
      }
    } catch {
      if (open && version === operationVersion) {
        templateError = "Could not download the template. Try again.";
      }
    } finally {
      if (version === operationVersion) templateDownloading = false;
    }
  }

  function isSpreadsheetFile(f: File): boolean {
    const name = f.name.toLowerCase();
    return name.endsWith(".xlsx") || name.endsWith(".xls");
  }

  async function ingestFile(f: File) {
    if (!isSpreadsheetFile(f)) {
      fileError = "Pick an .xlsx or .xls file.";
      if (fileInput) fileInput.value = "";
      return;
    }
    fileError = "";
    const version = operationVersion;
    file = f;
    stage = "previewing";
    try {
      const buffer = new Uint8Array(await f.arrayBuffer());
      if (!open || version !== operationVersion) return;
      const nextPreview = await previewImport({ buffer, filename: f.name });
      if (!open || version !== operationVersion) return;
      preview = nextPreview;
      stage = "preview";
    } catch {
      if (!open || version !== operationVersion) return;
      file = null;
      if (fileInput) fileInput.value = "";
      fileError = "Could not read spreadsheet. Choose the file again to retry.";
      stage = "chooser";
    }
  }

  async function handleFileChange(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const nextFile = input.files?.[0];
    if (!nextFile) return;
    await ingestFile(nextFile);
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    dragging = true;
  }

  function handleDragLeave() {
    dragging = false;
  }

  async function handleDrop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const nextFile = e.dataTransfer?.files?.[0];
    if (!nextFile) return;
    await ingestFile(nextFile);
  }

  function openFilePicker() {
    fileInput?.click();
  }

  function applyCommitResult(
    result: ImportDialogCommitResult<Preview, Summary>,
  ) {
    if (result.kind === "committed") {
      summary = result.summary;
      stage = "success";
      return;
    }
    preview = result.preview;
    stage = "preview";
    previewChanged = true;
  }

  async function runCommit(currentFile: File) {
    const version = operationVersion;
    commitError = "";
    previewChanged = false;
    stage = "committing";
    try {
      const buffer = new Uint8Array(await currentFile.arrayBuffer());
      const result = await commitImport({ buffer, filename: currentFile.name });
      if (!open || version !== operationVersion) return;
      applyCommitResult(result);
    } catch (error) {
      if (!open || version !== operationVersion) return;
      commitError = error instanceof Error ? error.message : "Could not import. Try again.";
      stage = "preview";
    }
  }

  async function handleCommit() {
    const currentFile = file;
    if (!currentFile) return;
    if (!preview?.canImport) return;
    await runCommit(currentFile);
  }

  function handleLogDownload() {
    if (summary?.log === undefined) return;
    saveBlob(new Blob([summary.log], { type: "text/plain" }), summary.filename);
  }

  function handlePickAnother() {
    preview = null;
    commitError = "";
    previewChanged = false;
    file = null;
    if (fileInput) fileInput.value = "";
    stage = "chooser";
  }
</script>

<Dialog
  bind:open
  size="lg"
  class="excel-import-dialog-panel"
  {title}
  {description}
  closedByBackdrop={stage !== "committing"}
  closedByEscape={stage !== "committing"}
  scrollBody
  onOpenChange={handleOpenChange}
>
  <input
    bind:this={fileInput}
    type="file"
    accept=".xlsx,.xls"
    class={[stylex.attrs(importDialog.fileInput).class]}
    onchange={handleFileChange}
    aria-hidden="true"
    tabindex="-1"
  />

  {#if templateError && stage !== "success"}
    <ErrorState variant="inline" description={templateError} />
  {/if}

  {#if stage === "chooser"}
    <div class={[stylex.attrs(importDialog.stage, importDialog.chooser).class]}>
      <Button
        type="button"
        size="normal"
        variant="outlined"
        onclick={openFilePicker}
        ondragover={handleDragOver}
        ondragleave={handleDragLeave}
        ondrop={handleDrop}
        sx={[importDialog.dropzone, dragging ? importDialog.dragging : null]}
        class="excel-import-dropzone"
        aria-label="Choose .xlsx or .xls file"
        data-agent-native-dialog
        {@attach agentFileImport(ingestFile)}
      >
        <span
          data-icon
          class={[stylex.attrs([importDialog.uploadIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.uploadSquare} /></span
        >
        <span class={[stylex.attrs(importDialog.title).class]}>
          {dragging ? "Drop to import" : "Choose .xlsx or .xls file"}
        </span>
        <span class={[stylex.attrs(importDialog.hint).class]}
          >or drag and drop here</span
        >
      </Button>

      {#if fileError}
        <ErrorState variant="inline" description={fileError} />
      {/if}

      <div class={[stylex.attrs(importDialog.templateRow).class]}>
        <Button
          type="button"
          size="compact"
          variant="ghost"
          onclick={handleTemplateDownload}
          data-agent-native-dialog={exportImportTemplate && isTauri() ? '' : undefined}
          {@attach agentFileExport(exportImportTemplate)}
          disabled={templateDownloading}
          sx={importDialog.templateButton}
        >
          {#if templateDownloading}
            <span
              class={[stylex.attrs(importDialog.templateSpinner).class]}
              aria-hidden="true"
            ></span>
            <span>Downloading template...</span>
          {:else}
            <span
              data-icon
              class={[stylex.attrs([importDialog.actionIcon]).class]}
              aria-hidden="true"><SolarIcon icon={glyphs.download} /></span
            >
            <span>{templateLabel}</span>
          {/if}
        </Button>
        {#if duplicateNote}
          <span class={[stylex.attrs(importDialog.duplicateNote).class]}>{duplicateNote}</span>
        {/if}
      </div>
      {@render otherFormats?.({ close: closeDialog })}
    </div>
  {:else if stage === "previewing"}
    <div class={[stylex.attrs(importDialog.pending).class]} role="status">
      <span
        class={[stylex.attrs(importDialog.spinner).class]}
        aria-hidden="true"
      ></span>
      <span>Reading {file?.name}...</span>
    </div>
  {:else if stage === "preview" && preview}
    <div class={[stylex.attrs(importDialog.stage).class]}>
      <div class={[stylex.attrs(importDialog.fileSummary).class]} data-taxmate-agent-read="Spreadsheet preview file">
        <span
          data-icon
          class={[stylex.attrs([importDialog.fileIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.document} /></span
        >
        <span class={[stylex.attrs(importDialog.filename).class]}
          >{file?.name}</span
        >
        <span class={[stylex.attrs(importDialog.rowCount).class]}>
          {preview.totalRows} row{preview.totalRows === 1 ? "" : "s"}
        </span>
      </div>

      {#if previewChanged}
        <FormMessage message="Spreadsheet has new issues since preview. Review and try again." />
      {/if}
      {#if preview.errors.length > 0}
        <ErrorState variant="inline" title={`Review ${preview.errors.length} import error${preview.errors.length === 1 ? "" : "s"}`}>
          <ul
            class={[stylex.attrs(importDialog.errorList).class, "error-list"]}
          >
            {#each preview.errors as e (e.rowNumber + ":" + e.field + ":" + e.message)}
              <li class={[stylex.attrs(importDialog.errorRow).class]}>
                <span class={[stylex.attrs(importDialog.errorRowNumber).class]}>
                  Row {e.rowNumber}
                </span>
                <span class={[stylex.attrs(importDialog.errorField).class]}>
                  {e.field}
                </span>
                <span class={[stylex.attrs(importDialog.errorMessage).class]}
                  >{e.message}</span
                >
              </li>
            {/each}
          </ul>
        </ErrorState>
      {:else if duplicateNote && preview.willCreate === 0}
        <div class={[stylex.attrs(importDialog.duplicateNotice).class]} data-taxmate-agent-read="Spreadsheet duplicate rows">
          Nothing new to import - all {preview.willSkipDuplicate} row{preview.willSkipDuplicate ===
          1
            ? ""
            : "s"} already exist.
        </div>
      {:else}
        <div class={[stylex.attrs(importDialog.stats).class]} data-taxmate-agent-read="Spreadsheet import totals">
          <div class={[stylex.attrs(importDialog.stat).class]}>
            <div class={[stylex.attrs(importDialog.statLabel).class]}>
              Will create
            </div>
            <div class={[stylex.attrs(importDialog.createdCount).class]}>
              {preview.willCreate}
            </div>
          </div>
          {#if duplicateNote}
            <div class={[stylex.attrs(importDialog.stat).class]}>
              <div class={[stylex.attrs(importDialog.statLabel).class]}>
                Skip duplicate
              </div>
              <div class={[stylex.attrs(importDialog.duplicateCount).class]}>
                {preview.willSkipDuplicate}
              </div>
            </div>
          {/if}
        </div>
      {/if}

      {#if commitError}
        <ErrorState variant="inline" description={commitError} />
      {/if}
      <div class={[stylex.attrs(importDialog.previewActions).class]}>
        <Button
          type="button"
          size="normal"
          variant="outlined"
          onclick={handlePickAnother}
        >
          Pick another
        </Button>
        <Button
          type="button"
          size="normal"
          variant="accent-soft"
          onclick={handleCommit}
          disabled={!preview.canImport}
        >
          <span
            data-icon
            class={[stylex.attrs([importDialog.actionIcon]).class]}
            aria-hidden="true"><SolarIcon icon={glyphs.upload} /></span
          >
          <span>{formatImportLabel(preview.willCreate)}</span>
        </Button>
      </div>
    </div>
  {:else if stage === "committing"}
    <div class={[stylex.attrs(importDialog.pending).class]} role="status">
      <span
        class={[stylex.attrs(importDialog.spinner).class]}
        aria-hidden="true"
      ></span>
      <span>Importing...</span>
    </div>
  {:else if stage === "success" && summary}
    <div class={[stylex.attrs(importDialog.success).class]}>
      <div class={[stylex.attrs(importDialog.successSummary).class]}>
        <span
          class={[stylex.attrs(importDialog.successBadge).class]}
          aria-hidden="true"
        >
          <span
            data-icon
            class={[stylex.attrs([importDialog.successIcon]).class]}
            ><SolarIcon icon={glyphs.doubleCheck} /></span
          >
        </span>
        <div class={[stylex.attrs(importDialog.successCopy).class]} data-taxmate-agent-read="Spreadsheet import receipt">
          <div class={[stylex.attrs(importDialog.title).class]}>
            Import complete
          </div>
          <div class={[stylex.attrs(importDialog.successFilename).class]}>
            {summary.filename}
          </div>
        </div>
      </div>

      <div class={[stylex.attrs(importDialog.stats).class]} data-taxmate-agent-read="Spreadsheet import result">
        <div class={[stylex.attrs(importDialog.stat).class]}>
          <div class={[stylex.attrs(importDialog.statLabel).class]}>
            Created
          </div>
          <div class={[stylex.attrs(importDialog.createdCount).class]}>
            {summary.created}
          </div>
        </div>
        {#if duplicateNote}
          <div class={[stylex.attrs(importDialog.stat).class]}>
            <div class={[stylex.attrs(importDialog.statLabel).class]}>
              Skipped
            </div>
            <div class={[stylex.attrs(importDialog.duplicateCount).class]}>
              {summary.skippedDuplicates}
            </div>
          </div>
        {/if}
      </div>

      <div class={[stylex.attrs(importDialog.successActions).class]}>
        {#if summary.log !== undefined}
          <Button
            type="button"
            size="normal"
            variant="outlined"
            onclick={handleLogDownload}
            {@attach agentFileExport(async deliver => {
              const result = summary;
              if (result?.log !== undefined) {
                const bytes = new Uint8Array(await new Blob([result.log]).arrayBuffer());
                deliver(result.filename, bytes);
              }
            })}
          >
            <span
              data-icon
              class={[stylex.attrs([importDialog.actionIcon]).class]}
              aria-hidden="true"><SolarIcon icon={glyphs.document} /></span
            >
            <span>Download log</span>
          </Button>
        {/if}
        <Button
          type="button"
          size="normal"
          variant="accent-soft"
          onclick={closeDialog}
        >
          Done
        </Button>
      </div>
    </div>
  {/if}
</Dialog>

<style>
  :global(dialog.taxmate-base-dialog:focus-visible:has(> .excel-import-dialog-panel)) {
    box-shadow: none;
  }

  @media (forced-colors: active) {
    :global(.excel-import-dropzone:focus-visible) {
      outline: 2px solid Highlight;
      outline-offset: 1px;
    }
  }

  @layer overrides {
    :where(.error-list > :global(:not(:last-child))) {
      --sx-divide-y-reverse: 0;
      border-bottom-style: var(--sx-border-style);
      border-top-style: var(--sx-border-style);
      border-top-width: calc(1px * var(--sx-divide-y-reverse));
      border-bottom-width: calc(1px * calc(1 - var(--sx-divide-y-reverse)));
      border-color: color-mix(in oklch, var(--danger) 18%, var(--border-soft));
    }
  }
</style>

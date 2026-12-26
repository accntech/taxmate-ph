<script lang="ts">
  import type { SavedTaxpayerProfile } from "#lib/tauri/profile-store.ts";
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import * as stylex from '@stylexjs/stylex';
	import { styles } from '#lib/ebirforms/taxpayer-directory.styles.ts';
  import { untrack } from "svelte";
  import { invalidate } from "$app/navigation";
  import type { PageProps } from "./$types";
  import { ebirformsListData } from "#lib/ebirforms/list-data.ts";
  import { resolve } from "$app/paths";
  import TaxpayerDeleteDialog from "#lib/ebirforms/taxpayer-delete-dialog.svelte";
  import TaxpayerRowMenu from "#lib/ebirforms/taxpayer-row-menu.svelte";
  import { buildTaxpayerRoute } from "#lib/apps/app-shell.ts";
  import { ebirformsWorkspace as workspace } from "#lib/ebirforms/ebirforms-workspace.svelte.ts";
  import { Button, ButtonLink, Page } from "#lib/components/ui/index.ts";
  import TaxpayerDirectory, { taxpayerDirectoryRow } from "#lib/ebirforms/taxpayer-directory.svelte";
  import AddCircle from "@solar-icons/svelte/linear/add-circle";

  let { data }: PageProps = $props();
  let taxpayerToDelete = $state<{ id: string; name: string; previous?: SavedTaxpayerProfile }>();
  let archivedNotice = $state<{ id: string; name: string } | null>(null);
  const archiveNoticeId = $props.id();
  const archivedIds = $derived(new Set(workspace.archivedTaxpayerIds));
  const rows = $derived(workspace.profiles.map(profile =>
    taxpayerDirectoryRow(profile, archivedIds.has(profile.id))
  ));

  $effect.pre(() => {
    const result = data.list.profileResult;
    untrack(() => workspace.applyTaxpayerProfiles(result));
  });

  async function retryDirectory() {
    await invalidate(ebirformsListData);
  }

  async function archiveProfile(id: string, name: string) {
    if (await workspace.archiveTaxpayerProfile(id)) archivedNotice = { id, name };
  }

  async function restoreProfile(id: string, name: string) {
    if (!await workspace.restoreTaxpayerProfile(id)) return;
    if (archivedNotice?.id === id) archivedNotice = null;
    workspace.statusMessage = `${name} restored.`;
  }

  function undoArchive() {
    if (archivedNotice) void restoreProfile(archivedNotice.id, archivedNotice.name);
  }

</script>

<svelte:head><title>Tax Returns</title></svelte:head>
<Page>
  <TaxpayerDirectory
    title="Tax Returns"
    description="Manage taxpayer profiles and tax returns. Select a taxpayer to open their tax returns."
    {rows}
    ready={data.list.profileResult.error === null}
    stateKey="taxpayers"
  >
    {#snippet newTaxpayer()}
      <ButtonLink href="/ebirforms/taxpayers/new">
        <AddCircle size={18} color="currentColor" />New taxpayer
      </ButtonLink>
    {/snippet}
    {#snippet taxpayerName(row)}
      <a
        data-taxmate-agent={row.name}
        class={stylex.attrs(styles.taxpayerLink).class}
        href={resolve("/ebirforms/taxpayers/[id]/forms", { id: row.id })}
      >{row.name}</a>
    {/snippet}
    {#snippet fallback()}
      {#if data.list.profileResult.error !== null}
        <ErrorState title="Could not load taxpayers" description={data.list.profileResult.error.message}
          onRetry={retryDirectory} technicalDetails={data.list.profileResult.error.details}>
          <p class={stylex.attrs(styles.description).class}>
            {workspace.hasLoadedProfiles
              ? "Previously loaded taxpayers are hidden until their saved records can be checked."
              : "No saved taxpayer records have been loaded."}
          </p>
        </ErrorState>
      {/if}
    {/snippet}
    {#snippet beforeTable()}
      {#if archivedNotice}
        <div
          class={stylex.attrs(styles.archiveNotice).class}
        >
          <p id={archiveNoticeId} role="status" class={stylex.attrs(styles.status).class}>
            {archivedNotice.name} archived. Saved forms retained.
          </p>
          <Button variant="secondary" size="sm" aria-describedby={archiveNoticeId} disabled={workspace.isPersisting} onclick={undoArchive}
            >Undo archive</Button
          >
        </div>
      {/if}
    {/snippet}
    {#snippet actions(row)}
      <TaxpayerRowMenu
        name={String(row.name)}
        openHref={resolve("/ebirforms/taxpayers/[id]/forms", { id: row.id })}
        checklistHref={resolve("/ebirforms/taxpayers/[id]/checklist", { id: row.id })}
        editHref={`${buildTaxpayerRoute(row.id)}/edit`}
        archived={row.status === "Archived"}
        onArchive={() => void archiveProfile(row.id, String(row.name))}
        onRestore={() => void restoreProfile(row.id, String(row.name))}
        onDelete={() => { taxpayerToDelete = { id: row.id, name: String(row.name), previous: $state.snapshot(workspace.profiles.find(profile => profile.id === row.id)) }; }}
      />
    {/snippet}
    {#snippet afterTable()}
      <p class={stylex.attrs(styles.footerNote).class} role="status" aria-live="polite">
        {data.list.storageError || workspace.statusMessage}
      </p>
    {/snippet}
  </TaxpayerDirectory>
</Page>
<TaxpayerDeleteDialog
  bind:taxpayer={taxpayerToDelete}
  onDeleted={(id) => { if (archivedNotice?.id === id) archivedNotice = null; }}
/>

<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { styles } from '$lib/ebirforms/taxpayer-directory.styles';
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import TaxpayerDeleteDialog from "$lib/ebirforms/taxpayer-delete-dialog.svelte";
  import TaxpayerRowMenu from "$lib/ebirforms/taxpayer-row-menu.svelte";
  import Icon from "$lib/components/ui/icon/icon.svelte";
  import { glyphs } from "$lib/components/ui/icons";
  import { buildTaxpayerRoute } from "$lib/apps/app-shell";
  import { ebirformsWorkspace as workspace } from "$lib/ebirforms/ebirforms-workspace.svelte";
  import { Button, ButtonLink, Page } from "$lib/components/ui";
  import TaxpayerDirectory, { taxpayerDirectoryRow } from "$lib/ebirforms/taxpayer-directory.svelte";
  import AddCircle from "@solar-icons/svelte/category/ui/Linear/AddCircle.svelte";

  let taxpayerToDelete = $state<{ id: string; name: string }>();
  let archivedNotice = $state<{ id: string; name: string } | null>(null);
  const rows = $derived(workspace.profiles.map(profile =>
    taxpayerDirectoryRow(profile, workspace.archivedTaxpayerIds.includes(profile.id))
  ));

  onMount(() => {
    void workspace.loadCreatedReturns();
    void workspace.loadTaxpayerProfiles();
  });

  async function archiveProfile(id: string, name: string) {
    if (await workspace.archiveTaxpayerProfile(id)) archivedNotice = { id, name };
  }

  async function undoArchive() {
    if (archivedNotice && await workspace.restoreTaxpayerProfile(archivedNotice.id))
      archivedNotice = null;
  }

</script>

<svelte:head><title>eBIRForms</title></svelte:head>
<Page size="full">
  <TaxpayerDirectory
    title="eBIRForms"
    description="Manage taxpayer profiles and tax returns. Select a taxpayer to open their tax returns."
    {rows}
    ready={workspace.profileLoadState === "loaded"}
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
      {#if workspace.profileLoadState === "error"}
        <section
          aria-labelledby="load-error-title"
          class={stylex.attrs(styles.loadError).class}
        >
          <div role="alert">
            <h2 id="load-error-title" class={stylex.attrs(styles.errorHeading).class}>
              Could not load taxpayers
            </h2>
            <p class={stylex.attrs(styles.errorDescription).class}>{workspace.profileLoadError}</p>
            <p class={stylex.attrs(styles.description).class}>
              {workspace.hasLoadedProfiles
                ? "Previously loaded taxpayers are hidden until their saved records can be checked."
                : "No saved taxpayer records have been loaded."}
            </p>
          </div>
          <Button class={stylex.attrs(styles.retryAction).class} onclick={() => void workspace.loadTaxpayerProfiles()}
            >Retry</Button
          >
          {#if workspace.profileLoadErrorDetails}
            <details class={stylex.attrs(styles.technicalDetails).class}>
              <summary class={stylex.attrs(styles.technicalSummary).class}>Technical details</summary>
              <p class={stylex.attrs(styles.technicalMessage).class}>
                {workspace.profileLoadErrorDetails}
              </p>
            </details>
          {/if}
        </section>
      {:else if workspace.profileLoadState !== "loaded"}
        <p
          role="status"
          class={stylex.attrs(styles.emptyState).class}
        >
          Loading taxpayers…
        </p>
      {/if}
    {/snippet}
    {#snippet beforeTable()}
      {#if archivedNotice}
        <div
          class={stylex.attrs(styles.archiveNotice).class}
        >
          <p role="status" class={stylex.attrs(styles.status).class}>
            {archivedNotice.name} archived. Hidden from Active taxpayers; saved forms
            retained.
          </p>
          <Button variant="secondary" size="sm" onclick={undoArchive}
            >Undo archive</Button
          >
        </div>
      {/if}
    {/snippet}
    {#snippet actions(row)}
      <ButtonLink
        href={`${buildTaxpayerRoute(row.id)}/edit`}
        size="sm"
        variant="secondary"
        aria-label={`Edit profile for ${row.name}`}
      >
        <span class="action-icon"><Icon icon={glyphs.pencil} /></span>Edit
      </ButtonLink>
      <TaxpayerRowMenu
        name={String(row.name)}
        archived={row.status === "Archived"}
        onArchive={() => void archiveProfile(row.id, String(row.name))}
        onRestore={() => void workspace.restoreTaxpayerProfile(row.id)}
        onDelete={() => { taxpayerToDelete = { id: row.id, name: String(row.name) }; }}
      />
    {/snippet}
    {#snippet afterTable()}
      <p class={stylex.attrs(styles.footerNote).class} role="status" aria-live="polite">
        {workspace.statusMessage}
      </p>
    {/snippet}
  </TaxpayerDirectory>
</Page>
<TaxpayerDeleteDialog
  bind:taxpayer={taxpayerToDelete}
  onDeleted={(id) => { if (archivedNotice?.id === id) archivedNotice = null; }}
/>

<style>
  .action-icon {
    display: block;
    flex: none;
    width: 1rem;
    height: 1rem;
  }
</style>

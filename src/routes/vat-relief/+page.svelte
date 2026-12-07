<script lang="ts">
  import * as stylex from '@stylexjs/stylex';
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import AddCircle from '@solar-icons/svelte/category/ui/Linear/AddCircle.svelte';
  import { Button, ButtonLink, Dialog, Page } from '$lib/components/ui';
  import Icon from '$lib/components/ui/icon/icon.svelte';
  import { glyphs } from '$lib/components/ui/icons';
  import TaxpayerDirectory, { taxpayerDirectoryRow } from '$lib/ebirforms/taxpayer-directory.svelte';
  import TaxpayerRowMenu from '$lib/ebirforms/taxpayer-row-menu.svelte';
  import { styles } from '$lib/ebirforms/taxpayer-directory.styles';
  import { ebirformsWorkspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
  import type { ReliefOwner } from '$lib/profiles/linked-taxpayers';
  import { formatTinValue } from '$lib/components/ui/tin-input/tin';
  import { createProfileStoreClient, formatProfileStoreError } from '$lib/tauri/profile-store';
  import { displayName } from '$lib/vat-relief/relief.js';
  import { vatListingsHref } from '$lib/vat-relief/routes';
  import { loadWorkspace } from '$lib/vat-relief/storage.js';

  type Directory = { owners: ReliefOwner[]; loading: boolean; error: string };

  let directory = $state.raw<Directory>({ owners: [], loading: true, error: '' });
  let metadataReady = $state(false);
  let taxpayerToDelete = $state<{ id: string; name: string }>();
  let deleting = $state(false);
  let deleteError = $state('');
  let taxpayerNotice = $state<{ id: string; name: string; action: 'archived' | 'restored' }>();
  let taxpayerActionError = $state('');
  let changingArchive = $state(false);
  const sharedProfiles = $derived(new Map(ebirformsWorkspace.profiles.map(profile => [profile.id, profile])));
  const archivedIds = $derived(new Set(ebirformsWorkspace.archivedTaxpayerIds));
  const rows = $derived(directory.owners.map(owner => {
    const profile = sharedProfiles.get(owner.id);
    if (profile) return taxpayerDirectoryRow(profile, archivedIds.has(owner.id));
    return {
      id: owner.id,
      name: displayName(owner),
      tin: formatTinValue(owner.tin + (owner.branch ?? '')),
      rdo: owner.rdo || '—',
      category: '—',
      email: '—',
      status: 'Historical'
    };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.tin.localeCompare(b.tin)));

  onMount(() => {
    void loadDirectory();
    void Promise.all([ebirformsWorkspace.loadTaxpayerProfiles(), ebirformsWorkspace.loadCreatedReturns()])
      .then(() => { metadataReady = true; });
  });
  beforeNavigate(navigation => {
    if (deleting) navigation.cancel();
  });

  async function loadDirectory() {
    directory = { owners: [], loading: true, error: '' };
    try {
      const data = await loadWorkspace();
      directory = { owners: data.owners, loading: false, error: '' };
    } catch (cause) {
      directory = { owners: [], loading: false, error: formatProfileStoreError(cause) };
    }
  }

  async function changeArchive(id: string, name: string, archived: boolean) {
    if (changingArchive) return;
    changingArchive = true;
    taxpayerActionError = '';
    try {
      const saved = archived
        ? await ebirformsWorkspace.archiveTaxpayerProfile(id)
        : await ebirformsWorkspace.restoreTaxpayerProfile(id);
      if (saved) taxpayerNotice = { id, name, action: archived ? 'archived' : 'restored' };
      else taxpayerActionError = `Could not ${archived ? 'archive' : 'restore'} ${name}. Try again.`;
    } finally {
      changingArchive = false;
    }
  }

  function undoArchive() {
    if (taxpayerNotice?.action === 'archived') void changeArchive(taxpayerNotice.id, taxpayerNotice.name, false);
  }

  async function deleteTaxpayer() {
    if (deleting || !taxpayerToDelete) return;
    deleting = true;
    deleteError = '';
    const id = taxpayerToDelete.id;
    try {
      await createProfileStoreClient().delete(id);
      ebirformsWorkspace.profiles = ebirformsWorkspace.profiles.filter(profile => profile.id !== id);
      if (taxpayerNotice?.id === id) taxpayerNotice = undefined;
      taxpayerToDelete = undefined;
      await loadDirectory();
    } catch (cause) {
      deleteError = formatProfileStoreError(cause);
    } finally {
      deleting = false;
    }
  }

</script>

<svelte:head><title>VAT Relief | TaxMate PH</title></svelte:head>
<Page size="full">
  <TaxpayerDirectory
    title="VAT Relief"
    description="Prepare monthly VAT listings for sales, purchases, importations, and nonresident services. Select a taxpayer to get started."
    {rows}
    ready={!directory.loading && !directory.error && metadataReady}
    stateKey="vat-relief-taxpayers"
  >
    {#snippet newTaxpayer()}
      <div class="directory-actions">
        <ButtonLink
          href={directory.loading || directory.error ? undefined : resolve('/vat-relief/taxpayers/new')}
          aria-disabled={directory.loading || !!directory.error}
        >
          <AddCircle size={18} color="currentColor" />New taxpayer
        </ButtonLink>
      </div>
    {/snippet}
    {#snippet taxpayerName(row)}
      <a href={vatListingsHref(row.id)} class={stylex.attrs(styles.taxpayerLink).class}>{row.name}</a>
    {/snippet}
    {#snippet actions(row)}
      <ButtonLink
        href={resolve('/vat-relief/taxpayers/[id]/edit', { id: row.id })}
        size="sm"
        variant="secondary"
        aria-label={`Edit profile for ${row.name} · ${row.tin}`}
      >
        <span class="action-icon"><Icon icon={glyphs.pencil} /></span>Edit
      </ButtonLink>
      {#if row.status !== 'Historical'}
        <TaxpayerRowMenu
          name={String(row.name)}
          archived={row.status === 'Archived'}
          onArchive={() => void changeArchive(row.id, String(row.name), true)}
          onRestore={() => void changeArchive(row.id, String(row.name), false)}
          onDelete={() => { taxpayerToDelete = { id: row.id, name: String(row.name) }; deleteError = ''; }}
        />
      {/if}
    {/snippet}
    {#snippet beforeTable()}
      {#if taxpayerActionError}
        <p role="alert" class={stylex.attrs(styles.error).class}>{taxpayerActionError}</p>
      {/if}
      {#if taxpayerNotice}
        <div class={stylex.attrs(styles.archiveNotice).class}>
          <p role="status" class={stylex.attrs(styles.status).class}>
            {taxpayerNotice.name} {taxpayerNotice.action}.{taxpayerNotice.action === 'archived' ? ' Saved listings were kept.' : ''}
          </p>
          {#if taxpayerNotice.action === 'archived'}
            <Button variant="secondary" size="sm" disabled={changingArchive} onclick={undoArchive}>Undo archive</Button>
          {/if}
        </div>
      {/if}
    {/snippet}
    {#snippet fallback()}
      {#if directory.error}
        <section class={stylex.attrs(styles.loadError).class}>
          <div role="alert">
            <h2 class={stylex.attrs(styles.errorHeading).class}>Could not load taxpayers</h2>
            <p class={stylex.attrs(styles.errorDescription).class}>{directory.error}</p>
          </div>
          <Button class={stylex.attrs(styles.retryAction).class} onclick={() => void loadDirectory()}>Retry</Button>
        </section>
      {:else}
        <p role="status" class={stylex.attrs(styles.emptyState).class}>Loading taxpayers…</p>
      {/if}
    {/snippet}
  </TaxpayerDirectory>
</Page>

<Dialog
  open={!!taxpayerToDelete}
  onOpenChange={(open) => { if (!open && !deleting) taxpayerToDelete = undefined; }}
  title="Delete taxpayer?"
  description={`Delete the shared profile for ${taxpayerToDelete?.name || 'this taxpayer'}? This cannot be undone. Saved listings and returns will be kept.`}
  closedByBackdrop={!deleting}
  closedByEscape={!deleting}
>
  {#if deleteError}<p role="alert" class={stylex.attrs(styles.error).class}>{deleteError}</p>{/if}
  {#snippet footer()}
    <Button variant="secondary" disabled={deleting} onclick={() => (taxpayerToDelete = undefined)}>Cancel</Button>
    <Button variant="danger" disabled={deleting} onclick={() => void deleteTaxpayer()}>{deleting ? 'Deleting…' : 'Delete taxpayer'}</Button>
  {/snippet}
</Dialog>

<style>
  .action-icon { display: block; flex: none; width: 1rem; height: 1rem; }
  .directory-actions { display: flex; flex-wrap: wrap; gap: calc(var(--spacing) * 2); }
</style>

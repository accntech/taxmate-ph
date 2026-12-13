<script lang="ts">
  import type { SavedTaxpayerProfile } from "#lib/tauri/profile-store.ts";
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import * as stylex from '@stylexjs/stylex';
  import { beforeNavigate, invalidate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { PageProps } from './$types';
  import AddCircle from '@solar-icons/svelte/linear/add-circle';
  import { Button, ButtonLink, Dialog, Page } from '#lib/components/ui/index.ts';
  import TaxpayerDirectory, { taxpayerDirectoryRow } from '#lib/ebirforms/taxpayer-directory.svelte';
  import TaxpayerRowMenu from '#lib/ebirforms/taxpayer-row-menu.svelte';
  import { styles } from '#lib/ebirforms/taxpayer-directory.styles.ts';
  import { ebirformsWorkspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
  import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
  import { createProfileStoreClient, formatProfileStoreError } from '#lib/tauri/profile-store.ts';
  import { displayName } from '#lib/vat-relief/relief.ts';
  import { vatDirectoryData, vatListingsHref } from '#lib/vat-relief/routes.ts';

  let { data }: PageProps = $props();
  const directory = $derived(data.directory);
  const ready = $derived(directory.error === null);
  let taxpayerToDelete = $state<{ id: string; name: string; previous?: SavedTaxpayerProfile }>();
  let deleting = $state(false);
  let deleteError = $state('');
  let taxpayerNotice = $state<{ id: string; name: string; action: 'archived' | 'restored' }>();
  let taxpayerActionError = $state('');
  let changingArchive = $state(false);
  const sharedProfiles = $derived(new Map(directory.profiles.map(profile => [profile.id, profile])));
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

  beforeNavigate(navigation => {
    if (deleting) navigation.cancel();
  });

  async function retryDirectory() {
    await invalidate(vatDirectoryData);
  }

  async function changeArchive(id: string, name: string, archived: boolean) {
    if (changingArchive) return;
    changingArchive = true;
    taxpayerActionError = '';
    try {
      if (archived) await ebirformsWorkspace.loadTaxpayerProfiles();
      const saved = archived
        ? ebirformsWorkspace.profileLoadState === 'loaded' && await ebirformsWorkspace.archiveTaxpayerProfile(id)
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
      await createProfileStoreClient().delete(id, taxpayerToDelete.previous);
      ebirformsWorkspace.profiles = ebirformsWorkspace.profiles.filter(profile => profile.id !== id);
      if (taxpayerNotice?.id === id) taxpayerNotice = undefined;
      await invalidate(vatDirectoryData);
      taxpayerToDelete = undefined;
    } catch (cause) {
      deleteError = formatProfileStoreError(cause);
    } finally {
      deleting = false;
    }
  }

</script>

<svelte:head><title>VAT Relief | TaxMate PH</title></svelte:head>
<Page>
  <TaxpayerDirectory
    title="VAT Relief"
    description="Prepare monthly VAT listings for sales, purchases, importations, and nonresident services. Select a taxpayer to get started."
    {rows}
    {ready}
    stateKey="vat-relief-taxpayers"
  >
    {#snippet newTaxpayer()}
      <div class="directory-actions">
        <ButtonLink
          href={ready ? resolve('/vat-relief/taxpayers/new') : undefined}
          aria-disabled={!ready}
        >
          <AddCircle size={18} color="currentColor" />New taxpayer
        </ButtonLink>
      </div>
    {/snippet}
    {#snippet taxpayerName(row)}
      <a href={vatListingsHref(row.id)} class={stylex.attrs(styles.taxpayerLink).class}>{row.name}</a>
    {/snippet}
    {#snippet actions(row)}
      {@const name = String(row.name)}
      {@const links = {
        name,
        openHref: vatListingsHref(row.id),
        editHref: resolve('/vat-relief/taxpayers/[id]/edit', { id: row.id }),
        editLabel: `Edit profile for ${name} · ${row.tin}`
      }}
      {#if row.status === 'Historical'}
        <TaxpayerRowMenu {...links} />
      {:else}
        <TaxpayerRowMenu
          {...links}
          archived={row.status === 'Archived'}
          onArchive={() => void changeArchive(row.id, name, true)}
          onRestore={() => void changeArchive(row.id, name, false)}
          onDelete={() => { taxpayerToDelete = { id: row.id, name, previous: $state.snapshot(sharedProfiles.get(row.id)) }; deleteError = ''; }}
        />
      {/if}
    {/snippet}
    {#snippet beforeTable()}
      {#if taxpayerActionError}
        <ErrorState variant="inline" description={taxpayerActionError} />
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
      <ErrorState title="Could not load taxpayers" description={directory.error} onRetry={retryDirectory} />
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
  {#if deleteError}<ErrorState variant="inline" description={deleteError} />{/if}
  {#snippet footer()}
    <Button variant="secondary" disabled={deleting} onclick={() => (taxpayerToDelete = undefined)}>Cancel</Button>
    <Button variant="danger" disabled={deleting} onclick={() => void deleteTaxpayer()}>{deleting ? 'Deleting…' : 'Delete taxpayer'}</Button>
  {/snippet}
</Dialog>

<style>
  .directory-actions { display: flex; flex-wrap: wrap; gap: calc(var(--spacing) * 2); }
  @media (width < 48rem) {
    :global(html:not([data-tauri-platform])) .directory-actions :global(a) {
      inline-size: 100%;
    }
  }
</style>

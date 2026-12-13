<script lang="ts">
  import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import { onMount } from 'svelte';
  import { invalidate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { useTaxpayerBreadcrumb } from '#lib/apps/taxpayer-breadcrumb.ts';
  import { Button, ButtonLink, Card, Page, Select } from '#lib/components/ui/index.ts';
  import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
  import TaxpayerProfileEditor from '#lib/ebirforms/taxpayer-profile-editor.svelte';
  import { reliefOwner, reliefTaxpayerProfile, type ReliefOwner } from '#lib/profiles/linked-taxpayers.ts';
  import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
  import { cleanOwner, monthNames } from './relief';
  import { vatDirectoryData } from './routes';
  import { loadWorkspace, loadWorkspaceWithProfiles, saveWorkspace } from './storage';

  let { profileId }: { profileId?: string } = $props();
  let owner = $state.raw<ReliefOwner>();
  let loading = $state(true);
  let error = $state('');
  useTaxpayerBreadcrumb(() => {
    if (!loading && !error && owner && page.params.id === profileId) {
      return {
        label: formatTinValue(owner.tin + (owner.branch ?? '')),
        href: resolve('/vat-relief/taxpayers/[id]', { id: owner.id })
      };
    }
  });
  let fiscalYearStart = $state('1');
  let savedStart = '1';
  const options = monthNames.map((label: string, index: number) => ({ value: String(index + 1), label }));

  onMount(() => { void load(); });

  async function load() {
    loading = true;
    error = '';
    try {
      const workspace = await loadWorkspace();
      owner = workspace.owners.find((item: ReliefOwner) => item.id === profileId);
      savedStart = fiscalYearStart = owner?.start ?? '1';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      loading = false;
    }
  }

  async function saveFiscalYearStart(id: string) {
    if (fiscalYearStart === savedStart) return;
    const { workspace, revision } = await loadWorkspaceWithProfiles();
    const current = workspace.owners.find((item: ReliefOwner) => item.id === id);
    if (!current) {
      throw new Error('The saved taxpayer could not be found.');
    }
    if ((current.start ?? '1') !== savedStart) {
      throw new Error('The fiscal year start changed elsewhere. Reload the taxpayer before trying again.');
    }
    await saveWorkspace({
      ...workspace,
      owners: workspace.owners.map((item: ReliefOwner) => item.id === id ? { ...item, start: fiscalYearStart } : item)
    }, revision);
    savedStart = fiscalYearStart;
  }

  async function afterProfileSave(id: string) {
    await saveFiscalYearStart(id);
    await invalidate(vatDirectoryData);
  }

  function validateVatProfile(profile: TaxpayerProfile) {
    try {
      cleanOwner({ ...reliefOwner(profile), start: fiscalYearStart });
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }
</script>

{#if loading || error}
  <Page>
    {#if loading}<ButtonLink class="mobile-inline-back" href={resolve('/vat-relief')} variant="ghost" size="sm">Back to taxpayers</ButtonLink>{/if}
    {#if loading}
      <Card><ContentSkeleton label="Loading VAT Relief settings…" variant="fields" /></Card>
    {:else}
      <ErrorState variant="page" title="Could not load VAT Relief settings" description={error}
        onRetry={load} backHref={resolve('/vat-relief')} backLabel="Back to taxpayers" />
    {/if}
  </Page>
{:else}
  <TaxpayerProfileEditor
    {profileId}
    vatRelief
    fallbackProfile={owner ? reliefTaxpayerProfile(owner) : undefined}
    getAdditionalValue={() => fiscalYearStart}
    validateAdditional={validateVatProfile}
    onSaved={afterProfileSave}
  >
    {#snippet additionalFields()}
      <Select label="Fiscal year starts" {options} bind:value={fiscalYearStart} />
    {/snippet}
  </TaxpayerProfileEditor>
{/if}

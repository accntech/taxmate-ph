<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { useTaxpayerBreadcrumb } from '$lib/apps/taxpayer-breadcrumb';
  import { Button, ButtonLink, Card, Page, Select } from '$lib/components/ui';
  import { formatTinValue } from '$lib/components/ui/tin-input/tin';
  import TaxpayerProfileEditor from '$lib/ebirforms/taxpayer-profile-editor.svelte';
  import { reliefOwner, reliefTaxpayerProfile, type ReliefOwner } from '$lib/profiles/linked-taxpayers';
  import type { TaxpayerProfile } from '$lib/profiles/profile';
  import { cleanOwner, monthNames } from './relief.js';
  import { vatDirectoryData } from './routes';
  import { loadWorkspace, saveWorkspace } from './storage.js';

  let { profileId }: { profileId?: string } = $props();
  let owner = $state.raw<ReliefOwner>();
  let loading = $state(true);
  let error = $state('');
  useTaxpayerBreadcrumb(() => {
    if (!loading && !error && owner && page.params.id === profileId) {
      return { label: formatTinValue(owner.tin + (owner.branch ?? '')) };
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
    const workspace = await loadWorkspace();
    if (!workspace.owners.some((item: ReliefOwner) => item.id === id)) {
      throw new Error('The saved taxpayer could not be found.');
    }
    await saveWorkspace({
      ...workspace,
      owners: workspace.owners.map((item: ReliefOwner) => item.id === id ? { ...item, start: fiscalYearStart } : item)
    });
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
  <Page size="md">
    <ButtonLink class="mobile-inline-back" href={resolve('/vat-relief')} variant="ghost" size="sm">Back to taxpayers</ButtonLink>
    <Card>
      {#if loading}
        <p role="status">Loading VAT Relief settings…</p>
      {:else}
        <div role="alert"><h1>Could not load VAT Relief settings</h1><p>{error}</p></div>
        <Button variant="secondary" onclick={() => void load()}>Retry</Button>
      {/if}
    </Card>
  </Page>
{:else}
  <TaxpayerProfileEditor
    {profileId}
    vatRelief
    fallbackProfile={owner ? reliefTaxpayerProfile(owner) : undefined}
    validateAdditional={validateVatProfile}
    onSaved={afterProfileSave}
  >
    {#snippet additionalFields()}
      <Select label="Fiscal year starts" {options} bind:value={fiscalYearStart} />
    {/snippet}
  </TaxpayerProfileEditor>
{/if}

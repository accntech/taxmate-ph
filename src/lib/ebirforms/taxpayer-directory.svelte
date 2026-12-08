<script lang="ts" module>
  import { formatTinInput, type TaxpayerProfile } from '$lib/profiles/profile';

  export function taxpayerDirectoryRow(profile: TaxpayerProfile, archived: boolean) {
    return {
      id: profile.id,
      name: profile.taxpayerName || 'Unnamed taxpayer',
      tin: formatTinInput(profile),
      rdo: profile.rdoCode || '—',
      category: profile.category === 'G' ? 'Government' : 'Private',
      email: profile.email || '—',
      status: archived ? 'Archived' : 'Active'
    };
  }
</script>

<script lang="ts">
  import * as stylex from '@stylexjs/stylex';
  import type { Snippet } from 'svelte';
  import { Badge } from '$lib/components/ui';
  import RecordTable, { type RecordRow } from './record-table.svelte';
  import { styles } from './taxpayer-directory.styles';

  let {
    title,
    description,
    rows,
    ready,
    stateKey,
    newTaxpayer,
    taxpayerName,
    actions,
    beforeTable,
    afterTable,
    fallback
  }: {
    title: string;
    description: string;
    rows: RecordRow[];
    ready: boolean;
    stateKey: string;
    newTaxpayer: Snippet;
    taxpayerName: Snippet<[RecordRow]>;
    actions: Snippet<[RecordRow]>;
    beforeTable?: Snippet;
    afterTable?: Snippet;
    fallback?: Snippet;
  } = $props();

  const columns = [
    { key: 'name', label: 'Taxpayer', locked: true, minWidth: '200px' },
    { key: 'tin', label: 'TIN / branch' },
    { key: 'rdo', label: 'RDO' },
    { key: 'category', label: 'Category' },
    { key: 'email', label: 'Email' },
    { key: 'status', label: 'Status', fitContent: true }
  ];
  const hasHistorical = $derived(rows.some(row => row.status === 'Historical'));
  const filters = $derived([
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'Active', label: 'Active' },
        { value: 'Archived', label: 'Archived' },
        ...(hasHistorical ? [{ value: 'Historical', label: 'Historical' }] : [])
      ]
    },
    {
      key: 'category',
      label: 'Category',
      options: [
        { value: 'Private', label: 'Private' },
        { value: 'Government', label: 'Government' }
      ]
    }
  ]);
</script>

<header class={["directory-header", stylex.attrs(styles.header).class]}>
  <div>
    <h1 class={stylex.attrs(styles.heading).class} tabindex="-1">{title}</h1>
    <p class={stylex.attrs(styles.description).class}>{description}</p>
    {#if ready}
      <p class={stylex.attrs(styles.hint).class}>
        {rows.length} saved {rows.length === 1 ? 'taxpayer' : 'taxpayers'}
      </p>
    {/if}
  </div>
  {@render newTaxpayer()}
</header>

{#if ready}
  {@render beforeTable?.()}
  <RecordTable
    {rows}
    {columns}
    {filters}
    label="Taxpayers"
    {stateKey}
    identifierKeys={['tin']}
    searchPlaceholder="Search name or TIN"
    initialFilters={{ status: hasHistorical ? ['Active', 'Historical'] : ['Active'] }}
    emptyMessage="No saved taxpayers yet. Choose New taxpayer to begin."
    {actions}
    mobileSummary={{ primary: "name", secondary: "tin", status: "status" }}
    compactActions
  >
    {#snippet cell(row, key)}
      {#if key === 'name'}
        <span data-record-text>{@render taxpayerName(row)}</span>
      {:else if key === 'status'}
        <Badge size="sm" tone={row.status === 'Active' ? 'success' : 'neutral'}>{row.status}</Badge>
      {:else if key === 'tin'}
        <span class={stylex.attrs(styles.tin).class}>{row.tin}</span>
      {:else if key === 'rdo'}
        <span class={[stylex.attrs(styles.mutedCell).class, 'font-mono']}>{row.rdo}</span>
      {:else}
        <span class={stylex.attrs(styles.mutedCell).class}>{row[key]}</span>
      {/if}
    {/snippet}
  </RecordTable>
  {@render afterTable?.()}
{:else}
  {@render fallback?.()}
{/if}


<style>
  @media (width < 48rem) {
    :global(html:not([data-tauri-platform])) .directory-header {
      display: grid;
      gap: 0.75rem;
    }
  }
</style>

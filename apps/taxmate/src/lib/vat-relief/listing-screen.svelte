<script lang="ts">
  import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import { resolve } from '$app/paths';
  import Download from '@solar-icons/svelte/linear/download';
  import Upload from '@solar-icons/svelte/linear/upload';
  import { Badge, Button, ButtonLink, Menu, MenuItem } from '#lib/components/ui/index.ts';
  import FilingDeadlines from '#lib/ebirforms/filing-deadlines.svelte';
  import RecordTable, { type RecordColumn, type RecordFilter, type RecordRow } from '#lib/ebirforms/record-table.svelte';
  import Icon from '#lib/components/ui/icon/icon.svelte';
  import { glyphs } from '#lib/components/ui/icons.ts';
  import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
  import { Tooltip } from '#lib/components/ui/tooltip/index.ts';
  import { agentFileExport, type AgentFileDelivery } from '#lib/agent-files.ts';
  import { decimal, displayMonth, displayName, peso, totals } from './relief';
  import { vatListingsHref } from './routes';
  import type { VatListingView } from './listing-view';
  import { desktop } from './storage';

  let { view, taxpayerId, listingRoute, query, onquery, onaction, exportDat }: {
    view: VatListingView;
    taxpayerId?: string;
    listingRoute: boolean;
    query: string;
    onquery: (value: string) => void;
    onaction: (action: string, item?: string) => void;
    exportDat: (deliver: AgentFileDelivery) => Promise<void>;
  } = $props();

  const columns: RecordColumn[] = [
    { key: 'listing', label: 'Listing', locked: true },
    { key: 'status', label: 'Status' },
    { key: 'entries', label: 'Entries', numeric: true },
    { key: 'vat', label: 'VAT', numeric: true }
  ];

  const back = $derived(listingRoute && taxpayerId ? vatListingsHref(taxpayerId) : resolve('/vat-relief'));
  const entryKind = $derived(view.screen === 'listing' ? view.kind : null);
  const hasCounterpartyTin = $derived(entryKind === 'S' || entryKind === 'P');
  const partyColumnLabel = $derived(entryKind === 'S' ? 'Customer'
    : entryKind === 'P' ? 'Supplier'
    : entryKind === 'I' ? 'Foreign seller / Entry no.' : 'Counterparty');
  const entryColumns = $derived<RecordColumn[]>([
    { key: 'counterparty', label: partyColumnLabel, locked: true, minWidth: '10rem' },
    { key: 'entryDetail', label: entryKind === 'I' ? 'Assessment date' : entryKind === 'V' ? 'Country' : 'TIN / branch', minWidth: hasCounterpartyTin ? '9rem' : '7rem' },
    { key: 'netAmount', label: 'Net amount', numeric: true, minWidth: '5.75rem' },
    { key: 'vatAmount', label: 'VAT', numeric: true, minWidth: '5.75rem' }
  ]);
  const vatAmountFilter: RecordFilter = {
    key: 'vatStatus',
    label: 'VAT amount',
    options: [
      { value: 'nonzero', label: 'With VAT' },
      { value: 'zero', label: 'Without VAT' }
    ]
  };
  const entrySearchKeys = $derived(view.screen === 'listing'
    ? ['counterparty', 'netAmount', ...view.fields.map(field => field.key), ...(hasCounterpartyTin ? ['entryDetail'] : [])]
    : []);
  const entryRows = $derived<RecordRow[]>(view.screen === 'listing'
    ? view.rows.map(row => {
      const total = totals(view.kind, [row]);
      const entryDetail = entryKind === 'I' ? row.assessment : entryKind === 'V' ? row.country
        : row.tin ? formatTinValue(row.tin + (row.branch ?? '')) : '';
      return {
        ...row,
        counterparty: displayName(row),
        entryDetail,
        netAmount: decimal(total.net),
        vatAmount: decimal(total.vat),
        vatStatus: total.vat === 0n ? 'zero' : 'nonzero',
        netDisplay: peso(total.net),
        vatDisplay: peso(total.vat)
      };
    })
    : []);
  const entryFilters = $derived.by<RecordFilter[]>(() => {
    if (entryKind !== 'S' && entryKind !== 'P') return [vatAmountFilter];

    const names = [...new Set(entryRows.map(row => String(row.counterparty)))]
      .sort((left, right) => left.localeCompare(right, 'en', { numeric: true, sensitivity: 'base' }));
    return [{
      key: 'counterparty',
      label: partyColumnLabel,
      searchable: true,
      options: names.map(name => ({ value: name, label: name }))
    }, vatAmountFilter];
  });
  let entriesTable = $state.raw<ReturnType<typeof RecordTable>>();

  export function revealEntry(id: string) {
    entriesTable?.revealRow(id);
  }
</script>

<div class="vat-listing-screen">
  {#if view.screen !== 'error'}
  <div class="back mobile-inline-back">
    <ButtonLink href={back} variant="ghost" size="sm"><span aria-hidden="true">←</span> {listingRoute ? 'Back to VAT listings' : 'Back to taxpayers'}</ButtonLink>
  </div>

  {/if}

  {#if view.screen === 'loading'}
    <ContentSkeleton label="Loading VAT listings…" variant="records" />
  {:else if view.screen === 'error'}
    <ErrorState variant="page" title={view.heading} description={view.detail ?? ''}
      announce={!!view.retry} onRetry={view.retry ? () => onaction('retry') : undefined}
      backHref={back} backLabel={listingRoute ? 'Back to VAT listings' : 'Back to taxpayers'} />
  {:else if view.screen === 'index'}
    <header class="index-heading">
      <div>
        <h1 tabindex="-1">VAT listings</h1>
        <p class="muted"><span data-record-text>{view.taxpayer.name}</span> · <span class="font-mono">{view.taxpayer.identifier}</span> · <span class="font-mono">{view.rows.length}</span> {view.rows.length === 1 ? 'listing' : 'listings'}</p>
      </div>
      <Button onclick={() => onaction('listing-new')}>
        <span class="action-icon"><Icon icon={glyphs.addCircle} /></span>Create listing
      </Button>
    </header>
    {#if view.checklistId}
      <FilingDeadlines taxpayerId={view.checklistId}
        checklistHref={resolve('/ebirforms/taxpayers/[id]/checklist?from=vat-relief', { id: view.checklistId })} />
    {/if}
    <section class="listing-index" aria-label="Saved VAT listings">
      <RecordTable rows={view.rows} {columns} label="VAT listings" stateKey={`vat-listings-${taxpayerId}`} emptyMessage="No saved listings"
        mobileSummary={{ primary: 'listing', status: 'status' }} compactActions>
        {#snippet toolbarActions()}
          <Button variant="secondary" size="sm" onclick={() => onaction('generate-quarter')}>
            <span class="action-icon"><Icon icon={Download} /></span>Generate
          </Button>
        {/snippet}
        {#snippet cell(row, key)}
          {#if key === 'listing'}
            <a
              class="listing-link"
              href={String(row.href)}
              aria-label={`${row.status === 'Archived' ? 'View' : 'Edit'} ${row.listingType} for ${displayMonth(String(row.period))}`}
            >
              <strong>{row.listingType}</strong>
              <small class="font-mono">{displayMonth(String(row.period))}</small>
            </a>
          {:else if key === 'status'}
            <Badge size="sm" tone={row.status === 'Archived' ? 'neutral' : 'info'}>{row.status}</Badge>
          {:else if key === 'vat'}
            {row.vatAmount}
          {:else}
            {row[key]}
          {/if}
        {/snippet}
        {#snippet actions(row)}
          {@const archived = row.status === 'Archived'}
          {@const action = archived ? 'View' : 'Edit'}
          {@const label = `${row.listingType} for ${displayMonth(String(row.period))}`}
          <div data-listing-key={row.id}>
            <Menu label={`More actions for ${label}`} tooltip="More actions" align="right" disabled={view.saving}
              triggerClass="vat-row-menu-trigger vat-listing-menu-trigger" panelClass="vat-row-menu-panel">
              {#snippet trigger()}
                <span class="action-icon more-icon"><Icon icon={glyphs.more} /></span>
              {/snippet}
              {#snippet content({ close })}
                <MenuItem href={String(row.href)} variant="ghost" size="compact" aria-label={`${action} ${label}`} onSelect={close}>
                  <span class="action-icon"><Icon icon={archived ? glyphs.folder : glyphs.pencil} /></span>{action}
                </MenuItem>
                <MenuItem variant="ghost" size="compact" onSelect={() => { close(); onaction(archived ? 'listing-restore' : 'listing-archive', row.id); }}>
                  <span class="action-icon"><Icon icon={archived ? glyphs.refresh : glyphs.archive} /></span>{archived ? 'Restore' : 'Archive'}
                </MenuItem>
                <div class="listing-overflow-separator" role="separator"></div>
                <MenuItem variant="destructive-soft" size="compact" onSelect={() => { close(); onaction('listing-delete', row.id); }}>
                  <span class="action-icon"><Icon icon={glyphs.trash} /></span>Delete
                </MenuItem>
              {/snippet}
            </Menu>
          </div>
        {/snippet}
      </RecordTable>
    </section>
  {:else}
    {@const detail = view}
    {#snippet addEntry()}
      <Button id="vat-add-entry" disabled={detail.saving}
        onclick={() => onaction('row-new')}>
        <span class="action-icon entry-add-icon"><Icon icon={glyphs.addCircle} /></span>Add {detail.singular}
      </Button>
    {/snippet}
    {#snippet entryTools()}
      <Tooltip label="More listing actions" placement="top" floating>
        <Menu
          label="More listing actions"
          align="right"
          disabled={detail.saving}
          triggerClass="listing-overflow-trigger"
          panelClass="listing-overflow-panel"
        >
          {#snippet trigger()}
            <span class="action-icon more-icon"><Icon icon={glyphs.more} /></span>
          {/snippet}
          {#snippet content({ close })}
            {#if !detail.archived}
              <MenuItem variant="ghost" size="compact" class="listing-overflow-item" onSelect={() => { close(); onaction('import-excel'); }}>
                <span class="action-icon"><Icon icon={Upload} /></span>Import Excel
              </MenuItem>
            {/if}
            {#if detail.rows.length}
              <MenuItem variant="ghost" size="compact" class="listing-overflow-item"
                data-agent-native-dialog={desktop ? '' : undefined}
                {@attach agentFileExport(exportDat)}
                onSelect={() => { close(); onaction('export-dat'); }}>
                <span class="action-icon"><Icon icon={Download} /></span>Export DAT
              </MenuItem>
              <MenuItem variant="ghost" size="compact" class="listing-overflow-item" onSelect={() => { close(); onaction('print-listing'); }}>
                <span class="action-icon"><Icon icon={glyphs.printer} /></span>Print listing
              </MenuItem>
            {/if}
            {#if !detail.archived && !detail.newListing}
              <div class="listing-overflow-separator" role="separator"></div>
              <MenuItem variant="destructive-soft" size="compact" class="listing-overflow-item" onSelect={() => { close(); onaction('archive'); }}>
                <span class="action-icon"><Icon icon={glyphs.archive} /></span>Archive listing
              </MenuItem>
            {/if}
          {/snippet}
        </Menu>
      </Tooltip>
    {/snippet}
    {#snippet restoreListing()}
      <Button disabled={detail.saving} onclick={() => onaction('unarchive')}>Restore listing</Button>
    {/snippet}
    <section class="listing-surface" aria-label="VAT listing workspace">
      <header class="listing-heading">
        <div class="listing-identity">
          <div class="listing-title">
            <h1 tabindex="-1">{detail.title}</h1>
            {#if detail.archived}
              <Badge size="sm" tone="neutral">Archived</Badge>
            {:else if detail.newListing}
              <Badge size="sm" tone="neutral">New listing</Badge>
            {/if}
            {#if detail.saving}<span class="muted" role="status">Saving…</span>{/if}
          </div>
          <div class="listing-context">
            <p class="context-name" data-record-text>{detail.taxpayer.name}</p>
            <p>TIN / branch <span class="identifier font-mono">{detail.taxpayer.identifier}</span></p>
            <p class="period">{detail.month}</p>
          </div>
        </div>
        {#if !detail.archived || detail.rows.length}
          <div class="listing-commit" role="group" aria-label="Listing actions">
            {#if detail.archived}
              {@render restoreListing()}
            {:else}
              {@render addEntry()}
              {#if detail.rows.length}
                <Button class="mobile-export-dat" variant="secondary" disabled={detail.saving}
                  data-agent-native-dialog={desktop ? '' : undefined}
                  {@attach agentFileExport(exportDat)}
                  onclick={() => onaction('export-dat')}>
                  <span class="action-icon"><Icon icon={Download} /></span>Export DAT
                </Button>
              {/if}
            {/if}
          </div>
        {/if}
      </header>

      <div class="listing-body">
        <aside class="listing-summary" aria-labelledby="vat-totals-heading">
          <h2 id="vat-totals-heading">Monthly totals</h2>
          <dl class="listing-totals">
            {#each detail.statistics as item (item.label)}
              <div>
                <dt>{item.label}</dt>
                <dd class="font-mono" data-taxmate-agent-read={`Monthly totals · ${item.label}`}>{item.value}</dd>
              </div>
            {/each}
          </dl>
        </aside>
        <div class="listing-entries">
          {#if detail.rows.length}
            {#if detail.archived}<p class="read-only muted">This archived listing is read-only.</p>{/if}
            <RecordTable
              bind:this={entriesTable}
              rows={entryRows}
              columns={entryColumns}
              filters={entryFilters}
              label="Entries"
              stateKey={`vat-entries-${taxpayerId}-${detail.kind}-${detail.month}`}
              searchPlaceholder="Search entries"
              searchKeys={entrySearchKeys}
              searchValue={query}
              onsearch={onquery}
              identifierKeys={hasCounterpartyTin ? ['tin', 'entryDetail'] : []}
              actions={detail.archived ? undefined : rowActions}
              compactActions
              mobileSummary={{ primary: 'counterparty', secondary: 'entryDetail', status: 'netAmount' }}
              toolbarActions={entryTools}
            >
              {#snippet cell(row, column)}
                {@const entryLabel = ['VAT entry', row.counterparty, row.entryDetail || row.entry].filter(Boolean).join(' · ')}
                {#if column === 'counterparty'}
                  <strong data-record-text data-taxmate-agent-read={`${entryLabel} · ${partyColumnLabel}`}>{row.counterparty}</strong>
                  {#if row.entry}<small data-record-text>{row.entry}</small>{/if}
                {:else if column === 'entryDetail'}
                  <span data-record-text class={['muted font-mono', { identifier: hasCounterpartyTin }]}
                    data-taxmate-agent-read={row.entryDetail ? `${entryLabel} · ${entryColumns[1].label}` : undefined}>{row.entryDetail || '—'}</span>
                {:else}
                  <span class="identifier" data-taxmate-agent-read={`${entryLabel} · ${column === 'netAmount' ? 'Net amount' : 'VAT'}`}
                    >{column === 'netAmount' ? row.netDisplay : row.vatDisplay}</span>
                {/if}
              {/snippet}
            </RecordTable>
            {#snippet rowActions(row: RecordRow)}
              {@const descriptionId = 'vat-entry-description-' + row.id}
              {@const description = [row.counterparty, row.entryDetail].filter(Boolean).join(' ')}
              <div data-vat-entry-actions={row.id}>
                <span id={descriptionId} hidden>{description}</span>
                <Tooltip label="More actions" placement="top" floating>
                  <Menu label={`More actions for ${description || 'entry'}`} align="right"
                    disabled={detail.saving} triggerClass="vat-row-menu-trigger" panelClass="vat-row-menu-panel">
                    {#snippet trigger()}
                      <span class="action-icon more-icon"><Icon icon={glyphs.more} /></span>
                    {/snippet}
                    {#snippet content({ close })}
                      <MenuItem variant="ghost" size="compact" aria-describedby={descriptionId}
                        data-action="row-edit" data-item={row.id} onSelect={() => { close(); onaction('row-edit', row.id); }}>
                        <span class="action-icon"><Icon icon={glyphs.pencil} /></span>Edit entry
                      </MenuItem>
                      <div class="listing-overflow-separator" role="separator"></div>
                      <MenuItem variant="destructive-soft" size="compact" aria-describedby={descriptionId}
                        data-action="row-delete" data-item={row.id} onSelect={() => { close(); onaction('row-delete', row.id); }}>
                        <span class="action-icon"><Icon icon={glyphs.trash} /></span>Remove entry
                      </MenuItem>
                    {/snippet}
                  </Menu>
                </Tooltip>
              </div>
            {/snippet}
          {:else}
            <section class="ledger" aria-labelledby="vat-entries-heading">
              <header class="ledger-heading">
                <h2 id="vat-entries-heading">Entries</h2>
              </header>
              <div class="entry-start">
                <p class="entry-start-title">No entries for {detail.month}</p>
                {#if detail.archived}
                  <p class="muted">This archived listing is read-only.</p>
                  <div class="ledger-actions">
                    {@render restoreListing()}
                  </div>
                {:else}
                  <p class="muted">Add entries individually or import them from an Excel workbook.</p>
                  <div class="ledger-actions">
                    <Button variant="secondary" size="sm" disabled={detail.saving} onclick={() => onaction('import-excel')}>
                      <span class="action-icon"><Icon icon={Upload} /></span>Import Excel
                    </Button>
                    {#if !detail.newListing}
                      <Button variant="ghost" size="sm" disabled={detail.saving} onclick={() => onaction('archive')}>
                        <span class="action-icon"><Icon icon={glyphs.archive} /></span>Archive listing
                      </Button>
                    {/if}
                  </div>
                {/if}
              </div>
            </section>
          {/if}
          {#if detail.removedLabel}
            <div class="entry-tools">
              <p role="status">{detail.removedLabel} removed.</p>
              <Button size="sm" variant="secondary" disabled={detail.saving} onclick={() => onaction('row-undo')}>Undo removal</Button>
            </div>
          {/if}
        </div>
      </div>
    </section>
  {/if}
</div>

<style>
  .vat-listing-screen { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 1rem; }
  .back { justify-self: start; }
  h1 { margin: 0; font-family: var(--font-serif); font-size: 1.5rem; line-height: 1.25; font-weight: 650; }
  h2 { margin: 0; font-size: .9375rem; font-weight: 650; }
  p { margin: 0; }
  .muted, .listing-context { color: var(--fg-muted); font-size: .8125rem; }
  .index-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; }
  .index-heading p { margin-top: .375rem; }
  .listing-surface { container: vat-listing / inline-size; min-width: 0; }
  .listing-heading { display: grid; gap: .75rem 1.5rem; margin-block-end: 1.5rem; }
  .listing-identity { display: grid; gap: .5rem; min-width: 0; }
  .listing-title { display: flex; align-items: center; flex-wrap: wrap; gap: .375rem .75rem; min-width: 0; }
  .listing-title h1 { font-size: clamp(1.625rem, 3.2cqi, 2.125rem); overflow-wrap: anywhere; }
  .listing-context { display: flex; flex-wrap: wrap; align-items: baseline; gap: .125rem .75rem; }
  .context-name { color: var(--fg); font-size: .9375rem; font-weight: 600; overflow-wrap: anywhere; }
  .period { color: var(--fg); font-weight: 600; }
  .identifier, .period { white-space: nowrap; }
  .listing-commit { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .listing-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; }
  .listing-entries, .ledger { min-width: 0; }
  .listing-entries :global(.table-scroll:focus-visible) {
    outline: none;
    box-shadow: none;
  }
  .listing-entries :global(.table-scroll:focus-visible th) {
    box-shadow: inset 0 -2px var(--accent);
  }
  @media (forced-colors: active) {
    .listing-entries :global(.table-scroll:focus-visible thead) {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
  .ledger, .listing-summary { border: 1px solid var(--border); border-radius: var(--radius-panel); background: var(--bg-elev); }
  .ledger-heading { padding: .875rem 1rem .625rem; }
  .ledger-heading h2 { font-size: 1rem; }
  .ledger-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .read-only { margin-block-end: .625rem; }
  .entry-start { padding: .75rem 1rem 1.25rem; }
  .entry-start-title { font-size: 1rem; font-weight: 600; }
  .entry-start .muted { margin-block-start: .25rem; }
  .entry-start .ledger-actions { margin-block-start: 1rem; }
  .action-icon { display: inline-flex; width: 1rem; height: 1rem; flex: none; }
  .entry-add-icon { width: 1.125rem; height: 1.125rem; }
  .more-icon { rotate: 90deg; }
  .listing-entries :global(.listing-overflow-trigger) { width: 1.875rem; padding: 0; }
  .listing-entries :global(.listing-overflow-panel) { display: grid; inline-size: max-content; }
  .listing-entries :global(.listing-overflow-item) { width: 100%; justify-content: flex-start; }
  .listing-overflow-separator { height: 1px; margin: .25rem 0; background: var(--border-soft); }
  :global(.vat-row-menu-trigger) { min-width: 1.875rem; min-height: 1.875rem; padding: .375rem; background: var(--bg); color: var(--fg-muted); }
  :global(.menu-panel.vat-row-menu-panel) { display: flex; flex-direction: column; min-width: 12.5rem; }
  :global(.vat-row-menu-panel [role="menuitem"]) { justify-content: flex-start; }
  h1:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  strong { font-weight: 600; overflow-wrap: anywhere; }
  small { display: block; color: var(--fg-muted); }
  .entry-tools { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .625rem 1rem; border-top: 1px solid var(--border-soft); }
  .listing-summary { min-width: 0; padding: .75rem 1rem; }
  .listing-totals { margin-block: .375rem 0; }
  .listing-totals div { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .125rem .625rem; padding-block: .375rem; }
  .listing-totals div + div { border-block-start: 1px solid var(--border-soft); }
  .listing-totals div:last-child { padding-block-end: 0; }
  dt { color: var(--fg-muted); font-size: .8125rem; }
  dd { margin: 0; font-size: .875rem; font-weight: 600; overflow-wrap: anywhere; }

  @container vat-listing (min-width: 38rem) {
    .listing-heading { grid-template-columns: minmax(0, 1fr) fit-content(50%); align-items: center; }
    .listing-commit { justify-content: flex-end; }
    .listing-totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; margin-block-start: .625rem; }
    .listing-totals div { display: grid; gap: .125rem; padding-block: 0; }
    .listing-totals div + div { border-block-start: 0; border-inline-start: 1px solid var(--border-soft); padding-inline-start: 1rem; }
    .listing-totals dd { font-size: .9375rem; }
  }

  .listing-link {
    display: inline-block;
    color: var(--accent);
    text-underline-offset: 4px;
  }
  .listing-link:hover, .listing-link:focus-visible { text-decoration: underline; }
  .listing-commit :global(.mobile-export-dat) { display: none; }

  @media (width < 48rem) {
    :global(html:not([data-tauri-platform])) .vat-listing-screen {
      .index-heading { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
      .listing-commit > :global(button) { flex: 1 1 8rem; }
      .listing-commit :global(.mobile-export-dat) { display: inline-flex; }
    }
    :global(html:not([data-tauri-platform]) .record-summary) .listing-link { display: block; }
    :global(html:not([data-tauri-platform]) .record-summary) .listing-link:focus-visible { box-shadow: none; }
    :global(html:not([data-tauri-platform]) .record-summary) .listing-link:focus-visible::after {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
  }

  @media (max-width: 480px) {
    .vat-listing-screen { gap: .75rem; }
    .listing-index :global(.table-scroll th), .listing-index :global(.table-scroll td) { padding-inline: .5rem; }
  }
</style>

<script lang="ts" module>
  import type { FilterOption } from "#lib/components/ui/filter-menu/index.ts";

  const textCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

  export type RecordRow = { id: string; [key: string]: string | number };
  export type RecordColumn = {
    key: string;
    label: string;
    locked?: boolean;
    numeric?: boolean;
    minWidth?: string;
    fitContent?: boolean;
  };
  export type RecordSummary = { primary: string; secondary?: string; status?: string };
  export type RecordFilter = {
    key: string;
    label: string;
    searchable?: boolean;
    options: FilterOption[];
  };
</script>

<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { recordTable } from './record-table.styles';
  import { onMount, type Snippet } from "svelte";
  import { Skeleton } from "#lib/components/ui/skeleton/index.ts";
  import { Tooltip } from "#lib/components/ui/tooltip/index.ts";
  import Button from "#lib/components/ui/button/button.svelte";
  import Icon from "#lib/components/ui/icon/icon.svelte";
  import { glyphs } from "#lib/components/ui/icons.ts";
  import Pagination from "#lib/components/ui/pagination/pagination.svelte";
  import ListPageSizePicker from "#lib/components/ui/list-page-size-picker/list-page-size-picker.svelte";
  import ListToolbar from "#lib/components/ui/list-toolbar/list-toolbar.svelte";
  import FilterMenu from "#lib/components/ui/filter-menu/filter-menu.svelte";
  import FilterChip from "#lib/components/ui/filter-chip/filter-chip.svelte";
  import DensityToggle from "#lib/components/ui/density-toggle/density-toggle.svelte";
  import ListColumnsMenu from "#lib/components/ui/list-columns-menu/list-columns-menu.svelte";
  import ListSortHeader from "#lib/components/ui/list-sort-header/list-sort-header.svelte";
  import {
    loadTableView,
    matchesRecord,
    saveTableView,
  } from "./record-table-state";
  let {
    rows,
    columns,
    filters = [],
    searchableFilters = false,
    label,
    loading = false,
    emptyMessage = "No records yet.",
    cell,
    actions,
    compactActions = false,
    pinActions = false,
    toolbarActions,
    searchRows,
    searchKeys,
    searchValue,
    onsearch,
    onpagechange,
    identifierKeys = [],
    searchPlaceholder = "Search",
    mobileSummary,
    defaultMobileView = "list",
    stateKey,
  }: {
    rows: RecordRow[];
    columns: RecordColumn[];
    filters?: RecordFilter[];
    searchableFilters?: boolean;
    label: string;
    loading?: boolean;
    emptyMessage?: string;
    cell?: Snippet<[RecordRow, string]>;
    actions?: Snippet<[RecordRow]>;
    compactActions?: boolean;
    pinActions?: boolean;
    toolbarActions?: Snippet;
    searchRows?: (rows: RecordRow[], query: string) => RecordRow[];
    searchKeys?: string[];
    searchValue?: string;
    onsearch?: (value: string) => void;
    onpagechange?: () => void;
    identifierKeys?: string[];
    searchPlaceholder?: string;
    mobileSummary?: RecordSummary;
    defaultMobileView?: "list" | "table";
    stateKey?: string;
  } = $props();
  let showFullTable = $derived(defaultMobileView === "table");
  const viewLabel = $derived(showFullTable ? "Show list view" : "Show table view");
  let query = $state("");
  const activeQuery = $derived(searchValue ?? query);
  const searchableKeys = $derived(searchKeys ?? columns.map((column) => column.key));
  let searchInput: HTMLInputElement;
  let applied = $state<Record<string, string[]>>({});
  let hidden = $state<string[]>([]);
  let compact = $state(false);
  let sortKey = $state("");
  let sortDirection = $state<"ascending" | "descending">("ascending");
  let page = $state(1);
  let pageSize = $state(12);
  let viewReady = $state(false);
  let viewStorage: Storage | undefined;
  const filterOptions = $derived(filters);
  const columnOptions = $derived(columns);
  const visibleColumns = $derived(
    columns.filter((column) => !hidden.includes(column.key)),
  );
  const searched = $derived(
    searchRows
      ? searchRows(rows, activeQuery)
      : rows.filter((row) => matchesRecord(row, searchableKeys, activeQuery, identifierKeys)),
  );
  const filtered = $derived.by(() => {
    const activeFilters = Object.entries(applied).filter(([, values]) => values.length);
    const result = activeFilters.length
      ? searched.filter((row) => activeFilters.every(([key, values]) => values.includes(String(row[key]))))
      : searched;
    if (!sortKey) return result;
    const column = columns.find((column) => column.key === sortKey);
    return result.toSorted((a, b) => {
      const left = a[sortKey] ?? "",
        right = b[sortKey] ?? "";
      const comparison = column?.numeric
        ? Number(left) - Number(right)
        : textCollator.compare(String(left), String(right));
      return sortDirection === "ascending" ? comparison : -comparison;
    });
  });
  const pageCount = $derived(
    Math.max(1, Math.ceil(filtered.length / pageSize)),
  );
  const currentPage = $derived(Math.min(page, pageCount));
  const start = $derived((currentPage - 1) * pageSize);
  const shown = $derived(filtered.slice(start, start + pageSize));

  export function revealRow(id: string) {
    const index = filtered.findIndex((row) => row.id === id);
    if (index >= 0) page = Math.floor(index / pageSize) + 1;
  }

  export function getFilterValues(key: string): readonly string[] {
    return applied[key] ?? [];
  }

  onMount(() => {
    if (stateKey) {
      try {
        viewStorage = window.sessionStorage;
      } catch {
        /* Storage can be disabled. */
      }
      const saved =
        viewStorage &&
        loadTableView(viewStorage, stateKey, { columns, filters });
      if (saved) {
        // Controlled search stays with its workspace across table mounts.
        if (searchValue === undefined) query = saved.query;
        applied = saved.applied;
        hidden = saved.hidden;
        compact = saved.compact;
        sortKey = saved.sortKey;
        sortDirection = saved.sortDirection;
        page = saved.page;
        pageSize = saved.pageSize;
      }
    }
    viewReady = true;
  });
  $effect(() => {
    if (!viewReady || !viewStorage || !stateKey) return;
    // Keep the requested page while rows are loading; currentPage clamps rendering.
    saveTableView(viewStorage, stateKey, {
      query,
      applied,
      hidden,
      compact,
      sortKey,
      sortDirection,
      page,
      pageSize,
    });
  });
  function sort(key: string) {
    sortDirection =
      sortKey === key && sortDirection === "ascending"
        ? "descending"
        : "ascending";
    sortKey = key;
    page = 1;
  }
  const descriptors = $derived(
    filters.map((filter) => ({
      id: filter.key,
      label: filter.label,
      mode: "multi" as const,
      searchable: filter.searchable ?? searchableFilters,
      icon: filter.key === "category" ? glyphs.layers : glyphs.tag,
      options: filter.options,
    })),
  );
  function applyFilter(patch: Record<string, string | string[] | null>) {
    for (const filter of filters) {
      if (filter.key in patch)
        applied = {
          ...applied,
          [filter.key]: Array.isArray(patch[filter.key])
            ? (patch[filter.key] as string[])
            : [],
        };
    }
    page = 1;
  }
  function clearFilter(key: string) {
    applied = { ...applied, [key]: [] };
    page = 1;
  }
  function setSearch(value: string) {
    if (onsearch) onsearch(value);
    else query = value;
    page = 1;
  }
  function clearAll() {
    setSearch("");
    applied = {};
    searchInput.focus();
  }
</script>

{#snippet recordRow(row?: RecordRow)}
  <tr role={mobileSummary ? "row" : undefined} class="record-row" aria-hidden={row ? undefined : true}>
    {#each visibleColumns as column (column.key)}
      <td
        role={mobileSummary ? "cell" : undefined}
        class:numeric={column.numeric}
        class:summary-primary={column.key === mobileSummary?.primary}
        class:summary-secondary={column.key === mobileSummary?.secondary}
        class:summary-status={column.key === mobileSummary?.status}
      >
        {#if !row}
          <Skeleton class="cell-skeleton" />
        {:else if cell}
          {@render cell(row, column.key)}
        {:else}
          {row[column.key] ?? "—"}
        {/if}
      </td>
    {/each}
    {#if actions}
      <td role={mobileSummary ? "cell" : undefined} class={["actions-cell", compactActions && "compact-actions"]}>
        <div class="row-actions">
          {#if row}
            {@render actions(row)}
          {:else}
            <Skeleton style="width: 2rem; height: 1rem" />
          {/if}
        </div>
      </td>
    {/if}
  </tr>
{/snippet}

<section class="record-panel" class:has-summary={mobileSummary} aria-label={label}>
  <ListToolbar>
    {#snippet search()}
      <label class="search"
        ><span class="search-icon"><Icon icon={glyphs.search} /></span><input
          type="search"
          aria-label={`Search ${label.toLowerCase()}`}
          placeholder={searchPlaceholder}
          bind:this={searchInput}
          value={activeQuery}
          oninput={(event) => setSearch(event.currentTarget.value)}
        /></label
      >
    {/snippet}
    {#snippet chips()}
      {#each filterOptions.filter((filter) => applied[filter.key]?.length) as filter (filter.key)}
        <FilterChip
          label={filter.label}
          value={filter.options
            .filter((option) => applied[filter.key].includes(option.value))
            .map((option) => option.label)
            .join(", ")}
          onclear={() => clearFilter(filter.key)}
        />
      {/each}
    {/snippet}
    {#snippet filters()}
      <div class="query-actions">
        {#if filterOptions.length}
          <FilterMenu {descriptors} searchableRoot={searchableFilters} values={applied} onapply={applyFilter} />
        {/if}
        {#if mobileSummary}
          <div class="summary-switch">
            <Tooltip label={viewLabel}>
              <Button
                variant="secondary"
                size="icon"
                aria-label={viewLabel}
                onclick={() => (showFullTable = !showFullTable)}
              >
                <span class="summary-switch-icon" aria-hidden="true">
                  <Icon icon={showFullTable ? glyphs.rowsComfortable : glyphs.columns} />
                </span>
              </Button>
            </Tooltip>
          </div>
        {/if}
      </div>
    {/snippet}
    {#snippet density()}<DensityToggle
        value={compact ? "compact" : "comfortable"}
        onchange={(value) => (compact = value === "compact")}
      />{/snippet}
    {#snippet columns()}<ListColumnsMenu
        items={columnOptions.map((column) => ({
          key: column.key,
          label: column.label,
          fixed: column.locked,
        }))}
        hiddenColumns={hidden}
        onchange={(value) => (hidden = value)}
      />{/snippet}
    {#snippet actions()}
      {#if toolbarActions}
        <div class="toolbar-actions">{@render toolbarActions()}</div>
      {/if}
    {/snippet}
  </ListToolbar>
  <!-- Keyboard focus lets users scroll a wide table horizontally. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="table-scroll"
    tabindex="0"
    role="region"
    aria-label={`${label} table`}
    aria-busy={loading}
  >
    <!-- Explicit roles preserve table semantics when summary rows use grid in WebKit. -->
    <table class={{ compact, "pinned-actions": pinActions, "record-summary": !showFullTable && mobileSummary }} role={mobileSummary ? "table" : undefined}>
      <caption class={stylex.attrs(recordTable.announcement).class}>{label}</caption>
      <thead
        ><tr>
          {#each visibleColumns as column (column.key)}
            <ListSortHeader
              column={column.key}
              label={column.label}
              currentSort={sortKey}
              dir={sortDirection === "ascending" ? "asc" : "desc"}
              align={column.numeric ? "end" : "start"}
              minWidth={column.minWidth}
              class={column.fitContent ? "fit-content" : undefined}
              onclick={() => sort(column.key)}
            />
          {/each}
          {#if actions}
            <th scope="col" class="actions-heading" aria-label={compactActions ? "Actions" : undefined}>
              {#if !compactActions}Actions{/if}
            </th>
          {/if}
        </tr></thead
      >
      <tbody role={mobileSummary ? "rowgroup" : undefined}>
        {#if loading}
          {#each { length: pageSize } as _, index (index)}
            {@render recordRow()}
          {/each}
        {:else if !shown.length}<tr
            ><td
              colspan={visibleColumns.length + (actions ? 1 : 0)}
              class="empty"
              ><p>{rows.length ? "No matching records" : emptyMessage}</p>
              {#if rows.length}<button class="text-action" onclick={clearAll}
                  >Clear search and filters</button
                >{/if}</td
            ></tr
          >
        {:else}
          {#each shown as row (row.id)}
            {@render recordRow(row)}
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
  {#if !loading}
    <Pagination
      page={currentPage}
      {pageSize}
      total={filtered.length}
      label={`${label} pagination`}
      class={mobileSummary && !showFullTable ? "mobile-list-pagination" : undefined}
      onchange={(next) => { page = next; onpagechange?.(); }}
    >
      <ListPageSizePicker
        size={pageSize}
        options={[12, 24, 48]}
        onpick={(size) => {
          pageSize = size;
          page = 1;
          onpagechange?.();
        }}
      />
    </Pagination>
  {/if}
</section>

<style>
  .record-panel {
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: max(0.75rem, var(--radius-panel));
    background: var(--bg-elev);
  }
  .query-actions {
    display: contents;
  }
  .summary-switch {
    display: none;
  }
  .summary-switch-icon {
    display: block;
    width: 1.125rem;
    height: 1.125rem;
  }
  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 16rem;
    max-width: 100%;
    height: 1.875rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-field);
    padding: 0 0.625rem;
    color: var(--fg-subtle);
    background: var(--bg-input);
  }
  .search-icon {
    display: block;
    flex: none;
    width: 0.875rem;
    height: 0.875rem;
  }
  input[type="search"] {
    width: 100%;
    min-width: 0;
    background: transparent;
    border: 0;
    font: inherit;
    font-size: 0.8125rem;
    color: var(--fg);
    outline: none;
    box-shadow: none;
  }
  .search:focus-within {
    border-color: var(--field-focus-border);
    box-shadow: 0 0 0 3px var(--field-focus-halo);
  }
  @media (forced-colors: active) {
    .search:focus-within {
      outline: 2px solid Highlight;
      outline-offset: 2px;
    }
    .search input:focus-visible {
      outline: none;
    }
  }
  .table-scroll {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8125rem;
    text-align: left;
  }
  thead {
    background: var(--bg-elev-2);
    color: var(--fg-muted);
    font-size: 0.6875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.025em;
    white-space: nowrap;
  }
  td {
    padding: 1.1rem 0.75rem;
    border-top: 1px solid var(--border-soft);
    vertical-align: middle;
  }
  .compact td {
    padding: 0.6rem 0.75rem;
  }
  td :global(.cell-skeleton) {
    width: min(80%, 12rem);
    height: 0.875rem;
    margin-block: 0.25rem;
  }
  tr:nth-child(even) td:first-child :global(.cell-skeleton) {
    width: min(60%, 9rem);
  }
  .summary-status :global(.cell-skeleton) {
    width: 4rem;
    height: 1.25rem;
    margin-block: 0;
    border-radius: 1rem;
  }
  tbody tr:not([aria-hidden]):hover {
    background: var(--bg-hover);
  }
  td.numeric {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .actions-heading,
  .actions-cell,
  .table-scroll :global(th.fit-content) {
    width: 1%;
    white-space: nowrap;
  }
  .actions-heading,
  .actions-cell {
    text-align: right;
  }
  .pinned-actions :is(.actions-heading, .actions-cell) {
    position: sticky;
    inset-inline-end: 0;
    z-index: 1;
  }
  .pinned-actions .actions-heading {
    background: var(--bg-elev-2);
  }
  .pinned-actions .actions-cell {
    background: var(--bg-elev);
  }
  .pinned-actions tr:hover .actions-cell {
    background: var(--bg-hover);
  }
  .actions-cell.compact-actions {
    padding-inline: 0.375rem;
  }
  .actions-heading {
    padding: 0.5rem 0.75rem;
  }
  .row-actions {
    width: max-content;
    margin-left: auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
    white-space: nowrap;
  }
  .empty {
    text-align: center;
    padding: 3rem 1rem;
    color: var(--fg-muted);
  }
  .text-action {
    margin-top: 0.75rem;
    color: var(--accent);
    text-decoration: underline;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  button:focus-visible,
  .table-scroll:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (width < 48rem) {
    :global(html:not([data-tauri-platform])) .has-summary .query-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    :global(html:not([data-tauri-platform])) .summary-switch {
      display: block;
    }
    :global(html:not([data-tauri-platform])) .has-summary :global(.taxmate-filter-trigger .trigger-label) {
      display: none;
    }
    :global(html:not([data-tauri-platform])) .record-summary,
    :global(html:not([data-tauri-platform])) .record-summary tbody {
      display: block;
    }
    :global(html:not([data-tauri-platform])) .record-summary thead,
    :global(html:not([data-tauri-platform])) .record-summary .record-row > td:not(
      .summary-primary, .summary-secondary, .summary-status, .actions-cell
    ) {
      display: none;
    }
    :global(html:not([data-tauri-platform])) .record-summary tbody > tr:not(.record-row),
    :global(html:not([data-tauri-platform])) .record-summary .empty {
      display: block;
    }
    :global(html:not([data-tauri-platform])) .record-summary .record-row {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 0.25rem 0.5rem;
      min-height: 4rem;
      padding: 0.625rem 0.75rem;
      border-top: 1px solid var(--border-soft);
    }
    :global(html:not([data-tauri-platform])) .record-summary .record-row > td {
      min-width: 0;
      border: 0;
      padding: 0;
      text-align: start;
    }
    :global(html:not([data-tauri-platform])) .record-summary .summary-primary {
      grid-column: 1 / 3;
      grid-row: 1;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    :global(html:not([data-tauri-platform])) .record-summary .summary-primary :global(a::after) {
      position: absolute;
      inset: 0;
      content: "";
    }
    :global(html:not([data-tauri-platform])) .record-summary .summary-secondary {
      grid-column: 1;
      grid-row: 2;
      color: var(--fg-muted);
      overflow-wrap: anywhere;
    }
    :global(html:not([data-tauri-platform])) .record-summary .summary-status {
      grid-column: 2;
      grid-row: 2;
      justify-self: end;
    }
    :global(html:not([data-tauri-platform])) .record-summary .actions-cell {
      grid-column: 3;
      grid-row: 1 / 3;
      width: auto;
      position: relative;
    }
  }
  @media (max-width: 767px) {
    .toolbar-actions {
      flex-basis: 100%;
      order: 3;
    }
    .search {
      width: 100%;
      height: 2rem;
    }
    td {
      padding: 0.8rem;
    }
  }
</style>

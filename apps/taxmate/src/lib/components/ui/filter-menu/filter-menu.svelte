<script lang="ts">
  import { tick } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import Menu from "../menu/menu.svelte";
  import Icon from "../icon/icon.svelte";
  import Checkbox from "../checkbox/checkbox.svelte";
  import { SearchBox } from "../search-box";
  import { filterMenu } from "./filter-menu.styles";
  import { glyphs } from "../icons";
  import {
    cloneFilterValues,
    filterPatch,
    toggleFilterValue,
    type FilterDescriptor,
    type FilterValue,
  } from "./filter-types";

  let {
    descriptors,
    values,
    onapply,
    label = "Add filter",
    iconOnly = false,
    rootLabel = "Add filter",
    compact = false,
    searchableRoot = false,
    align = "left",
    mobileSheet = true,
    backLabel = "Back",
    emptyRootLabel,
    onopenchange,
  }: {
    descriptors: FilterDescriptor[];
    values: Record<string, FilterValue>;
    onapply: (patch: Record<string, FilterValue>) => void;
    label?: string;
    iconOnly?: boolean;
    rootLabel?: string;
    compact?: boolean;
    searchableRoot?: boolean;
    align?: "left" | "right";
    mobileSheet?: boolean;
    backLabel?: string;
    emptyRootLabel?: string;
    onopenchange?: (open: boolean) => void;
  } = $props();

  let activeFilterId = $state<string | null>(null);
  let picked = $state<Record<string, FilterValue>>({});
  let search = $state("");
  const rootButtons = new SvelteMap<string, HTMLButtonElement>();
  const activeDescriptor = $derived(
    descriptors.find((descriptor) => descriptor.id === activeFilterId),
  );
  const term = $derived(search.trim().toLocaleLowerCase());
  const visibleDescriptors = $derived(
    searchableRoot && term
      ? descriptors.filter(({ label }) => label.toLocaleLowerCase().includes(term))
      : descriptors,
  );
  const visibleOptions = $derived.by(() => {
    if (!activeDescriptor) return [];
    if (!activeDescriptor.searchable || !term) return activeDescriptor.options;
    return activeDescriptor.options.filter((option) =>
      `${option.label} ${option.description ?? ""}`
        .toLocaleLowerCase()
        .includes(term),
    );
  });

  function setOpen(open: boolean) {
    activeFilterId = null;
    search = "";
    picked = open ? cloneFilterValues(descriptors, values) : {};
    onopenchange?.(open);
  }

  function openFilter(id: string) {
    activeFilterId = id;
    search = "";
  }

  async function back() {
    const previous = activeFilterId;
    activeFilterId = null;
    search = "";
    await tick();
    if (previous) rootButtons.get(previous)?.focus();
  }

  function isPicked(descriptor: FilterDescriptor, value: string) {
    const current = picked[descriptor.id];
    return descriptor.mode === "single"
      ? current === value
      : Array.isArray(current) && current.includes(value);
  }

  function pick(descriptor: FilterDescriptor, value: string) {
    picked = {
      ...picked,
      [descriptor.id]: toggleFilterValue(
        descriptor,
        picked[descriptor.id],
        value,
      ),
    };
  }

  function apply(descriptor: FilterDescriptor, close: () => void) {
    onapply(filterPatch(descriptor, picked));
    close();
  }

  function focusOnOpen(node: HTMLElement) {
    node.focus();
  }

  function rememberRootButton(id: string) {
    return (node: HTMLButtonElement) => {
      rootButtons.set(id, node);
      return () => rootButtons.delete(id);
    };
  }
</script>

{#snippet searchField(name: string, placeholder = name)}
  <div class="search-row">
    <SearchBox
      value={search}
      onsearch={(value) => search = value ?? ""}
      label={name}
      {placeholder}
      autofocus={!!activeDescriptor}
      size="compact"
      debounceMs={0}
      inputClass={filterMenu.searchInput}
    />
  </div>
{/snippet}

<Menu
  {label}
  panelRole="dialog"
  {align}
  {mobileSheet}
  panelClass={compact ? "taxmate-filter-panel taxmate-filter-compact" : "taxmate-filter-panel"}
  triggerClass="taxmate-filter-trigger"
  onopenchange={setOpen}
>
  {#snippet trigger()}
    <span data-icon class="menu-icon" aria-hidden="true"
      ><Icon icon={glyphs.filter} /></span
    >
    {#if !iconOnly}<span class="trigger-label">{label}</span>{/if}
  {/snippet}
  {#snippet content({ close })}
    <span class="accent-edge" aria-hidden="true"></span>
    {#if activeFilterId === null}
      <div class="root-header" data-menu-heading>{rootLabel}</div>
      {#if searchableRoot}
        {@render searchField("Search filters")}
      {/if}
      {#each visibleDescriptors as descriptor (descriptor.id)}
        <button
          {@attach rememberRootButton(descriptor.id)}
          type="button"
          class="root-item"
          data-menu-row
          onclick={() => openFilter(descriptor.id)}
        >
          {#if descriptor.icon}<span
              data-icon
              class="filter-icon"
              aria-hidden="true"><Icon icon={descriptor.icon} /></span
            >{/if}
          <span>{descriptor.label}</span>
          <span data-icon class="next-icon" aria-hidden="true"
            ><Icon icon={glyphs.chevronRight} /></span
          >
        </button>
      {/each}
      {#if descriptors.length === 0 && emptyRootLabel}
        <div class="empty-options">{emptyRootLabel}</div>
      {:else if term && !visibleDescriptors.length}
        <div class="empty-options">No matches</div>
      {/if}
    {:else if activeDescriptor}
      <div class="section-header">
        <button
          {@attach activeDescriptor.searchable ? undefined : focusOnOpen}
          type="button"
          onclick={() => void back()}
          aria-label={backLabel}
          class="back-button"
        >
          <span data-icon class="back-icon" aria-hidden="true"
            ><Icon icon={glyphs.chevronLeft} /></span
          >
        </button>
        <span>{activeDescriptor.label}</span>
      </div>
      {#if activeDescriptor.searchable}
        {@render searchField(`Search ${activeDescriptor.label}`, activeDescriptor.searchPlaceholder)}
      {/if}
      {#if !activeDescriptor.options.length}
        <div class="empty-options">
          {activeDescriptor.emptyLabel ?? "No options"}
        </div>
      {:else if !visibleOptions.length}
        <div class="empty-options">No matches</div>
      {:else}
        <div class="options" role="group" aria-label={activeDescriptor.label}>
          {#each visibleOptions as option (option.value)}
            <button
              type="button"
              role="checkbox"
              aria-checked={isPicked(activeDescriptor, option.value)}
              onclick={() => pick(activeDescriptor, option.value)}
              class={[
                "option",
                isPicked(activeDescriptor, option.value) && "selected",
              ]}
            >
              <Checkbox checked={isPicked(activeDescriptor, option.value)} />
              <span class="option-details"
                ><span class="option-label">{option.label}</span
                >{#if option.description}<span class="option-description"
                    >{option.description}</span
                  >{/if}</span
              >
            </button>
          {/each}
        </div>
      {/if}
      <div class="footer">
        <button type="button" class="footer-button cancel" onclick={close}
          >Cancel</button
        >
        <button
          type="button"
          class="footer-button apply"
          onclick={() => apply(activeDescriptor, close)}>Apply</button
        >
      </div>
    {/if}
  {/snippet}
</Menu>

<style>
  :global(.taxmate-filter-panel) {
    width: max-content;
    min-width: 13.75rem;
    max-width: 18rem;
  }
  :global(.menu-panel.taxmate-filter-panel):has(.search-row) {
    display: flex;
    flex-direction: column;
  }
  @media (min-width: 768px) {
    /* Leave room for the trigger and viewport padding on either side. */
    :global(.menu-panel.taxmate-filter-panel):has(.search-row) {
      width: 18rem;
      max-height: calc(50dvh - 2rem);
    }
    :global(.menu-panel.taxmate-filter-panel.taxmate-filter-compact) {
      width: 11.5rem;
      min-width: 0;
    }
  }
  :global(.taxmate-filter-trigger) {
    height: 1.875rem;
    min-height: 1.875rem;
    gap: 0.375rem;
    padding-inline: 0.625rem;
    background: var(--bg);
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--fg-muted);
  }
  :global(.taxmate-filter-trigger:hover) {
    color: var(--fg);
    background: var(--bg-hover);
  }
  .menu-icon {
    display: block;
    flex: none;
    width: 0.875rem;
    height: 0.875rem;
  }
  .trigger-label {
    display: inline;
  }
  .accent-edge {
    display: none;
  }
  .section-header {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.5rem 0.625rem 0.25rem;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--fg-subtle);
    text-transform: uppercase;
  }
  .root-item,
  .option {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 0.5rem;
    border: 1px solid transparent;
    padding: 0.375rem 0.625rem;
    text-align: left;
    font-size: 12.5px;
    color: var(--fg);
    cursor: pointer;
    outline: none;
    transition:
      background-color 160ms var(--ease-ui),
      color 160ms var(--ease-ui),
      border-color 160ms var(--ease-ui),
      box-shadow 160ms var(--ease-ui);
  }
  .option {
    border-radius: 0.25rem;
    margin-block: 0.125rem;
  }
  .option:hover,
  .selected {
    background: var(--bg-hover);
  }
  :global(.taxmate-filter-compact) .option:not(.selected):is(:hover, :focus-visible) {
    background: var(--bg-elev-2);
  }
  .root-item:focus-visible,
  .option:focus-visible,
  .back-button:focus-visible,
  .footer-button:focus-visible {
    border-color: color-mix(in oklch, var(--accent) 60%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 18%, transparent);
  }
  .filter-icon,
  .next-icon {
    display: block;
    flex: none;
    width: 0.875rem;
    height: 0.875rem;
    color: var(--fg-subtle);
  }
  .next-icon {
    margin-left: auto;
  }
  .back-button {
    display: grid;
    width: 1.25rem;
    height: 1.25rem;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: var(--radius-field);
    color: var(--fg-subtle);
    outline: none;
    cursor: pointer;
  }
  .back-button:hover {
    background: var(--bg-hover);
  }
  .back-icon {
    display: block;
    width: 0.75rem;
    height: 0.75rem;
  }
  .options {
    max-height: 18rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-block: 0.75rem;
    padding-right: 0.25rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border) transparent;
  }
  .option-details {
    display: flex;
    min-width: 0;
    flex-direction: column;
  }
  .option-label,
  .option-description {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .option-description {
    white-space: normal;
    font-size: 11.5px;
    color: var(--fg-subtle);
  }
  .footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.375rem;
    margin-top: 0.25rem;
    border-top: 1px solid var(--border-soft);
    padding-top: 0.375rem;
  }
  .footer-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.375rem;
    min-height: 1.875rem;
    border: 1px solid transparent;
    border-radius: var(--radius-field);
    padding: 0.25rem 0.625rem;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    outline: none;
    transition:
      background-color 160ms var(--ease-ui),
      border-color 160ms var(--ease-ui),
      box-shadow 160ms var(--ease-ui),
      scale 160ms var(--ease-ui);
  }
  .footer-button:active {
    scale: 0.97;
  }
  .cancel {
    color: var(--fg);
  }
  .cancel:hover {
    background: var(--bg-hover);
  }
  .apply {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
  }
  .apply:hover {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
  }
  .search-row {
    padding: 0 0.625rem 0.25rem;
  }
  .empty-options {
    padding: 0.5rem 0.625rem;
    font-size: 12.5px;
    color: var(--fg-subtle);
  }
  @media (max-width: 767px) {
    :global(.taxmate-filter-panel) {
      width: auto;
      min-width: 0;
      max-width: none;
      --menu-panel-padding: 0.5rem;
    }
    :global(.taxmate-filter-trigger) {
      height: 2rem;
      min-width: 2.125rem;
      justify-content: center;
      padding-inline: 0.5rem;
    }
    .trigger-label {
      display: none;
    }
    .accent-edge {
      display: block;
      width: 2.25rem;
      height: 0.25rem;
      margin: 0 auto 0.25rem;
      border-radius: 999px;
      background: var(--border);
    }
    .root-header[data-menu-heading] {
      padding: 0.25rem 0.5rem 0.5rem;
      font-size: 11.5px;
    }
    .section-header {
      gap: 0.5rem;
      padding: 0.5rem 0.25rem;
      font-size: 11.5px;
    }
    .root-item,
    .option {
      gap: 0.75rem;
      padding: 0.625rem 0.75rem;
      font-size: 15px;
    }
    .root-item {
      min-height: 2.75rem;
    }
    .option {
      min-height: 3rem;
    }
    .filter-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .next-icon {
      width: 1rem;
      height: 1rem;
    }
    .back-button {
      width: 2.25rem;
      height: 2.25rem;
    }
    .back-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .options {
      max-height: 42vh;
      padding-right: 0;
    }
    .option-description {
      font-size: 12.5px;
    }
    .footer {
      gap: 0.5rem;
      margin-top: 0.5rem;
      padding: 0.75rem 0.25rem 0.25rem;
    }
    .footer-button {
      flex: 1;
    }
    .search-row {
      padding-inline: 0.75rem;
    }
    .empty-options {
      padding: 0.5rem 0.75rem;
      font-size: 0.875rem;
    }
  }
</style>

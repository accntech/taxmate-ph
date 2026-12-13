<script lang="ts" module>
  import { glyphs } from "../glyphs";

  import { type Snippet } from "svelte";

  import { combobox as comboboxLayout } from "./combobox.styles";
  import { get as getStore } from "svelte/store";

  import { styleAttributes } from "../styles/style-attributes";

  export type ComboboxOption<
    TValue extends string = string,
    TData = undefined,
  > = {
    value: TValue;
    label: string;
    secondary?: string;
    badge?: string;
    group?: string;
    disabled?: boolean;
    data?: TData;
  };
</script>

<script lang="ts" generics="TValue extends string = string, TData = undefined">
  import type { ChangeDetails } from "@ui-sdk/core";
  import type { ComboboxOpenChangeReason, ListHighlightDetails } from "@ui-sdk/core/combobox";
  import {
    Combobox as SdkCombobox,
    ComboboxClear,
    ComboboxContent,
    ComboboxCreate,
    ComboboxInput,
    ComboboxItem,
    ComboboxList,
    ComboboxTrigger,
    createComboboxController,
  } from "@ui-sdk/svelte/combobox";
  import CheckIcon from "@solar-icons/svelte/linear/check";
  import AddIcon from "@solar-icons/svelte/linear/add";
  import { Icon as SolarIcon } from "../icon/base";

  import * as stylex from "@stylexjs/stylex";
  import {
    createVirtualizer,
    observeElementRect,
  } from "@tanstack/svelte-virtual";
  import fuzzysort from "fuzzysort";
  import SearchHighlight from "../search-highlight.svelte";

  import { tick } from "svelte";
  import { ACTIVE_MODAL_SELECTOR } from "../dialog/active-modal";
  import { getPopoverPortalParent } from "../date-input/date-popover";
  import { watchTriggerVisibility } from "../utils/trigger-visibility";

  import type { AriaAttributes } from "svelte/elements";

  type Props = {
    "aria-required"?: AriaAttributes["aria-required"];
    "aria-describedby"?: AriaAttributes["aria-describedby"];
    "aria-invalid"?: AriaAttributes["aria-invalid"];
    options: ComboboxOption<TValue, TData>[];
    value: TValue | TValue[] | null;
    onValueChange: (v: TValue | TValue[] | null) => void;
    onCreate?: (query: string) => void;
    createLabel?: string;
    multiple?: boolean;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyMessage?: string;
    disabled?: boolean;
    invalid?: boolean;
    clearable?: boolean;
    id?: string;
    name?: string;
    popupWidth?: number;
    wrapOptions?: boolean;
    uppercaseLabels?: boolean;
    monospace?: "label" | "secondary";
    itemHeight?: number;
    maxVisibleItems?: number;
    class?: string;
    option?: Snippet<[ComboboxOption<TValue, TData>, Snippet<["label" | "secondary" | "badge"]>]>;
    trigger?: Snippet<[ComboboxOption<TValue, TData>]>;
  };

  let {
    "aria-required": ariaRequired,
    "aria-describedby": describedBy,
    "aria-invalid": ariaInvalid,
    options,
    value,
    onValueChange,
    onCreate,
    createLabel,
    multiple = false,
    placeholder = "Select…",
    searchPlaceholder = "Search…",
    emptyMessage = "No results",
    disabled = false,
    invalid = false,
    clearable = false,
    id,
    name,
    popupWidth,
    wrapOptions = false,
    uppercaseLabels = false,
    monospace,
    itemHeight = 32,
    maxVisibleItems = 8,
    sx,
    class: klass = "",
    option: optionSnippet,
    trigger: triggerSnippet,
  }: Props & { sx?: stylex.StyleXStyles } = $props();

  let open = $state(false);
  let query = $state("");
  let triggerEl = $state<HTMLButtonElement | null>(null);
  let popoverEl = $state<HTMLDivElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let listEl = $state<HTMLDivElement | null>(null);
  let scrollTop = $state(0);
  let pendingOpen = 0;
  const controller = createComboboxController<TValue, boolean>();
  const popupContainer = $derived(triggerEl ? getPopoverPortalParent(triggerEl, triggerEl.ownerDocument.body) : undefined);

  type MatchedOption = ComboboxOption<TValue, TData> & {
    labelIndexes: ReadonlyArray<number>;
    secondaryIndexes: ReadonlyArray<number>;
    badgeIndexes: ReadonlyArray<number>;
  };
  type Row =
    | { kind: "header"; key: string; label: string }
    | { kind: "option"; key: string; option: MatchedOption; position: number };

  const selectedSet = $derived.by<Set<TValue>>(() => {
    if (multiple) return new Set(Array.isArray(value) ? value : []);
    return new Set(value != null && !Array.isArray(value) ? [value] : []);
  });

  const normalizedQuery = $derived(query.trim().toLocaleLowerCase());
  const filteredOptions = $derived.by<MatchedOption[]>(() => {
    if (!normalizedQuery) {
      return options.map((option) => ({
        ...option,
        labelIndexes: [],
        secondaryIndexes: [],
        badgeIndexes: [],
      }));
    }

    return fuzzysort
      .go(normalizedQuery, options, {
        keys: [
          (option) => option.label,
          (option) => option.secondary ?? "",
          (option) => option.badge ?? "",
        ],
        limit: 0,
        threshold: 0,
      })
      .map((result) => ({
        ...result.obj,
        labelIndexes: result[0].indexes,
        secondaryIndexes: result[1].indexes,
        badgeIndexes: result[2].indexes,
      }));
  });

  const filteredFlat = $derived.by<Row[]>(() => {
    const grouped = filteredOptions.reduce<Record<string, MatchedOption[]>>(
      (groups, option) => {
        const group = option.group ?? "";
        if (!groups[group]) groups[group] = [];
        groups[group].push(option);
        return groups;
      },
      {},
    );
    const rows: Row[] = [];
    let position = 0;

    for (const [group, groupOptions] of Object.entries(grouped)) {
      if (group)
        rows.push({ kind: "header", key: `group:${group}`, label: group });
      for (const option of groupOptions) {
        rows.push({
          kind: "option",
          key: `option:${option.value}`,
          option,
          position,
        });
        position += 1;
      }
    }

    return rows;
  });

  const sdkItems = $derived(filteredFlat.flatMap((row) =>
    row.kind === "option" ? [{ value: row.option.value, label: row.option.label, disabled: row.option.disabled }] : []
  ));

  const selectedLabels = $derived.by(() => {
    if (selectedSet.size === 0) return [];
    const map = new Map(options.map((o) => [o.value, o.label]));
    return [...selectedSet].map((v) => map.get(v) ?? String(v));
  });

  const selectedOption = $derived.by(() => {
    if (multiple || selectedSet.size === 0) return null;
    const v = [...selectedSet][0];
    return options.find((o) => o.value === v) ?? null;
  });

  const trimmedQuery = $derived(query.trim());

  const exactMatch = $derived.by(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return false;
    return options.some((o) => o.label.toLowerCase() === q);
  });

  const showCreate = $derived(typeof onCreate === "function" && trimmedQuery.length > 0 && !exactMatch);

  const viewportHeight = $derived(itemHeight * maxVisibleItems);
  const rowVirtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: 0,
    getScrollElement: () => listEl,
    estimateSize: (index) =>
      filteredFlat[index]?.kind === "header" ? 32 : itemHeight,
    getItemKey: (index) => filteredFlat[index]?.key ?? index,
    initialRect: { width: 0, height: 300 },
    observeElementRect: (instance, callback) =>
      observeElementRect(instance, (rect) =>
        callback({ width: rect.width, height: rect.height || viewportHeight }),
      ),
    measureElement: (element, entry) => {
      const index = Number(element.dataset.index);
      return (
        entry?.borderBoxSize?.[0]?.blockSize ||
        element.offsetHeight ||
        (filteredFlat[index]?.kind === "header" ? 32 : itemHeight)
      );
    },
    overscan: 4,
  });

  $effect(() => {
    const rows = filteredFlat;
    const scrollElement = listEl;
    getStore(rowVirtualizer).setOptions({
      count: rows.length,
      getScrollElement: () => scrollElement,
      estimateSize: (index) =>
        rows[index]?.kind === "header" ? 32 : itemHeight,
      getItemKey: (index) => rows[index]?.key ?? index,
    });
  });

  const visibleRows = $derived($rowVirtualizer.getVirtualItems().flatMap((virtualItem) => {
    const row = filteredFlat[virtualItem.index];
    return row && row.key === virtualItem.key ? [{ virtualItem, row }] : [];
  }));
  const totalHeight = $derived($rowVirtualizer.getTotalSize());
  const canScrollUp = $derived(scrollTop > 0);
  const canScrollDown = $derived(totalHeight - scrollTop - ($rowVirtualizer.scrollRect?.height ?? viewportHeight) > 1);

  function onOpenChange(next: boolean, details: ChangeDetails<ComboboxOpenChangeReason>) {
    if (next) {
      const dialog = triggerEl?.closest("dialog");
      const motion = dialog?.getAnimations().filter(({ playState }) => playState === "running") ?? [];
      if (dialog && motion.length) {
        // The drawer moves its trigger without resizing it. Place the popup
        // after the drawer transition finishes.
        details.cancel();
        const request = ++pendingOpen;
        void Promise.allSettled(motion.map((animation) => animation.finished)).then(() => {
          if (request === pendingOpen && dialog.matches(ACTIVE_MODAL_SELECTOR) && triggerEl?.isConnected) controller.setOpen(true);
        });
        return;
      }
      query = "";
      scrollTop = 0;
      void tick().then(() => {
        if (!open) return;
        controller.setQuery("");
        inputEl?.focus({ preventScroll: true });
        const highlighted = controller.getHighlighted();
        if (highlighted !== null) scrollToOption(highlighted, "center");
      });
      return;
    }

    pendingOpen++;
    const { reason, event } = details;
    if (reason === "escape-key" || reason === "item-press" || reason === "trigger-press" ||
      (reason === "focus-out" && event instanceof KeyboardEvent && event.key === "Tab")) {
      triggerEl?.focus({ preventScroll: true });
    }
  }

  function scrollToOption(value: TValue, align: "auto" | "center" = "auto") {
    const index = filteredFlat.findIndex((row) => row.kind === "option" && row.option.value === value);
    if (index !== -1) getStore(rowVirtualizer).scrollToIndex(index, { align });
  }

  async function onHighlight(value: TValue | null, { event }: ListHighlightDetails) {
    if (value === null || event instanceof PointerEvent) return;
    await tick();
    if (controller.getHighlighted() === value) scrollToOption(value);
  }

  function guardClippedHover(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (!listEl || event.pointerType === "touch") return;
    // The SDK reveals hovered options before our highlight callback settles.
    // Keep a partially visible row from snapping into view under the pointer.
    const row = event.currentTarget.getBoundingClientRect();
    const viewport = listEl.getBoundingClientRect();
    if (row.top < viewport.top || row.bottom > viewport.bottom) event.stopPropagation();
  }

  function handleSearchInput() {
    getStore(rowVirtualizer).scrollToOffset(0);
    scrollTop = 0;
  }

  function handleSearchKeydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Enter") notifyReselection(controller.getHighlighted());
    if (event.key === "Home" || event.key === "End") {
      const eligible = sdkItems.filter((option) => !option.disabled);
      const item = event.key === "Home" ? eligible[0] : eligible.at(-1);
      if (!item) return;
      event.preventDefault();
      controller.highlight(item.value);
    }
  }

  function notifyReselection(option: TValue | null) {
    // Choosing the same code can reapply its default rate. The SDK emits a
    // value-change notification only when the value changes.
    if (!multiple && option !== null && option === value) onValueChange(option);
  }

  function handleTriggerKeydown(event: KeyboardEvent) {
    if (canClear && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      controller.clear();
    }
  }

  function createOption(query: string) {
    onCreate?.(query);
    if (multiple) {
      controller.close({ reason: "item-press" });
    }
  }

  function measureRow(node: HTMLDivElement) {
    getStore(rowVirtualizer).measureElement(node);
  }

  $effect(() => {
    if (!open || !triggerEl || !popoverEl) return;
    return watchTriggerVisibility(triggerEl, popoverEl, () => {
      controller.close({ reason: "focus-out" });
    });
  });

  const triggerLabel = $derived.by(() => {
    if (multiple) {
      if (selectedLabels.length === 0) return placeholder;
      if (selectedLabels.length <= 2) return selectedLabels.join(", ");
      return `${selectedLabels.length} selected`;
    }
    return selectedLabels[0] ?? placeholder;
  });

  const hiddenValue = $derived(
    multiple ? (Array.isArray(value) ? value.join(",") : "") : (value ?? ""),
  );

  const canClear = $derived(clearable && !disabled && selectedSet.size > 0);
</script>

{#snippet highlightedText(text: string, indexes: ReadonlyArray<number> = [])}
  <SearchHighlight {text} {indexes} />
{/snippet}

{#snippet itemBadge(label: string, indexes: ReadonlyArray<number> = [])}
  <span class={[stylex.attrs(comboboxLayout.displayLabel).class]}>
    {@render highlightedText(label, indexes)}
  </span>
{/snippet}

<SdkCombobox
  {controller}
  bind:open
  bind:query
  {value}
  {multiple}
  {disabled}
  {onOpenChange}
  {onHighlight}
  onValueChange={(next, details) => {
    // An emptied search does not clear the saved selection.
    if (details.reason === "input-change") details.cancel();
    else onValueChange(next);
  }}
  items={sdkItems}
  filter={false}
  autoHighlight="always"
  keepQuery
  modal={false}
>
  <div
    data-slot="combobox"
    {...styleAttributes(
      [comboboxLayout.positioningFrame, sx],
      [klass].flat(Infinity).filter(Boolean).join(" "),
    )}
  >
    {#if name}
      <input type="hidden" {name} value={hiddenValue} />
    {/if}
    <ComboboxTrigger
      {id}
      onkeydown={handleTriggerKeydown}
      class={stylex.attrs(comboboxLayout.trigger).class}
    >
      {#snippet render({ props })}
        <button
          bind:this={triggerEl}
          {...props}
          role="combobox"
          aria-haspopup="listbox"
          aria-disabled={disabled}
          aria-required={ariaRequired}
          aria-describedby={describedBy}
          aria-invalid={invalid || ariaInvalid || false}
          aria-keyshortcuts={canClear ? "Delete Backspace" : undefined}
          data-invalid={invalid ? "true" : undefined}
        >
          {#if triggerSnippet && selectedOption}
            {@render triggerSnippet(selectedOption)}
          {:else if selectedOption}
            <span class={[stylex.attrs(comboboxLayout.selection).class]}>
              {#if selectedOption.secondary}
                <span class={[stylex.attrs(comboboxLayout.secondary).class, monospace === "secondary" && "font-mono"]}>
                  {selectedOption.secondary}
                </span>
              {/if}
              <span class={[stylex.attrs(comboboxLayout.label, uppercaseLabels && comboboxLayout.uppercaseLabel).class, monospace === "label" && "font-mono"]}
                >{selectedOption.label}</span
              >
              {#if selectedOption.badge}
                {@render itemBadge(selectedOption.badge)}
              {/if}
            </span>
          {:else}
            <span
              class={[
                stylex.attrs(
                  comboboxLayout.label,
                  selectedLabels.length === 0 && comboboxLayout.placeholder,
                  selectedLabels.length > 0 && uppercaseLabels && comboboxLayout.uppercaseLabel,
                ).class,
              ]}
            >
              {triggerLabel}
            </span>
          {/if}
          <span
            data-icon
            class={[
              stylex.attrs(
                [comboboxLayout.chevron],
                canClear && comboboxLayout.clearButtonSpace,
              ).class,
            ]}
            aria-hidden="true"><SolarIcon icon={glyphs.chevronDown} /></span
          >
        </button>
      {/snippet}
    </ComboboxTrigger>

    {#if canClear}
      <ComboboxClear
        type="button"
        tabindex={-1}
        aria-label="Clear selection"
        onclick={() => triggerEl?.focus({ preventScroll: true })}
        class={[stylex.attrs(comboboxLayout.clearButton).class]}
      >
        <span
          data-icon
          class={[stylex.attrs([comboboxLayout.clearIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.closeCircle} /></span
        >
      </ComboboxClear>
    {/if}

    <ComboboxContent
      anchor={triggerEl ?? undefined}
      container={popupContainer}
      side="bottom"
      align="start"
      sideOffset={6}
      collisionPadding={8}
      style={`width: ${popupWidth === undefined ? "var(--anchor-width)" : `${popupWidth}px`};`}
      class={["taxmate-combobox-popup", stylex.attrs(comboboxLayout.popup, wrapOptions && comboboxLayout.wrappingPopup).class]}
    >
      {#snippet render({ props })}
        <div {...props} bind:this={popoverEl}>
          <div class={[stylex.attrs(comboboxLayout.searchRow).class]}>
            <label class={[stylex.attrs(comboboxLayout.searchField).class]}>
              <span
                data-icon
                class={[stylex.attrs([comboboxLayout.searchIcon]).class]}
                aria-hidden="true"><SolarIcon icon={glyphs.search} /></span
              >
              <ComboboxInput
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                aria-describedby={describedBy}
                class={[stylex.attrs(comboboxLayout.searchInput).class]}
                oninput={handleSearchInput}
                onkeydown={handleSearchKeydown}
              >
                {#snippet render({ props })}
                  <input
                    {...props}
                    bind:this={inputEl}
                    aria-required={ariaRequired}
                    aria-invalid={invalid || ariaInvalid || undefined}
                  />
                {/snippet}
              </ComboboxInput>
            </label>
          </div>
          {#if filteredOptions.length === 0}
            <div
              role="status"
              class={[
                stylex.attrs(
                  comboboxLayout.emptyMessage,
                  showCreate
                    ? comboboxLayout.emptyWithCreate
                    : comboboxLayout.emptyWithoutCreate,
                ).class,
              ]}
            >
              {emptyMessage}
            </div>
          {/if}
          <ComboboxList>
            {#if filteredOptions.length > 0}
              <div class={[stylex.attrs(comboboxLayout.positioningFrame, wrapOptions && comboboxLayout.wrappingOptionsFrame).class]}>
                <div
                  bind:this={listEl}
                  class={[stylex.attrs(comboboxLayout.options, wrapOptions && comboboxLayout.wrappingOptions).class]}
                  style:max-height="min({viewportHeight}px, calc(var(--combobox-list-room, 100dvh) - 60px - {showCreate ? Math.min(itemHeight, 36) + 2 : 0}px))"
                  onscroll={(event) => (scrollTop = event.currentTarget.scrollTop)}
                >
                  <div
                    class={[stylex.attrs(comboboxLayout.spacer).class]}
                    style:height="{totalHeight}px"
                  >
                    {#each visibleRows as { virtualItem, row } (row.key)}
                      <div
                        {@attach measureRow}
                        data-index={virtualItem.index}
                        class={[stylex.attrs(comboboxLayout.virtualRow).class]}
                        style:transform="translateY({virtualItem.start}px)"
                      >
                        {#if row.kind === "header"}
                          <div
                            class={[stylex.attrs(comboboxLayout.groupHeader).class]}
                          >
                            {row.label}
                          </div>
                        {:else}
                          {@const sel = selectedSet.has(row.option.value)}
                          <div
                            onpointermovecapture={guardClippedHover}
                            class={[stylex.attrs(comboboxLayout.groupBody).class]}
                          >
                            <ComboboxItem
                              value={row.option.value}
                              label={row.option.label}
                              disabled={row.option.disabled}
                              index={row.position}
                              onclick={() => !row.option.disabled && notifyReselection(row.option.value)}
                              class={["taxmate-combobox-option", stylex.attrs(
                                comboboxLayout.option,
                                wrapOptions && comboboxLayout.wrappingOption,
                              ).class]}
                              style={wrapOptions ? `min-height: ${itemHeight}px` : `height: ${itemHeight}px`}
                            >
                              {#if multiple}
                                <span
                                  class={[
                                    stylex.attrs(
                                      comboboxLayout.checkbox,
                                      sel
                                        ? comboboxLayout.checked
                                        : comboboxLayout.unchecked,
                                    ).class,
                                  ]}
                                  aria-hidden="true"
                                >
                                  {#if sel}
                                    <CheckIcon
                                      class={stylex.attrs(
                                        comboboxLayout.checkboxIcon,
                                      ).class}
                                      strokeWidth="3"
                                      aria-hidden="true"
                                      focusable="false"
                                    />
                                  {/if}
                                </span>
                              {/if}
                              {#if optionSnippet}
                                {#snippet matchedText(field: "label" | "secondary" | "badge")}
                                  {@render highlightedText(row.option[field] ?? "", row.option[`${field}Indexes`])}
                                {/snippet}
                                {@render optionSnippet(row.option, matchedText)}
                              {:else}
                                <span
                                  class={[
                                    stylex.attrs(comboboxLayout.optionDetails)
                                      .class,
                                  ]}
                                >
                                  <span
                                    class={[
                                      stylex.attrs(comboboxLayout.optionHeading)
                                        .class,
                                    ]}
                                  >
                                    {#if row.option.secondary}
                                      <span
                                        class={[
                                          stylex.attrs(comboboxLayout.secondary)
                                            .class,
                                          monospace === "secondary" && "font-mono",
                                        ]}
                                      >
                                        {@render highlightedText(
                                          row.option.secondary,
                                          row.option.secondaryIndexes,
                                        )}
                                      </span>
                                    {/if}
                                    <span
                                      class={[
                                        stylex.attrs(comboboxLayout.optionLabel, uppercaseLabels && comboboxLayout.uppercaseLabel)
                                          .class,
                                        monospace === "label" && "font-mono",
                                      ]}
                                    >
                                      {@render highlightedText(
                                        row.option.label,
                                        row.option.labelIndexes,
                                      )}
                                    </span>
                                  </span>
                                  {#if row.option.badge}
                                    {@render itemBadge(
                                      row.option.badge,
                                      row.option.badgeIndexes,
                                    )}
                                  {/if}
                                </span>
                              {/if}
                              {#if !multiple && sel}
                                <CheckIcon
                                  class={stylex.attrs(comboboxLayout.checkIcon)
                                    .class}
                                  strokeWidth="3"
                                  aria-hidden="true"
                                  focusable="false"
                                />
                              {/if}
                            </ComboboxItem>
                          </div>
                        {/if}
                      </div>
                    {/each}
                  </div>
                </div>
                <div
                  class={[stylex.attrs(comboboxLayout.scrollUpFade).class]}
                  data-show={canScrollUp || undefined}
                  aria-hidden="true"
                >
                  <span
                    data-icon
                    class={[stylex.attrs([comboboxLayout.scrollIcon]).class]}
                    aria-hidden="true"><SolarIcon icon={glyphs.chevronUp} /></span
                  >
                </div>
                <div
                  class={[stylex.attrs(comboboxLayout.scrollDownFade).class]}
                  data-show={canScrollDown || undefined}
                  aria-hidden="true"
                >
                  <span
                    data-icon
                    class={[stylex.attrs([comboboxLayout.scrollIcon]).class]}
                    aria-hidden="true"><SolarIcon icon={glyphs.chevronDown} /></span
                  >
                </div>
              </div>
            {/if}
            {#if showCreate}
              <div class={[stylex.attrs(comboboxLayout.createFooter, wrapOptions && comboboxLayout.wrappingCreateFooter).class]}>
                <ComboboxCreate
                  onCreate={createOption}
                  class={["taxmate-combobox-option", stylex.attrs(
                    comboboxLayout.createButton,
                    wrapOptions && comboboxLayout.wrappingOption,
                  ).class]}
                  style={wrapOptions ? `min-height: ${Math.min(itemHeight, 36)}px` : `height: ${Math.min(itemHeight, 36)}px`}
                >
                  <span
                    class={[stylex.attrs(comboboxLayout.createBadge).class]}
                    aria-hidden="true"
                  >
                    <AddIcon
                      class={stylex.attrs(comboboxLayout.createIcon).class}
                      strokeWidth="3"
                      aria-hidden="true"
                      focusable="false"
                    />
                  </span>
                  <span class={[stylex.attrs(comboboxLayout.createLabel, wrapOptions && comboboxLayout.wrappingCreateLabel).class]}>
                    {#if trimmedQuery}
                      {createLabel ?? "Create"}
                      <span class={[stylex.attrs(comboboxLayout.createQuery).class]}
                        >"{trimmedQuery}"</span
                      >
                    {:else}
                      {createLabel ?? "Create new"}
                    {/if}
                  </span>
                </ComboboxCreate>
              </div>
            {/if}
          </ComboboxList>
        </div>
      {/snippet}
    </ComboboxContent>
  </div>
</SdkCombobox>

<style>
  :global(.taxmate-combobox-popup[data-slot="combobox-content"]) {
    --combobox-list-room: var(--available-height);
    max-width: calc(100vw - 16px);
    margin: 0;
    transform-origin: var(--transform-origin, top);
    transition: opacity 180ms var(--ease-out), scale 180ms var(--ease-out);
  }

  :global(.taxmate-combobox-popup[data-slot="combobox-content"]:is([data-starting-style], [data-ending-style])) {
    opacity: 0;
    scale: 0.97;
  }

  :global(.taxmate-combobox-popup[data-slot="combobox-content"][data-ending-style]) {
    pointer-events: none;
    transition-duration: 120ms;
  }

  :global(.taxmate-combobox-option[data-highlighted]) {
    background-color: var(--bg-hover);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.taxmate-combobox-popup[data-slot="combobox-content"]) {
      transition: none;
    }
  }
</style>

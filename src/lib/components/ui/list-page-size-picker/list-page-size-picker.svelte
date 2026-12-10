<script lang="ts" generics="Size extends number = 12 | 24 | 36">
  import { MenuRadioGroup, MenuRadioItem } from "@ui-sdk/svelte/menu";
  import Menu from "../menu/menu.svelte";
  import Icon from "../icon/icon.svelte";
  import { glyphs } from "../icons";
  const OPTIONS = [12, 24, 36] as const;
  let {
    size,
    onpick,
    options,
  }: { size: number; onpick: (size: Size) => void; options?: readonly Size[] } =
    $props();
  function pick(value: string) {
    const next = Number(value) as Size;
    if (next !== size) onpick(next);
  }
</script>

<Menu
  label="Rows per page"
  align="left"
  panelClass="taxmate-page-size-panel"
  triggerClass="taxmate-page-size-trigger"
>
  {#snippet trigger()}
    {size} per page
    <span data-icon class="menu-icon" aria-hidden="true"
      ><Icon icon={glyphs.chevronDown} /></span
    >
  {/snippet}
  {#snippet content()}
    <MenuRadioGroup value={String(size)} onValueChange={pick}>
      {#each options ?? OPTIONS as option (option)}
        <MenuRadioItem value={String(option)} closeOnSelect class={["option", size === option ? "selected" : "unselected"]}>
          {#snippet render({ props })}
            <button {...props} type="button">
              <span>{option} per page</span>
              <span class="option-label">
                {#if size === option}
                  <span data-icon class="check-icon" aria-hidden="true">
                    <Icon icon={glyphs.checkCircle} />
                  </span>
                {/if}
              </span>
            </button>
          {/snippet}
        </MenuRadioItem>
      {/each}
    </MenuRadioGroup>
  {/snippet}
</Menu>

<style>
  :global(.taxmate-page-size-panel) {
    min-width: 8.75rem;
  }
  :global(.taxmate-page-size-trigger) {
    gap: 0.25rem;
    border-color: transparent;
    padding: 0.25rem 0.5rem;
    font-size: 12px;
    color: var(--fg-muted);
    background: transparent;
    transition:
      background-color 160ms var(--ease-ui),
      border-color 160ms var(--ease-ui),
      box-shadow 160ms var(--ease-ui),
      color 160ms var(--ease-ui);
  }
  :global(.taxmate-page-size-trigger:hover) {
    background: var(--bg-hover);
    color: var(--fg);
  }
  .menu-icon {
    display: block;
    width: 0.75rem;
    height: 0.75rem;
    flex: none;
  }
  .option {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.25rem;
    padding: 0.375rem 0.625rem;
    text-align: left;
    font-size: 12.5px;
    cursor: pointer;
    outline: none;
    transition:
      border-color 160ms var(--ease-ui),
      box-shadow 160ms var(--ease-ui);
  }
  .option:hover {
    background: var(--bg-hover);
  }
  .option:focus-visible {
    border-color: color-mix(in oklch, var(--accent) 60%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 18%, transparent);
  }
  .selected {
    color: var(--fg);
  }
  .unselected {
    color: var(--fg-muted);
  }
  .option-label {
    display: grid;
    width: 0.875rem;
    height: 0.875rem;
    flex: none;
    place-items: center;
  }
  .check-icon {
    display: block;
    width: 0.75rem;
    height: 0.75rem;
    color: var(--fg-muted);
  }
  @media (prefers-reduced-motion: reduce) {
    .option,
    :global(.taxmate-page-size-trigger) {
      transition: none;
    }
  }
  @media (forced-colors: active) {
    .option:focus-visible {
      outline: 2px solid Highlight;
    }
  }
</style>

<script lang="ts">
  import { Menu, MenuItem } from '#lib/components/ui/index.ts';
  import Icon from '#lib/components/ui/icon/icon.svelte';
  import { glyphs } from '#lib/components/ui/icons.ts';

  import type { Snippet } from 'svelte';

  type Actions = {
    items?: undefined;
    editHref?: string;
    archived: boolean;
    onArchive: () => void;
    onRestore: () => void;
    onDelete: () => void;
  } | {
    items?: undefined;
    editHref: string;
    archived?: never;
    onArchive?: never;
    onRestore?: never;
    onDelete?: never;
  } | {
    items: Snippet<[() => void]>;
    editHref?: never;
    archived?: never;
    onArchive?: never;
    onRestore?: never;
    onDelete?: never;
  };

  let { name, openHref, checklistHref, editLabel, items, editHref, archived, onArchive, onRestore, onDelete }: {
    name: string;
    openHref?: string;
    checklistHref?: string;
    editLabel?: string;
  } & Actions = $props();
</script>

<Menu
  label={`More actions for ${name}`}
  tooltip="More actions"
  align="right"
  triggerClass="taxpayer-actions-trigger"
  panelClass="taxpayer-actions-panel"
>
  {#snippet trigger()}
    <span class="action-icon vertical-trigger"><Icon icon={glyphs.more} /></span>
  {/snippet}
  {#snippet content({ close })}
    {#if items}
      {@render items(close)}
    {:else}
      {#if openHref}
        <MenuItem href={openHref} variant="ghost" size="compact" class="taxpayer-action" onSelect={close}>
          <span class="action-icon"><Icon icon={glyphs.open} /></span>Open
        </MenuItem>
      {/if}
      {#if editHref}
        <MenuItem
          href={editHref}
          aria-label={editLabel ?? `Edit profile for ${name}`}
          variant="ghost"
          size="compact"
          class="taxpayer-action"
          onSelect={close}
        >
          <span class="action-icon"><Icon icon={glyphs.pencil} /></span>Edit
        </MenuItem>
      {/if}
      {#if checklistHref}
        <MenuItem href={checklistHref} variant="ghost" size="compact" class="taxpayer-action" onSelect={close}>
          <span class="action-icon"><Icon icon={glyphs.checkCircle} /></span>Filing checklist
        </MenuItem>
      {/if}
      {#if archived}
        <MenuItem variant="ghost" size="compact" class="taxpayer-action" onSelect={() => { close(); onRestore?.(); }}>
          <span class="action-icon"><Icon icon={glyphs.refresh} /></span>{editHref ? 'Restore' : 'Restore taxpayer'}
        </MenuItem>
      {:else if onArchive}
        <MenuItem variant="ghost" size="compact" class="taxpayer-action" onSelect={() => { close(); onArchive?.(); }}>
          <span class="action-icon"><Icon icon={glyphs.folder} /></span>{editHref ? 'Archive' : 'Archive taxpayer'}
        </MenuItem>
      {/if}
      {#if onDelete}
        <div class="action-separator" role="separator"></div>
        <MenuItem variant="destructive-soft" size="compact" class="taxpayer-action" onSelect={() => { close(); onDelete?.(); }}>
          <span class="action-icon"><Icon icon={glyphs.trash} /></span>{editHref ? 'Delete' : 'Delete taxpayer…'}
        </MenuItem>
      {/if}
    {/if}
  {/snippet}
</Menu>

<style>
  :global(.taxpayer-actions-trigger) {
    min-width: 1.875rem;
    min-height: 1.875rem;
    padding: 0.375rem;
    background: var(--bg);
    color: var(--fg-muted);
  }
  :global(.taxpayer-actions-panel) {
    min-width: 12.5rem;
    max-width: calc(100vw - 1rem);
  }
  .action-icon { display: block; flex: none; width: 1rem; height: 1rem; }
  .vertical-trigger { rotate: 90deg; }
  :global(.taxpayer-actions-panel > .taxpayer-action) {
    display: flex;
    width: 100%;
    min-height: 2rem;
    justify-content: flex-start;
    gap: 0.5rem;
    padding: 0.375rem 0.625rem;
    font-size: 12.5px;
  }
  :global(.taxpayer-action[data-button-variant="ghost"]) {
    border-radius: 0.25rem;
    font-weight: 400;
  }
  .action-separator { height: 1px; margin: 0.25rem 0; background: var(--border-soft); }
</style>

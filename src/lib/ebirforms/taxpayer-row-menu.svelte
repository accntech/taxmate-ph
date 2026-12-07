<script lang="ts">
  import { Menu, MenuItem } from '$lib/components/ui';
  import Icon from '$lib/components/ui/icon/icon.svelte';
  import { glyphs } from '$lib/components/ui/icons';

  let { name, archived, onArchive, onRestore, onDelete }: {
    name: string;
    archived: boolean;
    onArchive: () => void;
    onRestore: () => void;
    onDelete: () => void;
  } = $props();
</script>

<Menu
  label={`More actions for ${name}`}
  tooltip="More actions"
  align="right"
  triggerClass="taxpayer-actions-trigger"
  panelClass="taxpayer-actions-panel"
>
  {#snippet trigger()}
    <span class="action-icon"><Icon icon={glyphs.more} /></span>
  {/snippet}
  {#snippet content({ close })}
    <p class="action-heading">{name}</p>
    {#if archived}
      <MenuItem variant="ghost" size="compact" class="taxpayer-action" onSelect={() => { close(); onRestore(); }}>
        <span class="action-icon"><Icon icon={glyphs.refresh} /></span>Restore taxpayer
      </MenuItem>
    {:else}
      <MenuItem variant="ghost" size="compact" class="taxpayer-action" onSelect={() => { close(); onArchive(); }}>
        <span class="action-icon"><Icon icon={glyphs.folder} /></span>Archive taxpayer
      </MenuItem>
    {/if}
    <div class="action-separator" role="separator"></div>
    <MenuItem variant="destructive-soft" size="compact" class="taxpayer-action" onSelect={() => { close(); onDelete(); }}>
      <span class="action-icon"><Icon icon={glyphs.trash} /></span>Delete taxpayer…
    </MenuItem>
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
  .action-heading {
    max-width: 15rem;
    padding: 0.375rem 0.625rem;
    color: var(--fg-subtle);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    overflow-wrap: anywhere;
  }
  :global(.taxpayer-action) {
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

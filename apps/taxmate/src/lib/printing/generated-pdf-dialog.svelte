<script lang="ts">
  import { Button, Dialog } from '#lib/components/ui/index.ts';

  let { path, busy, previewForm, ondismiss, onopen }: {
    path: string;
    busy: boolean;
    previewForm?: string;
    ondismiss: () => void;
    onopen: () => void;
  } = $props();
</script>

<Dialog open onOpenChange={open => { if (!open) ondismiss(); }} title="Open generated PDF?"
  description={previewForm ? `Open the generated Form ${previewForm} in a new tab?` : 'Your PDF has been saved. Open it in your default PDF viewer?'}>
  <p class="pdf-path">{path}</p>
  {#snippet footer()}
    <Button variant="secondary" onclick={ondismiss}>Not now</Button>
    <Button disabled={busy} onclick={onopen}>Open PDF</Button>
  {/snippet}
</Dialog>

<style>
  .pdf-path { font-size: .875rem; line-height: 1.25rem; color: var(--fg-muted); word-break: break-all; }
</style>

<script lang="ts">
  import { revealItemInDir } from '@tauri-apps/plugin-opener';
  import { Button, Dialog } from '#lib/components/ui/index.ts';
  import { toast } from '#lib/components/ui/toaster/index.ts';
  import { formatNativeError } from '#lib/tauri/format-native-error.ts';

  let { path = $bindable() }: { path?: string } = $props();

  async function showInFolder() {
    if (!path) return;
    const saved = path;
    path = undefined;
    try {
      await revealItemInDir(saved);
    } catch (cause) {
      toast.error('Could not open the folder. ' + formatNativeError(cause) + ' The ZIP was saved to ' + saved + '.');
    }
  }
</script>

<Dialog open={!!path} onOpenChange={open => { if (!open) path = undefined; }}
  title="Open ZIP file location?" description="Your ZIP file was saved here.">
  <p class="zip-path">{path}</p>
  {#snippet footer()}
    <Button variant="secondary" onclick={() => path = undefined}>Not now</Button>
    <Button onclick={showInFolder}>Show in folder</Button>
  {/snippet}
</Dialog>

<style>
  .zip-path { font-size: .875rem; line-height: 1.25rem; color: var(--fg-muted); overflow-wrap: anywhere; }
</style>

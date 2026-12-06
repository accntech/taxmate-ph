<script lang="ts">
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { Page } from '$lib/components/ui';
  import { mountRelief } from '$lib/vat-relief/workspace.js';
  import IconSprite from '$lib/vat-relief/icon-sprite.svelte';
  import '$lib/vat-relief/workspace.css';
  let root: HTMLDivElement;
  let workspace: ReturnType<typeof mountRelief> | undefined;
  onMount(() => { workspace = mountRelief(root); return () => workspace?.destroy(); });
  beforeNavigate(navigation => { if (workspace?.busy() || (workspace?.editing() && !window.confirm('Discard the open editor?'))) navigation.cancel(); });
</script>
<svelte:head><title>VAT Relief | TaxMate PH</title></svelte:head>
<Page size="full">
  <IconSprite />
  <div class="vat-relief-workspace">
    <div id="relief-app" bind:this={root}></div>
  </div>
</Page>

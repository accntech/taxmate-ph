<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = {
    footer?: Snippet;
  };

  let { footer }: Props = $props();
</script>

{#if footer}
  <div class="taxmate-modal-footer">
    {@render footer()}
  </div>
{/if}

<script lang="ts">
  import AlphalistWorkspace from '$lib/alphalist/alphalist-workspace.svelte';

  let { children } = $props();
</script>

<AlphalistWorkspace />
{@render children?.()}

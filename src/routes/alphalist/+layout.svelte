<script lang="ts">
  import AlphalistWorkspace from '#lib/alphalist/alphalist-workspace.svelte';
  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();
</script>

<AlphalistWorkspace initialWorkspace={data.alphalist} />
{@render children?.()}

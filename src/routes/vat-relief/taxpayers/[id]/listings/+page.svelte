<script lang="ts">
	import VatListingsWorkspace from '$lib/vat-relief/vat-listings-workspace.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
</script>

{#key params.id}
	<VatListingsWorkspace taxpayerId={params.id} />
{/key}

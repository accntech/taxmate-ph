<script lang="ts">
	import { page } from '$app/state';
	import { vatListingKind } from '#lib/vat-relief/routes.ts';
	import VatListingsWorkspace from '#lib/vat-relief/vat-listings-workspace.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const isNew = $derived(page.url.searchParams.get('new') === 'true');
</script>

{#key page.url.pathname + ':' + isNew}
	<VatListingsWorkspace
		taxpayerId={params.id}
		listing={{ month: params.month, kind: vatListingKind(params.listingType), isNew }}
	/>
{/key}

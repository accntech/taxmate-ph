<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Page } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { reliefTaxpayerProfile } from '#lib/profiles/linked-taxpayers.ts';
	import TaxpayerDetails from '#lib/profiles/taxpayer-details.svelte';
	import { vatListingsHref } from '#lib/vat-relief/routes.ts';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();
	const profile = $derived(data.profile ?? (data.owner ? reliefTaxpayerProfile(data.owner) : undefined));
	const backHref = resolve('/vat-relief');
</script>

<svelte:head>
	<title>Taxpayer | VAT Relief</title>
</svelte:head>

{#if profile}
	<TaxpayerDetails
		{profile}
		recordsHref={vatListingsHref(params.id)}
		recordsLabel="VAT listings"
		editHref={resolve('/vat-relief/taxpayers/[id]/edit', { id: params.id })}
	/>
{:else}
	<Page>
		{#if data.profileError !== null}
			<ErrorState variant="page" title="Could not load taxpayer" description={data.profileError}
				onRetry={() => invalidate('taxmate:vat-relief-taxpayer')} {backHref} backLabel="Back to taxpayers" />
		{:else}
			<ErrorState variant="page" title="Taxpayer not found" description="Select a saved taxpayer profile to continue."
				{backHref} backLabel="Back to taxpayers" announce={false} />
		{/if}
	</Page>
{/if}

<script lang="ts">
	import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { buildTaxpayerRoute } from '#lib/apps/app-shell.ts';
	import { ButtonLink, Card, Page } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { ebirformsWorkspace as workspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
	import TaxpayerDetails from '#lib/profiles/taxpayer-details.svelte';
	import ChevronLeft from '@solar-icons/svelte/linear/alt-arrow-left';

	let { params } = $props();
	const profileHref = $derived(buildTaxpayerRoute(params.id));
	const profile = $derived(workspace.profiles.find(candidate => candidate.id === params.id));
	const backHref = resolve('/ebirforms/taxpayers');

	async function loadProfile() {
		await workspace.loadTaxpayerProfiles();
		if (workspace.profileLoadState === 'loaded' && profile) workspace.selectTaxpayerProfile(profile.id);
	}
	onMount(() => { void loadProfile(); });
</script>

<svelte:head>
	<title>Taxpayer | Tax Returns</title>
</svelte:head>

{#if workspace.profileLoadState === 'loaded' && profile}
	<TaxpayerDetails
		{profile}
		recordsHref={`${profileHref}/forms`}
		checklistHref={resolve('/ebirforms/taxpayers/[id]/checklist?from=profile', { id: params.id })}
		recordsLabel="Tax returns"
		editHref={`${profileHref}/edit`}
		formFiles={{ returnFilename: workspace.selectedProfileId === profile.id ? workspace.returnFilename : undefined }}
	/>
{:else}
	<Page>
		{#if workspace.profileLoadState === 'error'}
			<ErrorState variant="page" title="Could not load taxpayer" description={workspace.profileLoadError}
				onRetry={loadProfile} {backHref} backLabel="Back to taxpayers" />
		{:else if workspace.profileLoadState !== 'loaded'}
			<div class="loading-back">
				<ButtonLink href={backHref} variant="ghost" size="sm">
					<ChevronLeft size={16} color="currentColor" aria-hidden="true" />
					Back to taxpayers
				</ButtonLink>
			</div>
			<Card><ContentSkeleton label="Loading taxpayer…" variant="fields" /></Card>
		{:else}
			<ErrorState variant="page" title="Taxpayer not found" description="Select a saved taxpayer profile to continue."
				{backHref} backLabel="Back to taxpayers" announce={false} />
		{/if}
	</Page>
{/if}

<style>
	@media (width < 48rem) {
		:global(html:not([data-tauri-platform])) .loading-back {
			display: none;
		}
	}
</style>

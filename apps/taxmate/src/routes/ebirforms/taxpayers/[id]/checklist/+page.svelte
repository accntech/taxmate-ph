<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { alphaFilingsHref } from '#lib/alphalist/routes.ts';
	import { vatListingsHref } from '#lib/vat-relief/routes.ts';
	import { useMobileBack } from '#lib/apps/mobile-back.ts';
	import * as stylex from '@stylexjs/stylex';
	import { ButtonLink, Page } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { ebirformsWorkspace as workspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
	import { ebirformsListData } from '#lib/ebirforms/list-data.ts';
	import FilingChecklist from '#lib/ebirforms/filing-checklist.svelte';
	import { styles } from '../forms/tax-returns.styles';
	import { formatTinInput } from '#lib/profiles/profile.ts';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();
	const profile = $derived(data.list.profileResult.profiles?.find(item => item.id === params.id));
	const backHref = resolve('/ebirforms/taxpayers');
	const back = $derived.by(() => {
		const from = page.url.searchParams.get('from');
		if (profile && from === 'vat-relief') {
			return { href: vatListingsHref(profile.id), label: 'VAT listings' };
		}
		if (profile && from === 'alphalist') {
			const group = page.url.searchParams.get('group');
			const href = alphaFilingsHref(profile.id);
			return { href: group ? `${href}?${new URLSearchParams({ group })}` : href, label: 'Filings' };
		}
		if (profile && from === 'forms') {
			return { href: resolve('/ebirforms/taxpayers/[id]/forms', { id: profile.id }), label: 'Tax returns' };
		}
		if (profile && from === 'profile') {
			return { href: resolve('/ebirforms/taxpayers/[id]', { id: profile.id }), label: 'Taxpayer details' };
		}
		return { href: backHref, label: 'Taxpayers' };
	});
	useMobileBack(() => page.route.id === '/ebirforms/taxpayers/[id]/checklist' ? back : undefined);

	$effect.pre(() => {
		const { list, taxpayerId } = data;
		untrack(() => workspace.applyTaxpayerProfiles(list.profileResult, taxpayerId));
	});
</script>

<svelte:head><title>Filing checklist | Tax Returns</title></svelte:head>

<Page>
	{#if data.list.profileResult.error}
		<ErrorState variant="page" title="Could not load taxpayer" description={data.list.profileResult.error.message}
			onRetry={() => invalidate(ebirformsListData)} {backHref} backLabel="Back to taxpayers" />
	{:else if !profile}
		<ErrorState variant="page" title="Taxpayer not found" description="Select a saved taxpayer profile to continue."
			{backHref} backLabel="Back to taxpayers" announce={false} />
	{:else}
		<ButtonLink href={back.href} variant="ghost" size="sm" class={`mobile-inline-back ${stylex.attrs(styles.backLink).class}`}>
			← Back to {back.label === 'VAT listings' ? back.label : back.label.toLowerCase()}
		</ButtonLink>
		<header class={stylex.attrs(styles.header).class}>
			<div>
				<h1 class={stylex.attrs(styles.heading).class}>Filing checklist</h1>
				<p class={stylex.attrs(styles.description).class}>
					<span data-record-text>{profile.taxpayerName}</span> <span class="tin font-mono">· {formatTinInput(profile)}</span>
				</p>
			</div>
		</header>
		{#if !data.list.storageReady}
			<ErrorState description={data.list.storageError} onRetry={() => invalidate(ebirformsListData)} />
		{:else}
			{#key profile.id}
				<FilingChecklist taxpayerId={profile.id} archived={workspace.archivedTaxpayerIds.includes(profile.id)} forms={workspace.forms} />
			{/key}
		{/if}
	{/if}
</Page>

<style>
	.tin { white-space: nowrap; }
</style>

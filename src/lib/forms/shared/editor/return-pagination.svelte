<script lang="ts">
	import { getContext, onMount } from 'svelte';
	import {
		activateReturnLink,
		mobileReturnPaginationContext,
		returnPageUrl,
		returnReadOnlyContext,
		selectReturnPage,
		type RegisterMobileReturnPagination
	} from './return-page-navigation';
	import { ButtonLink, Pagination } from '#lib/components/ui/index.ts';
	import ReturnPageCommand from './return-page-command.svelte';

	let { pages, current, onchange }: {
		pages: { id: string; title: string }[];
		current: string;
		onchange: (page: string) => void | Promise<void>;
	} = $props();

	const isReadOnly = getContext<(() => boolean) | undefined>(returnReadOnlyContext);
	const registerMobilePagination = getContext<RegisterMobileReturnPagination | undefined>(mobileReturnPaginationContext);
	onMount(() => registerMobilePagination?.(mobilePagination));
	const page = $derived(Math.max(1, pages.findIndex((item) => item.id === current) + 1));
</script>

{#if pages.length > 1 && isReadOnly?.()}
	<nav class="read-only-pagination" aria-label="Return pages">
		{#if page > 1}{@render pageLink(pages[page - 2].id, 'Previous page')}{/if}
		<span class="single-page-status">Page {page} of {pages.length}</span>
		{#if page < pages.length}{@render pageLink(pages[page].id, 'Next page')}{/if}
	</nav>
{:else if pages.length > 1}
	{@render pagination(registerMobilePagination ? 'return-pagination return-pagination-inline' : 'return-pagination')}
{:else}
	<p class="single-page-status">Page 1 of 1</p>
{/if}

{#snippet mobilePagination(busy: boolean)}
	{#if pages.length > 1 && !isReadOnly?.()}
		<fieldset disabled={busy} class="mobile-return-pagination" aria-label="Return page controls">
			{@render pagination('return-pagination')}
		</fieldset>
	{/if}
{/snippet}

{#snippet pageLink(id: string, label: string)}
	<ButtonLink href={returnPageUrl(id).href} variant="secondary" size="sm"
		onclick={event => activateReturnLink(event, () => selectReturnPage(id, true))}>
		{label}
	</ButtonLink>
{/snippet}

{#snippet pagination(className: string)}
	<Pagination
		{page}
		pageSize={1}
		total={pages.length}
		summary={false}
		label="Return pages"
		class={className}
		pageTitle={(index) => pages[index - 1].title}
		onchange={(index) => void onchange(pages[index - 1].id)}
	>
		{#snippet pagePicker()}
			<ReturnPageCommand {pages} {current} {onchange} />
		{/snippet}
	</Pagination>
{/snippet}

<style>
	.mobile-return-pagination { display: none; }
	@media (width < 48rem) {
		:global(html:not([data-tauri-platform]) .taxmate-pagination.return-pagination-inline) {
			display: none;
		}
		:global(html:not([data-tauri-platform])) .mobile-return-pagination {
			display: block;
			flex: 1 1 auto;
			min-width: 0;
			margin: 0;
			padding: 0;
			border: 0;
		}
		.mobile-return-pagination :global(.taxmate-pagination) {
			align-items: flex-start;
			padding: 0;
		}
		.mobile-return-pagination :global(nav) {
			gap: .125rem;
			max-width: 100%;
			padding: .125rem;
			border: 1px solid var(--border-soft);
			border-radius: var(--radius-field);
		}
		:global(html:not([data-tauri-platform])) .mobile-return-pagination :global(nav :is(.step-button, .disabled-step, .page-picker button)) {
			min-height: 1.875rem;
		}
		.mobile-return-pagination :global(nav :is(.step-button, .disabled-step, .page-picker button):not(:focus-visible)) {
			border-color: transparent;
			background: transparent;
		}
		.mobile-return-pagination :global(nav :is(.step-button, .page-picker button):hover) {
			background: var(--bg-hover);
		}
		.mobile-return-pagination :global(.page-picker button) {
			padding-inline: .5rem;
			white-space: nowrap;
		}
		.mobile-return-pagination :global(.page-picker [data-icon]) { display: none; }
	}

	:global(.taxmate-pagination.return-pagination) {
		border-block-start: 0;
		scroll-margin-block-end: 5rem;
	}
	.read-only-pagination {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: .25rem;
		padding: .625rem .75rem;
	}
	.single-page-status {
		margin: 0;
		padding: .625rem .75rem;
		color: var(--fg-muted);
		font-size: .8rem;
	}
</style>

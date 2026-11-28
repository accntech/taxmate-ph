<script lang="ts">
	import { getContext } from 'svelte';
	import { returnPageUrl, returnReadOnlyContext } from './return-page-navigation';
	import { ButtonLink, Pagination } from '$lib/components/ui';
	import ReturnPageCommand from './return-page-command.svelte';

	let { pages, current, onchange }: {
		pages: { id: string; title: string }[];
		current: string;
		onchange: (page: string) => void | Promise<void>;
	} = $props();

	const isReadOnly = getContext<(() => boolean) | undefined>(returnReadOnlyContext);
	const page = $derived(Math.max(1, pages.findIndex((item) => item.id === current) + 1));
</script>

{#if pages.length > 1 && isReadOnly?.()}
	<nav class="read-only-pagination" aria-label="Return pages">
		{#if page > 1}<ButtonLink href={returnPageUrl(pages[page - 2].id).href} variant="secondary" size="sm">Previous page</ButtonLink>{/if}
		<span class="single-page-status">Page {page} of {pages.length}</span>
		{#if page < pages.length}<ButtonLink href={returnPageUrl(pages[page].id).href} variant="secondary" size="sm">Next page</ButtonLink>{/if}
	</nav>
{:else if pages.length > 1}
	<Pagination
		{page}
		pageSize={1}
		total={pages.length}
		summary={false}
		label="Return pages"
		class="return-pagination"
		pageTitle={(index) => pages[index - 1].title}
		onchange={(index) => void onchange(pages[index - 1].id)}
	>
		{#snippet pagePicker()}
			<ReturnPageCommand {pages} {current} {onchange} />
		{/snippet}
	</Pagination>
{:else}
	<p class="single-page-status">Page 1 of 1</p>
{/if}

<style>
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

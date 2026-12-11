<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { tick } from 'svelte';
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import CommandSearchInput from '#lib/ebirforms/command-search-input.svelte';
	import { Command, CommandItem, CommandList } from '@ui-sdk/svelte/command';
	import Icon from '#lib/components/ui/icon/icon.svelte';
	import { glyphs } from '#lib/components/ui/icons.ts';
	import { formCommand } from '#lib/ebirforms/form-command.styles.ts';

	let { pages, current, onchange }: {
		pages: { id: string; title: string }[];
		current: string;
		onchange: (page: string) => void | Promise<void>;
	} = $props();

	let open = $state(false);
	let query = $state('');
	let results = $state<HTMLDivElement>();
	const currentNumber = $derived(pages.findIndex(page => page.id === current) + 1);
	const pageLabel = $derived(`Page ${currentNumber} of ${pages.length}`);
	const terms = $derived(query.trim().toLowerCase().split(/\s+/));
	const matches = $derived(pages.map((page, index) => ({ ...page, number: index + 1 })).filter(page =>
		terms.every(term => /^\d+$/.test(term)
			? Number(term) === page.number
			: `page ${page.title.toLowerCase()}`.includes(term))
	));

	function openPicker() {
		query = '';
		open = true;
	}

	async function selectPage(id: string) {
		open = false;
		await tick();
		await onchange(id);
	}

</script>

{#if pages.length > 1}
	<Button variant="secondary" size="sm" aria-haspopup="dialog" aria-expanded={open}
		aria-label={`Find a page, ${pageLabel.toLowerCase()}`} onclick={openPicker}>
		{pageLabel}
		<span class="trigger-icon" data-icon aria-hidden="true"><Icon icon={glyphs.chevronDown} /></span>
	</Button>

	<Dialog bind:open layout="command" size="lg" hideCloseButton title="Go to page">
		{#if open}
			<Command
				bind:query
				filter={false}
				autoHighlight
				loop
				onAction={(page) => void selectPage(page)}
				onQueryChange={() => results?.scrollTo({ top: 0, behavior: 'instant' })}
				class={stylex.attrs(formCommand.root).class}
			>
				<div class={stylex.attrs(formCommand.searchHeader).class}>
					<div class={stylex.attrs(formCommand.searchField).class}>
						<span aria-hidden="true" class={stylex.attrs(formCommand.searchIcon).class}><Icon icon={glyphs.search} /></span>
						<CommandSearchInput label="Search pages" placeholder="Search pages…" onescape={() => open = false} />
						<button type="button" class={stylex.attrs(formCommand.close).class} onclick={() => open = false}>Close</button>
					</div>
				</div>
				<div class={stylex.attrs(formCommand.resultHeading).class}>Pages</div>
				<div bind:this={results} class={stylex.attrs(formCommand.results).class}>
					<CommandList aria-label="Return pages">
						{#each matches as page (page.id)}
							<CommandItem value={page.id} class={stylex.attrs(formCommand.result).class}>
								{#snippet render({ props, children, state })}
									<button type="button" {...props} tabindex="-1" aria-current={current === page.id ? 'page' : undefined}>
										{@render children?.(state)}
									</button>
								{/snippet}
								<span class={['page-number', stylex.attrs(formCommand.resultTitle).class]}>Page {page.number} ·</span>
								<span>{page.title}</span>
							</CommandItem>
						{/each}
					</CommandList>
					{#if matches.length === 0}
						<p role="status" class={stylex.attrs(formCommand.empty).class}>No matching pages</p>
					{/if}
				</div>
			</Command>
		{/if}
	</Dialog>
{/if}

<style>
	.trigger-icon { display: block; inline-size: 1rem; block-size: 1rem; flex: none; }
	.page-number { flex: none; white-space: nowrap; }
</style>

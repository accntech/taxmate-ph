<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { Command, CommandItem, CommandList } from '@ui-sdk/svelte/command';
	import { Button } from '#lib/components/ui/index.ts';
	import Icon from '#lib/components/ui/icon/icon.svelte';
	import { glyphs } from '#lib/components/ui/icons.ts';
	import CommandSearchInput from '#lib/ebirforms/command-search-input.svelte';
	import { formCommand } from '#lib/ebirforms/form-command.styles.ts';
	import { formatRecordLabel } from '#lib/settings.svelte.ts';
	import type { Counterparty } from './listing-view';

	let { counterparties, partyLabel, onselect, oncancel }: {
		counterparties: Counterparty[];
		partyLabel: 'customer' | 'supplier' | 'employee' | 'withholding agent' | 'payee' | 'estate';
		onselect: (party: Counterparty) => void;
		oncancel: () => void;
	} = $props();

	const searchLabel = $derived(`Search ${partyLabel}s`);
	const listLabel = $derived(partyLabel[0].toUpperCase() + partyLabel.slice(1) + 's');
	let query = $state('');
	let activeId = $state<string | null>();
	let list: HTMLDivElement;

	const entries = $derived(counterparties.map((party) => {
		const { registered, last, first, middle } = party.fields;
		const personalName = [last, first, middle].filter(Boolean).join(' ');
		const name = formatRecordLabel(registered || personalName || party.label);
		return {
			party,
			name,
			searchable: [registered, personalName, name, party.identifier].filter(Boolean).map(normalize).join(' ')
		};
	}).sort((left, right) => left.name.localeCompare(right.name) || left.party.identifier.localeCompare(right.party.identifier)));

	const results = $derived.by(() => {
		const terms = normalize(query).split(' ').filter(Boolean);
		return terms.length ? entries.filter((entry) => terms.every((term) => entry.searchable.includes(term))) : entries;
	});
	const active = $derived(results.find(({ party }) => party.id === activeId) ?? results[0]);

	function normalize(text: string) {
		return text.normalize('NFD')
			.replace(/\p{M}/gu, '')
			.toLowerCase()
			.replace(/(\d)[\s./‐‑‒–—-]+(?=\d)/g, '$1')
			.replace(/[^\p{L}\p{N}]+/gu, ' ')
			.trim();
	}

	function select(id: string) {
		const entry = results.find(({ party }) => party.id === id);
		if (entry) onselect(entry.party);
	}
</script>

<Command
	bind:query
	bind:value={activeId}
	filter={false}
	autoHighlight
	loop
	announcement={() => null}
	onQueryChange={() => list?.scrollTo({ top: 0 })}
	onAction={select}
	class={stylex.attrs(formCommand.root).class}
>
	<div class={stylex.attrs(formCommand.searchHeader).class}>
		<div class={stylex.attrs(formCommand.searchField).class}>
			<span class={stylex.attrs(formCommand.searchIcon).class} aria-hidden="true"><Icon icon={glyphs.search} /></span>
			<CommandSearchInput label={searchLabel} placeholder="Search by name or TIN" onescape={oncancel} />
			<button type="button" aria-label="Close" onclick={oncancel} class={stylex.attrs(formCommand.close).class}>esc</button>
		</div>
	</div>

	<div class={stylex.attrs(formCommand.resultHeading).class}>
		<span class={stylex.attrs(formCommand.heading).class}>{listLabel}</span>
		<span>TIN / branch</span>
	</div>

	<CommandList aria-label={listLabel} class={stylex.attrs(formCommand.results).class}>
		{#snippet render({ props, children, state })}
			<div {...props} bind:this={list}>{@render children?.(state)}</div>
		{/snippet}
		{#each results as entry (entry.party.id)}
			<CommandItem value={entry.party.id} class={stylex.attrs(formCommand.result, formCommand.formResult).class}>
				{#snippet render({ props, children, state })}
					<button {...props} type="button" tabindex="-1">{@render children?.(state)}</button>
				{/snippet}
				<span class={[stylex.attrs(formCommand.resultTitle).class, 'party-name']}>{entry.name}</span>
				<span class="party-tin font-mono">{entry.party.identifier}</span>
			</CommandItem>
		{:else}
			<div class={stylex.attrs(formCommand.empty, formCommand.formEmpty).class}>
				<p class={stylex.attrs(formCommand.resultTitle).class}>
					{counterparties.length ? `No matching ${partyLabel}s` : `No ${partyLabel}s available`}
				</p>
				<p class={stylex.attrs(formCommand.hint).class}>
					{counterparties.length ? 'Try another name or TIN.' : 'You can enter the details manually.'}
				</p>
			</div>
		{/each}
	</CommandList>

	<div class="taxmate-modal-footer taxmate-command-footer">
		<div class={stylex.attrs(formCommand.footerStatus).class}>
			<Button variant="ghost" size="sm" onclick={oncancel}>Cancel</Button>
			<p role="status" class={stylex.attrs(formCommand.hint).class}>
				<span class="font-mono">{results.length}</span> {partyLabel}{results.length === 1 ? '' : 's'} found
			</p>
		</div>
		<div class={stylex.attrs(formCommand.footerActions).class}>
			<span class={stylex.attrs(formCommand.navigationHint).class}><kbd>↑</kbd><kbd>↓</kbd><span class={stylex.attrs(formCommand.navigationLabel).class}>Navigate</span></span>
			<Button variant="secondary" size="sm" disabled={!active} onclick={() => { if (active) onselect(active.party); }}>Select {partyLabel}</Button>
		</div>
	</div>
</Command>

<style>
	.party-name { overflow-wrap: anywhere; }
	.party-tin { color: var(--fg-muted); font-size: .75rem; white-space: nowrap; }
</style>

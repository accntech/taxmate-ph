<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { tick } from 'svelte';
	import { Button } from '$lib/components/ui';
	import Icon from '$lib/components/ui/icon/icon.svelte';
	import { glyphs } from '$lib/components/ui/icons';
	import { InputControl } from '$lib/components/ui/input';
	import { formCommand } from '$lib/ebirforms/form-command.styles';
	import { formatRecordLabel } from '$lib/settings.svelte';
	import type { Counterparty } from './listing-view';

	let { counterparties, partyLabel, onselect, oncancel }: {
		counterparties: Counterparty[];
		partyLabel: 'customer' | 'supplier' | 'employee' | 'withholding agent' | 'payee' | 'estate';
		onselect: (party: Counterparty) => void;
		oncancel: () => void;
	} = $props();

	const uid = $props.id();
	const searchLabel = $derived(`Search ${partyLabel}s`);
	const listLabel = $derived(partyLabel[0].toUpperCase() + partyLabel.slice(1) + 's');
	let query = $state('');
	let activeId = $state('');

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

	function optionId(id: string) {
		return `${uid}-${encodeURIComponent(id)}`;
	}

	function focusSearch(node: HTMLElement) {
		void tick().then(() => { if (node.isConnected) node.focus(); });
	}

	function resetActiveResult() {
		activeId = '';
		document.getElementById(`${uid}-results`)?.scrollTo({ top: 0 });
	}

	async function handleSearchKey(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			if (active) onselect(active.party);
			return;
		}
		if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || !results.length) return;
		event.preventDefault();
		const current = results.findIndex(({ party }) => party.id === active?.party.id);
		const step = event.key === 'ArrowDown' ? 1 : -1;
		const next = results[(current + step + results.length) % results.length];
		activeId = next.party.id;
		await tick();
		document.getElementById(optionId(next.party.id))?.scrollIntoView({ block: 'nearest' });
	}
</script>

<div class={stylex.attrs(formCommand.root).class}>
	<div class={stylex.attrs(formCommand.searchHeader).class}>
		<div class={stylex.attrs(formCommand.searchField).class}>
			<span class={stylex.attrs(formCommand.searchIcon).class} aria-hidden="true"><Icon icon={glyphs.search} /></span>
			<InputControl
				{@attach focusSearch}
				bind:value={query}
				role="combobox"
				aria-label={searchLabel}
				aria-autocomplete="list"
				aria-expanded="true"
				aria-controls={`${uid}-results`}
				aria-activedescendant={active ? optionId(active.party.id) : undefined}
				placeholder="Search by name or TIN"
				autocomplete="off"
				class={stylex.attrs(formCommand.searchInput).class}
				oninput={resetActiveResult}
				onkeydown={handleSearchKey}
			/>
			<button type="button" aria-label="Close" onclick={oncancel} class={stylex.attrs(formCommand.close).class}>esc</button>
		</div>
	</div>

	<div class={stylex.attrs(formCommand.resultHeading).class}>
		<span class={stylex.attrs(formCommand.heading).class}>{listLabel}</span>
		<span>TIN / branch</span>
	</div>

	<div id={`${uid}-results`} role="listbox" aria-label={listLabel} class={stylex.attrs(formCommand.results).class}>
		{#each results as entry (entry.party.id)}
			<button
				id={optionId(entry.party.id)}
				type="button"
				role="option"
				aria-selected={active?.party.id === entry.party.id}
				tabindex="-1"
				onpointermove={() => activeId = entry.party.id}
				onclick={() => onselect(entry.party)}
				class={stylex.attrs(formCommand.result, formCommand.formResult).class}
			>
				<span class={[stylex.attrs(formCommand.resultTitle).class, 'party-name']}>{entry.name}</span>
				<span class="party-tin font-mono">{entry.party.identifier}</span>
			</button>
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
	</div>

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
</div>

<style>
	.party-name { overflow-wrap: anywhere; }
	.party-tin { color: var(--fg-muted); font-size: .75rem; white-space: nowrap; }
</style>

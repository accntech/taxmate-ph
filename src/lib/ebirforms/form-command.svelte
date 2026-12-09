<script lang="ts">
	import { ErrorState } from '$lib/components/ui/error-state';
	import * as stylex from '@stylexjs/stylex';
	import fuzzysort from 'fuzzysort';
	import { formCommand } from './form-command.styles';
	import { tick } from 'svelte';
	import type { FormSummary } from '$lib/forms';
	import { Button } from '$lib/components/ui';
	import { Badge } from '$lib/components/ui/badge';
	import { InputControl } from '$lib/components/ui/input';
	import Icon from '$lib/components/ui/icon/icon.svelte';
	import { glyphs } from '$lib/components/ui/icons';
	import SearchHighlight from '$lib/components/ui/search-highlight.svelte';

	const formLabel = 'BIR Form';
	const minimumFuzzyScore = 0.2;

	const formTypeColors = new Map([
		['Payment', 'var(--success)'],
		['Withholding Tax', 'var(--info)'],
		['Individual Income Tax', 'var(--warn)'],
		['Corporate Income Tax', 'var(--warn)']
	]);

	function filingNotice(form: FormSummary) {
		if (form.status !== 'ready') return;
		if (form.submission === 'local-only') return 'BIR submission unavailable';
		// BIR's July 4, 2025 Form 2552 advisory covers transactions at the revised rate.
		if (form.code === '2552' || form.code === '2552v2018') return 'Manual filing at 0.1%';
	}

	let { forms, disabled = false, taxpayerName = '', status = '', oncancel, onselect }: {
		forms: FormSummary[];
		taxpayerName?: string;
		status?: string;
		oncancel: () => void;
		disabled?: boolean;
		onselect: (code: string) => void;
	} = $props();
	const uid = $props.id();
	let query = $state('');
	let activeCode = $state('');
	const orderedForms = $derived(forms.toSorted((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })));
	const matches = $derived.by(() => {
		const search = normalizeSearch(query.trim());
		const terms = search ? search.split(/\s+/) : [];
		const results = orderedForms.flatMap(form => {
			const fields = [formLabel, form.code, form.title, form.category].map(text => ({
				text,
				normalized: normalizeSearch(text),
				indexes: [] as number[]
			}));
			let exact = true;
			let score = 0;

			for (const term of terms) {
				const hits = fuzzysort.go(term, fields, { key: 'text', threshold: 0 });
				const literal = hits.find(hit => hit.obj.normalized.includes(term));
				const hit = literal ?? hits[0];
				if (!hit || (!literal && hit.score < minimumFuzzyScore)) return [];
				hit.obj.indexes.push(...hit.indexes);
				exact &&= !!literal;
				score += hit.score;
			}

			const [label, code, title, category] = fields;
			return [{
				...form,
				labelIndexes: label.indexes,
				codeIndexes: code.indexes,
				titleIndexes: title.indexes,
				categoryIndexes: category.indexes,
				exact,
				score
			}];
		});
		// Keep form-number order for literal searches and rank fuzzy results by relevance.
		const literals = results.filter(result => result.exact);
		return literals.length ? literals : results.toSorted((a, b) => b.score - a.score);
	});
	const available = $derived(matches.filter(form => form.status === 'ready'));
	const active = $derived(available.find(form => form.code === activeCode) ?? available[0]);

	function normalizeSearch(text: string) {
		return text.toLowerCase().replace(/([a-z0-9])[-‐‑–](?=[a-z0-9])/g, '$1');
	}

	function focusSearch(node: HTMLElement) {
		void tick().then(() => { if (node.isConnected) node.focus(); });
	}
	function select(code: string) {
		if (!disabled && available.some(form => form.code === code)) onselect(code);
	}
	function onkeydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			if (active) select(active.code);
		} else if (['ArrowDown', 'ArrowUp'].includes(event.key) && available.length) {
			event.preventDefault();
			const index = available.findIndex(form => form.code === active?.code);
			const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + available.length) % available.length;
			activeCode = available[next].code;
			void tick().then(() => document.getElementById(`${uid}-${activeCode}`)?.scrollIntoView({ block: 'nearest' }));
		}
	}
</script>

<div class={stylex.attrs(formCommand.root, formCommand.formPicker).class}>
	<div class={stylex.attrs(formCommand.searchHeader).class}>
		<div class={stylex.attrs(formCommand.searchField).class}>
			<span class={stylex.attrs(formCommand.searchIcon).class}><Icon icon={glyphs.search} /></span>
			<InputControl
				{@attach focusSearch}
				bind:value={query}
				role="combobox"
				aria-label="Search BIR forms"
				aria-autocomplete="list"
				aria-expanded="true"
				aria-controls={`${uid}-results`}
				aria-activedescendant={active ? `${uid}-${active.code}` : undefined}
				placeholder="Search BIR forms…"
				autocomplete="off"
				class={stylex.attrs(formCommand.searchInput).class}
				{disabled}
				oninput={() => activeCode = ''}
				{onkeydown}
			/>
			<button type="button" aria-label="Close" onclick={oncancel} class={stylex.attrs(formCommand.close).class}>esc</button>
		</div>
	</div>
	<div class={stylex.attrs(formCommand.resultHeading).class}>
		<span class={stylex.attrs(formCommand.heading).class}>Forms</span>
		<span data-record-text class={stylex.attrs(formCommand.taxpayer).class} title={taxpayerName}>{taxpayerName}</span>
	</div>
	<div id={`${uid}-results`} role="listbox" aria-label="BIR forms" class={stylex.attrs(formCommand.results, formCommand.formResults).class}>
		{#each matches as form (form.code)}
			{@const typeColor = form.status === 'ready' ? formTypeColors.get(form.category) : undefined}
			{@const notice = filingNotice(form)}
			{@const selected = active?.code === form.code}
			<button
				id={`${uid}-${form.code}`}
				data-taxmate-agent={`BIR Form ${form.code}`}
				type="button"
				role="option"
				aria-selected={selected}
				disabled={disabled || form.status !== 'ready'}
				tabindex="-1"
				onpointermove={() => { if (form.status === 'ready') activeCode = form.code; }}
				onclick={() => select(form.code)}
				class={stylex.attrs(formCommand.result, formCommand.formPickerOption).class}
			>
				<span class={stylex.attrs(formCommand.resultTitle).class}>
					<SearchHighlight text={formLabel} indexes={form.labelIndexes} />
					<span class="font-mono"><SearchHighlight text={form.code} indexes={form.codeIndexes} /></span>
				</span>
				<span class={stylex.attrs(formCommand.resultDescription).class}>
					<SearchHighlight text={form.title} indexes={form.titleIndexes} />
				</span>
				<span class={stylex.attrs(formCommand.resultBadges).class}>
					<span class={{ 'colored-form-type': typeColor }} style:--form-type-color={typeColor}>
						<Badge size="sm" class="form-type-badge">
							{#if form.status === 'ready'}
								<SearchHighlight text={form.category} indexes={form.categoryIndexes} />
							{:else}
								Coming soon
							{/if}
						</Badge>
					</span>
					{#if notice}
						<Badge size="sm" tone="warn" class="form-filing-badge">{notice}</Badge>
					{/if}
				</span>
				<span aria-hidden="true" class={stylex.attrs(formCommand.selectionMark).class}>
					{#if selected}<Icon icon={glyphs.checkCircle} />{/if}
				</span>
			</button>
		{/each}
		{#if matches.length === 0}
			<div class={stylex.attrs(formCommand.empty, formCommand.formEmpty).class}>
				<p class={stylex.attrs(formCommand.resultTitle).class}>No matching forms</p>
				<p class={stylex.attrs(formCommand.hint).class}>Try another form number, title, or category.</p>
			</div>
		{/if}
	</div>
	{#if status}<ErrorState variant="inline" description={status} />{/if}
	<div class="taxmate-modal-footer taxmate-command-footer">
		<div class={stylex.attrs(formCommand.footerStatus).class}>
			<Button variant="ghost" size="sm" onclick={oncancel}>Cancel</Button>
			<p role="status" class={stylex.attrs(formCommand.hint).class}><span class="font-mono">{matches.length}</span> {matches.length === 1 ? 'form' : 'forms'} found</p>
		</div>
		<div class={stylex.attrs(formCommand.footerActions).class}>
			<span class={stylex.attrs(formCommand.navigationHint).class}><kbd>↑</kbd><kbd>↓</kbd><span class={stylex.attrs(formCommand.navigationLabel).class}>Navigate</span></span>
			<Button variant="secondary" size="sm" disabled={disabled || !active} onclick={() => { if (active) select(active.code); }}>Create return <kbd aria-hidden="true">↵</kbd></Button>
		</div>
	</div>
</div>

<style>
	.colored-form-type > :global(.form-type-badge) {
		background-color: color-mix(in oklab, var(--form-type-color) 16%, var(--bg-elev));
		border-color: color-mix(in oklab, var(--form-type-color) 40%, var(--bg-elev));
		color: color-mix(in oklab, var(--form-type-color), var(--fg));
	}

	:global(.form-filing-badge) {
		border-radius: 999px;
		background-color: color-mix(in oklab, var(--warn-soft) 74%, var(--bg-elev));
		color: color-mix(in oklab, var(--warn) 82%, var(--fg));
		white-space: normal;
		line-height: 1.25;
	}

	kbd { border: 1px solid var(--border); border-radius: 3px; padding: 1px 4px; font-family: inherit; font-size: 11px; line-height: 1.2; color: var(--fg-muted); }
</style>

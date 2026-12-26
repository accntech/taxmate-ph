<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { Badge, Page } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import RecordTable from '#lib/ebirforms/record-table.svelte';
	import { styles } from '#lib/ebirforms/taxpayer-directory.styles.ts';
	import { cachedDirectory, refreshDirectory, type Directory } from '#lib/tamp/cache.ts';
	import { createNameSearch, publicationDate, statusLabel } from '#lib/tamp/directory.ts';
	import { getFuzzyMatchParts } from '#lib/tamp/fuzzy-search.ts';

	const phone = new MediaQuery('(width < 48rem)');
	let availableWidth = $state(0);
	// The expanded sidebar can leave less than the five columns need after rotation.
	const grouped = $derived(!document.documentElement.hasAttribute('data-tauri-platform') &&
		(phone.current || (availableWidth > 0 && availableWidth < 660)));
	const statusColumn = { key: 'state', label: 'Status', fitContent: true };
	const phoneColumns = [
		{ key: 'name', label: 'Taxpayer name', locked: true },
		statusColumn
	];
	const columns = [
		{ key: 'name', label: 'Taxpayer name', locked: true, minWidth: '12rem' },
		{ key: 'rdo', label: 'RDO', minWidth: '9rem' },
		{ key: 'type', label: 'Type', fitContent: true },
		{ key: 'date', label: 'Publication date', fitContent: true },
		statusColumn
	];
	let directory = $state.raw<Directory>();
	const searchNames = createNameSearch();
	let refreshing = false;
	let timer: ReturnType<typeof setTimeout>;
	let error = $state('');
	let query = $state('');
	const timestamp = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

	async function refresh() {
		if (refreshing) return;
		refreshing = true;
		if (!directory) error = '';
		try {
			directory = await refreshDirectory(directory);
			error = '';
		} catch {
			error = directory
				? 'Could not check for updates. Showing the last available list.'
				: 'Connect to the internet to download the directory from GitHub, then try again.';
		} finally {
			refreshing = false;
		}
	}

	function scheduleRefresh() {
		if (!directory) return;
		clearTimeout(timer);
		timer = setTimeout(refresh, 350);
	}

	onMount(() => {
		let active = true;
		void cachedDirectory().then(cached => {
			if (!active) return;
			directory = cached;
			void refresh();
		});
		return () => {
			active = false;
			clearTimeout(timer);
		};
	});
</script>

<svelte:head>
	<title>Top Withholding Agents | TaxMate PH</title>
</svelte:head>

<Page>
	<div class={['directory', { grouped }]} bind:clientWidth={availableWidth}>
		<header class={stylex.attrs(styles.header).class}>
			<div class="intro">
				<h1 class={stylex.attrs(styles.heading).class}>Top Withholding Agents</h1>
				<p class={stylex.attrs(styles.description).class} role="status">
					{#if directory}
						BIR Top Withholding Agents through {publicationDate(directory.latest)} · Status as published ·
						{#if directory.savedAt}
							Saved offline {timestamp.format(directory.savedAt)}
						{:else}
							Could not save this download for offline use. Check available storage and reopen the directory.
						{/if}
					{:else if error}
						Search BIR Top Withholding Agents by name.
					{:else}
						Loading Top Withholding Agents… The first download is about 35 MB.
					{/if}
				</p>
			</div>
		</header>
		{#if !directory && error}
			<ErrorState title="Could not load Top Withholding Agents" description={error} onRetry={refresh} />
		{:else}
			{#if error}
				<ErrorState variant="inline" description={error} />
			{/if}
			<RecordTable
				loading={!directory}
				rows={directory?.rows ?? []}
				filters={directory?.filters}
				columns={grouped ? phoneColumns : columns}
				label="Top Withholding Agents"
				searchRows={searchNames}
				searchValue={query}
				onsearch={value => { query = value; scheduleRefresh(); }}
				onpagechange={scheduleRefresh}
				searchPlaceholder="Search taxpayer name"
				defaultMobileView="table"
				mobileSummary={{ primary: 'name', status: 'state' }}
			>
				{#snippet cell(row, key)}
					{#if key === 'name'}
						{#each getFuzzyMatchParts(query.trim(), String(row.name)) as part (part.start)}
							{#if part.matched}<mark>{part.text}</mark>{:else}{part.text}{/if}
						{/each}
						{#if grouped}
							<span class="details">RDO {row.rdo}<br />{row.type}</span>
						{/if}
					{:else if key === 'type'}
						<span class="type">{row.type}</span>
					{:else if key === 'date'}
						{publicationDate(String(row.date))}
					{:else if key === 'state'}
						<Badge size="sm" tone={row.state === 'added' ? 'success' : row.state === 'removed' ? 'warn' : 'neutral'}>
							{statusLabel(String(row.state))}
						</Badge>
						{#if grouped}
							<span class="details summary-date">{publicationDate(String(row.date))}</span>
						{/if}
					{:else}
						{row[key]}
					{/if}
				{/snippet}
			</RecordTable>
		{/if}
	</div>
</Page>

<style>
	.directory { display: grid; gap: 1rem; }
	.intro { flex: 1 1 20rem; }
	mark { background: var(--accent-soft); color: var(--accent); font-weight: 650; }
	.type { white-space: nowrap; }
	.details {
		display: block;
		margin-top: 0.25rem;
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--fg-muted);
	}
	.summary-date { white-space: nowrap; }
	.directory :global(.summary-primary) { overflow-wrap: anywhere; }
	.grouped :global(.record-row > td) { vertical-align: top; overflow-wrap: anywhere; }
	.grouped :global(table:not(.record-summary) .record-row > td) {
		padding-block: 0.75rem;
	}
	.grouped :global(.record-summary .record-row .summary-status) {
		grid-column: 3;
		grid-row: 1;
		align-self: start;
	}
</style>

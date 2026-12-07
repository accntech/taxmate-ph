<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Button, Dialog, Page, Select } from '$lib/components/ui';
	import MonthYearInput from '$lib/components/ui/month-year-input/month-year-input.svelte';
	import EntryPage from './entry-page.svelte';
	import IconSprite from './icon-sprite.svelte';
	import ListingScreen from './listing-screen.svelte';
	import type { VatListingView } from './listing-view';
	import { lists } from './relief.js';
	import type { vatListingKind } from './routes';
	import { mountRelief } from './workspace.js';
	import './workspace.css';

	let { taxpayerId, listing }: {
		taxpayerId: string;
		listing?: { month: string; kind: ReturnType<typeof vatListingKind>; isNew: boolean };
	} = $props();

	let root: HTMLDivElement;
	let workspace: ReturnType<typeof mountRelief> | undefined;
	let listingScreen = $state.raw<ReturnType<typeof ListingScreen>>();
	let addedEntryId: string | undefined;
	let view = $state.raw<VatListingView>({ screen: 'loading' });
	let query = $state('');
	let creatingListing = $state(false);
	let listingMonth = $state('');
	let listingKind = $state('S');
	let listingError = $state('');
	let pendingExit = $state<(() => void) | null>(null);
	let entryNavigationPending = false;
	const listingTypes = Object.entries(lists).map(([value, item]) => ({ value, label: item.title }));
	type EntryPageState = App.PageState & { vatEntryOrigin?: string };
	const entryMode = $derived(page.url.searchParams.get('entry'));
	const wantsEntry = $derived(entryMode === 'add' || entryMode === 'edit');
	const editId = $derived(entryMode === 'edit' ? page.url.searchParams.get('row') : null);
	const editedEntry = $derived(view.screen === 'listing' && editId ? view.rows.find(row => row.id === editId) : undefined);
	const title = $derived(listing?.kind
		? wantsEntry ? `${entryMode === 'edit' ? 'Edit' : 'Add'} ${lists[listing.kind].singular}` : lists[listing.kind].summary
		: 'VAT listings');

	function listingUrl(url: URL) {
		const target = new URL(url);
		if (target.searchParams.get('entry') === 'edit') target.searchParams.delete('row');
		target.searchParams.delete('entry');
		return target;
	}

	async function openEntry(rowId?: string) {
		if (wantsEntry || entryNavigationPending) return;
		const target = new URL(page.url);
		target.searchParams.set('entry', rowId ? 'edit' : 'add');
		if (rowId) target.searchParams.set('row', rowId);
		entryNavigationPending = true;
		try {
			await goto(target, { state: { vatEntryOrigin: page.url.href } as EntryPageState });
		} finally {
			entryNavigationPending = false;
		}
	}

	function closeEntry() {
		if (!wantsEntry || entryNavigationPending) return;
		entryNavigationPending = true;
		const target = listingUrl(page.url);
		if ((page.state as EntryPageState).vatEntryOrigin === target.href) history.back();
		else void goto(target, { replaceState: true }).finally(() => { entryNavigationPending = false; });
	}

	async function saveEntry(values: Record<string, string>) {
		if (!workspace || entryNavigationPending) throw new Error('Could not save the entry. Try again.');
		if (entryMode === 'edit' && !editId) throw new Error('This entry is no longer available.');
		const id = editId ? await workspace.editEntry(editId, values) : await workspace.addEntry(values);
		if (!id) throw new Error('Could not save the entry. Try again.');
		if (!editId) addedEntryId = id;
		closeEntry();
	}

	async function focus(selector: string, entryId?: string, fallback?: string) {
		await tick();
		if (entryId) {
			listingScreen?.revealEntry(entryId);
			await tick();
		}
		const host = root.closest('.vat-workspace-host');
		const target = host?.querySelector<HTMLElement>(selector) ?? (fallback ? host?.querySelector<HTMLElement>(fallback) : null);
		target?.focus();
	}

	function correctEntryUrl(snapshot: VatListingView) {
		if (!wantsEntry || entryNavigationPending) return;
		const invalid = snapshot.screen === 'listing' && (snapshot.archived ||
			(entryMode === 'edit' && !snapshot.rows.some(row => row.id === editId)));
		if (invalid || (snapshot.screen === 'error' && !snapshot.retry)) {
			entryNavigationPending = true;
			void goto(listingUrl(page.url), { replaceState: true }).finally(() => { entryNavigationPending = false; });
		}
	}

	onMount(() => {
		workspace = mountRelief(root, {
			taxpayerId,
			listing,
			feedback: listing ? undefined : page.state.vatListingFeedback,
			onAddEntry: () => void openEntry(),
			onEditEntry: (id: string) => void openEntry(id),
			onFocus: focus,
			onView(snapshot: VatListingView, search: string) {
				view = snapshot;
				query = search;
				correctEntryUrl(snapshot);
			},
			onCreateListing(month: string) {
				const [year, monthNumber] = month.split('-');
				listingMonth = `${monthNumber}/${year}`;
				listingKind = 'S';
				listingError = '';
				creatingListing = true;
			},
			onNavigate({ href, feedback }: { href: string; feedback?: App.PageState['vatListingFeedback'] }) {
				void goto(href, { state: feedback ? { vatListingFeedback: feedback } : {} });
			}
		});
		return () => workspace?.destroy();
	});

	beforeNavigate(({ cancel, from, to, type, delta, willUnload }) => {
		if (workspace?.busy()) {
			cancel();
			return;
		}
		if (listing && from && to && listingUrl(from.url).href === listingUrl(to.url).href) return;
		if (!workspace?.editing()) return;
		cancel();
		// Browsers supply their own confirmation for a reload or tab close.
		if (type === 'leave' || !to || pendingExit) return;
		const destination = to.url;
		pendingExit = () => {
			workspace?.discard();
			if (type === 'popstate') history.go(delta);
			else if (willUnload) window.location.assign(destination);
			else void goto(destination);
		};
	});

	afterNavigate(({ from, to }) => {
		entryNavigationPending = false;
		const previousMode = from?.url.searchParams.get('entry');
		if (listing && from && to && listingUrl(from.url).href === to.url.href) {
			if (previousMode === 'add') {
				const entryId = addedEntryId;
				addedEntryId = undefined;
				void focus('#vat-add-entry', entryId, '.vat-listing-screen h1');
			} else if (previousMode === 'edit') {
				const entryId = from.url.searchParams.get('row');
				if (entryId) void focus(`[data-action="row-edit"][data-item="${CSS.escape(entryId)}"]`, entryId, '.vat-listing-screen h1');
				else void focus('.vat-listing-screen h1');
			}
		}
		correctEntryUrl(view);
	});

	function discardAndLeave() {
		const leave = pendingExit;
		pendingExit = null;
		leave?.();
	}

	async function createListing(event: SubmitEvent) {
		event.preventDefault();
		if (!workspace) return;
		try {
			const [month, year] = listingMonth.split('/');
			const href = workspace.createListingHref(`${year}-${month}`, listingKind);
			creatingListing = false;
			await goto(href);
		} catch (cause) {
			listingError = cause instanceof Error ? cause.message : String(cause);
		}
	}
</script>

<svelte:head><title>{title} | VAT Relief</title></svelte:head>
<Page size="full">
	<IconSprite />
	<div class="vat-workspace-host">
		{#if view.screen === 'listing' && !view.archived && (entryMode === 'add' || editedEntry)}
			{#key editId}
				<EntryPage listing={view} entry={editedEntry} oncancel={closeEntry} onsave={saveEntry} />
			{/key}
		{:else}
			<ListingScreen bind:this={listingScreen} {view} {taxpayerId} listingRoute={!!listing} {query}
				onquery={value => { query = value; workspace?.setQuery(value); }}
				onaction={(action, item) => void workspace?.action(action, item)}
			/>
		{/if}
		<div class="vat-relief-workspace">
			<div id="relief-app" bind:this={root}></div>
		</div>
	</div>
</Page>

<Dialog bind:open={creatingListing} title="Create listing" hideCloseButton>
	<form id="vat-listing-create" class="listing-fields" novalidate onsubmit={createListing}>
		{#if creatingListing}
			<MonthYearInput
				id="vat-listing-month"
				label="Taxable month"
				minYear={1900}
				maxYear={2199}
				value={listingMonth}
				error={listingError}
				onvaluechange={(value) => {
					if (!creatingListing) return;
					listingMonth = value;
					listingError = '';
				}}
			/>
		{/if}
		<Select label="Listing type" options={listingTypes} bind:value={listingKind} />
	</form>
	{#snippet footer()}
		<Button variant="secondary" onclick={() => (creatingListing = false)}>Cancel</Button>
		<Button type="submit" form="vat-listing-create">Create listing</Button>
	{/snippet}
</Dialog>

<Dialog
	open={!!pendingExit}
	onOpenChange={open => { if (!open) pendingExit = null; }}
	title="Discard unfinished changes?"
	description="Close the open form and leave this listing?"
>
	{#snippet footer()}
		<Button variant="secondary" onclick={() => (pendingExit = null)}>Keep editing</Button>
		<Button variant="danger" onclick={discardAndLeave}>Discard changes</Button>
	{/snippet}
</Dialog>

<style>
	.listing-fields { display: grid; gap: 1rem; }
	@media (min-width: 40rem) {
		.listing-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
	}
</style>

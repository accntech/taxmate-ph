<script lang="ts">
	import GeneratedZipDialog from '#lib/components/generated-zip-dialog.svelte';
	import type { SavedZip } from '#lib/tauri/zip-export.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, beforeNavigate, goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { isSameUrlStateUpdate, useMobileBack } from '#lib/apps/mobile-back.ts';
	import { useTaxpayerBreadcrumb } from '#lib/apps/taxpayer-breadcrumb.ts';
	import { agentFileExport, type AgentFileDelivery } from '#lib/agent-files.ts';
	import { Button, Dialog, ImportDialog, Page, Select, type ImportDialogFileInput } from '#lib/components/ui/index.ts';
	import { toast } from '#lib/components/ui/toaster/index.ts';
	import MonthYearInput from '#lib/components/ui/month-year-input/month-year-input.svelte';
	import EntryPage from './entry-page.svelte';
	import { fiscalPeriodForMonth, fiscalQuarterOptions, fiscalYearLabel } from './fiscal-period';
	import IconSprite from './icon-sprite.svelte';
	import ListingScreen from './listing-screen.svelte';
	import type { VatListingView } from './listing-view';
	import { lists, localMonth } from './relief';
	import { desktop, saveDocument } from './storage';
	import type { vatListingKind } from './routes';
	import { mountRelief } from './workspace';
	import './workspace.css';

	let { taxpayerId, listing }: {
		taxpayerId: string;
		listing?: { month: string; kind: ReturnType<typeof vatListingKind>; isNew: boolean };
	} = $props();

	let root: HTMLDivElement;
	let workspace: ReturnType<typeof mountRelief> | undefined;
	let listingScreen = $state.raw<ReturnType<typeof ListingScreen>>();
	let entryPage = $state.raw<ReturnType<typeof EntryPage>>();
	let addedEntryId: string | undefined;
	let view = $state.raw<VatListingView>({ screen: 'loading' });
	useTaxpayerBreadcrumb(() => {
		if (page.params.id === taxpayerId && (view.screen === 'index' || view.screen === 'listing')) {
			return {
				label: view.taxpayer.identifier,
				href: resolve('/vat-relief/taxpayers/[id]', { id: taxpayerId })
			};
		}
	});
	let query = $state('');
	let creatingListing = $state(false);
	let choosingQuarter = $state(false);
	let generating = $state(false);
	let quarterExportSaved: SavedZip | undefined;
	let savedZipPath = $state<string>();
	let exportYear = $state('');
	let exportQuarter = $state('');
	let exportError = $state('');
	let importingListing = $state(false);
	let listingMonth = $state('');
	let listingKind = $state('S');
	let listingError = $state('');
	let pendingExit = $state<(() => void) | null>(null);
	let entryNavigationPending = false;
	let entryExitApproved = false;
	const listingTypes = Object.entries(lists).map(([value, item]) => ({ value, label: item.title }));
	const fiscalYearStart = $derived(view.screen === 'index' ? view.fiscalYearStart : 1);
	const exportQuarters = $derived(fiscalQuarterOptions(fiscalYearStart));
	const datPeriods = $derived(view.screen === 'index'
		? view.rows.filter(row => row.entries > 0 && (row.kind === 'S' || row.kind === 'P'))
			.map(row => fiscalPeriodForMonth(row.period, fiscalYearStart))
		: []);
	const exportYears = $derived([...new Set(datPeriods.map(period => period.year))].sort().reverse()
		.map(year => ({ value: year, label: fiscalYearLabel(year, fiscalYearStart) })));
	const hasQuarterEntries = $derived(datPeriods.some(period => period.year === exportYear && period.quarter === exportQuarter));
	type EntryPageState = App.PageState & { vatEntryOrigin?: string };
	const entryMode = $derived(page.url.searchParams.get('entry'));
	const wantsEntry = $derived(entryMode === 'add' || entryMode === 'edit');
	const editId = $derived(entryMode === 'edit' ? page.url.searchParams.get('row') : null);
	const editedEntry = $derived(view.screen === 'listing' && editId ? view.rows.find(row => row.id === editId) : undefined);
	const title = $derived(listing?.kind
		? wantsEntry ? `${entryMode === 'edit' ? 'Edit' : 'Add'} ${lists[listing.kind].singular}` : lists[listing.kind].summary
		: 'VAT listings');
	useMobileBack(() => {
		if (!entryPage || !wantsEntry) return;
		const target = listingUrl(page.url.href);
		return {
			href: target.pathname + target.search + target.hash,
			disabled: entryPage.isSaving(),
			onBack: requestCloseEntry
		};
	});

	function listingUrl(href: string) {
		const target = new URL(href);
		if (target.searchParams.get('entry') === 'edit') target.searchParams.delete('row');
		target.searchParams.delete('entry');
		return target;
	}

	async function openEntry(rowId?: string) {
		if (wantsEntry || entryNavigationPending) return;
		const target = new URL(page.url.href);
		target.searchParams.set('entry', rowId ? 'edit' : 'add');
		if (rowId) target.searchParams.set('row', rowId);
		entryNavigationPending = true;
		try {
			await goto(target, { state: { vatEntryOrigin: page.url.href } as EntryPageState, persistState: true });
		} finally {
			entryNavigationPending = false;
		}
	}

	function closeEntry() {
		if (!wantsEntry || entryNavigationPending) return;
		entryNavigationPending = true;
		entryExitApproved = true;
		const target = listingUrl(page.url.href);
		if ((page.state as EntryPageState).vatEntryOrigin === target.href) history.back();
		else void goto(target, { replace: true }).finally(() => {
			entryNavigationPending = false;
			entryExitApproved = false;
		});
	}

	function requestCloseEntry() {
		if (entryPage?.isSaving() || entryNavigationPending || pendingExit) return;
		if (entryPage?.hasEdits()) pendingExit = closeEntry;
		else closeEntry();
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
			void goto(listingUrl(page.url.href), { replaceState: true }).finally(() => { entryNavigationPending = false; });
		}
	}

	onMount(() => {
		workspace = mountRelief(root, {
			taxpayerId,
			listing,
			takeFeedback() {
				if (listing) return;
				const { vatListingFeedback, ...state } = page.state;
				if (vatListingFeedback) replaceState(page.url.href, state);
				return vatListingFeedback;
			},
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

	beforeNavigate((navigation) => {
		if (isSameUrlStateUpdate(navigation)) return;
		const { cancel, from, to, type, willUnload } = navigation;
		if (entryExitApproved) {
			entryExitApproved = false;
			return;
		}
		if (workspace?.busy() || entryPage?.isSaving()) {
			cancel();
			return;
		}
		const dirtyEntry = entryPage?.hasEdits();
		const sameListing = listing && from && to && listingUrl(from.url.href).href === listingUrl(to.url.href).href;
		if (!dirtyEntry && (sameListing || !workspace?.editing())) return;
		cancel();
		// Browsers supply their own confirmation for a reload or tab close.
		if (type === 'leave' || !to || pendingExit) return;
		const destination = to.url;
		pendingExit = () => {
			if (dirtyEntry) entryExitApproved = true;
			else workspace?.discard();
			if (navigation.type === 'popstate') history.go(navigation.delta);
			else if (willUnload) window.location.assign(destination);
			else void goto(destination);
		};
	});

	afterNavigate(navigation => {
		if (isSameUrlStateUpdate(navigation)) return;
		const { from, to } = navigation;
		savedZipPath = undefined;
		entryNavigationPending = false;
		entryExitApproved = false;
		const previousUrl = from?.url;
		if (listing && previousUrl && to?.url && listingUrl(previousUrl.href).href === to.url.href) {
			const previousMode = previousUrl.searchParams.get('entry');
			if (previousMode === 'add') {
				const entryId = addedEntryId;
				addedEntryId = undefined;
				void focus('#vat-add-entry', entryId, '.vat-listing-screen h1');
			} else if (previousMode === 'edit') {
				const entryId = previousUrl.searchParams.get('row');
				if (entryId) void focus(`[data-vat-entry-actions="${CSS.escape(entryId)}"] .vat-row-menu-trigger`, entryId, '.vat-listing-screen h1');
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

	function runListingAction(action: string, item?: string) {
		if (action === 'generate-quarter') {
			const latest = datPeriods[0] ?? fiscalPeriodForMonth(localMonth(), fiscalYearStart);
			exportYear = latest.year;
			exportQuarter = latest.quarter;
			exportError = '';
			choosingQuarter = true;
			return;
		}
		if (action === 'import-excel') {
			if (view.screen === 'listing' && !view.archived && !workspace?.busy()) importingListing = true;
			return;
		}
		void workspace?.action(action, item);
	}

	async function downloadQuarter(deliver?: AgentFileDelivery) {
		if (!workspace || generating || !hasQuarterEntries) {
			if (deliver) throw new Error('Choose a quarter with exportable sales or purchases.');
			return;
		}
		generating = true;
		exportError = '';
		try {
			const saved = await workspace.downloadQuarter(exportYear, exportQuarter, deliver);
			if (saved) {
				quarterExportSaved = saved;
				choosingQuarter = false;
			}
		} catch (error) {
			if (deliver) throw error;
			exportError = error instanceof Error ? error.message : String(error);
		} finally {
			generating = false;
		}
	}

	async function exportDat(deliver: AgentFileDelivery) {
		if (!workspace || workspace.busy()) throw new Error('Wait for the VAT listing to finish loading or saving.');
		const { name, bytes } = workspace.datFile();
		deliver(name, bytes);
	}

	function reportQuarterExport(open: boolean) {
		if (open || !quarterExportSaved) return;
		if (quarterExportSaved.path) savedZipPath = quarterExportSaved.path;
		else toast.success('VAT Relief ZIP saved.');
		quarterExportSaved = undefined;
	}

	async function downloadImportTemplate(deliver?: AgentFileDelivery) {
		if (view.screen !== 'listing') throw new Error('Open a VAT listing first.');
		const kind = view.kind;
		const { listingWorkbookTemplate } = await import('./listing-workbook');
		const template = await listingWorkbookTemplate(kind);
		if (deliver) {
			deliver(template.filename, template.buffer);
			return;
		}
		if (desktop) {
			await saveDocument(template.filename, template.buffer);
			return;
		}
		return template;
	}

	async function previewImport({ buffer }: ImportDialogFileInput) {
		if (view.screen !== 'listing' || !workspace) throw new Error('Open a VAT listing first.');
		const kind = view.kind;
		const ownerTin = workspace.ownerTin();
		if (!ownerTin) throw new Error('Open a VAT listing first.');
		const { previewListingWorkbook } = await import('./listing-workbook');
		return previewListingWorkbook(kind, ownerTin, buffer);
	}

	async function commitImport(input: ImportDialogFileInput) {
		const preview = await previewImport(input);
		if (!preview.canImport) return { kind: 'invalid', preview } as const;
		if (!workspace) throw new Error('Open a VAT listing first.');
		await workspace.importEntries(preview.rows);
		return {
			kind: 'committed',
			summary: { filename: input.filename, created: preview.rows.length, skippedDuplicates: 0 }
		} as const;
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
<Page>
	<IconSprite />
	<div class="vat-workspace-host">
		{#if view.screen === 'listing' && !view.archived && (entryMode === 'add' || editedEntry)}
			{#key editId}
				<EntryPage bind:this={entryPage} listing={view} entry={editedEntry} oncancel={requestCloseEntry} onsave={saveEntry} />
			{/key}
		{:else}
			<ListingScreen bind:this={listingScreen} {view} {taxpayerId} listingRoute={!!listing} {query}
				onquery={value => { query = value; workspace?.setQuery(value); }}
				onaction={runListingAction}
				{exportDat}
			/>
		{/if}
		<div class="vat-relief-workspace">
			<div id="relief-app" bind:this={root}></div>
		</div>
	</div>
</Page>

{#if view.screen === 'listing'}
	<ImportDialog
		bind:open={importingListing}
		title={`Import ${view.listingType}`}
		description={`Add entries to ${view.taxpayer.name} · ${view.month}. The blank template includes an Instructions sheet.`}
		formatImportLabel={count => `Import ${count} ${count === 1 ? 'entry' : 'entries'}`}
		{downloadImportTemplate}
		exportImportTemplate={async deliver => { await downloadImportTemplate(deliver); }}
		{previewImport}
		{commitImport}
	/>
{/if}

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
	bind:open={choosingQuarter}
	onOpenChangeComplete={reportQuarterExport}
	size="lg"
	title="Generate VAT Relief files"
	description="Download the monthly Sales and Purchases DAT files and the Excel reconciliation workbook."
	closedByBackdrop={!generating}
	closedByEscape={!generating}
	hideCloseButton
>
	<form id="vat-quarter-export" onsubmit={event => { event.preventDefault(); void downloadQuarter(); }}>
		<div class="listing-fields quarter-fields">
			<Select label="Fiscal year" options={exportYears.length ? exportYears : [{ value: exportYear, label: fiscalYearLabel(exportYear, fiscalYearStart) }]}
				bind:value={exportYear} disabled={generating || !exportYears.length} wrapLabels onchange={() => (exportError = '')} />
			<Select label="Quarter" options={exportQuarters} bind:value={exportQuarter} disabled={generating} wrapLabels
				onchange={() => (exportError = '')} />
		</div>
		{#if exportError}
			<ErrorState variant="inline" description={exportError} />
		{:else if !hasQuarterEntries}
			<p class="quarter-feedback" role="status">No sales or purchases entries for this quarter.</p>
		{/if}
	</form>
	{#snippet footer()}
		<Button variant="secondary" disabled={generating} onclick={() => (choosingQuarter = false)}>Cancel</Button>
		<Button type="submit" form="vat-quarter-export" disabled={generating || !hasQuarterEntries}
			data-agent-native-dialog={desktop ? '' : undefined}
			{@attach agentFileExport(downloadQuarter)}>
			{generating ? 'Generating…' : 'Download ZIP'}
		</Button>
	{/snippet}
</Dialog>

<GeneratedZipDialog bind:path={savedZipPath} />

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
	.quarter-feedback { margin-block: 0.75rem 0; }
	@media (min-width: 40rem) {
		.listing-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
		.quarter-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); align-items: start; }
	}
</style>

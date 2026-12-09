<script lang="ts">
	import { ErrorState } from '$lib/components/ui/error-state';
	import * as stylex from '@stylexjs/stylex';
	import { onMount } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AddCircle from '@solar-icons/svelte/category/ui/Linear/AddCircle.svelte';
	import { Badge, Button, ButtonLink, Dialog, Input, Label, MenuItem, Page } from '$lib/components/ui';
	import Icon from '$lib/components/ui/icon/icon.svelte';
	import { glyphs } from '$lib/components/ui/icons';
	import { formatTinValue } from '$lib/components/ui/tin-input/tin';
	import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
	import RecordTable from '$lib/ebirforms/record-table.svelte';
	import TaxpayerDeleteDialog from '$lib/ebirforms/taxpayer-delete-dialog.svelte';
	import { styles } from '$lib/ebirforms/taxpayer-directory.styles';
	import TaxpayerRowMenu from '$lib/ebirforms/taxpayer-row-menu.svelte';
	import { blankTinEntry, loadTinLibrary, saveTinEntry, tinKey, tinName, type TinEntry } from '$lib/profiles/tin-library';

	let entries = $state<TinEntry[]>([]);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let editError = $state('');
	let archiveError = $state('');
	let notice = $state('');
	let editing = $state(false);
	let draft = $state<TinEntry>(blankTinEntry());
	let taxpayerToDelete = $state<{ id: string; name: string }>();
	let archivedTaxpayer = $state<{ id: string; name: string }>();
	let changingArchive = $state(false);

	const fields = [
		{ key: 'name', label: 'Registered name' },
		{ key: 'lastName', label: 'Last name' },
		{ key: 'firstName', label: 'First name' },
		{ key: 'middleName', label: 'Middle name' },
		{ key: 'address', label: 'Address line 1' },
		{ key: 'address2', label: 'Address line 2' },
		{ key: 'birthDate', label: 'Birth date (YYYY-MM-DD)' }
	] as const;
	const columns = [
		{ key: 'name', label: 'Name', locked: true },
		{ key: 'tin', label: 'TIN / branch' },
		{ key: 'address', label: 'Address' },
		{ key: 'sources', label: 'Used in' },
		{ key: 'status', label: 'Status', fitContent: true }
	];
	const filters = [{
		key: 'status',
		label: 'Status',
		options: [
			{ value: 'Active', label: 'Active' },
			{ value: 'Archived', label: 'Archived' },
			{ value: 'Historical', label: 'Historical' }
		]
	}];
	const profilesByTin = $derived(new Map(workspace.profiles.map(profile => [
		tinKey(profile.tin1 + profile.tin2 + profile.tin3, profile.branchCode), profile
	])));
	const archivedIds = $derived(new Set(workspace.archivedTaxpayerIds));
	const rows = $derived(entries.map(entry => {
		const profile = profilesByTin.get(entry.id);
		return {
			id: entry.id,
			profileId: profile?.id ?? '',
			profileName: profile?.taxpayerName || tinName(entry),
			name: tinName(entry),
			tin: formatTinValue(entry.tin + entry.branch),
			address: [entry.address, entry.address2].filter(Boolean).join(', '),
			sources: entry.sources.join(', '),
			status: profile ? (archivedIds.has(profile.id) ? 'Archived' : 'Active') : 'Historical'
		};
	}));

	onMount(() => { void load(); });
	beforeNavigate(navigation => { if (saving || changingArchive) navigation.cancel(); });

	async function load() {
		loading = true;
		error = '';
		try {
			await Promise.all([workspace.loadTaxpayerProfiles(), workspace.loadCreatedReturns()]);
			if (workspace.profileLoadState !== 'loaded') {
				error = workspace.profileLoadError;
				return;
			}
			entries = await loadTinLibrary({ profiles: workspace.profiles });
		} catch (cause) {
			error = String(cause);
		} finally {
			loading = false;
		}
	}

	function editEntry(id: string) {
		const entry = entries.find(entry => entry.id === id);
		if (!entry) return;
		draft = { ...entry };
		editError = '';
		editing = true;
	}

	async function saveEntry() {
		if (saving) return;
		saving = true;
		editError = '';
		try {
			await saveTinEntry($state.snapshot(draft));
			editing = false;
			notice = 'TIN Library entry saved.';
			await load();
		} catch (cause) {
			editError = String(cause);
		} finally {
			saving = false;
		}
	}

	async function changeArchive(id: string, name: string, archive: boolean) {
		if (changingArchive) return;
		changingArchive = true;
		archiveError = '';
		try {
			const changed = await workspace.loadCreatedReturns() && (archive
				? await workspace.archiveTaxpayerProfile(id)
				: await workspace.restoreTaxpayerProfile(id));
			if (changed) {
				archivedTaxpayer = archive ? { id, name } : undefined;
				notice = archive ? `${name} archived. Saved forms retained.` : `${name} restored.`;
			} else {
				archiveError = `Could not ${archive ? 'archive' : 'restore'} ${name}. Try again.`;
			}
		} finally {
			changingArchive = false;
		}
	}

	function undoArchive() {
		if (archivedTaxpayer) void changeArchive(archivedTaxpayer.id, archivedTaxpayer.name, false);
	}

	function taxpayerDeleted(id: string) {
		if (archivedTaxpayer?.id === id) archivedTaxpayer = undefined;
		void load();
		notice = workspace.statusMessage;
	}
</script>

<svelte:head>
	<title>TIN Library | TaxMate PH</title>
</svelte:head>

<Page size="full">
	<div class="directory">
		<header class={["directory-header", stylex.attrs(styles.header).class]}>
			<div>
				<h1 class={stylex.attrs(styles.heading).class}>TIN Library</h1>
				<p class={stylex.attrs(styles.description).class}>Taxpayers and counterparties from Alphalist and VAT Relief, together in one directory.</p>
			</div>
			<ButtonLink href={`${resolve('/ebirforms/taxpayers/new')}?from=tin-library`}>
				<AddCircle size={18} color="currentColor" />Add Taxpayer
			</ButtonLink>
		</header>
		{#if archiveError}
			<ErrorState variant="inline" description={archiveError} />
		{/if}
		{#if notice}
			<div class={stylex.attrs(styles.archiveNotice).class}>
				<p role="status" class={stylex.attrs(styles.status).class}>{notice}</p>
				{#if archivedTaxpayer}
					<Button variant="secondary" size="sm" disabled={changingArchive} onclick={undoArchive}>Undo archive</Button>
				{/if}
			</div>
		{/if}
		{#if error}
			<ErrorState title="Could not load the TIN Library" description={error} onRetry={load} />
		{:else}
			<RecordTable
				{rows}
				{columns}
				{filters}
				{loading}
				compactActions
				label="TIN Library"
				stateKey="tin-library-v2"
				searchPlaceholder="Search name or TIN"
				mobileSummary={{ primary: "name", secondary: "tin", status: "status" }}
				identifierKeys={['tin']}
				initialFilters={{ status: ['Active', 'Historical'] }}
				emptyMessage="No TINs yet. Add a taxpayer or save a record in Alphalist or VAT Relief."
			>
				{#snippet cell(row, key)}
					{#if key === 'tin'}
						<span class={stylex.attrs(styles.tin).class}>{row.tin}</span>
					{:else if key === 'name' || key === 'address'}
						<span data-record-text>{row[key]}</span>
					{:else if key === 'status'}
						<Badge size="sm" tone={row.status === 'Active' ? 'success' : 'neutral'}>{row.status}</Badge>
					{:else}
						{row[key]}
					{/if}
				{/snippet}
				{#snippet actions(row)}
					{@const profileId = String(row.profileId)}
					{#if profileId}
						{@const name = String(row.profileName)}
						<TaxpayerRowMenu
							{name}
							editHref={`${resolve('/ebirforms/taxpayers/[id]/edit', { id: profileId })}?from=tin-library`}
							archived={row.status === 'Archived'}
							onArchive={() => void changeArchive(profileId, name, true)}
							onRestore={() => void changeArchive(profileId, name, false)}
							onDelete={() => { taxpayerToDelete = { id: profileId, name }; }}
						/>
					{:else}
						<TaxpayerRowMenu name={String(row.name)}>
							{#snippet items(close)}
								<MenuItem variant="ghost" size="compact" class="taxpayer-action" aria-label={`Edit ${row.name}`} onSelect={() => { close(); editEntry(row.id); }}>
									<span class="action-icon"><Icon icon={glyphs.pencil} /></span>Edit
								</MenuItem>
							{/snippet}
						</TaxpayerRowMenu>
					{/if}
				{/snippet}
			</RecordTable>
		{/if}
	</div>
</Page>

<TaxpayerDeleteDialog bind:taxpayer={taxpayerToDelete} onDeleted={taxpayerDeleted} />
<Dialog bind:open={editing} title="Edit TIN Library entry" closedByEscape={!saving} closedByBackdrop={!saving}>
	<form onsubmit={event => { event.preventDefault(); void saveEntry(); }}>
		<div class="fields">
			<Label for="directory-tin">TIN (9 digits)</Label>
			<Input id="directory-tin" value={draft.tin} disabled />
			<Label for="directory-branch">Branch code</Label>
			<Input id="directory-branch" value={draft.branch} disabled />
			{#each fields as field (field.key)}
				<Label for={`directory-${field.key}`}>{field.label}</Label>
				<Input id={`directory-${field.key}`} bind:value={draft[field.key]} disabled={saving} />
			{/each}
			<p class={stylex.attrs(styles.description).class}>Library edits apply when you choose this entry for a new record.</p>
			{#if editError}
				<ErrorState variant="inline" description={editError} />
			{/if}
		</div>
		<div class="actions">
			<Button variant="secondary" disabled={saving} onclick={() => editing = false}>Cancel</Button>
			<Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
		</div>
	</form>
</Dialog>

<style>
	.directory { display: grid; gap: 1.5rem; }
	.actions { display: flex; gap: .5rem; flex-wrap: wrap; }
	.fields { display: grid; gap: .5rem; margin-bottom: 1rem; }
	.action-icon { display: block; flex: none; width: 1rem; height: 1rem; }
  @media (width < 48rem) {
    :global(html:not([data-tauri-platform])) .directory {
      gap: 1rem;
    }
    :global(html:not([data-tauri-platform])) .directory-header {
      display: grid;
      gap: 0.75rem;
    }
  }
</style>

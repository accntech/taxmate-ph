<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { Button, ButtonLink, Dialog, Input, Label, Page } from '$lib/components/ui';
	import { formatTinValue } from '$lib/components/ui/tin-input/tin';
	import RecordTable from '$lib/ebirforms/record-table.svelte';
	import { alphaRecipients, blankTinEntry, importTinEntries, loadTinLibrary, saveTinEntry, tinName, type TinEntry } from '$lib/profiles/tin-library';
	import { download, upload, uploadBytes } from '$lib/alphalist/lib/storage';
	import { importLegacyRecipients } from '$lib/alphalist/lib/legacy-dbf';
	let entries = $state<TinEntry[]>([]);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let modalError = $state('');
	let notice = $state('');
	let open = $state(false);
	let editing = $state(false);
	let draft = $state<TinEntry>(blankTinEntry());
	const fields = [{ key: 'name', label: 'Registered name' }, { key: 'lastName', label: 'Last name' }, { key: 'firstName', label: 'First name' }, { key: 'middleName', label: 'Middle name' }, { key: 'address', label: 'Address line 1' }, { key: 'address2', label: 'Address line 2' }, { key: 'birthDate', label: 'Birth date (YYYY-MM-DD)' }] as const;
	const columns = [{ key: 'name', label: 'Name', locked: true }, { key: 'tin', label: 'TIN' }, { key: 'branch', label: 'Branch' }, { key: 'address', label: 'Address' }, { key: 'sources', label: 'Used in' }];
	const rows = $derived(entries.map(entry => ({ id: entry.id, name: tinName(entry), tin: entry.tin, branch: entry.branch, address: [entry.address, entry.address2].filter(Boolean).join(', '), sources: entry.sources.join(', ') })));
	onMount(() => { void load(); });
	beforeNavigate(navigation => { if (saving) navigation.cancel(); });
	async function load() {
		loading = true; error = '';
		try { entries = await loadTinLibrary(); } catch (cause) { error = String(cause); }
		finally { loading = false; }
	}
	function edit(id?: string) {
		draft = id ? structuredClone($state.snapshot(entries.find(entry => entry.id === id)!)) : blankTinEntry();
		editing = !!id; modalError = ''; open = true;
	}
	async function save() {
		if (saving) return;
		saving = true; modalError = '';
		try { await saveTinEntry($state.snapshot(draft)); open = false; notice = 'TIN Library entry saved. Existing filing and listing records are unchanged.'; await load(); }
		catch (cause) { modalError = String(cause); }
		finally { saving = false; }
	}
	async function exportLibrary() {
		try { await download('taxmate-tin-library.json', JSON.stringify($state.snapshot(entries), null, 2)); }
		catch (cause) { error = String(cause); }
	}
	async function importLibrary(dbf = false) {
		if (saving) return;
		error = ''; saving = true;
		try {
			if (dbf) {
				const bytes = await uploadBytes({ name: 'TIN Library', extensions: ['dbf'] });
				if (!bytes) return;
				const imported = importLegacyRecipients(bytes, alphaRecipients($state.snapshot(entries)));
				await importTinEntries(imported.map(({ values: v }) => ({ ...blankTinEntry(), tin: v.tin, branch: v.branch_code, name: v.registered_name || '', lastName: v.last_name || '', firstName: v.first_name || '', middleName: v.middle_name || '', address: v.certificate_address || '', birthDate: v.certificate_birth_date || '' })));
			} else {
				const text = await upload('.json'); if (text === null) return;
				await importTinEntries(JSON.parse(text));
			}
			await load(); notice = 'TIN Library imported.';
		} catch (cause) { error = String(cause); }
		finally { saving = false; }
	}
</script>

<svelte:head><title>TIN Library | TaxMate PH</title></svelte:head>
<Page size="full">
	<div class="directory">
		<header>
			<div><h1>TIN Library</h1><p>Taxpayers and counterparties from Alphalist and VAT Relief, together in one directory.</p></div>
			<div class="actions">
				<Button variant="secondary" disabled={loading || saving} onclick={() => importLibrary(true)}>Import DBF</Button>
				<Button variant="secondary" disabled={loading || saving} onclick={() => importLibrary()}>Import backup</Button>
				<Button variant="secondary" disabled={loading || saving} onclick={exportLibrary}>Export backup</Button>
				<Button disabled={loading || saving || !!error} onclick={() => edit()}>Add TIN</Button>
			</div>
		</header>
		<nav aria-label="Related workspaces">
			<ButtonLink variant="secondary" href="/alphalist">Alphalist</ButtonLink>
			<ButtonLink variant="secondary" href="/vat-relief">VAT Relief</ButtonLink>
			<ButtonLink variant="secondary" href="/ebirforms/taxpayers">Shared taxpayers</ButtonLink>
		</nav>
		{#if error}<div role="alert">{error} <Button variant="secondary" onclick={load}>Retry</Button></div>{/if}
		{#if notice}<p role="status">{notice}</p>{/if}
		<RecordTable {rows} {columns} {loading} label="TIN Library" stateKey="tin-library" searchPlaceholder="Search name or TIN" identifierKeys={['tin']} emptyMessage="No TINs yet. Add an entry or save a record in Alphalist or VAT Relief.">
			{#snippet cell(row, key)}
				{#if key === 'tin'}
					<span class="font-mono tin">{formatTinValue(String(row[key]))}</span>
				{:else if key === 'name' || key === 'address'}
					<span data-record-text>{row[key]}</span>
				{:else}
					{row[key]}
				{/if}
			{/snippet}
			{#snippet actions(row)}<Button variant="secondary" size="sm" aria-label={`Edit ${row.name}`} onclick={() => edit(row.id)}>Edit</Button>{/snippet}
		</RecordTable>
	</div>
</Page>
<Dialog bind:open title={editing ? 'Edit TIN Library entry' : 'Add TIN'} closedByEscape={!saving} closedByBackdrop={!saving}>
	<form onsubmit={event => { event.preventDefault(); void save(); }}>
		<div class="fields">
			<Label for="directory-tin">TIN (9 digits)</Label><Input id="directory-tin" bind:value={draft.tin} maxlength={9} disabled={editing || saving} required />
			<Label for="directory-branch">Branch code</Label><Input id="directory-branch" bind:value={draft.branch} maxlength={5} disabled={editing || saving} required />
			{#each fields as field}
				<Label for={`directory-${field.key}`}>{field.label}</Label><Input id={`directory-${field.key}`} bind:value={draft[field.key]} disabled={saving} />
			{/each}
			<p>Library edits apply when you choose this entry for a new record. To change a taxpayer profile, use Shared taxpayers.</p>
			{#if modalError}<p role="alert">{modalError}</p>{/if}
		</div>
		<div class="actions"><Button variant="secondary" disabled={saving} onclick={() => open = false}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button></div>
	</form>
</Dialog>
<style>
	.directory { display: grid; gap: 1.5rem; }
	header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
	h1 { font: 600 1.8rem var(--font-serif); margin: 0 0 .5rem; }
	p { color: var(--fg-muted); }
	.actions, nav { display: flex; gap: .5rem; flex-wrap: wrap; }
	.fields { display: grid; gap: .5rem; margin-bottom: 1rem; }
	.tin { white-space: nowrap; }
</style>

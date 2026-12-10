<script lang="ts">
	import { tick } from 'svelte';
	import { Button, Select } from '$lib/components/ui';
	import { Sheet } from '$lib/components/ui/sheet';
	import PaymentRecordFields from '$lib/alphalist/payment-record-fields.svelte';
	import { currency, displayName, formFor, issues, totals, uid, type Entry, type Filing, type Workspace } from '$lib/alphalist/lib/domain';
	import { paymentEntrySections } from '$lib/alphalist/lib/payment-entry-layout';

	let {
		filing, entries, recipients, creditOptions = [], busy, readOnly, error, onopen, onnativeadd, onupsert, onremove, pending, ondiscard
	}: {
		filing?: Filing;
		entries: Entry[];
		recipients: Workspace['recipients'];
		creditOptions?: readonly { value: string; label: string }[];
		busy: boolean;
		readOnly: boolean;
		error: string;
		onopen: () => void | Promise<void>;
		onnativeadd?: () => void | Promise<void>;
		onupsert: (entry: Entry) => void;
		onremove: (entry: Entry) => void;
		pending: boolean;
		ondiscard: () => void;
	} = $props();

	const id = $props.id();
	const formId = `${id}-withholding-item`;
	const form = formFor({ form: 'SAWT' });
	const schedule = 'D1';
	const sections = paymentEntrySections(form.id, schedule, form.schedules.find(item => item.id === schedule)?.fields ?? []);
	const { tax } = $derived(totals(entries));
	const locked = $derived(readOnly || !!filing?.archived);
	let editing = $state.raw<Entry>();
	let adding = $state(false);
	let values = $state<Entry['values']>({});
	let creditLine = $state('');
	let removed = $state.raw<Entry>();
	let validation = $state<string[]>([]);
	let opener: HTMLElement | undefined;
	let announcement = $state('');

	function itemLabel(entry: Entry, index: number) {
		return displayName(entry.values) || `Withholding item ${index + 1}`;
	}

	async function startAdd(button: HTMLButtonElement) {
		if (busy || locked || editing) return;
		if (onnativeadd) {
			await onnativeadd();
			return;
		}
		if (!filing) {
			await onopen();
			await tick();
		}
		if (!filing || busy || locked || editing || !button.isConnected) return;
		await edit({ id: uid(), filingId: filing.id, schedule, values: { branch_code: '0000' } }, true, button);
	}

	async function edit(entry: Entry, create: boolean, button: HTMLElement) {
		if (busy || locked) return;
		opener = button;
		adding = create;
		values = { branch_code: '0000', ...entry.values };
		creditLine = creditOptions.find(option => option.value === entry.returnCreditField)?.value
			?? (create || creditOptions.length === 1 ? creditOptions[0]?.value ?? '' : '');
		validation = [];
		editing = entry;
		await tick();
		document.getElementById(formId)?.querySelector<HTMLElement>('[name="registered_name"]')?.focus();
	}

	async function close() {
		editing = undefined;
		validation = [];
		await tick();
		if (opener?.isConnected) opener.focus();
		else document.getElementById(`${id}-add`)?.focus();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!filing || !editing || busy || locked) return;
		const creditField = creditOptions.length === 1 ? creditOptions[0].value : creditLine;
		const validCredit = creditOptions.some(option => option.value === creditField);
		const entry = {
			...editing,
			...(validCredit ? { returnCreditField: creditField } : {}),
			values: {
				...values,
				tin: (values.tin ?? '').replace(/[-\s]/g, ''),
				atc_code: (values.atc_code ?? '').trim().toUpperCase()
			}
		};
		validation = [
			...(creditOptions.length && !validCredit ? ['Choose a return credit line for this withholding item.'] : []),
			...issues(entry, filing)
		];
		if (validation.length) {
			await tick();
			document.getElementById(`${id}-validation`)?.focus();
			return;
		}
		onupsert(entry);
		removed = undefined;
		announcement = adding ? 'Withholding item added to the draft.' : 'Withholding item updated.';
		await close();
	}

	async function remove() {
		if (!editing || adding || editing.sawtSource || locked || busy) return;
		removed = editing;
		onremove(editing);
		announcement = 'Withholding item removed.';
		await close();
	}

	async function undo() {
		if (!removed || locked || busy) return;
		const entry = removed;
		onupsert(entry);
		removed = undefined;
		announcement = 'Withholding item restored.';
		await tick();
		document.getElementById(`${id}-item-${entry.id}`)?.focus();
	}

	function discard() {
		removed = undefined;
		announcement = 'Unsaved withholding changes discarded.';
		ondiscard();
	}
</script>

<section class="withholding-items" aria-labelledby={`${id}-heading`}>
	<header>
		<h2 id={`${id}-heading`}>Withholding items</h2>
		{#if !locked}
			<Button id={`${id}-add`} size="sm" variant="secondary" aria-haspopup="dialog" disabled={busy}
				onclick={(event) => void startAdd(event.currentTarget)}>Add withholding item</Button>
		{/if}
	</header>
	{#if error}
		<p class="feedback" role="alert">{error}</p>
	{:else if busy && !filing}
		<p class="feedback" role="status">Loading withholding items…</p>
	{/if}
	{#if entries.length}
		<ul aria-label="Withholding item list">
			{#each entries as entry, index (entry.id)}
				<li>
					<div class="item">
						{#if locked}
							<span>{itemLabel(entry, index)}</span>
						{:else}
							<button id={`${id}-item-${entry.id}`} class="item-link" type="button" aria-haspopup="dialog"
								aria-label={`Edit ${itemLabel(entry, index)}`} disabled={busy}
								onclick={(event) => void edit(entry, false, event.currentTarget)}>{itemLabel(entry, index)}</button>
						{/if}
						{#if entry.values.atc_code}<small>{entry.values.atc_code}</small>{/if}
						{#if creditOptions.length > 1}
							<small class="credit-label">{creditOptions.find(option => option.value === entry.returnCreditField)?.label ?? 'Choose a return credit line'}</small>
						{/if}
					</div>
					<span class="amount">{currency(totals([entry]).tax)}</span>
				</li>
			{/each}
		</ul>
		<div class="total">
			<span>Total withholding</span>
			<output class="amount" aria-label="Total withholding">{currency(tax)}</output>
		</div>
	{:else if !error && (!busy || filing)}
		<p class="feedback">No items added</p>
	{/if}
	{#if filing?.archived}
		<p class="feedback">Restore the linked SAWT in Alphalist to change its withholding items.</p>
	{/if}
	{#if removed && pending && !locked}
		<div class="feedback actions">
			<span>Withholding item removed.</span>
			<Button size="sm" variant="ghost" disabled={busy} onclick={undo}>Undo</Button>
		</div>
	{/if}
	{#if pending}
		<div class="feedback actions">
			<span>Save the draft to update the linked SAWT.</span>
			<Button size="sm" variant="ghost" disabled={busy} onclick={discard}>Discard withholding changes</Button>
		</div>
	{/if}
	<span class="announcement" role="status">{announcement}</span>
</section>

<Sheet open={!!editing} onOpenChange={(open) => { if (!open) void close(); }}
	title={adding ? 'Add withholding item' : 'Edit withholding item'} size="lg">
	{#if filing && editing}
		<form id={formId} onsubmit={save}>
			{#if validation.length}
				<div id={`${id}-validation`} class="validation" role="alert" tabindex="-1">
					<ul>
						{#each validation as message, index (index)}<li>{message}</li>{/each}
					</ul>
				</div>
			{/if}
			<PaymentRecordFields {form} period={filing} {sections} {recipients} disabled={busy || locked}
				{schedule} bind:values preserveWithholding={!!editing.sawtSource} />
			{#if creditOptions.length > 1}
				<div class="credit-line">
					<Select label="Return credit line" placeholder="Select a credit line" options={[...creditOptions]}
						bind:value={creditLine} disabled={busy || locked} required wrapLabels />
				</div>
			{/if}
		</form>
	{/if}
	{#snippet footer()}
		{#if editing && !adding && !editing.sawtSource}
			<Button variant="danger" class="return-drawer-delete" data-agent-confirm="delete" disabled={busy || locked}
				onclick={remove}>Remove item</Button>
		{/if}
		<Button variant="secondary" onclick={close}>Cancel</Button>
		<Button type="submit" form={formId} disabled={busy || locked}>{adding ? 'Add item' : 'Update'}</Button>
	{/snippet}
</Sheet>

<style>
	.withholding-items {
		min-inline-size: 0;
		border: 1px solid var(--border);
		border-radius: .375rem;
		font-size: var(--form-label-size, .875rem);
	}
	header, .total, .actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: .25rem .75rem;
	}
	header, .total, .feedback { margin: 0; padding: .375rem .75rem; }
	h2 { margin: 0; font: 650 .875rem/1.35 var(--font-sans); }
	.withholding-items ul { padding: 0; margin: 0; list-style: none; }
	.withholding-items li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: .75rem;
		padding: .25rem .75rem;
		border-block-start: 1px solid var(--border-soft);
	}
	.total { border-block-start: 1px solid var(--border-soft); font-weight: 650; }
	.item { display: flex; flex-wrap: wrap; align-items: baseline; gap: .125rem .5rem; min-inline-size: 0; overflow-wrap: anywhere; }
	.item-link {
		min-inline-size: 0;
		min-block-size: 2rem;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--accent);
		font: inherit;
		text-align: start;
		text-decoration: underline;
		text-underline-offset: .15em;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.item-link:focus-visible { outline: 2px solid var(--field-focus-border, var(--accent)); outline-offset: 2px; }
	.item-link:disabled { cursor: default; }
	.amount, .item small { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
	.item .credit-label { font-family: inherit; }
	.credit-line { margin-block-start: .75rem; }
	.amount { white-space: nowrap; }
	.feedback, .item small { color: var(--fg-muted); }
	.validation { margin: 0 0 .75rem; padding: .5rem .75rem; border: 1px solid var(--danger); color: var(--danger); }
	.validation ul { margin: 0; padding-inline-start: 1.25rem; }
	.announcement { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>

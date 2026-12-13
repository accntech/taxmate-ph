<script lang="ts">
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import { RadioGroup } from '#lib/components/ui/radio-group/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { syncRecords, syncSummary, type SyncReview } from '#lib/tauri/device-sync.ts';
	import { formatNativeError } from '#lib/tauri/format-native-error.ts';
	import { getFormDefinition } from '#lib/forms/index.ts';
	import { projectDraftValues } from '#lib/ebirforms/draft-projection.ts';

	let { reviews }: { reviews: SyncReview[] } = $props();
	let selected = $state.raw<SyncReview | null>(null);
	let choices = $state<Record<string, string>>({});
	let busy = $state(false);
	let error = $state('');
	let listError = $state('');
	let confirmingDeletion = $state(false);
	const recordName = $derived(selected?.keys[0]?.startsWith('draft:') ? 'draft' : 'record');
	const mergeReady = $derived(Boolean(selected?.fields.every(field => choices[field.path])));
	const formatMoney = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
	const totals = [
		['Total taxes withheld', 'txtTotalTaxesWithheld'],
		['Total remittances', 'txtTotalRemittances'],
		['Tax still due', 'txtTaxStillDue'],
		['Total penalties', 'txtTotalPenalties'],
		['Total amount due', 'txtTotalAmountDue']
	] as const;
	const preview = $derived.by(() => {
		if (!mergeReady || !selected?.canMerge || selected.preview?.formCode !== '1601EQ') return null;
		const values = { ...selected.preview.values };
		for (const field of selected.fields) {
			const side = choices[field.path] === 'left' ? field.left : field.right;
			const members = field.members?.length ? field.members : [field.path];
			for (const member of members) {
				const value = members.length === 1 ? side :
					side && typeof side === 'object' ? (side as Record<string, unknown>)[member] : undefined;
				if (typeof value === 'string') values[member] = value;
				else delete values[member];
			}
		}
		return projectDraftValues('1601EQ', values);
	});

	function readable(value: unknown): string {
		if (value === null || value === undefined || value === '') return '(blank)';
		return typeof value === 'object' ? JSON.stringify(value) : String(value);
	}

	function fieldLabel(path: string) {
		const code = selected?.title.match(/\b\d{4}[A-Z]*(?:v\d{4})?\b/)?.[0];
		const key = path.replace(/^values[./]/, '');
		return (code && getFormDefinition(code)?.fields.find(field => field.id === key)?.label) || path;
	}

	async function open(event: MouseEvent, review: SyncReview) {
		if (!event.isTrusted || busy) return;
		busy = true;
		listError = '';
		error = '';
		choices = {};
		try {
			const data = await syncRecords('review', review.id);
			const detail = data.reviews.find(item => item.id === review.id);
			if (!detail) throw new Error('This conflict has changed. Open its latest review to continue.');
			selected = detail;
		} catch (cause) {
			listError = formatNativeError(cause);
		} finally {
			busy = false;
		}
	}

	function close() {
		if (busy) return;
		selected = null;
		confirmingDeletion = false;
	}

	async function resolve(event: MouseEvent, action: string) {
		if (!event.isTrusted || busy || !selected) return;
		if (action === 'delete' && !confirmingDeletion) {
			confirmingDeletion = true;
			return;
		}
		busy = true;
		error = '';
		try {
			const result = await syncRecords('resolve', selected.id, { ...choices, $action: action });
			if (result.error) throw new Error(result.error);
			selected = null;
			confirmingDeletion = false;
			syncSummary.set(await syncRecords('summary'));
		} catch (cause) {
			if (selected) error = formatNativeError(cause);
			else listError = formatNativeError(cause);
		} finally {
			busy = false;
		}
	}
</script>

{#if reviews.length}
	<div class="review-list" data-agent-hidden>
		{#if listError}<ErrorState variant="inline" description={listError} />{/if}
		<ul>
			{#each reviews as review (review.id)}
				<li>
					<div>
						<span>{review.title}</span>
						<small>{review.kind === 'match' ? 'Possible matching returns' : review.kind === 'filing' ? 'Filing evidence needs review' : 'Sync conflict'}</small>
					</div>
					<Button size="sm" variant="secondary" disabled={busy} aria-label={`Review ${review.title}`} onclick={(event) => open(event, review)}>Review</Button>
				</li>
			{/each}
		</ul>
	</div>
{/if}

<Dialog
	open={Boolean(selected)}
	onOpenChange={(value) => { if (!value) close(); }}
	closedByEscape={!busy}
	closedByBackdrop={!busy}
	size="lg"
	title={selected?.kind === 'match' ? 'Review possible matching returns' : 'Review sync conflict'}
	description={selected?.title}
>
	{#if selected}
		<div class="review-list" data-agent-hidden>
			{#if error}<ErrorState variant="inline" description={error} />{/if}
			{#if confirmingDeletion}
				<p>Deleting the {recordName} discards the working edits on both devices. Recorded filing history is preserved.</p>
			{:else}
				{#if selected.kind === 'filing'}
					<p>Review the recorded attempts before filing this return again.</p>
				{:else if selected.kind === 'dependency'}
					<p>Resolve the related profile or workspace record first. TaxMate will check again when you save or reconnect.</p>
				{:else if selected.kind === 'delete'}
					<p>One device deleted this {recordName} while another device made a change.</p>
				{:else if selected.kind === 'decision'}
					<p>The devices made different decisions. Review their latest copies before choosing an outcome.</p>
				{/if}
				{#each selected.fields as field (field.path)}
					<div class="review-field">
						{#if selected.canMerge}
							<RadioGroup
								label={fieldLabel(field.path)}
								options={[
									{ value: 'left', label: `${selected.left} · ${readable(field.left)}` },
									{ value: 'right', label: `${selected.right} · ${readable(field.right)}` }
								]}
								help={field.base === undefined ? '' : `Original · ${readable(field.base)}`}
								value={choices[field.path] ?? ''}
								onchange={(value) => { choices[field.path] = value; }}
								disabled={busy}
							/>
						{:else}
							<p><strong>{fieldLabel(field.path)}</strong></p>
							<p>{selected.left} · {readable(field.left)}</p>
							<p>{selected.right} · {readable(field.right)}</p>
						{/if}
					</div>
				{/each}
				{#if preview}
					<section class="merge-preview" role="group" aria-label="Recalculated totals">
						<h3>Recalculated totals</h3>
						<dl>
							{#each totals as [label, key] (key)}
								{@const amount = preview[`frm1601EQ:${key}`]}
								<div>
									<dt>{label}</dt>
									<dd>{amount && Number.isFinite(Number(amount)) ? formatMoney.format(Number(amount)) : '—'}</dd>
								</div>
							{/each}
						</dl>
					</section>
				{/if}
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		{#if selected}
			<div class="review-actions" data-agent-hidden>
				<Button variant="secondary" disabled={busy} onclick={close}>Review later</Button>
				{#if selected.kind === 'delete'}
					{#if confirmingDeletion}
						<Button variant="secondary" disabled={busy} onclick={() => { confirmingDeletion = false; }}>Back</Button>
						<Button variant="danger" disabled={busy} onclick={(event) => resolve(event, 'delete')}>Delete {recordName}</Button>
					{:else}
						<Button variant="secondary" disabled={busy} onclick={(event) => resolve(event, 'delete')}>Confirm deletion</Button>
						<Button disabled={busy} onclick={(event) => resolve(event, 'keep')}>Keep edited {recordName}</Button>
					{/if}
				{:else if selected.kind !== 'filing' && selected.kind !== 'dependency'}
					{#if selected.canSplit}
						<Button variant="secondary" disabled={busy} onclick={(event) => resolve(event, 'both')}>Keep both</Button>
					{/if}
					{#if selected.canMerge}
						<Button disabled={busy || !mergeReady} onclick={(event) => resolve(event, 'merge')}>
							{selected.kind === 'match' || selected.kind === 'decision' ? 'Merge drafts' : 'Apply resolution'}
						</Button>
					{:else if selected.kind !== 'match' && selected.kind !== 'decision'}
						<Button variant="secondary" disabled={busy} onclick={(event) => resolve(event, 'left')}>Keep {selected.left}</Button>
						<Button disabled={busy} onclick={(event) => resolve(event, 'right')}>Keep {selected.right}</Button>
					{/if}
				{/if}
			</div>
		{/if}
	{/snippet}
</Dialog>

<style>
	.review-list,
	.review-list ul,
	.review-field {
		display: grid;
		gap: 0.75rem;
		overflow-wrap: anywhere;
	}

	.review-list li,
	.review-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}

	.review-list li {
		justify-content: space-between;
	}

	.review-list small {
		display: block;
		color: var(--fg-muted);
	}

	.review-field {
		padding-block: 0.75rem;
		border-top: 1px solid var(--border-soft);
	}

	.merge-preview {
		border-top: 1px solid var(--border-soft);
		padding-top: 0.75rem;
	}

	.merge-preview dl {
		display: grid;
		gap: 0.375rem;
		margin-block-start: 0.5rem;
	}

	.merge-preview dl div {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
	}

	.merge-preview dd {
		font-family: var(--font-mono);
	}

	.review-actions {
		justify-content: flex-end;
	}
</style>

<script lang="ts">
	import { Button, Dialog, Input } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { formatSubmissionError, reviewRestoredFiling, type RestoredFilingEvidence, type SubmissionRequest } from '#lib/tauri/submission.ts';

	let { request, onclose, onsaved }: {
		request: SubmissionRequest;
		onclose: () => void;
		onsaved: () => void;
	} = $props();

	const formId = $props.id();
	let outcome = $state<RestoredFilingEvidence['outcome']>();
	let reference = $state('');
	let highestAmendment = $state<number>();
	let busy = $state(false);
	let errorMessage = $state('');
	const validVersion = $derived(highestAmendment !== undefined && Number.isInteger(highestAmendment)
		&& highestAmendment >= 0 && highestAmendment <= 4_294_967_295);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !outcome || !reference.trim() || (outcome === 'filed' && !validVersion)) return;
		busy = true;
		errorMessage = '';
		try {
			await reviewRestoredFiling(request, {
				outcome,
				reference: reference.trim(),
				highestAmendment: outcome === 'filed' ? highestAmendment! : 0
			});
			onsaved();
		} catch (error) {
			errorMessage = formatSubmissionError(error);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog open title="Review filing history"
	description={`BIR Form ${request.formCode} · ${request.history?.returnPeriod ?? 'Saved return'}`}
	onOpenChange={(open) => { if (!open && !busy) onclose(); }} closedByEscape={!busy} closedByBackdrop={!busy}>
	<form id={formId} class="filing-review-form" onsubmit={submit}>
		<p>Check independent filing records for this return through today. If the records leave a gap, cancel and keep sending blocked.</p>
		<fieldset disabled={busy}>
			<legend>Filing outcome</legend>
			<label><input type="radio" value="not_filed" bind:group={outcome} /> Verified no prior filing</label>
			<label><input type="radio" value="filed" bind:group={outcome} /> Verified a prior filing</label>
		</fieldset>
		<Input label="Evidence reference" bind:value={reference} disabled={busy} maxlength={240} required />
		{#if outcome === 'filed'}
			<label for={`${formId}-amendment`}>Highest amendment number (0 if only the original was filed)</label>
			<input id={`${formId}-amendment`} type="number" min="0" max="4294967295" step="1"
				bind:value={highestAmendment} disabled={busy} required />
		{/if}
		{#if errorMessage}<ErrorState variant="inline" description={errorMessage} />{/if}
	</form>
	{#snippet footer()}
		<Button variant="secondary" disabled={busy} onclick={onclose}>Cancel</Button>
		<Button type="submit" form={formId} disabled={busy || !outcome || !reference.trim() || (outcome === 'filed' && !validVersion)}>
			{busy ? 'Saving…' : 'Save review'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.filing-review-form {
		display: grid;
		gap: 12px;
	}
	fieldset {
		display: grid;
		gap: 6px;
		border: 0;
		padding: 0;
		margin: 0;
	}
	fieldset label {
		display: flex;
		align-items: center;
		gap: 8px;
	}
</style>

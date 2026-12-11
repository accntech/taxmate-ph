<script lang="ts">
	import { Button, Dialog, Input, NumberInput, RadioGroup, numberInputError } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { formatSubmissionError, reviewRestoredFiling, type RestoredFilingEvidence, type SubmissionRequest } from '#lib/tauri/submission.ts';

	let { request, onclose, onsaved }: {
		request: SubmissionRequest;
		onclose: () => void;
		onsaved: () => void;
	} = $props();

	const formId = $props.id();
	const amendmentBounds = { min: 0, max: 4_294_967_295 };
	const outcomes = [
		{ value: 'not_filed', label: 'Verified no prior filing' },
		{ value: 'filed', label: 'Verified a prior filing' }
	] satisfies { value: RestoredFilingEvidence['outcome']; label: string }[];
	let outcome = $state<RestoredFilingEvidence['outcome']>();
	let reference = $state('');
	let highestAmendment = $state('');
	let busy = $state(false);
	let errorMessage = $state('');
	const validVersion = $derived(highestAmendment !== '' && !numberInputError(highestAmendment, amendmentBounds));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !outcome || !reference.trim() || (outcome === 'filed' && !validVersion)) return;
		busy = true;
		errorMessage = '';
		try {
			await reviewRestoredFiling(request, {
				outcome,
				reference: reference.trim(),
				highestAmendment: outcome === 'filed' ? Number(highestAmendment) : 0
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
		<p class="filing-review-instructions">Check independent filing records for this return through today. If the records leave a gap, cancel and keep sending blocked.</p>
		<RadioGroup
			label="Filing outcome"
			options={outcomes}
			value={outcome}
			disabled={busy}
			onchange={(value) => { outcome = outcomes.find((option) => option.value === value)?.value; }}
		/>
		<Input label="Evidence reference" bind:value={reference} disabled={busy} maxlength={240} required />
		{#if outcome === 'filed'}
			<NumberInput
				label="Highest amendment number"
				help="Enter 0 if only the original was filed."
				{...amendmentBounds}
				bind:value={highestAmendment}
				disabled={busy}
				required
			/>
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
		gap: calc(var(--spacing) * 3);
		--radio-choice-row-gap: 0;
	}
	.filing-review-instructions {
		margin: 0;
		color: var(--fg-subtle);
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
	}
</style>

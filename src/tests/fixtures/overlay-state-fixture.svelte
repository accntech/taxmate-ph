<script lang="ts">
	import { tick } from 'svelte';
	import { provideDeletionState, recordDeletion } from '#lib/components/ui/deletion/index.ts';
	import { toast } from '#lib/components/ui/toaster/toast-api.ts';

	const deletion = provideDeletionState();
	const attachment = recordDeletion(() => 'fixture-record');
	let row = $state<HTMLButtonElement>();
	let dialog = $state<HTMLDialogElement>();
	let visible = $state(true);
	let activations = $state(0);
	let cleanup = $state('');

	async function hideRow() {
		const previous = row;
		visible = false;
		await tick();
		cleanup = String(previous?.inert) + '/' + previous?.getAttribute('aria-disabled')
			+ '/' + String(previous?.hasAttribute('data-deletion-state'));
	}
</script>

<section aria-label="Deletion attachment fixture" data-deletion-focus-target tabindex="-1">
	{#if visible}
		<button bind:this={row} type="button" aria-disabled="false" id="fixture-record"
			{@attach attachment} onclick={() => activations++}>Fixture record</button>
	{/if}
</section>
<button id="fixture-begin" type="button" onclick={() => deletion.begin(['fixture-record'])}>Begin fixture deletion</button>
<button type="button" onclick={hideRow}>Unmount fixture record</button>
<output aria-label="Activations">{activations}</output>
<output aria-label="Restored attributes">{cleanup}</output>
<button type="button" onclick={() => dialog?.showModal()}>Open fixture dialog</button>
<dialog bind:this={dialog} aria-label="Overlay fixture dialog">
	<button type="button" onclick={() => toast.success('Fixture success notice', { duration: 60_000 })}>Show fixture notice</button>
</dialog>

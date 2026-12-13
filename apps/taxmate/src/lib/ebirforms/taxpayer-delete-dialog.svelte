<script lang="ts">
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import * as stylex from '@stylexjs/stylex';
	import { beforeNavigate } from '$app/navigation';
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import { createProfileStoreClient, formatProfileStoreError, type SavedTaxpayerProfile } from '#lib/tauri/profile-store.ts';
	import { ebirformsWorkspace as workspace } from './ebirforms-workspace.svelte';
	import { styles } from './taxpayer-directory.styles';

	let { taxpayer = $bindable(), keepFilings = false, onDeleted }: {
		taxpayer: { id: string; name: string; previous?: SavedTaxpayerProfile } | undefined;
		keepFilings?: boolean;
		onDeleted?: (id: string) => void;
	} = $props();
	let deleting = $state(false);
	let error = $state('');

	beforeNavigate(({ cancel }) => {
		if (deleting) cancel();
	});

	function dismiss() {
		if (deleting) return;
		taxpayer = undefined;
		error = '';
	}

	async function deleteTaxpayer() {
		if (deleting || !taxpayer) return;
		const { id } = taxpayer;
		deleting = true;
		error = '';
		try {
			await createProfileStoreClient().delete(id, taxpayer.previous);
			workspace.profiles = workspace.profiles.filter(profile => profile.id !== id);
			workspace.statusMessage = 'Taxpayer profile deleted. Saved returns have been kept.';
			taxpayer = undefined;
			onDeleted?.(id);
		} catch (cause) {
			error = formatProfileStoreError(cause);
		} finally {
			deleting = false;
		}
	}
</script>

<Dialog
	open={!!taxpayer}
	onOpenChange={open => { if (!open) dismiss(); }}
	title="Delete taxpayer?"
	description={`Delete the saved profile and filing checklist for ${taxpayer?.name || 'this taxpayer'}? This cannot be undone. Saved returns${keepFilings ? ' and filings' : ''} will be kept.`}
	closedByBackdrop={!deleting}
	closedByEscape={!deleting}
>
	{#if error}
		<ErrorState variant="inline" description={error} />
	{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={deleting} onclick={dismiss}>Cancel</Button>
		<Button
			variant="danger"
			data-agent-confirm="delete"
			disabled={deleting}
			onclick={() => void deleteTaxpayer()}
		>{deleting ? 'Deleting…' : 'Delete taxpayer'}</Button>
	{/snippet}
</Dialog>

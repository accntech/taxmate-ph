<script lang="ts">
	import { tick } from 'svelte';
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import { june1701CpaNoticeText } from '#lib/forms/individual-income/form-1701/annual-june-auditor.ts';
	import { ebirformsWorkspace as workspace } from './ebirforms-workspace.svelte';

	let { onacknowledge }: { onacknowledge?: () => void } = $props();

	async function acknowledge(event: MouseEvent) {
		const dialog = (event.currentTarget as HTMLElement).closest('dialog');
		workspace.acknowledgeJune1701CpaNotice();
		await tick();
		await Promise.all(dialog?.getAnimations().map(animation => animation.finished.catch(() => {})) ?? []);
		onacknowledge?.();
	}
</script>

<Dialog open={workspace.june1701CpaNoticeOpen} title="CPA certificate required" description={june1701CpaNoticeText}
	size="sm" closedByBackdrop={false} closedByEscape={false} hideCloseButton>
	{#snippet footer()}
		<Button onclick={acknowledge}>OK</Button>
	{/snippet}
</Dialog>

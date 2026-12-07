<script lang="ts">
	import Check from '@solar-icons/svelte-v2/linear/check';
	import Close from '@solar-icons/svelte-v2/linear/close';
	import DangerCircle from '@solar-icons/svelte-v2/linear/danger-circle';

	const icons = {
		check: Check,
		close: Close,
		warning: DangerCircle,
	};
</script>

<!-- The workspace DOM renderer references these symbols after replacing its contents. -->
<svg width="0" height="0" class="sprite" aria-hidden="true" focusable="false">
	{#each Object.entries(icons) as [name, Icon] (name)}
		<symbol id={`vat-relief-icon-${name}`} viewBox="0 0 24 24">
			<Icon size={24} />
		</symbol>
	{/each}
</svg>

<style>
	.sprite {
		position: absolute;
	}
</style>

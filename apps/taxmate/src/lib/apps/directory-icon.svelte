<script lang="ts">
	import CupFirst from '@solar-icons/svelte/linear/cup-first';
	import CupFirstFilled from '@solar-icons/svelte/bold/cup-first';

	let { id, size, selected = false }: {
		id: 'tin-library' | 'tamp';
		size: number;
		selected?: boolean;
	} = $props();
</script>

{#if id === 'tamp'}
	{@const Icon = selected ? CupFirstFilled : CupFirst}
	<Icon {size} color="currentColor" />
{:else}
	{@const squircle = 'M12 2C21.4 2 22 2.6 22 12S21.4 22 12 22 2 21.4 2 12 2.6 2 12 2Z'}
	{@const digits = `M6.4 8.7 8.6 7.3H10V15.2H11.3V16.7H6.4V15.2H8.4V9.2L6.4 10.4Z
		M12.4 9.9A2.8 2.8 0 0 1 18 9.9C18 12 15.1 13.4 14.2 15.2H18V16.7H12.3V16
		C12.3 13.3 16.4 11.5 16.4 9.9A1.2 1.2 0 0 0 14 9.9Z`}
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
		{#if selected}
			<path fill="currentColor" fill-rule="evenodd" d={`${squircle} ${digits}`} />
		{:else}
			<path fill="none" stroke="currentColor" stroke-width="1.5" d={squircle} />
			<path fill="currentColor" d={digits} />
		{/if}
	</svg>
{/if}

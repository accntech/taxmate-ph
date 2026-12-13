<script lang="ts">
	import Skeleton from './skeleton.svelte';

	let { label, variant = 'lines', rows = 3 }: {
		label: string;
		variant?: 'lines' | 'fields' | 'records';
		rows?: number;
	} = $props();
</script>

<div role="status" data-slot="content-skeleton">
	<span class="loading-label">{label}</span>
	<div aria-hidden="true" class={variant}>
		{#if variant === 'fields'}
			<Skeleton style="width: min(14rem, 65%); height: 1.75rem" />
			<div class="field-grid">
				{#each { length: 7 } as _, i (i)}
					<div class="field">
						<Skeleton style="width: 40%; height: .875rem" />
						<Skeleton style="height: var(--form-control-height)" />
					</div>
				{/each}
			</div>
		{:else if variant === 'records'}
			<Skeleton style="width: min(16rem, 70%); height: 1.75rem" />
			<div class="panel">
				<Skeleton style="width: min(20rem, 80%); height: var(--form-control-height); margin: 1rem" />
				{#each { length: 6 } as _, i (i)}
					<div class="row">
						<Skeleton style="width: 75%; height: 1rem" />
						<Skeleton style="height: 1rem" />
						<Skeleton style="height: 1.5rem" />
					</div>
				{/each}
			</div>
		{:else}
			{#each { length: rows } as _, i (i)}
				<Skeleton style={`height: .875rem; width: ${i % 2 ? '55%' : '80%'}`} />
			{/each}
		{/if}
	</div>
</div>

<style>
	.loading-label {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.lines, .field, .fields, .field-grid, .records, .row { display: grid; gap: 1rem; }
	.lines, .field { gap: .625rem; }
	.field-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); }
	.field:first-child { grid-column: 1 / -1; }
	.panel {
		background: var(--bg-elev);
		border: 1px solid var(--border);
		border-radius: var(--radius-panel);
	}
	.row {
		grid-template-columns: 1fr 25% 1.5rem;
		align-items: center;
		border-block-start: 1px solid var(--border);
		padding: .875rem 1rem;
	}
</style>

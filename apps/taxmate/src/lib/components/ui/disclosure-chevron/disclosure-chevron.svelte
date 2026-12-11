<script lang="ts">
	import Icon from '../icon/icon.svelte';
	import { glyphs } from '../icons';
</script>

<span class="disclosure-chevron" data-disclosure-chevron aria-hidden="true">
	<Icon icon={glyphs.chevronRight} />
</span>

<style>
	:global(summary:has(> [data-disclosure-chevron])) {
		list-style: none;
	}

	:global(summary:has(> [data-disclosure-chevron])::-webkit-details-marker) {
		display: none;
	}

	.disclosure-chevron {
		display: inline-flex;
		flex: none;
		inline-size: 1rem;
		block-size: 1rem;
		margin-inline-end: .375rem;
		vertical-align: -.2em;
	}

	:global(details[open] > summary) > .disclosure-chevron {
		rotate: 90deg;
	}
</style>

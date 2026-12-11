<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { wrapperStyles } from './page-wrapper.styles';
	import type { Snippet } from 'svelte';

	let {
		class: className = '',
		children
	}: {
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<section
	class={[
		stylex.attrs(wrapperStyles.root).class,
		className
	]}
>
	{@render children?.()}
</section>

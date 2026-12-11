<script lang="ts">
	import { CommandInput } from '@ui-sdk/svelte/command';
	import * as stylex from '@stylexjs/stylex';
	import { tick } from 'svelte';
	import { wrapperStyles } from '#lib/components/ui/input/input-control-wrapper.styles.ts';
	import { formCommand } from './form-command.styles';

	let { label, placeholder, onescape, disabled }: {
		label: string;
		placeholder: string;
		onescape: () => void;
		disabled?: boolean;
	} = $props();

	function focusSearch(node: HTMLElement) {
		void tick().then(() => { if (node.isConnected) node.focus(); });
	}

	function dismissOnEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.isComposing) return;
		event.preventDefault();
		onescape();
	}
</script>

<CommandInput
	aria-label={label}
	{placeholder}
	{disabled}
	onkeydown={dismissOnEscape}
	class={[
		stylex.attrs(wrapperStyles.root, wrapperStyles.textStates, wrapperStyles.disabledStates, wrapperStyles.standalone, formCommand.searchInput).class,
		'field-focus normal-size local-input-control'
	]}
>
	{#snippet render({ props })}
		<input {...props} {@attach focusSearch} />
	{/snippet}
</CommandInput>

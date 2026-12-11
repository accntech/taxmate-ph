<script lang="ts">
	import { Button as SdkButton } from '@ui-sdk/svelte/button';
	import * as stylex from '@stylexjs/stylex';
	import { icons } from './date-field.icons';
	import { dateField } from './date-field.styles';

	let {
		label = 'Open calendar', open = false, controls, disabled = false, size = 'md',
		ontrigger
	}: {
		label?: string;
		open?: boolean;
		controls?: string;
		disabled?: boolean;
		size?: 'sm' | 'md';
		ontrigger?: (opener?: HTMLElement) => void;
	} = $props();
</script>

<SdkButton
	data-icon
	type="button"
	class={stylex.attrs(dateField.calendarButton, size === 'sm' ? dateField.smallCalendarButton : dateField.mediumCalendarButton).class}
	aria-label={label}
	aria-haspopup="dialog"
	aria-expanded={open}
	aria-controls={controls}
	onclick={(event) => ontrigger?.(event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined)}
	{disabled}
>
	<icons.calendarButton
		size={size === 'sm' ? 'calc(var(--spacing) * 3.5)' : 'var(--date-calendar-icon-size)'}
		color="currentColor"
		aria-hidden="true"
		focusable="false"
	/>
</SdkButton>

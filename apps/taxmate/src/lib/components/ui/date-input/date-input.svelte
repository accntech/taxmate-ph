<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { wrapperStyles } from './date-input-wrapper.styles';
	import { DateInput as BaseDateInput } from '#lib/components/ui/date-input/base.ts';
	import Label from '../label/label.svelte';
	import FieldErrors from '../field-errors/field-errors.svelte';
	import type { DateSegmentIds } from './date-helpers';
	let { id, segmentIds, label = '', value = $bindable(''), error = '', required = false, disabled = false, clearable = false, min, max, onchange, onblur }: {
		id: string;
		segmentIds?: DateSegmentIds;
		label?: string;
		value?: string;
		error?: string;
		required?: boolean;
		disabled?: boolean;
		clearable?: boolean;
		min?: string;
		max?: string;
		onchange?: (value: string) => void;
		onblur?: () => void;
	} = $props();
	const uid = $props.id();
	function change(next: string) {
		// The date control consumes and returns ISO calendar strings directly.
		value = next;
		onchange?.(next);
	}
</script>

<div data-slot="date-input" class={stylex.attrs(wrapperStyles.root).class}>
	{#if label}
		<Label id={`${uid}-label`} for={id} class={stylex.attrs(wrapperStyles.label).class}>{label}{#if required}<span class={stylex.attrs(wrapperStyles.required).class} aria-hidden="true">*</span>{/if}</Label>
	{/if}
	<BaseDateInput
		{id}
		{segmentIds}
		bind:value={() => value, change}
		aria-labelledby={label ? `${uid}-label` : undefined}
		aria-label={label ? undefined : 'Date'}
		aria-describedby={error ? `${uid}-error` : undefined}
		invalid={!!error}
		{disabled}
		{clearable}
		{required}
		{min}
		{max}
		locale="en-PH"
		{onblur}
	/>
	{#if error}<FieldErrors id={`${uid}-error`} errors={[error]} />{/if}
</div>

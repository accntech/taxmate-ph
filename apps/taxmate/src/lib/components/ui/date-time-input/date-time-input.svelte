<script lang="ts">
	import { DateInput } from '../date-input';
	import { Label } from '../label';
	import { TimeInput } from '../time-input';

	let {
		date = $bindable(''),
		time = $bindable(''),
		dateLabel = 'Date',
		timeLabel = 'Time',
		help = '',
		required = false,
		disabled = false
	}: {
		date?: string;
		time?: string;
		dateLabel?: string;
		timeLabel?: string;
		help?: string;
		required?: boolean;
		disabled?: boolean;
	} = $props();

	const uid = $props.id();
</script>

<div class="date-time-input">
	<DateInput id={`${uid}-date`} label={dateLabel} bind:value={date} {required} {disabled} />
	<div class="time-field">
		<Label id={`${uid}-time-label`}>
			{timeLabel}{#if required}<span class="required" aria-hidden="true">*</span>{/if}
		</Label>
		<TimeInput
			aria-labelledby={`${uid}-time-label`}
			aria-describedby={help ? `${uid}-help` : undefined}
			granularity="second"
			bind:value={time}
			{required}
			{disabled}
		/>
		{#if help}<p id={`${uid}-help`} class="help">{help}</p>{/if}
	</div>
</div>

<style>
	.date-time-input,
	.time-field {
		display: grid;
		min-width: 0;
		gap: calc(var(--spacing) * 2);
	}

	.date-time-input { gap: calc(var(--spacing) * 3); }
	.required { color: var(--danger); margin-inline-start: 0.25rem; }
	.help { margin: 0; color: var(--fg-muted); font-size: 0.75rem; }
</style>

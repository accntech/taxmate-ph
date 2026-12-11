<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { atcPicker } from './atc-picker.styles';
	import { Combobox } from '#lib/components/ui/combobox/index.ts';
	import { Label, FieldErrors } from '#lib/components/ui/index.ts';
	import { get1601EQATCDescription, get1601EQRate } from '../../withholding/form-1601-eq/form-1601-eq-atcs';
	import { filterATCOptions, getLegacyInterestATCOptions } from './atc-picker';
	import { getWithholdingAtcs } from '../../withholding/withholding-definitions';

	type FieldOption = { value: string; label: string; code?: string; description?: string };

	let { id, label = 'ATC', value, category, year = NaN, month, formCode = '1601EQ', fieldOptions = [], useFieldOptionsOnly = false, searchPlaceholder = 'Search code or income', showSelectedDescription = true, error = '', required = true, allowCustom = true, disabled = false, onchange }: {
		id: string;
		label?: string;
		value: string;
		category: string;
		year?: number;
		month?: number;
		formCode?: string;
		fieldOptions?: FieldOption[];
		useFieldOptionsOnly?: boolean;
		searchPlaceholder?: string;
		showSelectedDescription?: boolean;
		error?: string;
		required?: boolean;
		allowCustom?: boolean;
		disabled?: boolean;
		onchange: (code: string) => void;
	} = $props();
	const usesCategorized1601EQ = $derived(formCode === '1601EQ' && !useFieldOptionsOnly);
	const options = $derived.by(() => {
		if (usesCategorized1601EQ) return filterATCOptions(category, '', value).map(option => {
			const rate = get1601EQRate(option.value, category, year);
			return { value: option.value, label: option.value, secondary: option.description, badge: rate === undefined ? undefined : `${Number(rate)}%` };
		});
		const records = useFieldOptionsOnly ? [] : getWithholdingAtcs(formCode, formCode === '0605' ? undefined : category, { year, month });
		const result = records.filter((record, index) => records.findIndex(item => item.code === record.code) === index).map(record => ({ value: record.code, label: record.code, secondary: record.description, badge: record.rate ? `${Number(record.rate)}%` : undefined }));
		const suppliedOptions: FieldOption[] = [...fieldOptions, ...(!useFieldOptionsOnly && formCode === '1602' ? getLegacyInterestATCOptions(category) : [])];
		for (const option of suppliedOptions) {
			if (!result.some(item => item.value === option.value)) {
				result.push({ value: option.value, label: option.code ?? option.value, secondary: option.description ?? option.label, badge: undefined });
			}
		}
		if (value && !result.some(option => option.value === value)) result.unshift({ value, label: value, secondary: '', badge: undefined });
		return result;
	});
	const selectedDescription = $derived.by(() => {
		if (!showSelectedDescription) return '';
		if (!usesCategorized1601EQ) return options.find(option => option.value === value)?.secondary ?? '';
		const description = value ? get1601EQATCDescription(value, category) : '';
		return description === value ? '' : description;
	});
	const descriptionId = $derived(`${id}-description`);
	const errorId = $derived(`${id}-error`);
	const describedBy = $derived([selectedDescription && descriptionId, error && errorId].filter(Boolean).join(' ') || undefined);
</script>

<div class={stylex.attrs(atcPicker.field).class} data-slot="form-item">
	<Label for={id} class={stylex.attrs(atcPicker.label).class}>
		{label}{#if required}<span class={stylex.attrs(atcPicker.required).class} aria-hidden="true">*</span>{/if}
	</Label>
	<Combobox
		{id}
		{disabled}
		value={value || null}
		{options}
		placeholder="Choose ATC"
		{searchPlaceholder}
		emptyMessage="No matching ATCs."
		invalid={!!error}
		aria-required={required || undefined}
		aria-describedby={describedBy}
		wrapOptions
		itemHeight={44}
		maxVisibleItems={4}
		clearable
		createLabel="Use ATC"
		onCreate={allowCustom ? (query) => { if (query.trim()) onchange(query.trim().toUpperCase()); } : undefined}
		onValueChange={(code) => onchange(typeof code === 'string' ? code : '')}
	>
		{#snippet trigger(option)}<span class={stylex.attrs(atcPicker.selectedLabel).class}>{option.label}</span>{/snippet}
		{#snippet option(option, matchedText)}
			<span class={stylex.attrs(atcPicker.option).class}>
				<span class={stylex.attrs(atcPicker.optionHeading).class}>
					<span>{@render matchedText('label')}</span>
					{#if option.badge}<span class={stylex.attrs(atcPicker.badge).class}>{@render matchedText('badge')}</span>{/if}
				</span>
				<span class={stylex.attrs(atcPicker.optionDescription).class}>{@render matchedText('secondary')}</span>
			</span>
		{/snippet}
	</Combobox>
	{#if selectedDescription}
		<p id={descriptionId} class={stylex.attrs(atcPicker.description).class}>{selectedDescription}</p>
	{/if}
	{#if error}<FieldErrors id={errorId} errors={[error]} />{/if}
</div>

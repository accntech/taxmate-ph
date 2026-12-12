<script lang="ts">
	import { getContext, tick } from 'svelte';
	import { Button, CalculatedValue, CheckboxInput, Combobox, CurrencyInput, DateInput, FieldErrors, Input, Label, NumberInput, RadioGroup, Select, Textarea, TinInput, Tooltip } from '#lib/components/ui/index.ts';
	import DisclosureChevron from '#lib/components/ui/disclosure-chevron/disclosure-chevron.svelte';
	import MonthYearInput from '#lib/components/ui/month-year-input/month-year-input.svelte';
	import type { DateSegmentIds } from '#lib/components/ui/date-input/date-helpers.ts';
	import { formatTinValue, splitTinSegments } from '#lib/components/ui/tin-input/tin.ts';
	import { Sheet } from '#lib/components/ui/sheet/index.ts';
	import AtcPicker from '../../shared/editor/atc-picker.svelte';
	import PaperFormHeader from '../../shared/editor/paper-form-header.svelte';
	import { joinRegisteredLines, registeredNameLines, type TaxpayerProfile } from '#lib/profiles/profile.ts';
	import ReturnTaxpayerInformation from '../../shared/editor/return-taxpayer-information.svelte';
	import { compareFormItems } from '../../withholding/withholding-paper-layout';
	import ReturnPagination from '../../shared/editor/return-pagination.svelte';
	import { getReturnPage, returnPageUrl, returnReadOnlyContext, selectReturnPage } from '../../shared/editor/return-page-navigation';
	import BusinessTaxEntryTable from './business-tax-entry-table.svelte';
	import { businessTaxDisplayValue, businessTaxFields, businessTaxFormNumber, businessTaxSectionFields, businessTaxSectionRows, validateBusinessTax, visibleBusinessTaxEditorSections } from '../index';
	import { businessTaxRowLimit, moneyValue, type BusinessTaxAmountLayout, type BusinessTaxDefinition, type BusinessTaxEditorReference, type BusinessTaxField, type BusinessTaxSection, type Values } from '../types';
	import '../../shared/editor/form-editor-layout.css';

	let { form, values, errors, profile, taxpayerHref, onvaluechange }: {
		form: BusinessTaxDefinition;
		values: Values;
		errors: Values;
		profile: TaxpayerProfile;
		taxpayerHref: string;
		onvaluechange: (patch: Values) => void;
	} = $props();

	const calculated = $derived(form.calculate(values));
	const workpaperEditor = $derived(form.printLayout === 'workpaper');
	const isReadOnly = getContext<(() => boolean) | undefined>(returnReadOnlyContext);
	const visibleSections = $derived(visibleBusinessTaxEditorSections(form, calculated));
	const pages = $derived.by(() => {
		const pageList: { id: string; title: string }[] = [];
		for (const section of visibleSections) {
			const id = section.page ?? '1';
			if (!pageList.some(page => page.id === id)) pageList.push({ id, title: form.editorPageTitles?.[id] ?? section.title });
		}
		return pageList;
	});
	const selectedPage = $derived(getReturnPage());
	const current = $derived(pages.find(page => page.id === selectedPage)?.id ?? pages[0]?.id ?? '1');
	const pageTitle = $derived(pages.find(page => page.id === current)?.title ?? 'Return details');
	const filingFields = $derived(form.sections[0].fields);
	const yearEnd = $derived(filingFields.find(field => field.editorMonthYear?.calendar)?.editorMonthYear);
	const sections = $derived(visibleSections.filter(section => (section.page ?? '1') === current));
	const identity = $derived(form.sections.find(section => section.fields.some(field => field.profileKey)));
	const taxpayerName = $derived(values[identity?.fields.find(field => field.profileKey === 'taxpayerName')?.id ?? '']
		|| joinRegisteredLines(registeredNameLines(profile)));
	const identityExtras = $derived((identity?.fields ?? []).filter(field => !field.profileKey && field.visible?.(calculated) !== false));
	const reliefChoice = $derived(identityExtras.find(field => /relief\?/i.test(field.label)));
	const identityItems = $derived(identityExtras.flatMap(field => {
		const item = identityItem(field);
		return item ? [{ id: field.id, item, group: field.editorGroup }] : [];
	}));
	const taxpayerItems = $derived(Object.fromEntries(businessTaxFields(form).flatMap(field => {
		const key = field.profileKey;
		if (!key || field.visible?.(calculated) === false || ['tin2', 'tin3', 'branchCode', 'address2', 'address3', 'taxpayerName2', 'taxpayerName3'].includes(key)) return [];
		const item = paperItem(field.label);
		return [[key === 'tin1' ? 'tin' : key, item]];
	})));
	const headingId = $props.id();
	let removedRow = $state.raw<{ section: BusinessTaxSection; values: Values; focusId: string }>();
	let addingItem = $state.raw<{ section: BusinessTaxSection; fields: BusinessTaxField[]; countKey?: string; number: number; trigger: HTMLElement; isNew?: boolean }>();
	let itemDraft = $state<Values>({});
	let itemErrors = $state<Values>({});
	const itemPatch = $derived(addingItem?.countKey ? { ...itemDraft, [addingItem.countKey]: String(addingItem.number) } : itemDraft);
	const itemValues = $derived(addingItem ? form.calculate({ ...values, ...itemPatch }) : {});

	function filingValue(id: string) {
		return values[id] ?? filingFields.find(field => field.id === id)?.defaultValue;
	}

	function transactionDate(ids: DateSegmentIds) {
		const parts = [values[ids.year], values[ids.month], values[ids.day]];
		return parts.some(Boolean) ? parts.join('-') : '';
	}

	function changeTransactionDate(ids: DateSegmentIds, value: string) {
		const [year = '', month = '', day = ''] = value.split('-');
		onvaluechange({ [ids.year]: year, [ids.month]: month, [ids.day]: day });
	}

	async function showPage(id: string) {
		await selectReturnPage(id);
		await tick();
		const pageHeading = document.getElementById(headingId);
		pageHeading?.focus({ preventScroll: true });
		pageHeading?.scrollIntoView({ block: 'start', behavior: 'instant' });
	}

	export async function revealField(id: string) {
		const repeatSection = form.sections.find(section => section.repeat?.countKey === id);
		const section = repeatSection ?? form.sections.find(section => businessTaxSectionFields(section, values).some(field => field.id === id));
		if (section) await selectReturnPage(section.page ?? '1');
		await tick();
		if (repeatSection) return document.getElementById(addItemId(repeatSection)) ? addItemId(repeatSection) : headingId;
		const field = section && businessTaxSectionFields(section, values).find(field => field.id === id);
		const controlId = field?.editorTinOwner ?? id;
		const disclosure = document.getElementById(controlId)?.closest('details');
		if (disclosure) disclosure.open = true;
		if (!section?.editorDrawer || isReadOnly?.()) return controlId;
		const rows = businessTaxSectionRows(section, values);
		const index = rows.findIndex(row => row.some(field => field.id === id));
		if (index < 0) return;
		const row = rows[index];
		const trigger = document.getElementById(editScheduleItemId(row[0].id)) ??
			document.getElementById(addItemId(section));
		if (!trigger) return;
		await openEditItem(section, row, index, trigger);
		return drawerFieldId(controlId);
	}

	function sectionHeadingId(section: BusinessTaxSection) {
		return `${headingId}-section-${form.sections.indexOf(section)}`;
	}

	function addItemId(section: BusinessTaxSection) {
		return `${headingId}-add-${form.sections.indexOf(section)}`;
	}

	function referenceDestination(reference: BusinessTaxEditorReference) {
		if (reference.visible?.(calculated) === false) return;
		const section = visibleSections.find(section => section.editorContentsVisible?.(calculated) !== false && (
			'fieldId' in reference
				? [...section.fields, ...(section.editorTotals ?? [])].some(target =>
					target.id === reference.fieldId && target.visible?.(calculated) !== false)
				: section.title === reference.sectionTitle
		));
		if (section) return {
			id: 'fieldId' in reference ? reference.fieldId : sectionHeadingId(section),
			page: section.page ?? '1',
			label: reference.label
		};
	}

	function fieldReferences(fields: BusinessTaxField[]) {
		return fields.flatMap(field => form.editorReferences?.[field.id] ?? []);
	}

	function inlineDetailsFor(fields: BusinessTaxField[]) {
		return sections.find(section => section.editorInlineDetails &&
			fields.some(field => field.id === section.editorInlineDetails?.ownerId));
	}

	async function followReference(page: string, id: string) {
		await selectReturnPage(page);
		await tick();
		// A section can share the page heading and omit its own heading.
		const target = document.getElementById(id) ??
			(id.startsWith(`${headingId}-section-`) ? document.getElementById(headingId) : null);
		const disclosure = target?.closest('details');
		if (disclosure) disclosure.open = true;
		if (target instanceof HTMLOutputElement) target.tabIndex = -1;
		target?.focus({ preventScroll: true });
		target?.scrollIntoView({ block: 'center', behavior: 'instant' });
	}

	function amountRows(fields: BusinessTaxField[], layout: BusinessTaxAmountLayout) {
		if (!layout.rows) return fields.map(field => [field]);
		const byId = new Map(fields.map(field => [field.id, field]));
		return layout.rows.map(row => row.map(id => id == null ? undefined : byId.get(id)))
			.filter(row => row.some(Boolean));
	}

	function paperItem(label: string) {
		return label.match(/^(\d+[A-Z]?)\b/)?.[1] ?? '';
	}

	function isAtcField(field: BusinessTaxField) {
		return !!field.options && /\bATC\b|alphanumeric tax code/i.test(field.label);
	}

	function identityItem(field: BusinessTaxField) {
		if (reliefChoice && /specify tax relief|basis for relief/i.test(field.label)) return paperItem(reliefChoice.label);
		return field.editorIdentityItem ?? paperItem(field.label);
	}

	function paperRows(fields: BusinessTaxField[], headingItem: string, filing: boolean) {
		const itemNumber = (field: BusinessTaxField) => paperItem(field.label) || headingItem;
		const ordered = filing ? [...fields].sort((a, b) => compareFormItems(itemNumber(a), itemNumber(b))) : fields;
		const rows: { item: string; group?: string; fields: BusinessTaxField[] }[] = [];
		for (const field of ordered) {
			const group = filing ? undefined : field.editorRowGroup;
			const item = group ? '' : itemNumber(field);
			const previous = rows.at(-1);
			if (previous && (group ? previous.group === group : item && previous.item === item)) previous.fields.push(field);
			else rows.push({ item, group, fields: [field] });
		}
		return rows;
	}

	function rowHasDrawerDetails(row: BusinessTaxField[], entries = values, results = calculated) {
		return row.some(field => {
			if (field.computed || field.visible?.(results) === false) return false;
			const value = entries[field.id]?.trim();
			if (!value || value === field.defaultValue) return false;
			return ['money', 'number', 'decimal'].includes(field.type) ? moneyValue(value) !== 0 : true;
		});
	}

	function repeatLimit(repeat: NonNullable<BusinessTaxSection['repeat']>) {
		const max = repeat.max ?? businessTaxRowLimit(repeat.countKey);
		return repeat.editorContinuation ? max : Math.min(repeat.printRows, max);
	}

	function sectionItemName(section: BusinessTaxSection) {
		return section.editorDrawer?.itemLabel ?? 'item';
	}

	function findRowField(row: BusinessTaxField[], name?: string) {
		return name && row.find(field => field.id === name || field.label === name || field.label.replace(/^\d+[A-Z]?\s+/, '') === name);
	}

	function rowValue(field: BusinessTaxField | undefined | '') {
		if (!field || field.visible?.(calculated) === false) return '';
		const value = calculated[field.id]?.trim();
		if (!value) return '';
		if (field.editorSummaryValue) return field.editorSummaryValue(calculated) ?? '';
		const options = field.editorOptions?.(value, calculated) ?? field.options;
		const option = options?.find(item => item.value === value);
		return field.editorValue?.(calculated) ?? option?.code ?? option?.label ?? businessTaxDisplayValue(field, value);
	}

	function rowSummary(row: BusinessTaxField[], names: string[], title?: BusinessTaxField | '') {
		return names.flatMap(name => {
			const field = findRowField(row, name);
			const value = rowValue(field);
			if (!field || field === title || !value) return [];
			return [`${field.editorLabel ?? field.label}: ${value}`];
		}).join(' · ');
	}

	function editScheduleItemId(fieldId: string) {
		return `${headingId}-edit-trigger-${fieldId}`;
	}

	async function openAddItem(section: BusinessTaxSection, trigger: HTMLButtonElement) {
		const repeat = section.repeat;
		if (!repeat) return;
		const rows = businessTaxSectionRows(section, values);
		const drawerEntries = section.editorDrawer ? rows.filter(row => rowHasDrawerDetails(row)) : undefined;
		if ((drawerEntries?.length ?? rows.length) >= repeatLimit(repeat)) return;
		const vacant = section.editorDrawer ? rows.findIndex(row => !rowHasDrawerDetails(row)) : -1;
		if (vacant < 0 && rows.length >= (repeat.max ?? businessTaxRowLimit(repeat.countKey))) return;
		const number = vacant >= 0 ? vacant + 1 : rows.length + 1;
		const fields = repeat.row(number);
		itemDraft = Object.fromEntries(fields.filter(field => !field.computed).map(field => [field.id, field.defaultValue ?? '']));
		itemErrors = {};
		addingItem = { section, fields, countKey: vacant < 0 ? repeat.countKey : undefined, number, trigger, isNew: true };
		await focusDrawer();
	}

	async function openEditItem(section: BusinessTaxSection, fields: BusinessTaxField[], index: number, trigger: HTMLElement) {
		itemDraft = Object.fromEntries(fields.filter(field => !field.computed).map(field =>
			[field.id, values[field.id] ?? field.defaultValue ?? '']));
		itemErrors = {};
		addingItem = { section, fields, number: index + 1, trigger };
		await focusDrawer();
	}

	async function focusDrawer() {
		await tick();
		const dialog = document.getElementById(`${headingId}-item-fields`)?.closest('dialog');
		await Promise.all(dialog?.getAnimations().map(animation => animation.finished.catch(() => {})) ?? []);
		dialog?.querySelector<HTMLElement>('input:not([readonly]), select, [role="combobox"], [role="radio"]')?.focus();
	}

	function drawerFieldId(id: string) {
		return addingItem && !addingItem.countKey ? `${headingId}-edit-${id}` : id;
	}

	async function closeAddItem() {
		const item = addingItem;
		if (!item) return;
		addingItem = undefined;
		await tick();
		if (item.trigger.isConnected && !item.trigger.matches(':disabled')) item.trigger.focus();
		else document.getElementById(sectionHeadingId(item.section))?.focus();
	}

	async function commitItem() {
		const item = addingItem;
		if (!item) return;
		const errors = validateBusinessTax(form, { ...values, ...itemPatch });
		const fields = item.fields.filter(field => !field.computed && field.visible?.(itemValues) !== false);
		itemErrors = Object.fromEntries(fields.filter(field => errors[field.id]).map(field => [field.id, errors[field.id]]));
		if (fields[0] && item.section.editorDrawer && !rowHasDrawerDetails(fields, itemDraft, itemValues)) {
			const isNumeric = fields.some(field => ['money', 'number', 'decimal'].includes(field.type) && itemDraft[field.id]?.trim());
			itemErrors[fields[0].id] ??= isNumeric ? 'Enter a nonzero amount or other item details.' : 'Enter the item details.';
		} else if (item.isNew && fields[0] && !fields.some(field => itemDraft[field.id]?.trim() && itemDraft[field.id] !== field.defaultValue)) {
			itemErrors[fields[0].id] ??= 'Enter the item details.';
		}
		const firstError = Object.keys(itemErrors)[0];
		if (firstError) {
			await tick();
			const controlId = fields.find(field => field.id === firstError)?.editorTinOwner ?? firstError;
			document.getElementById(drawerFieldId(controlId))?.focus();
			return;
		}
		removedRow = undefined;
		onvaluechange(itemPatch);
		await closeAddItem();
	}

	async function deleteDrawerItem() {
		const item = addingItem;
		if (!item?.section.editorDrawer || item.isNew) return;
		addingItem = undefined;
		await removeRow(item.section, item.number - 1);
	}

	function pairsInDrawer(field: BusinessTaxField) {
		return field.editorPair ?? (!field.computed && (field.type === 'money' || field.type === 'number' || field.type === 'decimal'));
	}

	function drawerGroups(fields: BusinessTaxField[]) {
		const groups: { label?: string; fields: BusinessTaxField[] }[] = [];
		for (const field of fields) {
			const previous = groups.at(-1);
			if (previous && previous.label === field.editorGroup) previous.fields.push(field);
			else groups.push({ label: field.editorGroup, fields: [field] });
		}
		return groups;
	}

	async function removeRow(section: BusinessTaxSection, index: number) {
		const repeat = section.repeat;
		const rows = businessTaxSectionRows(section, values);
		if (!repeat || !rows[index] || (!section.editorDrawer && rows.length <= repeat.initial)) return;
		const fixedSlots = section.editorDrawer?.fixedSlots;
		const patch: Values = fixedSlots ? {} : { [repeat.countKey]: String(Math.max(repeat.initial, rows.length - 1)) };
		const previous: Values = fixedSlots ? {} : { [repeat.countKey]: String(rows.length) };
		for (const [rowIndex, row] of rows.entries()) {
			if (fixedSlots ? rowIndex !== index : rowIndex < index) continue;
			for (const [column, field] of row.entries()) {
				previous[field.id] = values[field.id] ?? '';
				patch[field.id] = fixedSlots ? '' : values[rows[rowIndex + 1]?.[column]?.id ?? ''] ?? '';
			}
		}
		const focusId = rows[index][0]?.id ?? '';
		removedRow = { section, values: previous, focusId };
		onvaluechange(patch);
		await tick();
		const add = document.getElementById(`${headingId}-add-${form.sections.indexOf(section)}`);
		if (add && !add.matches(':disabled')) add.focus();
		else document.getElementById(sectionHeadingId(section))?.focus();
	}

	async function undoRemoval() {
		if (!removedRow) return;
		const { section, values: previous, focusId } = removedRow;
		removedRow = undefined;
		onvaluechange(previous);
		await tick();
		document.getElementById(section.editorDrawer ? editScheduleItemId(focusId) : focusId)?.focus();
	}

	function change(field: BusinessTaxField, value: string) {
		const patch = { [field.id]: value, ...field.editorPatch?.(value, values) };
		const undo = removedRow;
		if (undo && Object.keys(patch).some(id => id in undo.values)) removedRow = undefined;
		const calendar = yearEnd?.calendar;
		if (yearEnd && calendar?.storeMonth && field.id === calendar.id) {
			if (value === calendar.value) patch[yearEnd.monthId] = '12';
			else if (filingValue(calendar.id) === calendar.value) patch[yearEnd.monthId] = '';
		}
		onvaluechange(patch);
	}

	function changeTinSegments(segmentIds: string[], value: string, inDrawer: boolean) {
		const segments = splitTinSegments(value);
		const target = inDrawer ? itemDraft : values;
		const patch = Object.fromEntries(segmentIds.flatMap((id, index) =>
			segments[index] === (target[id] ?? '') ? [] : [[id, segments[index]]]));
		if (!Object.keys(patch).length) return;
		if (inDrawer) Object.assign(itemDraft, patch);
		else onvaluechange(patch);
	}
</script>

{#snippet control(field: BusinessTaxField, amountColumn = false, numbered = false, inDrawer = false)}
	{@const { type, maxLength } = field}
	{@const required = field.required || (inDrawer && field.editorRequired)}
	{@const id = inDrawer ? drawerFieldId(field.id) : field.id}
	{@const label = field.editorLabel ?? (numbered ? field.label.replace(/^\d+[A-Z]?\s+/, '') : field.label)}
	{@const source = inDrawer ? itemValues : calculated}
	{@const value = (field.computed ? source[field.id] : (inDrawer ? itemDraft : values)[field.id]) ?? field.defaultValue ?? ''}
	{@const options = field.editorOptions?.(value, source) ?? field.options}
	{@const help = typeof field.editorHelp === 'function' ? field.editorHelp(source) : field.editorHelp}
	{@const fieldErrors = inDrawer ? itemErrors : errors}
	{@const error = fieldErrors[field.id] ?? ''}
	{@const update = (value: string) => {
		if (inDrawer) Object.assign(itemDraft, { [field.id]: value, ...field.editorPatch?.(value, itemDraft) });
		else change(field, value);
	}}
	{#if field.visible?.(source) !== false}
		{#if field.computed || field.profileKey}
			<CalculatedValue {id} {label} value={field.editorPending?.(source) ? 'Pending' : field.editorValue?.(source) ?? businessTaxDisplayValue(field, value)}
				source={help} {error} {amountColumn} />
		{:else if field.editorTin === true}
			<TinInput {id} {label} {value} {error} {required} {help} readonly={isReadOnly?.()} preserveSegments
				onchange={(next) => {
					const formatted = formatTinValue(next);
					if (formatted !== formatTinValue(value)) update(formatted);
				}} />
		{:else if field.editorTin}
			{@const { segmentIds, label: tinLabel } = field.editorTin}
			{@const parts = inDrawer ? itemDraft : values}
			<TinInput {id} label={tinLabel} value={segmentIds.map(key => parts[key] ?? '').join('-')}
				error={segmentIds.map(key => fieldErrors[key]).find(Boolean)} {required} {help}
				readonly={isReadOnly?.()} preserveSegments onchange={(next) => changeTinSegments(segmentIds, next, inDrawer)} />
		{:else if field.editorMonthYearValue}
			<MonthYearInput {id} {label} {value} {error} {required} disabled={isReadOnly?.()} onvaluechange={update} />
		{:else if type === 'money'}
			<CurrencyInput {id} {label} {value} {error} {required} allowNegative={field.allowNegative} onchange={update} />
		{:else if type === 'number' || type === 'decimal'}
			<NumberInput decimal={type === 'decimal'} {id} {label} {value} {error} {required} maxlength={maxLength} onchange={update} />
		{:else if type === 'date' && field.editorCalendarYear?.(source)}
			<NumberInput {id} {label} value={value.split('-')[0]} {error} {required} maxlength={4}
				onchange={(year) => update(year ? `${year}-12-31` : '')} />
		{:else if type === 'date'}
			<DateInput {id} {label} {value} {error} {required} onchange={update} />
		{:else if type === 'checkbox'}
			<CheckboxInput {id} {label} {required} checked={value === 'Y' || value === 'true'} onchange={(event) => update(event.currentTarget.checked ? 'Y' : 'N')} />
		{:else if options}
			{#if isAtcField(field)}
				<AtcPicker {id} {label} {value} {error} {required} formCode={form.code} category="" fieldOptions={options}
					searchPlaceholder="Search code or description" allowCustom={false} onchange={update} />
			{:else if field.editorCombo}
				<div class="editor-choice">
					<Label for={id}>{label}{#if required}<span class="editor-required" aria-hidden="true"> *</span>{/if}</Label>
					<Combobox {id} {options} value={value || null} placeholder={field.editorPlaceholder ?? `Select ${label.toLowerCase()}`}
						searchPlaceholder="Search or enter a location" createLabel="Use unlisted location name"
						aria-required={required} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
						disabled={isReadOnly?.() || field.editorDisabled?.(source)} wrapOptions clearable
						onValueChange={(value) => update(typeof value === 'string' ? value : '')}
						onCreate={(query) => update(query.trim())} />
					{#if error}<FieldErrors id={`${id}-error`} errors={[error]} />{/if}
				</div>
			{:else if (options.length === 2 && options.every(option => ['Y', 'N'].includes(option.value) || /^(Calendar|Fiscal)$/i.test(option.label))) || /disposition|overpayment.*treatment/i.test(label)}
				<RadioGroup {id} {label} {value} {error} {required} {options} onchange={update} />
			{:else}
				<Select {id} {label} {value} {error} {required} {options} wrapLabels={field.editorWide}
					placeholder={field.editorPlaceholder}
					onchange={update} />
			{/if}
		{:else if field.editorMultiline}
			<Textarea {id} {label} {value} {error} {required} {help} maxlength={maxLength}
				oninput={(event) => update(event.currentTarget.value)} />
		{:else}
			<Input {id} label={field.editorInlineDescription ? undefined : label} aria-label={field.editorInlineDescription ? label : undefined}
				placeholder={field.editorInlineDescription ? 'Details' : field.editorPlaceholder} {value} {error} {required} maxlength={maxLength}
				help={help}
				oninput={(event) => update(event.currentTarget.value)} />
		{/if}
		{#if help && !field.computed && !field.profileKey && (type !== 'text' || options || field.editorMonthYearValue)}
			<p class="editor-field-help">{help}</p>
		{/if}
	{/if}
{/snippet}

{#snippet references(fields: BusinessTaxField[])}
	{@const section = inlineDetailsFor(fields)}
	{@render referenceLinks(fieldReferences(fields))}
	{#if section?.editorInlineDetails && section.repeat && !isReadOnly?.()}
		{@const count = businessTaxSectionRows(section, values).length}
		{@const limit = repeatLimit(section.repeat)}
		<div class="entry-references inline-add-action">
			<span class="schedule-count">{Number.isFinite(limit) ? `(${count}/${limit})` : `${count} ${count === 1 ? 'entry' : 'entries'}`}</span>
			<Button id={`${headingId}-add-${form.sections.indexOf(section)}`} size="sm" variant="secondary" aria-haspopup="dialog"
				disabled={count >= limit} aria-label={`Add ${section.editorInlineDetails.itemLabel.toLowerCase()}`}
				onclick={(event) => void openAddItem(section, event.currentTarget)}>
				<span class="inline-add-label">Add {section.editorInlineDetails.itemLabel.toLowerCase()}</span>
				<span class="inline-add-short">Add</span>
			</Button>
		</div>
	{/if}
{/snippet}

{#snippet detailRows(fields: BusinessTaxField[], columnCount: number)}
	{@const section = inlineDetailsFor(fields)}
	{#if section?.editorInlineDetails}
		{@const rows = businessTaxSectionRows(section, values)}
		{@const itemLabel = section.editorInlineDetails.itemLabel}
		{#if rows.length || removedRow?.section === section}
			<tr>
				<td colspan={columnCount} class="inline-item-details">
					{#each rows as row, index (row[0].id)}
						<div class="inline-item-entry" role="group" aria-label={`${itemLabel} ${index + 1}`}>
							{#each row as field (field.id)}
								{@render control(field)}
							{/each}
							{#if section.repeat && rows.length > section.repeat.initial && !isReadOnly?.()}
								<Button size="sm" variant="danger" aria-label={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}
									onclick={() => void removeRow(section, index)}>Remove</Button>
							{/if}
						</div>
					{/each}
					{#if removedRow?.section === section}
						<div class="eq-undo"><span role="status">Row removed.</span><Button size="sm" variant="ghost" onclick={undoRemoval}>Undo</Button></div>
					{/if}
				</td>
			</tr>
		{/if}
	{/if}
{/snippet}

{#snippet referenceLinks(links: BusinessTaxEditorReference[])}
	{@const destinations = [...new Map(links.flatMap(link => {
		const destination = referenceDestination(link);
		return destination ? [[destination.id, destination] as const] : [];
	})).values()]}
	{#if destinations.length}
		<div class="entry-references">
			{#each destinations as destination (destination.id)}
				{#if isReadOnly?.()}
					<a class="schedule-reference" href={returnPageUrl(destination.page).href} onclick={(event) => {
						event.preventDefault();
						void followReference(destination.page, destination.id);
					}}>{destination.label}</a>
				{:else}
					<button type="button" class="schedule-reference" onclick={() => void followReference(destination.page, destination.id)}>
						{destination.label}
					</button>
				{/if}
			{/each}
		</div>
	{/if}
{/snippet}

<div class={['paper-sheet business-tax-paper', { 'excise-paper': form.category === 'Excise Tax' }]} role="region" aria-label={form.title}>
	<PaperFormHeader
		number={businessTaxFormNumber(form.code)}
		revision={form.revision}
		title={form.editorHeader.title ?? form.title}
		subtitle={form.editorHeader.subtitle}
	/>
	<div class="page-context">
		<h2 id={headingId} tabindex="-1">{pageTitle}</h2>
	</div>
	{#if current !== '1'}
		<p class="schedule-taxpayer">{taxpayerName}</p>
	{/if}

	{#each sections.filter(section => !section.editorInlineDetails) as section (section.title)}
		{@const contentsVisible = section.editorContentsVisible?.(calculated) !== false}
		{@const rows = contentsVisible ? businessTaxSectionRows(section, values) : []}
		{@const drawerLayout = section.editorDrawer}
		{@const drawerEntries = drawerLayout ? rows.flatMap((row, index) => rowHasDrawerDetails(row) ? [{ row, index }] : []) : []}
		{@const hasEntries = drawerLayout ? drawerEntries.length > 0 : rows.some(row => row.some(field => !field.computed && field.visible?.(calculated) !== false &&
			values[field.id]?.trim() && values[field.id] !== field.defaultValue))}
		{@const fields = contentsVisible ? section.fields.filter(field => !field.profileKey && !field.editorTinOwner && field.visible?.(calculated) !== false) : []}
		{@const scheduleTotal = !section.editorAmounts && section.columns && (rows.length || drawerLayout) && fields.length === 1 ? fields[0] : undefined}
		{@const standaloneTotals = section.repeat && !section.editorAmounts && !scheduleTotal && fields.length && fields.every(field => field.computed && field.type === 'money')}
		{@const summaryFields = [...(standaloneTotals ? fields : []), ...(section.editorTotals ?? []).filter(field => field.visible?.(calculated) !== false)]}
		{@const removableRows = section.repeat && rows.length > section.repeat.initial}
		{@const showAdd = contentsVisible && !isReadOnly?.() && !!section.repeat}
		{@const rowLimit = section.repeat && repeatLimit(section.repeat)}
		{@const usedRows = drawerLayout ? drawerEntries.length : rows.length}
		{@const showLimit = !section.repeat?.editorContinuation || (rowLimit !== undefined && usedRows >= rowLimit)}
		{@const titleInPageContext = section.title === pageTitle && showAdd && Boolean(drawerLayout?.itemLabel)}
		{@const editorAmounts = section.editorAmounts ?? (fields.length > 1 && fields.every(field => field.type === 'money' && !field.editorRowGroup) ? { columns: ['Amount'] } : undefined)}
		{@const descriptions = Object.fromEntries(fields.flatMap(field =>
			Object.entries(section.editorAmounts?.descriptionFields ?? {}).filter(([, id]) => id === field.id).map(([key]) => [key, field])))}
		{@const amountFields = fields.filter(field => !Object.values(descriptions).includes(field))}
		{@const description = typeof section.editorDescription === 'function' ? section.editorDescription(calculated) : section.editorDescription}
		{@const amountDisclosure = section.editorAmounts?.disclosure}
		{@const filing = current === '1' && section === form.sections[0]}
		{#if section === identity}
			<ReturnTaxpayerInformation formCode={form.code} {values} {profile} {taxpayerHref} itemNumbers={taxpayerItems} extraItems={identityItems}
				title={identity.editorIdentityHeading ? identity.title : undefined}>
				{#snippet extraField(id)}
					{@const field = identityExtras.find(field => field.id === id)}
					{#if field}
						<div class={{ 'wide-profile-field': field.editorWide || field === reliefChoice || (!field.editorIdentityItem && identityItem(field) !== paperItem(field.label)) }}>
							{@render control(field, false, identityItem(field) === paperItem(field.label))}
						</div>
					{/if}
				{/snippet}
			</ReturnTaxpayerInformation>
			{#each identityExtras.filter(field => !identityItem(field)) as field (field.id)}
				<div class="paper-field-row paper-control">{@render control(field)}</div>
			{/each}
		{:else if rows.length || fields.length || section.repeat || !contentsVisible}
		<section class="paper-section" aria-label={section.title}>
			{#if !filing && !section.editorDisclosure && (section.title !== pageTitle || showAdd || !contentsVisible)}
				<header class={['eq-section-header', { 'with-add-item': showAdd }]}>
					<h3 id={sectionHeadingId(section)} tabindex="-1">
						{#if titleInPageContext}<span class="accessible-section-title">{section.title}</span>{:else}{section.title}{/if}
						{#if showAdd}<span class="schedule-count">
							{showLimit ? `(${usedRows}/${rowLimit})` : `${usedRows} ${usedRows === 1 ? 'entry' : 'entries'}`}
						</span>{/if}
					</h3>
					{#if showAdd}
						<Button id={addItemId(section)} size="sm" variant="secondary" aria-haspopup="dialog"
							aria-describedby={sectionHeadingId(section)} disabled={rowLimit !== undefined && usedRows >= rowLimit}
							onclick={(event) => void openAddItem(section, event.currentTarget)}>Add {sectionItemName(section)}</Button>
					{/if}
				</header>
			{/if}
			{#if description && contentsVisible}<p class="schedule-description">{description}</p>{/if}
			{#if showAdd && drawerLayout?.itemLabel && rowLimit !== undefined && usedRows >= rowLimit}
				<p class="schedule-description" role="status">{rowLimit} of {rowLimit} rows used. Delete an entry to add another.</p>
			{/if}
			{#if !contentsVisible}
				<p class="schedule-inactive">{section.editorInactiveMessage?.(calculated) ?? 'This schedule does not apply to the current transaction selection.'}</p>
			{:else if section.repeat && !hasEntries}
				<p class="schedule-empty-message">{drawerLayout?.emptyMessage ?? (rows.length && !drawerLayout ? 'No entries yet' : 'No items added')}</p>
			{/if}
			{#if drawerLayout && contentsVisible}
				{#if drawerEntries.length}
					<ol class="drawer-entry-list" aria-label={section.title}>
						{#each drawerEntries as { row, index } (row[0].id)}
							{@const title = findRowField(row, drawerLayout.title)}
							{@const amount = findRowField(row, drawerLayout.amount)}
							{@const description = rowValue(title) || `Item ${index + 1}`}
							{@const details = rowSummary(row, drawerLayout.summaryFields ?? [], title)}
							{#snippet summary()}
								<span class="paper-item-number">{index + 1}</span>
								<span class="drawer-entry-content">
									<span class="drawer-entry-description" data-record-text>{description}</span>
									{#if details}<span class="drawer-entry-details">{details}</span>{/if}
								</span>
								{#if amount}
									<Tooltip floating label={amount.label}>
										<span class="drawer-entry-amount font-mono">{businessTaxDisplayValue(amount, calculated[amount.id]) || '—'}</span>
									</Tooltip>
								{/if}
							{/snippet}
							<li class="drawer-entry">
								{#if isReadOnly?.()}
									<div class="drawer-entry-row">{@render summary()}</div>
								{:else}
									<button type="button" id={editScheduleItemId(row[0].id)} class="drawer-entry-row"
										aria-label={`Edit ${sectionItemName(section)} ${index + 1}: ${description}`} aria-haspopup="dialog"
										onclick={(event) => void openEditItem(section, row, index, event.currentTarget)}>{@render summary()}</button>
								{/if}
							</li>
						{/each}
					</ol>
				{/if}
				{#if scheduleTotal}
					{@const item = paperItem(scheduleTotal.label)}
					<div class="drawer-entry-total">
						{#if item}<span class="paper-item-number">{item}</span>{/if}
						<div class="drawer-entry-total-label">
							{scheduleTotal.label.replace(/^\d+[A-Z]?\s+/, '')}
							{@render references([scheduleTotal])}
						</div>
						<div class="drawer-entry-total-value">{@render control(scheduleTotal, true)}</div>
					</div>
				{/if}
			{:else if rows.length && section.columns}
				{#snippet removeScheduleRow(index: number)}
					<Button size="sm" variant="danger" aria-label={`Remove row ${index + 1}`} onclick={() => removeRow(section, index)}>Remove row</Button>
				{/snippet}
				<BusinessTaxEntryTable title={section.title} columns={section.editorTable?.columns ?? section.columns}
					rows={rows.map(row => (section.editorTable?.row(row, calculated) ?? row)
						.map(field => field.visible?.(calculated) === false ? undefined : field))}
					{scheduleTotal} rowAction={removableRows && !isReadOnly?.() ? removeScheduleRow : undefined} {control} {references} />
			{:else if rows.length}
				<div class="schedule">
					{#each rows as row, index (row[0]?.id ?? index)}
						{@const inlineAtc = row.some(isAtcField)}
						{@const groups = inlineAtc ? [row] : [
							row.filter(field => !field.computed && field.type !== 'money'),
							row.filter(field => !field.computed && field.type === 'money'),
							row.filter(field => field.computed)
						]}
						<section class="schedule-row" role="group" aria-label={`Row ${index + 1}`}>
							<div class="schedule-row-title">
								<span>Row {index + 1}</span>
								{#if !isReadOnly?.() && (row.length > 4 || removableRows)}
									<div class="schedule-row-actions">
										{#if row.length > 4}
											<Button size="sm" variant="ghost" aria-haspopup="dialog" aria-label={`Edit item ${index + 1}`}
												onclick={(event) => void openEditItem(section, row, index, event.currentTarget)}>Edit item</Button>
										{/if}
										{#if removableRows}
											<Button size="sm" variant="danger" aria-label={`Remove row ${index + 1}`} onclick={() => removeRow(section, index)}>Remove row</Button>
										{/if}
									</div>
								{/if}
							</div>
							{#each groups as group, groupIndex (groupIndex)}
								{@const visible = group.filter(field => field.visible?.(calculated) !== false)}
								{#if visible.length}
									<div class={['schedule-controls', { 'inline-atc': inlineAtc, 'schedule-results': groupIndex === 2 }]}>
										{#each visible as field (field.id)}
											<div class="paper-control">{@render control(field, field.computed && field.type === 'money')}</div>
										{/each}
									</div>
								{/if}
							{/each}
						</section>
					{/each}
				</div>
			{/if}
			{#if contentsVisible && removedRow?.section === section}
				<div class="eq-undo"><span role="status">Row removed.</span><Button size="sm" variant="ghost" onclick={undoRemoval}>Undo</Button></div>
			{/if}
			{#if !section.editorAmounts}{@render sectionTotals(summaryFields)}{/if}
			{#if fields.length && editorAmounts && !standaloneTotals}
				<BusinessTaxEntryTable title={section.title} columns={editorAmounts.columns}
					rows={amountRows(amountFields, editorAmounts)} descriptionFields={descriptions}
					widePairedAmounts={editorAmounts.widePairedAmounts}
					disclosure={amountDisclosure && { ...amountDisclosure, active: Boolean(values[amountDisclosure.fieldIds[0]]?.trim() || amountDisclosure.fieldIds.some(id => errors[id])) }}
					numberedAmounts totalId={form.amount} {control} {references} {detailRows} />
			{:else if fields.length && !scheduleTotal && !standaloneTotals}
				{#snippet ordinaryFields()}
				{@const fourColumns = filing && (form.category === 'Excise Tax' ||
					(form.category === 'Documentary Stamp Tax' && fields.some(isAtcField)))}
				<div class={['paper-fields', filing && 'return-filing', fourColumns && 'four-column-filing']}>
					{#each paperRows(fields, filing ? paperItem(section.title) : '', filing) as row (row.fields[0].id)}
						{@const date = filing ? row.fields[0].editorDateSegments : undefined}
						{@const widePeriod = filing && !date && (row.fields.length > 2 || row.fields.some(field => /return period (from|to)/i.test(field.label)))}
						{@const year = filing ? row.fields.find(field => field.editorMonthYear) : undefined}
						{@const period = year?.editorMonthYear}
						<div class={['paper-field-row', row.item && 'numbered', row.group && 'wide-field', widePeriod && 'wide-period',
							workpaperEditor && !filing && row.fields.some(field => field.editorWide) && 'wide-field']}
							data-paper-item={row.item || undefined}>
							{#if row.item}<span class="paper-item-number" aria-hidden="true">{row.item}</span>{/if}
							<div class="paper-row-controls" style:--row-field-count={date || period ? 1 : Math.min(row.fields.length, row.fields[0].editorRowColumns ?? (row.group ? 4 : 3))}>
								{#if row.fields[0].editorGroup}<p class="paper-group-label">{row.fields[0].editorGroup}</p>{/if}
								{#if date}
									<div class="paper-control">
										<DateInput id={date.month} segmentIds={date}
											label={row.fields[0].editorDateLabel ?? 'Transaction date'} required={row.fields.some(field => field.required)}
											value={transactionDate(date)} disabled={isReadOnly?.()}
											error={errors[date.month] || errors[date.day] || errors[date.year]}
											onchange={(value) => changeTransactionDate(date, value)} />
									</div>
								{:else if year && period}
									<MonthYearInput id={year.id} alternateId={period.monthId} label={period.label} required={year.required}
										month={filingValue(period.monthId)} year={values[year.id]} minYear={period.minYear}
										fixedMonth={period.calendar && filingValue(period.calendar.id) === period.calendar.value ? '12' : undefined}
										disabled={isReadOnly?.()} error={errors[period.monthId] || errors[year.id]}
										onchange={(month, value) => onvaluechange({ [period.monthId]: month, [year.id]: value })} />
								{:else}
									{#each row.fields as field (field.id)}
										<div class={['paper-control', {
											'filing-date-result': filing && field.computed && field.type === 'date',
											'wide-field-control': workpaperEditor && !filing && field.editorWide,
										}]}>
											{@render control(field, false, !!row.item)}
											{@render references([field])}
										</div>
									{/each}
								{/if}
							</div>
						</div>
					{/each}
				</div>
				{/snippet}
				{#if section.editorDisclosure}
					<details open={fields.some(field => values[field.id]?.trim() || errors[field.id])}>
						<summary class="eq-section-header editor-disclosure" id={sectionHeadingId(section)}>
							<DisclosureChevron />{section.title}
						</summary>
						{@render ordinaryFields()}
					</details>
				{:else}
					{@render ordinaryFields()}
				{/if}
			{/if}
			{#if section.editorAmounts}{@render sectionTotals(summaryFields)}{/if}
			{#if form.editorBackReferences?.[section.title]?.some(referenceDestination)}
				<div class="schedule-back-links">{@render referenceLinks(form.editorBackReferences[section.title])}</div>
			{/if}
		</section>
		{/if}
	{/each}
	<ReturnPagination {pages} {current} onchange={showPage} />
</div>

{#snippet sectionTotals(fields: BusinessTaxField[])}
	{#if fields.length}
		<div class="schedule-totals">
			{#each fields as field (field.id)}
				<div class="schedule-total">{@render control(field, true)}{@render references([field])}</div>
			{/each}
		</div>
	{/if}
{/snippet}

<Sheet bind:open={() => !!addingItem, open => { if (!open) void closeAddItem(); }}
	title={addingItem?.section.editorDrawer?.itemLabel
		? `${addingItem.isNew ? 'Add' : 'Edit'} ${sectionItemName(addingItem.section)}` : addingItem?.section.title}
	context={addingItem?.section.editorDrawer?.itemLabel ? addingItem.section.title : undefined} size="lg">
	{#if addingItem}
		{@const fields = addingItem.fields.filter(field => !field.editorTinOwner && field.visible?.(itemValues) !== false)}
		<div id={`${headingId}-item-fields`} class="schedule-drawer-details">
			{#each drawerGroups(fields) as group, index (index)}
				<fieldset>
					{#if group.label || !addingItem.section.editorDrawer?.itemLabel}
						<legend>{group.label ?? `Item ${addingItem.number}`}</legend>
					{/if}
					<div class={['schedule-drawer-fields', { paired: group.fields.filter(pairsInDrawer).length > 1, 'named-group': group.label }]}>
						{#each group.fields as field (field.id)}
							<div class={['schedule-drawer-field', { 'full-width': !pairsInDrawer(field) }]}>
								{@render control(field, false, false, true)}
							</div>
						{/each}
					</div>
				</fieldset>
			{/each}
		</div>
	{/if}
	{#snippet footer()}
		{#if addingItem?.section.editorDrawer && !addingItem.isNew}
			<Button type="button" variant="danger" class="return-drawer-delete" data-agent-confirm="delete" onclick={() => void deleteDrawerItem()}>Delete item</Button>
		{/if}
		<Button type="button" variant="secondary" onclick={() => void closeAddItem()}>Cancel</Button>
		<Button type="button" onclick={() => void commitItem()}>{addingItem?.isNew ? `Add ${sectionItemName(addingItem.section)}` : 'Update'}</Button>
	{/snippet}
</Sheet>

<style>
	.business-tax-paper { container-name: paper-form return-fields; }
	.accessible-section-title { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.page-context { padding: .625rem .875rem; border-bottom: 1px solid var(--border); }
	.page-context h2, .paper-section h3 { font: inherit; font-size: .875rem; font-weight: 650; margin: 0; }
	.page-context h2, .paper-section { scroll-margin-block-start: 4rem; }
	.schedule-taxpayer { font-size: .8rem; color: var(--fg-muted); margin: 0; }
	.schedule-taxpayer { padding: .625rem .875rem; border-bottom: 1px solid var(--border); }
	.paper-section .eq-section-header { margin: 0; padding: .375rem .875rem; background: var(--paper-section-background, var(--bg-hover)); border-bottom: 1px solid var(--border); }
	.schedule-count { color: var(--fg-muted); font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.paper-section .with-add-item { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem; align-items: center; }
	.business-tax-paper > :global(.taxpayer-information > .eq-section-header) { border-block-start: 0; }
	.business-tax-paper > :global(.taxpayer-information > .profile-grid) { --radio-choice-row-gap: .25rem; border-block-end: 1px solid var(--border); }
	.paper-fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		row-gap: 1px;
		border-block-end: 1px solid var(--border);
		background: var(--bg-elev);
		overflow-x: clip;
	}
	.paper-field-row { min-width: 0; padding: .75rem .875rem; border-block-end: 1px solid var(--border); }
	.paper-fields > .paper-field-row { position: relative; border-block-end: 0; }
	.paper-field-row.numbered { grid-column: 1 / -1; display: grid; grid-template-columns: 1.75rem minmax(0, 1fr); align-items: start; gap: .375rem; }
	.wide-field, .wide-field-control { grid-column: 1 / -1; }
	.paper-item-number { padding-block-start: .125rem; }
	.business-tax-paper :global(.taxpayer-item) { font-size: .8rem; }
	.return-filing { column-gap: 1px; overflow: clip; }
	.return-filing > .paper-field-row {
		grid-column: auto;
		box-shadow: 1px 0 var(--border);
	}
	/* Grid cells stretch to their track height, so the rule continues across any unoccupied columns. */
	.paper-fields > .paper-field-row::after {
		content: '';
		position: absolute;
		inset-inline: -100vw;
		inset-block-end: -1px;
		block-size: 1px;
		background: var(--border);
		pointer-events: none;
	}
	.paper-row-controls, .schedule-controls { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; min-width: 0; }
	.paper-control { min-width: 0; }
	.editor-choice { display: grid; min-width: 0; gap: var(--form-label-gap); }
	.editor-required { color: var(--danger); }
	.paper-section .editor-disclosure { display: list-item; cursor: pointer; }
	.paper-group-label { grid-column: 1 / -1; margin: 0; font-size: var(--form-label-size); font-weight: 650; }
	.editor-field-help { margin: .25rem 0 0; color: var(--fg-muted); font-size: var(--form-label-size); }
	.filing-date-result :global([data-slot="calculated-value"]) { grid-template-columns: minmax(0, 1fr); }
	.filing-date-result :global(output) { line-height: var(--form-control-height); text-align: start; }
	.paper-control :global([data-slot="form-item"]) { grid-template-columns: minmax(0, 1fr); }
	.paper-control :global([data-slot="form-item"]:has(input[inputmode="numeric"])) { max-inline-size: 11rem; }
	.paper-control :global([data-slot="currency-input"]) { max-inline-size: var(--paper-inline-amount-width, 12rem); }
	.paper-control :global([data-slot="date-input"]) { max-inline-size: 18rem; }
	.paper-control :global(input:not([type="checkbox"]):not([type="radio"])) { min-width: 0; max-width: 100%; }
	.entry-references { display: flex; flex-wrap: wrap; gap: .25rem .75rem; }
	.inline-add-action { align-items: center; }
	.inline-item-entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: end;
		gap: .5rem;
		padding: .5rem .875rem;
	}
	.inline-item-entry + .inline-item-entry { border-block-start: 1px solid var(--border); }
	.inline-item-entry :global(input) { inline-size: 100%; min-inline-size: 0; }
	.inline-item-entry > :global([data-slot="currency-input"]) {
		max-inline-size: var(--summary-amount-input-width, var(--paper-inline-amount-width));
	}
	.inline-item-entry > :global(button) { justify-self: start; }
	.inline-add-short { display: none; }
	.paper-control .entry-references { margin-block-start: .25rem; }
	.schedule-reference {
		padding: .125rem 0;
		border: 0;
		background: transparent;
		color: var(--accent);
		font: inherit;
		font-size: .75rem;
		text-align: start;
		text-decoration: underline;
		text-underline-offset: .15em;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.schedule-inactive, .schedule-description, .schedule-empty-message, .schedule-back-links {
		margin: 0; padding: .625rem .875rem; border-block-end: 1px solid var(--border);
	}
	.schedule-inactive, .schedule-description, .schedule-empty-message { color: var(--fg-muted); font-size: var(--form-label-size); }
	.schedule-totals { background: var(--paper-section-background, var(--bg-hover)); }
	.schedule-total { padding: .45rem .5rem .45rem .875rem; border-block-end: 1px solid var(--border); }
	.schedule-total :global(output) { text-align: end; }
	.schedule-controls + .schedule-controls { margin-block-start: .75rem; }
	.schedule-results { padding-block-start: .625rem; border-block-start: 1px solid var(--border-soft); }
	.schedule-controls :global([data-slot="currency-input"]) { max-inline-size: none; }
	.drawer-entry-list { list-style: none; margin: 0; padding: 0; }
	.drawer-entry, .drawer-entry-total { border-block-end: 1px solid var(--border); }
	.drawer-entry-row, .drawer-entry-total {
		display: grid;
		grid-template-columns: 1.75rem minmax(0, 1fr) auto;
		gap: .375rem;
		align-items: baseline;
		padding-inline: .875rem .5rem;
	}
	.drawer-entry-row {
		inline-size: 100%;
		padding-block: .375rem;
		border: 0;
		background: transparent;
		color: var(--fg);
		font: inherit;
		text-align: start;
	}
	button.drawer-entry-row { cursor: pointer; }
	button.drawer-entry-row:hover { background: var(--bg-hover); }
	button.drawer-entry-row:focus-visible { outline: 2px solid var(--field-focus-border); outline-offset: -2px; }
	button.drawer-entry-row .drawer-entry-description {
		color: var(--accent);
		text-decoration: underline;
		text-underline-offset: .15em;
	}
	.drawer-entry-description { overflow-wrap: anywhere; }
	.drawer-entry-details { display: block; color: var(--fg-muted); font-size: var(--form-label-size); overflow-wrap: anywhere; }
	.drawer-entry-amount { margin-inline-end: var(--paper-amount-inset); font-weight: 550; text-align: end; }
	.drawer-entry-total { background: var(--paper-section-background, var(--bg-hover)); font-weight: 700; padding-block: .5rem; }
	.drawer-entry-total-label { grid-column: 2; }
	.drawer-entry-total-label:first-child { grid-column: 1 / 3; }
	.drawer-entry-total-value :global([data-slot="calculated-value"]) { display: block; }
	.drawer-entry-total-value :global(.value-label) { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); }
	.business-tax-paper :global(.profile-extra:has(.wide-profile-field)) {
		--profile-cell-width: calc((100% - 1px) / 2);
		flex-basis: var(--profile-cell-width);
	}
	.excise-paper :global(.profile-extra.grouped:has(.wide-profile-field)) {
		--return-field-width: 100%;
		flex-basis: 100%;
	}
	.excise-paper :global(.profile-extra.grouped .wide-profile-field) {
		grid-column: 1 / -1;
		min-inline-size: 0;
		max-inline-size: 32rem;
	}
	@container paper-form (min-width: 36rem) {
		.excise-paper :global(.profile-extra.grouped .profile-extra-controls:has(> .wide-profile-field)) {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	@container paper-form (width < 36rem) {
		.inline-add-label { display: none; }
		.inline-add-short { display: inline; }
		.business-tax-paper :global(.profile-extra:has(.wide-profile-field)) { --profile-cell-width: 100%; }
	}
	.schedule-row { min-width: 0; padding: .75rem .875rem; border-block-end: 1px solid var(--border); }
	.schedule-row-title { display: flex; align-items: center; justify-content: space-between; gap: .5rem; margin-block-end: .625rem; font-size: .875rem; font-weight: 650; }
	.schedule-row-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: .25rem; }
	.paper-section > .eq-undo { border-block-end: 1px solid var(--border); }
	.paper-section > .eq-undo { margin: 0; padding: .5rem .875rem; }
	@container paper-form (width < 36rem) {
		.business-tax-paper :global(.profile-grid > [data-profile-key]) { padding-block: .5rem; }
		.business-tax-paper :global(.profile-grid > :is([data-profile-key="rdoCode"], [data-profile-key="zipCode"],
			[data-profile-key="contactNumber"], [data-profile-key="tin"])) { --profile-cell-width: calc((100% - 1px) / 2); }
	}
	@container paper-form (width < 26rem) {
		.business-tax-paper :global(.profile-grid > [data-profile-key="tin"]) { --profile-cell-width: 100%; }
	}
	@container paper-form (36rem <= width < 58rem) {
		.paper-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.paper-fields:not(.return-filing) > .paper-field-row:not(.numbered):nth-child(odd):not(:last-child) {
			border-inline-end: 1px solid var(--border-soft);
		}
		.schedule-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@container paper-form (width >= 36rem) {
		.inline-item-entry {
			grid-template-columns: minmax(0, 1fr) minmax(8rem, var(--summary-amount-input-width, var(--paper-inline-amount-width))) auto;
			padding-inline-start: 3rem;
		}
		.paper-row-controls { grid-template-columns: repeat(var(--row-field-count), minmax(0, 1fr)); }
		.return-filing > .wide-period { grid-column: span 2; }
		.schedule-controls.inline-atc { grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)); }
		.inline-atc :global([data-slot="calculated-value"]) { grid-template-columns: minmax(0, 1fr); }
		.inline-atc :global(output) { line-height: var(--form-control-height); }
	}
	@container paper-form (width >= 58rem) {
		.paper-fields { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.paper-fields:not(.return-filing) > .paper-field-row:not(.numbered):not(:nth-child(3n)):not(:last-child) {
			border-inline-end: 1px solid var(--border-soft);
		}
		.return-filing:not(:has(.wide-period)) > :last-child:nth-child(3n + 2) { grid-column: span 2; }
		.four-column-filing:not(:has(.wide-period)) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
		.four-column-filing:not(:has(.wide-period)) > .paper-field-row:last-child { grid-column: auto; }
		.schedule-controls { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	}
	@container deduction-drawer (min-width: 26rem) {
		.named-group.paired .schedule-drawer-field:not(.full-width) :global(label) {
			min-block-size: calc(2 * var(--form-label-line-height));
		}
	}
</style>

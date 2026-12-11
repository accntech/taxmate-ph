<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button } from '#lib/components/ui/index.ts';
	import type { BusinessTaxField } from '../types';

	let { title, columns, rows, numberedAmounts = false, widePairedAmounts = false, totalId, scheduleTotal, rowAction, control, references, descriptionFields, detailRows, disclosure }: {
		title: string;
		columns: string[];
		rows: (BusinessTaxField | undefined)[][];
		numberedAmounts?: boolean;
		widePairedAmounts?: boolean;
		totalId?: string;
		scheduleTotal?: BusinessTaxField;
		rowAction?: Snippet<[number]>;
		control: Snippet<[BusinessTaxField, boolean, boolean?]>;
		references?: Snippet<[BusinessTaxField[]]>;
		descriptionFields?: Record<string, BusinessTaxField>;
		detailRows?: Snippet<[BusinessTaxField[], number]>;
		disclosure?: { label: string; fieldIds: string[]; active: boolean };
	} = $props();

	let showDisclosure = $state(false);
	const disclosureOpen = $derived(showDisclosure || disclosure?.active === true);
	const itemPattern = /^(\d+[A-Z]?)\s+/;
	const scheduleItemPattern = /^Item (\d+[A-Z]?)\s+/;
	const scheduleTotalItem = $derived(scheduleTotal?.label.match(itemPattern)?.[1]);
	const showItemNumbers = $derived(numberedAmounts && rows.some(row => row.some(field => itemPattern.test(field?.label ?? ''))));
	const pairedAmounts = $derived(numberedAmounts && columns.length > 1);
	const atcSchedule = $derived(!numberedAmounts && columns.includes('ATC'));
	const responsiveRows = $derived(pairedAmounts || atcSchedule);
	const stockSchedule = $derived(!numberedAmounts && columns.length >= 8);
	const scheduleUsesItems = $derived(rows.some(row => scheduleItemPattern.test(row[0]?.label ?? '')));
	const visibleColumns = $derived(columns.flatMap((label, index) => {
		const fields = rows.flatMap(row => row[index] ? [row[index]] : []);
		if (!numberedAmounts && rows.length && !fields.length && (label === 'Type' || label === 'Special rate')) return [];
		const rate = /^(?:Tax rate|Rate \(%\)|Special rate)$/.test(label);
		const date = fields.some(field => field.type === 'date');
		const money = fields.some(field => field.type === 'money');
		const number = fields.some(field => field.type === 'number' || field.type === 'decimal');
		let width = label === 'ATC' ? 10 : 6.75;
		if (rate) width = 5.25;
		else if (date) width = 11.25;
		else if (money) width = stockSchedule ? 10.75 : 12;
		else if (number) width = 6.5;
		return [{ label, index, width, rate, fixed: rate || date || money || number, numeric: numberedAmounts || money || number }];
	}));
	const scheduleMinWidth = $derived(pairedAmounts ? 33 : visibleColumns.reduce((width, column) => width + column.width,
		2.5 + (rowAction ? 6.5 : 0)));
	let scrollable = $state(false);
	const totalOutsideTable = $derived(!numberedAmounts && (stockSchedule || scrollable));

	function measureOverflow(viewport: HTMLDivElement) {
		const observer = new ResizeObserver(() => { scrollable = viewport.scrollWidth > viewport.clientWidth; });
		observer.observe(viewport);
		const table = viewport.querySelector('table');
		if (table) observer.observe(table);
		return () => observer.disconnect();
	}
</script>

{#snippet itemNumber(numbers: string[])}
	{#each numbers as number, index (number)}
		<span class="paper-item-number item-token">{index ? ' / ' : ''}{number}</span>
	{/each}
{/snippet}

{#snippet scheduleTotalDescription(field: BusinessTaxField)}
	<span>{scheduleTotalItem ? field.label.replace(itemPattern, '') : field.label}</span>
	{#if references}{@render references([field])}{/if}
{/snippet}

{#snippet table()}
	<!-- Keep table semantics when schedule rows become a grid on mobile. -->
	<table class={['paper-return-table', 'business-entry-table', {
		'paired-amounts': pairedAmounts, 'wide-paired-amounts': pairedAmounts && widePairedAmounts,
		'single-amount': numberedAmounts && !pairedAmounts, 'atc-schedule': atcSchedule, 'unnumbered-amounts': numberedAmounts && !showItemNumbers
	}]} aria-label={title}
		role={responsiveRows ? 'table' : undefined} style:--schedule-min-width={`${scheduleMinWidth}rem`}>
		<colgroup>
			{#if !numberedAmounts || showItemNumbers}
				<col class={numberedAmounts ? 'summary-number' : 'row-number'} />
			{/if}
			{#if numberedAmounts}<col />{/if}
			{#each visibleColumns as column (column.index)}
				<col class={{ 'summary-amount': numberedAmounts, 'atc-column': !numberedAmounts && column.label === 'ATC' }}
					style:width={!numberedAmounts && column.fixed ? `${column.width}rem` : undefined} />
			{/each}
			{#if rowAction}<col class="action-column" />{/if}
		</colgroup>
		<thead role={responsiveRows ? 'rowgroup' : undefined}>
			<tr role={responsiveRows ? 'row' : undefined}>
				{#if !numberedAmounts || showItemNumbers}
					<th scope="col" role={responsiveRows ? 'columnheader' : undefined} class={{ 'row-identity': !numberedAmounts }}>
						{numberedAmounts || scheduleUsesItems ? 'Item' : 'Row'}
					</th>
				{/if}
				{#if numberedAmounts}<th scope="col" role={responsiveRows ? 'columnheader' : undefined}>Description</th>{/if}
				{#each visibleColumns as column (column.index)}
					<th scope="col" role={responsiveRows ? 'columnheader' : undefined} class={{ 'summary-value': column.numeric }}>{column.label}</th>
				{/each}
				{#if rowAction}<th scope="col" role={responsiveRows ? 'columnheader' : undefined}>Actions</th>{/if}
			</tr>
		</thead>
		<tbody role={responsiveRows ? 'rowgroup' : undefined}>
			{#each rows as row, index (row.find(field => field)?.id ?? index)}
				{@const fields = row.filter(field => field !== undefined)}
				{@const itemNumbers = [...new Set(fields.flatMap(field => field.label.match(itemPattern)?.[1] ?? []))]}
				{@const descriptionField = fields[0] && descriptionFields?.[fields[0].id]}
				{@const inlineDescription = descriptionField?.editorInlineDescription || descriptionField?.computed}
				{@const scheduleItem = row[0]?.label.match(scheduleItemPattern)?.[1]}
				{@const inDisclosure = disclosure && fields.some(field => disclosure.fieldIds.includes(field.id))}
				{#if disclosure && fields.some(field => field.id === disclosure.fieldIds[0]) && !disclosure.active}
					<tr>
						<td class="amount-disclosure" colspan={columns.length + 1 + Number(showItemNumbers)}>
							<Button type="button" size="sm" variant="secondary" aria-expanded={disclosureOpen}
								onclick={() => { showDisclosure = !showDisclosure; }}>{disclosure.label}</Button>
						</td>
					</tr>
				{/if}
				<!-- Keep field elements stable while folding rows out of keyboard and screen reader navigation. -->
				<tr hidden={!!inDisclosure && !disclosureOpen} role={responsiveRows ? 'row' : undefined} class={{ 'tax-total': fields.some(field => field.id === totalId), 'with-description': descriptionField, 'inline-description': inlineDescription, 'computed-description': descriptionField?.computed }}>
					{#if numberedAmounts && fields.length === 1 && fields[0].type !== 'money'}
						{#if showItemNumbers}
							<td role={responsiveRows ? 'cell' : undefined} class="item-number">{@render itemNumber(itemNumbers)}</td>
						{/if}
						<td role={responsiveRows ? 'cell' : undefined} class="full-row-control" colspan={columns.length + 1}>
							{@render control(fields[0], false, itemNumbers.length > 0)}
							{#if references}{@render references(fields)}{/if}
						</td>
					{:else}
						{#if numberedAmounts}
							{#if showItemNumbers}
								<td role={responsiveRows ? 'cell' : undefined} class="item-number">{@render itemNumber(itemNumbers)}</td>
							{/if}
							<th scope="row" role={responsiveRows ? 'rowheader' : undefined} class="item-description">
								{#if inlineDescription && descriptionField}
									<div class="inline-description-content">
										<span>{fields[0]?.editorLabel ?? fields[0]?.label.replace(itemPattern, '')}</span>
										<div class="description-field">{@render control(descriptionField, false, true)}</div>
									</div>
								{:else}
									{fields[0]?.editorLabel ?? fields[0]?.label.replace(itemPattern, '')}
									{#if descriptionField}
										<div class="description-field">{@render control(descriptionField, false, true)}</div>
									{/if}
								{/if}
								{#if references}{@render references(fields)}{/if}
							</th>
						{:else}
							<th scope="row" role={responsiveRows ? 'rowheader' : undefined} class="row-identity" aria-label={scheduleItem ? `Item ${scheduleItem}` : `Row ${index + 1}`}>{scheduleItem ?? index + 1}</th>
						{/if}
						{#each visibleColumns as column (column.index)}
							{@const field = row[column.index]}
							<td role={responsiveRows ? 'cell' : undefined} class={['table-control', { 'summary-value': column.numeric, 'rate-control': column.rate, 'atc-control': column.label === 'ATC', 'taxable-control': atcSchedule && column.label === 'Taxable amount', 'summary-input': field && !field.computed }]}>
								{#if field}
									{#if responsiveRows}<span class="narrow-amount-caption" aria-hidden="true">{column.label}</span>{/if}
									{@render control(field, column.numeric)}
								{/if}
							</td>
						{/each}
						{#if rowAction}<td role={responsiveRows ? 'cell' : undefined} class="schedule-row-action">{@render rowAction(index)}</td>{/if}
					{/if}
				</tr>
				{#if detailRows && (!inDisclosure || disclosureOpen)}{@render detailRows(fields, visibleColumns.length + 1 + Number(showItemNumbers))}{/if}
			{/each}
			{#if scheduleTotal && !totalOutsideTable}
				<tr class="tax-total" role={responsiveRows ? 'row' : undefined}>
					{#if scheduleTotalItem}
						<td class="schedule-total-item" role={responsiveRows ? 'cell' : undefined}><span>{scheduleTotalItem}</span></td>
					{/if}
					<th scope="row" role={responsiveRows ? 'rowheader' : undefined} colspan={visibleColumns.length - Number(!!scheduleTotalItem)}>
						{@render scheduleTotalDescription(scheduleTotal)}
					</th>
					<td class="table-control summary-value" role={responsiveRows ? 'cell' : undefined}>{@render control(scheduleTotal, true)}</td>
					{#if rowAction}<td></td>{/if}
				</tr>
			{/if}
		</tbody>
	</table>
{/snippet}

{#if numberedAmounts && !pairedAmounts}
	{@render table()}
{:else}
	{#if scrollable}<p class="schedule-scroll-hint">Scroll sideways to see all columns.</p>{/if}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to scroll the table.) -->
	<div class="schedule-viewport" role="region" aria-label={`${title} columns`} tabindex={scrollable ? 0 : undefined} {@attach measureOverflow}>
		{@render table()}
	</div>
	{#if scheduleTotal && totalOutsideTable}
		<div class={['schedule-result', { 'numbered-result': scheduleTotalItem }]}>
			{#if scheduleTotalItem}<span class="schedule-total-item">{scheduleTotalItem}</span>{/if}
			<div class="schedule-total-description">
				{@render scheduleTotalDescription(scheduleTotal)}
			</div>
			<div class="table-control summary-value">{@render control(scheduleTotal, true)}</div>
		</div>
	{/if}
{/if}

<style>
	.business-entry-table .summary-number { width: 3rem; }
	.business-entry-table .row-number { width: 2.5rem; }
	.business-entry-table.paired-amounts .summary-number { width: var(--paired-item-width); }
	.business-entry-table {
		--summary-amount-width: 11rem;
		--summary-amount-input-width: calc(var(--summary-amount-width) - 1rem);
		--paired-item-width: 5.25rem;
	}
	.business-entry-table.wide-paired-amounts { --paired-item-width: 6rem; }
	.business-entry-table.wide-paired-amounts .item-number { white-space: nowrap; }
	.business-entry-table .summary-amount { width: var(--summary-amount-width); }
	@container paper-form (width < 21rem) {
		.business-entry-table:not(.paired-amounts) { --summary-amount-width: 8.5rem; }
	}
	@container paper-form (width >= 36rem) {
		.business-entry-table:not(.paired-amounts) { --summary-amount-width: 13rem; }
	}
	@container paper-form (width >= 44rem) {
		.business-entry-table.wide-paired-amounts { --summary-amount-width: 13rem; }
	}
	.business-entry-table .atc-column { width: 36%; }
	.business-entry-table .action-column { width: 6.5rem; }
	.business-entry-table .full-row-control :global([data-slot="form-item"]) { max-inline-size: 26rem; }
	.business-entry-table .amount-disclosure { padding: .5rem .875rem; }
	.business-entry-table tr[hidden] { display: none; }
	.business-entry-table thead th { white-space: normal; }
	.business-entry-table thead th:first-child { white-space: nowrap; }
	.business-entry-table .item-number { font-variant-numeric: tabular-nums; }
	.business-entry-table.single-amount tr > :first-child { padding-inline-start: .875rem; }
	.business-entry-table.single-amount :is(.item-description, .full-row-control) { padding-inline-start: 0; }
	.business-entry-table.unnumbered-amounts :is(.item-description, .full-row-control) { padding-inline-start: .875rem; }
	.business-entry-table tr:has(.description-field, :global(.entry-references)) .item-number { vertical-align: top; }
	.single-amount thead {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.business-entry-table.atc-schedule tbody tr:not(.tax-total) > * {
		vertical-align: top;
		padding-block-start: .3rem;
	}
	.atc-schedule tbody tr:not(.tax-total) :is(.row-identity, :global(output)) { line-height: var(--form-control-height); }
	.rate-control :global(input) { text-align: end; }
	.atc-schedule tbody :global([role="combobox"]) { min-block-size: var(--form-control-height); }
	.item-token { white-space: nowrap; }
	.description-field { margin-block-start: .3rem; }
	.description-field :global(input) { min-inline-size: 0; inline-size: 100%; }
	.business-entry-table :global(td.inline-item-details) { padding: 0; }
	.with-description .summary-input { vertical-align: bottom; }
	.business-entry-table .inline-description .item-description { padding-block: .3rem; }
	.inline-description-content { display: grid; gap: .3rem; }
	.inline-description-content .description-field { margin: 0; }
	.computed-description .description-field :global([data-slot="calculated-value"]) { display: block; }
	.computed-description .description-field :global(output) { display: block; text-align: start; }
	.computed-description .description-field :global(.value-label) {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@container paper-form (width < 19rem) {
		.inline-description-content .description-field :global(input) { padding-inline: .375rem; }
	}
	.single-amount .inline-description:not(.computed-description) .inline-description-content > span {
		inline-size: calc(100% + var(--summary-amount-width) - .5rem);
	}
	.business-entry-table tr.inline-description:not(.computed-description) .item-number { vertical-align: middle; }
	@container paper-form (width >= 42rem) {
		.computed-description .inline-description-content {
			grid-template-columns: auto minmax(0, 1fr);
			column-gap: .75rem;
			align-items: baseline;
		}
		.business-entry-table tr.computed-description .item-number { vertical-align: middle; }
	}
	.business-entry-table td.table-control.summary-value { padding-inline-end: .5rem; }
	.table-control :global([data-slot="calculated-value"]) { display: block; }
	.table-control :global(output) { display: block; font-weight: inherit; }
	.table-control :global([data-slot="label"]),
	.table-control :global(.value-label) {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.schedule-scroll-hint { margin: 0; padding: .5rem .625rem; color: var(--fg-muted); font-size: .75rem; }
	.schedule-viewport { position: relative; max-inline-size: 100%; overflow-x: auto; }
	.schedule-viewport:focus-visible { outline: 2px solid var(--field-focus-border, var(--accent)); outline-offset: -2px; }
	.schedule-viewport .business-entry-table { min-inline-size: var(--schedule-min-width); }
	.schedule-viewport .row-identity {
		position: sticky;
		inset-inline-start: 0;
		z-index: 1;
		background: var(--bg-elev);
		box-shadow: 1px 0 var(--border);
	}
	.schedule-result {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: .5rem;
		padding: .625rem .5rem .625rem .75rem;
		border-block-end: 1px solid var(--border);
		background: var(--paper-section-background, var(--bg-hover));
		font-size: .875rem;
		font-weight: 700;
	}
	.schedule-result .summary-value { text-align: end; font-variant-numeric: tabular-nums; }
	.schedule-total-item { vertical-align: top; }
	.schedule-result.numbered-result {
		grid-template-columns: 2.5rem minmax(0, 1fr) auto;
		column-gap: 0;
		padding-inline-start: 0;
	}
	.numbered-result .schedule-total-item { padding-inline-start: .5rem; }
	.numbered-result .schedule-total-description { padding-inline: .625rem .5rem; }
	.narrow-amount-caption { display: none; }

	@container paper-form (width < 34rem) {
		.schedule-viewport :is(.paired-amounts, .atc-schedule) { display: block; min-inline-size: 0; }
		:is(.paired-amounts, .atc-schedule) colgroup { display: none; }
		:is(.paired-amounts, .atc-schedule) thead {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		:is(.paired-amounts, .atc-schedule) tbody { display: block; }
		.paired-amounts tbody tr {
			display: grid;
			grid-template-columns: repeat(2, var(--paired-item-width) minmax(0, 1fr));
			border-block-end: 1px solid var(--border);
		}
		.paired-amounts tbody tr > * { min-inline-size: 0; border-block-end: 0; }
		.paired-amounts .item-description,
		.paired-amounts .full-row-control { grid-column: 2 / -1; }
		.paired-amounts .item-number {
			grid-column: 1;
			color: var(--fg-muted);
		}
		.paired-amounts .table-control { grid-column: span 2; padding-block: .3rem .55rem; }
		.paired-amounts .table-control:empty { padding: 0; }
		.atc-schedule tbody tr {
			display: grid;
			grid-template-columns: 2.5rem minmax(0, 1fr) minmax(0, 1fr);
			border-block-end: 1px solid var(--border);
		}
		.atc-schedule tbody tr > * { min-inline-size: 0; border-block-end: 0; }
		.schedule-viewport .atc-schedule .row-identity {
			position: static;
			box-shadow: none;
			grid-column: 1;
			grid-row: 1;
		}
		.atc-schedule :is(.atc-control, .taxable-control) { grid-column: 2 / -1; }
		.atc-schedule .rate-control,
		.atc-schedule .tax-total > th { grid-column: 2; }
		.atc-schedule .schedule-row-action { grid-column: 2 / -1; justify-self: end; }
		.business-entry-table.atc-schedule tbody tr:not(.tax-total) :global(output) { line-height: normal; }
		.atc-schedule .narrow-amount-caption { text-align: start; }
		.narrow-amount-caption {
			display: block;
			margin-block-end: .25rem;
			color: var(--fg-muted);
			font-size: .75rem;
			font-weight: 500;
		}
	}
</style>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Button, Combobox, DateInput, Dialog, Label, NumberInput, Sheet, Tooltip } from '#lib/components/ui/index.ts';
	import type { ComboboxOption } from '#lib/components/ui/combobox/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { daysInMonth, formatIso } from '#lib/components/ui/date-input/date-arithmetic.ts';
	import { glyphs } from '#lib/components/ui/glyphs.ts';
	import { manilaDate, watchManilaDate } from '#lib/tax-calendar/deadline-reminders.ts';
	import type { FormSummary } from '#lib/forms/index.ts';
	import { formatProfileStoreError } from '#lib/tauri/profile-store.ts';
	import { filingReport, filingReports } from './filing-reports.ts';
	import { calendarLabel, deadlineIndicator, loadChecklist, saveChecklist, submissionError, type FilingDates, type FilingRow } from './filing-checklist.ts';

	let { taxpayerId, archived, forms }: { taxpayerId: string; archived: boolean; forms: FormSummary[] } = $props();

	const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	const statusIcons = { info: glyphs.infoCircle, warning: glyphs.warningTriangle, error: glyphs.alertCircle };
	// Keep the displayed year and any open edit stable when the date rolls over.
	const initialDate = manilaDate();
	let todayIso = $state(initialDate);
	const year = $derived.by(() => {
		const requested = page.url.searchParams.get('year');
		return requested && /^[1-9]\d{3}$/.test(requested) ? Number(requested) : Number(initialDate.slice(0, 4));
	});
	let snapshot = $state.raw<Awaited<ReturnType<typeof loadChecklist>>>();
	let loadError = $state('');
	let saving = $state(false);
	let error = $state('');
	let notice = $state('');
	let adding = $state(false);
	let selected = $state<string[]>([]);
	let removing = $state('');
	let editing = $state<{ code: string; month: number; day: string; submitted: string }>();
	const rows = $derived(snapshot?.data.years[year] ?? []);
	const catalog = $derived.by(() => {
		const returns = forms.map(({ code, title }) => ({
			value: code, label: code, secondary: title, group: 'Tax returns', badge: 'Tax returns'
		})).sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
		return [...returns, ...filingReports];
	});
	const options = $derived.by(() => {
		const tracked = new Set(rows.map(row => row.code.toLowerCase()));
		const types = new Map<string, ComboboxOption>();
		for (const option of catalog) types.set(option.value.toLowerCase(), option);
		for (const code of [...rows.map(row => row.code), ...selected]) {
			const key = code.toLowerCase();
			if (!types.has(key)) types.set(key, { value: code, label: code, group: 'Custom filings' });
		}
		return Array.from(types, ([key, option]) => ({ ...option, disabled: tracked.has(key) }));
	});
	const lastDay = $derived(editing ? daysInMonth(year, editing.month) : 31);
	const dateError = $derived(submissionError(editing?.submitted ?? ''));
	const invalidDay = $derived(editing?.day && (!/^\d{1,2}$/.test(editing.day) || +editing.day < 1 || +editing.day > lastDay));

	onMount(() => {
		void load();
		return watchManilaDate(date => { todayIso = date; });
	});
	beforeNavigate(({ cancel }) => { if (saving) cancel(); });

	async function load() {
		loadError = '';
		try {
			snapshot = await loadChecklist(taxpayerId);
		} catch (cause) {
			loadError = formatProfileStoreError(cause);
		}
	}

	function close() {
		if (saving) return;
		adding = false;
		selected = [];
		removing = '';
		editing = undefined;
		error = '';
	}

	async function persist(next: FilingRow[], message: string) {
		if (!snapshot || saving || archived) return;
		const data = { ...snapshot.data, years: { ...snapshot.data.years, [year]: next } };
		const removed = Boolean(removing);
		saving = true;
		error = '';
		try {
			const revision = await saveChecklist(taxpayerId, data, snapshot.revision);
			snapshot = { data, revision };
		} catch (cause) {
			error = formatProfileStoreError(cause);
			return;
		} finally {
			saving = false;
		}
		close();
		notice = message;
		if (removed) {
			await tick();
			document.getElementById('add-filings')?.focus();
		}
	}

	function addRows() {
		if (!selected.length) return;
		const additions = selected.map(code => ({ code, months: {} }));
		const label = selected.length === 1 ? selected[0] : `${selected.length} filings`;
		void persist([...rows, ...additions], `Added ${label} for ${year}.`);
	}

	function addCustom(value: string) {
		const code = value.trim();
		if (!code || options.some(option => option.value.toLowerCase() === code.toLowerCase())) return;
		selected = [...selected, code];
	}

	function editCell(code: string, month: number, dates?: FilingDates) {
		editing = { code, month, day: dates?.deadline.slice(-2) ?? '', submitted: dates?.submitted ?? '' };
	}

	function saveDates() {
		if (!editing || invalidDay || dateError) return;
		const { code, month, day, submitted } = editing;
		const deadline = day ? formatIso(year, month, Number(day)) : '';
		const next = rows.map(row => {
			if (row.code !== code) return row;
			const months = { ...row.months };
			if (deadline || submitted) months[month] = { deadline, submitted };
			else delete months[month];
			return { ...row, months };
		});
		void persist(next, `${code} · ${months[month - 1]} ${year} updated.`);
	}

	function changeYear(delta: number) {
		const url = new URL(page.url.href);
		url.searchParams.set('year', String(year + delta));
		void goto(url, { replace: true, reset: false, state: page.state });
		notice = '';
	}
</script>

{#if loadError}
	<ErrorState title="Could not load filing checklist" description={loadError} onRetry={load} />
{:else if !snapshot}
	<p role="status">Loading filing checklist…</p>
{:else}
	{#if archived}
		<p>This taxpayer is archived. Restore the profile to edit the checklist.</p>
	{/if}
	<div class="calendar">
		<div class="toolbar">
			<div class="year">
				<Button variant="ghost" size="icon" aria-label="Previous year" disabled={saving || year <= 1000} onclick={() => changeYear(-1)}>
					<glyphs.chevronLeft size={17} aria-hidden="true" />
				</Button>
				<h2 aria-live="polite">{year}</h2>
				<Button variant="ghost" size="icon" aria-label="Next year" disabled={saving || year >= 9999} onclick={() => changeYear(1)}>
					<glyphs.chevronRight size={17} aria-hidden="true" />
				</Button>
			</div>
			<div class="legend">
				<span class="sample" aria-hidden="true"><span>15</span><span>12</span></span>
				<div><div>Deadline</div><div class="submitted">Submission date</div></div>
			</div>
			{#if !archived}
				<Button id="add-filings" disabled={saving} onclick={() => adding = true}>
					<glyphs.addCircle size={18} aria-hidden="true" />Add filings
				</Button>
			{/if}
		</div>
		<div class="scroll">
			<table aria-label={`Filing checklist for ${year}`}>
				<thead>
					<tr>
						<th scope="col">Filing type</th>
						{#each months as name, i (name)}
							<th scope="col" aria-label={name} aria-current={todayIso.startsWith(`${year}-${String(i + 1).padStart(2, '0')}-`) ? 'date' : undefined}>
								<Tooltip floating label={name}><abbr>{name.slice(0, 3)}</abbr></Tooltip>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.code)}
						<tr>
							<th scope="row">
								<div class="row-label">
									<Tooltip floating label={filingReport(row.code)?.group ?? forms.find(form => form.code === row.code)?.title}>{row.code}</Tooltip>
									{#if !archived}
										<Button size="icon" variant="danger" aria-label={`Remove ${row.code}`} disabled={saving} onclick={() => removing = row.code}>
											<glyphs.trash size={15} aria-hidden="true" />
										</Button>
									{/if}
								</div>
							</th>
							{#each months as name, i (name)}
								{@const dates = row.months[i + 1]}
								{@const due = dates?.deadline ?? ''}
								{@const filed = dates?.submitted ?? ''}
								{@const indicator = deadlineIndicator(dates, todayIso)}
								{@const label = `${row.code}, ${name} ${year}. Deadline ${due || 'not set'}${indicator ? ', ' + indicator.message : ''}. Submission date ${filed || 'not set'}.`}
								{@const hint = indicator ? `${row.code} is ${indicator.message} (${name} ${Number(due.slice(-2))}, ${year}). No submission recorded.` : label}
								<td>
									<Tooltip label={hint} floating class="cell-hint" disabled={!!editing}>
										<button type="button" class="cell" aria-label={label} disabled={archived || saving}
											onclick={() => editCell(row.code, i + 1, dates)}>
											<span class={['deadline', { empty: !due }]} data-status={indicator?.tone}>
												{calendarLabel(due, year, i + 1)}
												{#if indicator}
													{@const StatusIcon = statusIcons[indicator.tone]}
													<StatusIcon size={15} color="currentColor" strokeWidth={2} aria-hidden="true" />
												{/if}
											</span>
											<span class={['submitted', { empty: !filed, extended: filed && !filed.startsWith(String(year)) }]}>{calendarLabel(filed, year, i + 1)}</span>
										</button>
									</Tooltip>
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if !rows.length}
			<div class="no-rows">
				<strong>No filings for {year}</strong>
				{#if !archived}<p>Add a tax return or BIR submission to start tracking dates.</p>{/if}
			</div>
		{/if}
	</div>
	<div class="feedback">
		<p>
			{#if !archived && rows.length}<span>Select a month to edit its dates.</span>{/if}
			<span>Checklist entries do not submit filings or change filing history.</span>
		</p>
		<p role="status">{notice}</p>
	</div>
{/if}

{#snippet failure()}
	{#if error}<ErrorState variant="inline" title="Checklist not saved" description={error} />{/if}
{/snippet}

<Dialog open={adding} title="Add filings" description={`Choose tax returns and reportorial requirements to track in ${year}.`}
	onOpenChange={open => { if (!open) close(); }} closedByBackdrop={!saving} closedByEscape={!saving}>
	<div class="fields">
		<Label for="filing-types">Filing type</Label>
		<Combobox id="filing-types" multiple clearable {options} value={selected} disabled={saving}
			placeholder="Choose filings or enter a custom type" searchPlaceholder="Search by code, name or category" wrapOptions
			onValueChange={value => selected = Array.isArray(value) ? value : []}
			onCreate={addCustom} createLabel="Add custom">
			{#snippet option(item, match)}
				<span class="option">
					{#if item.secondary}<strong>{@render match('label')}</strong> {@render match('secondary')}
					{:else}{@render match('label')}{/if}
				</span>
			{/snippet}
		</Combobox>
		{#if adding}{@render failure()}{/if}
	</div>
	{#snippet footer()}
		<Button variant="secondary" disabled={saving} onclick={close}>Cancel</Button>
		<Button disabled={!selected.length || saving} onclick={addRows}>{saving ? 'Saving…' : 'Add'}</Button>
	{/snippet}
</Dialog>

<Sheet open={!!editing} title={editing ? `${months[editing.month - 1]} ${year}` : ''} context={editing?.code} size="sm"
	onOpenChange={open => { if (!open) close(); }} closedByBackdrop={!saving} closedByEscape={!saving}>
	{#if editing}
		<div class="fields dates">
			<NumberInput id="deadline-day" label="Deadline day" placeholder={`1–${lastDay}`} min={1} max={lastDay}
				maxlength={2} bind:value={editing.day} disabled={saving} />
			<DateInput id="submitted-month" label="Submission date" clearable bind:value={editing.submitted} disabled={saving} error={dateError}
				segmentIds={{ month: 'submitted-month', day: 'submitted-day', year: 'submitted-year' }} />
			{@render failure()}
		</div>
	{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={saving} onclick={close}>Cancel</Button>
		<Button disabled={saving || !!invalidDay || !!dateError} onclick={saveDates}>{saving ? 'Saving…' : 'Save dates'}</Button>
	{/snippet}
</Sheet>

<Dialog open={!!removing} title={`Remove ${removing}?`}
	description={`This removes the row and all its dates for ${year}. Other years and saved returns will be kept.`}
	onOpenChange={open => { if (!open) close(); }} closedByBackdrop={!saving} closedByEscape={!saving}>
	{#if removing}{@render failure()}{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={saving} onclick={close}>Cancel</Button>
		<Button variant="danger" disabled={saving} onclick={() => persist(rows.filter(row => row.code !== removing), `Removed ${removing} for ${year}.`)}>
			{saving ? 'Removing…' : 'Remove filing'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.calendar {
		background: var(--bg-elev);
		border: 1px solid var(--border);
		border-radius: var(--radius-panel);
		overflow: hidden;
		container-type: inline-size;
	}
	.toolbar, .year, .legend, .feedback, .row-label { display: flex; align-items: center; }
	.toolbar { padding: 1rem; gap: 1.25rem; flex-wrap: wrap; justify-content: space-between; }
	.year { gap: .5rem; }
	h2 { font-size: 1.25rem; font-weight: 600; font-variant-numeric: tabular-nums; }
	.legend { gap: .625rem; margin-right: auto; font-size: .8125rem; font-weight: 500; }
	.scroll { --row-header: clamp(160px, 50cqi, 200px); overflow: auto; max-height: 65vh; scroll-padding: 2.75rem 0 0 var(--row-header); }
	table { table-layout: fixed; border-collapse: separate; border-spacing: 0; width: 100%; min-width: calc(var(--row-header) + 54rem); }
	th, td { padding: 0; border-block-start: 1px solid var(--border); border-inline-end: 1px solid var(--border); }
	tr > :last-child { border-inline-end: 0; }
	th { background: var(--bg-elev); font-size: .875rem; font-weight: 600; position: sticky; z-index: 1; }
	th:first-child { left: 0; width: var(--row-header); text-align: left; padding-inline: .875rem .25rem; }
	thead th { top: 0; background: var(--bg-elev-2); color: var(--fg-muted); height: 2.75rem; text-align: center; }
	thead th:first-child { z-index: 2; }
	th[aria-current] { color: var(--accent); box-shadow: inset 0 -2px var(--accent); }
	abbr { text-decoration: none; }
	.row-label { justify-content: space-between; gap: .25rem; padding-block: .375rem; overflow-wrap: anywhere; }
	.row-label :global(button) { flex-shrink: 0; }
	td { position: relative; }
	tbody th { height: 4.75rem; }
	.calendar :global(.cell-hint) { position: absolute; inset: 0; }
	.cell, .sample {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		align-items: flex-start;
		width: 100%;
		height: 100%;
		background-image: linear-gradient(to bottom right, transparent calc(50% - .65px), var(--border) 50%, transparent calc(50% + .65px));
		font: 600 .9375rem/1.1 var(--font-mono);
		padding: .5rem .625rem;
	}
	.sample { width: 3rem; height: 2.625rem; border: 1px solid var(--border); border-radius: .25rem; font-size: .75rem; padding: .25rem .375rem; }
	.cell span:last-child, .sample span:last-child { align-self: flex-end; }
	.cell { padding-inline-start: .4375rem; }
	.cell:not(:disabled) { cursor: pointer; }
	.cell:not(:disabled):hover { background-color: var(--bg-elev-2); }
	.cell:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; background-color: var(--accent-soft); }
	.submitted, .sample span:last-child { color: var(--success); }
	.deadline[data-status] { display: inline-flex; align-items: center; gap: .1875rem; }
	.deadline[data-status="info"] { color: var(--info); }
	.deadline[data-status="warning"] { color: var(--warn); }
	.deadline[data-status="error"] { color: var(--danger); }
	.extended { font-size: .6875rem; margin: 0 -.375rem -.1875rem 0; }
	.empty { color: var(--fg-subtle); opacity: .5; font-weight: 400; }
	.no-rows { padding: 3.25rem 1rem; text-align: center; border-top: 1px solid var(--border); }
	.no-rows p { margin-top: .375rem; color: var(--fg-muted); font-size: .875rem; }
	.feedback { overflow-wrap: anywhere; gap: .5rem 1rem; justify-content: space-between; flex-wrap: wrap; color: var(--fg-muted); font-size: .8125rem; }
	.option { white-space: normal; overflow-wrap: anywhere; line-height: 1.45; }
	.option strong { margin-inline-end: .25rem; }
	.fields { display: grid; gap: .5rem; grid-template-columns: minmax(0, 1fr); }
	.dates { gap: 1.25rem; padding: 1.25rem; }
	@container (width < 38rem) {
		.toolbar { gap: .875rem; padding: .875rem; }
		.legend { order: 1; width: 100%; }
		th:first-child { padding-inline-start: .5rem; }
	}
</style>

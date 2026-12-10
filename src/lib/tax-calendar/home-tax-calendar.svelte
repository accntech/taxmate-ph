<script lang="ts">
	import { afterNavigate, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import ArrowLeft from '@solar-icons/svelte/category/arrows/Linear/AltArrowLeft.svelte';
	import ArrowRight from '@solar-icons/svelte/category/arrows/Linear/AltArrowRight.svelte';
	import ArrowRightUp from '@solar-icons/svelte/category/arrows/Linear/ArrowRightUp.svelte';
	import CalendarMark from '@solar-icons/svelte/category/time/Linear/CalendarMark.svelte';
	import Magnifier from '@solar-icons/svelte/category/search/Linear/Magnifier.svelte';
	import { Badge, Button, FilterMenu, Input } from '$lib/components/ui';
	import { BIR_TAX_REMINDER_URL, CALENDAR_MAP, HOLIDAY_MAP, TAX_CALENDAR_YEAR, taxCalendarCovers } from './index';
	import { manilaDate, watchManilaDate } from './deadline-reminders';
	import type { FilterDescriptor } from '$lib/components/ui/filter-menu';
	import type { ActionType, TaxDeadline } from './types';

	const actions: Record<ActionType, string> = {
		SUBMISSION: 'Submission',
		'e-FILING': 'e-Filing',
		'e-FILING & PAYMENT': 'Filing & payment',
		'e-PAYMENT': 'e-Payment',
		'e-SUBMISSION': 'e-Submission',
		REGISTRATION: 'Registration',
		DISTRIBUTION: 'Distribution',
		'ONLINE REGISTRATION': 'Online registration'
	};
	const actionFilters: FilterDescriptor[] = [{
		id: 'action',
		label: 'Deadline action',
		mode: 'multi',
		options: Object.entries(actions).map(([value, label]) => ({ value, label }))
	}];
	const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
	const dayFormat = new Intl.DateTimeFormat('en-US', {
		weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC'
	});
	const fullDateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

	function dateAt(month: number, day: number) {
		return new Date(Date.UTC(TAX_CALENDAR_YEAR, month, day));
	}

	function isoDate(date: Date) {
		return date.toISOString().slice(0, 10);
	}

	function initialSelection(today: string) {
		const requested = page.url.searchParams.get('date');
		if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && taxCalendarCovers(requested)) {
			const parsed = new Date(requested);
			if (!Number.isNaN(parsed.getTime()) && isoDate(parsed) === requested) return requested;
		}
		return taxCalendarCovers(today) ? today : `${TAX_CALENDAR_YEAR}-01-01`;
	}

	let today = $state(manilaDate());
	let selectedDate = $state(untrack(() => initialSelection(today)));
	let query = $state('');
	let selectedActions = $state<string[]>([]);

	onMount(() => watchManilaDate(date => { today = date; }));

	afterNavigate(({ to }) => {
		today = manilaDate();
		selectedDate = initialSelection(today);
		if (to?.url.hash === '#tax-calendar-heading') clearFilters();
	});

	const currentYearCovered = $derived(taxCalendarCovers(today));
	const selected = $derived(new Date(selectedDate));
	const month = $derived(selected.getUTCMonth());
	const firstWeekday = $derived(dateAt(month, 1).getUTCDay());
	const daysInMonth = $derived(dateAt(month + 1, 0).getUTCDate());
	const search = $derived(query.trim().toLowerCase());
	const filtered = $derived(Boolean(search || selectedActions.length));
	const matchesByDay = $derived.by(() => {
		const matches = new SvelteMap<string, TaxDeadline[]>();

		for (const [date, { deadlines }] of CALENDAR_MAP) {
			const matching = deadlines.filter((deadline) =>
				(!selectedActions.length || selectedActions.includes(deadline.action)) &&
				(!search || deadline.description.toLowerCase().includes(search) ||
					deadline.formNumbers.some((form) => form.toLowerCase().includes(search)))
			);
			if (matching.length) matches.set(date, matching);
		}

		return matches;
	});
	const matchingDates = $derived([...matchesByDay.keys()].sort());
	const monthDays = $derived(Array.from({ length: daysInMonth }, (_, index) => {
		const date = dateAt(month, index + 1);
		const key = isoDate(date);
		return {
			key,
			label: fullDateFormat.format(date),
			number: index + 1,
			count: matchesByDay.get(key)?.length ?? 0,
			holiday: HOLIDAY_MAP.get(key),
			weekend: date.getUTCDay() === 0 || date.getUTCDay() === 6
		};
	}));
	const monthTotal = $derived(monthDays.reduce((total, day) => total + day.count, 0));
	const holiday = $derived(HOLIDAY_MAP.get(selectedDate));
	const deadlines = $derived(matchesByDay.get(selectedDate) ?? []);
	const previousDeadline = $derived(matchingDates.findLast((date) => date < selectedDate));
	const nextDeadline = $derived(matchingDates.find((date) => date > selectedDate));

	function selectDate(date: string) {
		const url = new URL(page.url);
		url.searchParams.set('date', date);
		replaceState(resolve(`/?${url.searchParams}${url.hash}`), page.state);
		selectedDate = date;
	}

	function goToToday() {
		today = manilaDate();
		if (taxCalendarCovers(today)) selectDate(today);
	}

	function clearFilters() {
		query = '';
		selectedActions = [];
	}

	function deadlineCount(count: number) {
		return `${count} ${filtered ? 'matching ' : ''}${count === 1 ? 'deadline' : 'deadlines'}`;
	}
</script>

<section class="tax-calendar" aria-labelledby="tax-calendar-heading">
	<header class="calendar-header">
		<span class="calendar-icon" aria-hidden="true"><CalendarMark size={24} color="currentColor" /></span>
		<div>
			<h2 id="tax-calendar-heading" tabindex="-1">BIR Tax Calendar</h2>
			<p aria-live="polite">
				{#if currentYearCovered}
					{TAX_CALENDAR_YEAR} filing, payment, and submission deadlines
				{:else}
					{TAX_CALENDAR_YEAR} archive <span>· {today.slice(0, 4)} deadlines are unavailable in this version of TaxMate PH.</span>
				{/if}
			</p>
		</div>
		<a class="source-link" href={BIR_TAX_REMINDER_URL} target="_blank" rel="noopener noreferrer">
			Official BIR reminders <ArrowRightUp size={15} color="currentColor" aria-hidden="true" />
		</a>
	</header>

	<div class="filters">
		<Input type="search" aria-label="Search deadlines" placeholder="Search forms or deadlines" bind:value={query}>
			{#snippet leading()}<Magnifier size={16} color="currentColor" aria-hidden="true" />{/snippet}
		</Input>
		<FilterMenu
			descriptors={actionFilters}
			values={{ action: selectedActions }}
			label={selectedActions.length ? `Actions (${selectedActions.length})` : 'All actions'}
			rootLabel="Filter deadlines"
			onapply={({ action }) => { selectedActions = Array.isArray(action) ? action : []; }}
		/>
		{#if filtered}
			<Button variant="ghost" size="sm" onclick={clearFilters}>Clear filters</Button>
		{/if}
	</div>

	<div class="calendar-body">
		<div class="month-panel">
			<div class="month-header">
				<div aria-live="polite">
					<h3>{monthFormat.format(selected)}</h3>
					<p>{deadlineCount(monthTotal)} this month</p>
				</div>
				<div class="month-controls">
					{#if currentYearCovered}
						<Button variant="secondary" size="sm" onclick={goToToday}>Today</Button>
					{/if}
					<Button variant="secondary" size="icon" aria-label="Previous month" disabled={month === 0}
						onclick={() => selectDate(isoDate(dateAt(month, 0)))}>
						<ArrowLeft size={17} color="currentColor" aria-hidden="true" />
					</Button>
					<Button variant="secondary" size="icon" aria-label="Next month" disabled={month === 11}
						onclick={() => selectDate(isoDate(dateAt(month + 1, 1)))}>
						<ArrowRight size={17} color="currentColor" aria-hidden="true" />
					</Button>
				</div>
			</div>

			<div class="weekdays" aria-hidden="true">
				{#each weekdays as weekday (weekday)}
					<span>{weekday}</span>
				{/each}
			</div>
			<div class="calendar-grid" role="group" aria-label="Days of the month">
				{#each { length: firstWeekday }}
					<span class="blank-day" aria-hidden="true"></span>
				{/each}
				{#each monthDays as day (day.key)}
					<button
						type="button"
						class="day"
						class:weekend={day.weekend}
						aria-pressed={day.key === selectedDate}
						aria-current={day.key === today ? 'date' : undefined}
						aria-label={`${day.label}, ${deadlineCount(day.count)}${day.holiday ? `, ${day.holiday.name}` : ''}`}
						onclick={() => selectDate(day.key)}
					>
						<span class="day-number">{day.number}</span>
						<span class="day-markers" aria-hidden="true">
							{#if day.count}<span class="deadline-mark">{day.count}</span>{/if}
							{#if day.holiday}<span class="holiday-mark"></span>{/if}
						</span>
					</button>
				{/each}
				{#each { length: (7 - (firstWeekday + daysInMonth) % 7) % 7 }}
					<span class="blank-day" aria-hidden="true"></span>
				{/each}
			</div>
			<div class="legend" aria-hidden="true">
				<span><span class="legend-deadline"></span> {filtered ? 'Matching deadlines' : 'Deadlines'}</span>
				<span><span class="holiday-mark"></span> Selected holidays</span>
			</div>
		</div>

		<section class="date-panel" aria-labelledby="calendar-date-heading">
			<header class="date-header">
				<div aria-live="polite">
					<h3 id="calendar-date-heading">{dayFormat.format(selected)}</h3>
					<p>{deadlineCount(deadlines.length)}</p>
				</div>
				<div class="date-controls">
					<Button variant="ghost" size="icon" aria-label="Previous deadline date" title="Previous deadline date"
						disabled={!previousDeadline} onclick={() => previousDeadline && selectDate(previousDeadline)}>
						<ArrowLeft size={16} color="currentColor" aria-hidden="true" />
					</Button>
					<Button variant="ghost" size="icon" aria-label="Next deadline date" title="Next deadline date"
						disabled={!nextDeadline} onclick={() => nextDeadline && selectDate(nextDeadline)}>
						<ArrowRight size={16} color="currentColor" aria-hidden="true" />
					</Button>
				</div>
			</header>

			{#if holiday}<p class="holiday-note"><span class="holiday-mark" aria-hidden="true"></span> {holiday.name}{holiday.isSpecialWorkingDay ? ' · Special working day' : ''}</p>{/if}

			{#if deadlines.length}
				{#key selectedDate}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (The scrollable list needs a keyboard focus target.) -->
					<ul class="deadlines" tabindex="0" aria-label="Deadlines for the selected date">
						{#each deadlines as deadline (deadline)}
							<li>
								<div class="deadline-labels">
									<Badge tone={deadline.action.includes('PAYMENT') ? 'success' : 'info'} size="sm">{actions[deadline.action]}</Badge>
									{#each deadline.formNumbers as form (form)}
										<span class="form-number">{form}</span>
									{/each}
								</div>
								<p>{deadline.description}</p>
							</li>
						{/each}
					</ul>
				{/key}
			{:else}
				<div class="empty-date">
					<p>{filtered ? 'No deadlines match your filters.' : 'No deadlines listed for this date.'}</p>
					{#if nextDeadline}
						<Button variant="secondary" size="sm" onclick={() => selectDate(nextDeadline)}>
							Next deadline · {fullDateFormat.format(new Date(nextDeadline))}
						</Button>
					{/if}
				</div>
			{/if}
		</section>
	</div>
</section>

<style>
	.tax-calendar {
		min-width: 0;
		background: var(--bg-elev);
		border: 1px solid var(--border);
		border-radius: var(--radius-panel);
		box-shadow: var(--shadow-ui-sm);
	}
	h2, h3, p { margin: 0; }
	.calendar-header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		padding: 1.25rem 1.4rem 1rem;
	}
	.calendar-icon {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		background: var(--accent-soft);
		color: var(--accent);
		border-radius: var(--radius-field);
	}
	.calendar-header h2 {
		font-family: var(--font-serif);
		font-size: 1.5rem;
		line-height: 1.2;
		scroll-margin-block-start: calc(var(--app-shell-top) + 0.75rem);
	}
	.calendar-header h2:focus-visible {
		box-shadow: none;
		color: var(--accent);
	}
	.calendar-header p, .month-header p, .date-header p {
		margin-top: 0.2rem;
		font-size: 0.82rem;
		color: var(--fg-muted);
	}
	.source-link {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		margin-inline-start: auto;
		padding: 0.4rem 0;
		color: var(--accent);
		font-weight: 600;
		font-size: 0.8rem;
		text-underline-offset: 0.2em;
	}
	.source-link:hover { text-decoration: underline; }
	.filters {
		display: grid;
		grid-template-columns: minmax(0, 20rem) auto 1fr;
		align-items: center;
		justify-items: start;
		gap: 0.65rem;
		padding: 0 1.4rem 1rem;
	}
	.filters > :global([data-slot='form-item']) { min-width: 0; width: 100%; }
	.filters :global(.taxmate-filter-trigger) { min-height: var(--form-control-height); }
	.calendar-body {
		display: grid;
		grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr);
		border-block-start: 1px solid var(--border-soft);
		border-radius: 0 0 var(--radius-panel) var(--radius-panel);
	}
	.month-panel, .date-panel { min-width: 0; padding: 1.1rem 1.4rem; }
	.month-header, .date-header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
	}
	.month-header h3, .date-header h3 { font-size: 1.1rem; font-weight: 650; line-height: 1.2; }
	.month-controls, .date-controls { display: flex; align-items: center; gap: 0.25rem; }
	.weekdays, .calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
	.weekdays {
		padding-block: 0.8rem 0.4rem;
		font-size: 0.71rem;
		font-weight: 650;
		color: var(--fg-muted);
		text-align: center;
	}
	.calendar-grid {
		gap: 1px;
		background: var(--border-soft);
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-panel);
		overflow: hidden;
	}
	.blank-day { background: var(--bg-elev-2); }
	.day {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.15rem;
		min-height: 3.45rem;
		padding: 0.38rem 0.5rem;
		background: var(--bg-elev);
		color: var(--fg);
		cursor: pointer;
		transition: background-color 130ms ease-out;
	}
	.day.weekend { color: var(--fg-muted); background: color-mix(in srgb, var(--bg-elev) 60%, var(--bg-elev-2)); }
	.day:hover { background: var(--bg-hover); }
	.day[aria-pressed='true'] {
		background: var(--accent-soft);
		color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.day:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
	.day-number {
		display: grid;
		place-items: center;
		min-width: 1.35rem;
		height: 1.35rem;
		font-size: 0.82rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.day[aria-current='date'] .day-number {
		background: var(--accent);
		color: var(--accent-fg);
		border-radius: 50%;
	}
	.day-markers { display: flex; align-items: center; gap: 0.3rem; min-height: 0.9rem; }
	.deadline-mark {
		min-width: 1.3rem;
		padding-inline: 0.2rem;
		border-radius: 0.2rem;
		background: var(--info-soft);
		color: var(--info);
		font-size: 0.66rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}
	.holiday-mark, .legend-deadline { width: 0.45rem; height: 0.45rem; border-radius: 50%; }
	.holiday-mark { flex: none; background: var(--warn); }
	.legend-deadline { background: var(--info); }
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.85rem;
		margin-top: 0.7rem;
		font-size: 0.76rem;
		color: var(--fg-muted);
	}
	.legend > span, .holiday-note { display: flex; align-items: center; gap: 0.35rem; }
	.date-panel {
		background: color-mix(in srgb, var(--bg-elev) 72%, var(--bg-elev-2));
		border-inline-start: 1px solid var(--border-soft);
		border-end-end-radius: var(--radius-panel);
	}
	.date-header { padding-bottom: 0.65rem; border-bottom: 1px solid var(--border-soft); }
	.holiday-note { padding-top: 0.75rem; font-size: 0.8rem; font-weight: 600; color: var(--fg-muted); }
	.deadlines {
		max-height: 20rem;
		overflow: auto;
		overscroll-behavior: contain;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.deadlines:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
	.deadlines li { padding: 0.8rem 0.35rem 0.8rem 0; border-bottom: 1px solid var(--border-soft); }
	.deadlines li:last-child { border-bottom: 0; }
	.deadline-labels { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.55rem; }
	.form-number { font-family: var(--font-mono); font-size: 0.75rem; font-weight: 600; }
	.deadlines p, .empty-date p { font-size: 0.85rem; line-height: 1.5; color: var(--fg-muted); }
	.deadlines p { margin-top: 0.35rem; }
	.empty-date { display: grid; justify-items: start; gap: 0.65rem; padding-block: 1rem; }
	.source-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	@container (max-width: 49rem) {
		.calendar-body { grid-template-columns: minmax(0, 1fr); }
		.date-panel { border-inline-start: 0; border-block-start: 1px solid var(--border-soft); border-end-start-radius: var(--radius-panel); }
	}
	@container (max-width: 33rem) {
		.calendar-header, .month-panel, .date-panel { padding-inline: 0.85rem; }
		.calendar-header { gap: 0.5rem; }
		.calendar-header h2 { font-size: 1.35rem; }
		.source-link { margin-inline-start: 0; }
		.filters { grid-template-columns: minmax(0, 1fr) auto; padding-inline: 0.85rem; }
		.day { padding-inline: 0.24rem; min-height: 3rem; }
	}
	@media (prefers-reduced-motion: reduce) { .day { transition: none; } }
</style>

<script lang="ts">
	import { ContentSkeleton, Skeleton } from '#lib/components/ui/skeleton/index.ts';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { online } from 'svelte/reactivity/window';
	import ArrowLeft from '@solar-icons/svelte/linear/alt-arrow-left';
	import ArrowRight from '@solar-icons/svelte/linear/alt-arrow-right';
	import ArrowRightUp from '@solar-icons/svelte/linear/arrow-right-up';
	import CalendarMark from '@solar-icons/svelte/linear/calendar-mark';
	import Magnifier from '@solar-icons/svelte/linear/magnifier';
	import { Badge, Button, FilterMenu, Input, Tooltip } from '#lib/components/ui/index.ts';
	import { actions, BIR_TAX_REMINDER_URL, DEADLINE_NOTE, DEADLINE_RULE_URL, FIRST_CALENDAR_YEAR, validCalendarDate, type TaxDeadline } from './index';
	import { loadCalendar, publishedCalendarYears, savedCalendarYears, type CalendarResult } from './calendar-release';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { manilaDate, watchManilaDate } from './deadline-reminders';
	import type { FilterDescriptor } from '#lib/components/ui/filter-menu/index.ts';

	const actionFilter: FilterDescriptor = {
		id: 'action',
		label: 'Deadline action',
		mode: 'multi',
		options: Object.entries(actions).map(([value, label]) => ({ value, label }))
	};
	const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
	const dayFormat = new Intl.DateTimeFormat('en-US', {
		weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC'
	});
	const fullDateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

	function dateAt(month: number, day: number) {
		return new Date(Date.UTC(year, month, day));
	}

	function isoDate(date: Date) {
		return date.toISOString().slice(0, 10);
	}

	const calendarUrl = $derived(page.shallow?.url ?? page.url);
	function initialSelection(today: string) {
		const requested = calendarUrl.searchParams.get('date');
		if (requested && validCalendarDate(requested)) return requested;
		return validCalendarDate(today) ? today : `${FIRST_CALENDAR_YEAR}-01-01`;
	}

	let today = $state(manilaDate());
	let selectedDate = $state(untrack(() => initialSelection(today)));
	let query = $state('');
	let selectedActions = $state<string[]>([]);

	onMount(() => watchManilaDate(date => {
		if (date !== today && selectedDate === today && !calendarUrl.searchParams.has('date')) {
			selectedDate = date;
		}
		today = date;
	}));

	afterNavigate(({ to, shallow }) => {
		today = manilaDate();
		selectedDate = initialSelection(today);
		if (!shallow && to?.url.hash === '#tax-calendar-heading') clearFilters();
	});

	const selected = $derived(new Date(selectedDate));
	const year = $derived(selected.getUTCFullYear());
	const savedYears = new SvelteSet<number>();
	const missingYears = new SvelteSet<number>();
	let publishedYears = $state.raw<number[]>([]);
	let release = $state.raw<CalendarResult>();
	let retry = $state(0);
	const calendar = $derived(release?.year === year ? release.calendar : undefined);

	onMount(() => {
		void savedCalendarYears().then(years => years.forEach(value => savedYears.add(value)));
	});
	$effect(() => {
		if (!online.current) return;
		let active = true;
		void publishedCalendarYears().then(years => {
			if (active) publishedYears = years;
		});
		return () => { active = false; };
	});
	const availableYears = $derived.by(() => {
		const years = [...savedYears];
		if (online.current) {
			for (const value of publishedYears) {
				if (!years.includes(value) && !missingYears.has(value)) years.push(value);
			}
		}
		if (calendar && !years.includes(year)) years.push(year);
		return years.sort((a, b) => a - b);
	});
	const todayAvailable = $derived(availableYears.includes(Number(today.slice(0, 4))));
	const filters: FilterDescriptor[] = $derived([
		{
			id: 'year', label: 'Calendar year', mode: 'single', required: true,
			options: availableYears.map(value => ({ value: String(value), label: String(value) })),
			emptyLabel: 'No calendars available'
		},
		actionFilter
	]);
	$effect(() => {
		const requested = year;
		retry;
		let active = true;
		void loadCalendar(requested, result => {
			if (result.calendar) {
				missingYears.delete(requested);
				if (result.status !== 'unsaved') savedYears.add(requested);
			} else if (result.status === 'unpublished') {
				// GitHub's list can briefly outlive a removed asset.
				missingYears.add(requested);
				savedYears.delete(requested);
			}
			if (active) release = result;
		});
		return () => { active = false; };
	});
	function retryDownload() {
		release = undefined;
		retry++;
	}
	const month = $derived(selected.getUTCMonth());
	const firstWeekday = $derived(dateAt(month, 1).getUTCDay());
	const daysInMonth = $derived(dateAt(month + 1, 0).getUTCDate());
	const search = $derived(query.trim().toLowerCase());
	const filtered = $derived(Boolean(search || selectedActions.length));
	const matchesByDay = $derived.by(() => {
		const matches = new SvelteMap<string, TaxDeadline[]>();

		for (const [date, deadlines] of calendar?.deadlines ?? []) {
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
			holiday: calendar?.holidays.get(key),
			weekend: date.getUTCDay() === 0 || date.getUTCDay() === 6
		};
	}));
	const monthTotal = $derived(monthDays.reduce((total, day) => total + day.count, 0));
	const holiday = $derived(calendar?.holidays.get(selectedDate));
	const deadlines = $derived(matchesByDay.get(selectedDate) ?? []);
	const previousDeadline = $derived(matchingDates.findLast((date) => date < selectedDate));
	const nextDeadline = $derived(matchingDates.find((date) => date > selectedDate));

	function selectDate(date: string | null) {
		const url = new URL(calendarUrl.href);
		if (date) url.searchParams.set('date', date);
		else url.searchParams.delete('date');
		void goto(resolve('/') + url.search + url.hash, { shallow: true, replace: true, state: page.state });
		selectedDate = date ?? today;
	}

	function goToToday() {
		today = manilaDate();
		selectDate(null);
	}

	function selectYear(value: string) {
		const next = Number(value);
		const lastDay = new Date(Date.UTC(next, month + 1, 0)).getUTCDate();
		// Carry a chosen date across years, but don't copy today's day number.
		const day = calendarUrl.searchParams.has('date') ? Math.min(selected.getUTCDate(), lastDay) : 1;
		selectDate(isoDate(new Date(Date.UTC(next, month, day))));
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
		<div class="calendar-title">
			<h2 id="tax-calendar-heading" tabindex="-1">BIR Tax Calendar</h2>
			<p aria-live="polite">{year} filing, payment, and submission deadlines</p>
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
			compact
			descriptors={filters}
			values={{ year: String(year), action: selectedActions }}
			label={selectedActions.length ? `Filters (${selectedActions.length})` : 'Filters'}
			rootLabel="Filter deadlines"
			onapply={({ year: nextYear, action }) => {
				if (typeof nextYear === 'string' && nextYear !== String(year) && availableYears.includes(Number(nextYear))) selectYear(nextYear);
				if (Array.isArray(action)) selectedActions = action;
			}}
		/>
		{#if filtered}
			<Button variant="ghost" size="sm" onclick={clearFilters}>Clear filters</Button>
		{/if}
	</div>

	{#if !calendar && (!release || release.year !== year)}
		<div class="calendar-body">
			<div class="month-panel" aria-hidden="true">
				<Skeleton style="height: 1.5rem; width: 45%; margin-block: .5rem 1.5rem" />
				<div class="calendar-grid">
					{#each { length: Math.ceil((firstWeekday + daysInMonth) / 7) * 7 } as _, i (i)}
						<div class="loading-day"><Skeleton style="width: 60%; height: 1rem" /></div>
					{/each}
				</div>
			</div>
			<div class="date-panel">
				<ContentSkeleton label={`Loading the ${year} calendar…`} rows={5} />
			</div>
		</div>
	{:else if !calendar}
		<div class="calendar-status">
			<ErrorState variant="inline" onRetry={retryDownload}
				description={release?.status === 'unpublished'
					? `The ${year} calendar has not been published yet. Choose another year or try again later.`
					: `Could not load the ${year} calendar. Check your connection and try again.`} />
			{#if year !== Number(today.slice(0, 4)) && todayAvailable}
				<Button variant="secondary" size="sm" onclick={goToToday}>Today</Button>
			{/if}
		</div>
	{:else}
		{#if release?.status === 'cached' || release?.status === 'unsaved'}
			<p class="calendar-status" role="status">
				{release.status === 'cached'
					? `Showing the saved ${year} calendar. Updates are unavailable.`
					: 'The calendar could not be saved for offline use.'}
			</p>
		{/if}
		<div class="calendar-body">
			<div class="month-panel">
				<div class="month-header">
					<div aria-live="polite">
						<h3>{monthFormat.format(selected)}</h3>
						<p>{deadlineCount(monthTotal)} this month</p>
					</div>
					<div class="month-controls">
						{#if todayAvailable}
							<Button variant="secondary" size="sm" onclick={goToToday}>Today</Button>
						{/if}
						<Button variant="secondary" size="icon" aria-label="Previous month" disabled={month === 0 && !availableYears.includes(year - 1)}
							onclick={() => selectDate(isoDate(dateAt(month, 0)))}>
							<ArrowLeft size={17} color="currentColor" aria-hidden="true" />
						</Button>
						<Button variant="secondary" size="icon" aria-label="Next month" disabled={month === 11 && !availableYears.includes(year + 1)}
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
							class={["day", { weekend: day.weekend }]}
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
					{#if monthDays.some(day => day.key === today)}
						<span><span class="legend-today"></span> Today</span>
					{/if}
				</div>
				<p class="deadline-note" role="note">
					{DEADLINE_NOTE}
					<a href={DEADLINE_RULE_URL} target="_blank" rel="noopener noreferrer">BIR RMC 65-2016</a>
				</p>
			</div>

			<section class="date-panel" aria-labelledby="calendar-date-heading">
				<header class="date-header">
					<div aria-live="polite">
						<h3 id="calendar-date-heading">{dayFormat.format(selected)}</h3>
						<p>{deadlineCount(deadlines.length)}</p>
					</div>
					<div class="date-controls">
						<Tooltip label="Previous deadline date">
							<Button variant="ghost" size="icon" aria-label="Previous deadline date"
								disabled={!previousDeadline} onclick={() => previousDeadline && selectDate(previousDeadline)}>
								<ArrowLeft size={16} color="currentColor" aria-hidden="true" />
							</Button>
						</Tooltip>
						<Tooltip label="Next deadline date">
							<Button variant="ghost" size="icon" aria-label="Next deadline date"
								disabled={!nextDeadline} onclick={() => nextDeadline && selectDate(nextDeadline)}>
								<ArrowRight size={16} color="currentColor" aria-hidden="true" />
							</Button>
						</Tooltip>
					</div>
				</header>

				{#if holiday}
					<p class="holiday-note">
						<span class="holiday-mark" aria-hidden="true"></span> {holiday.name}
						{#if holiday.category} · {holiday.category}{:else if holiday.isSpecialWorkingDay} · Special working day{/if}
					</p>
				{/if}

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
	{/if}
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
	.calendar-status {
		display: grid;
		justify-items: start;
		gap: 0.75rem;
		padding: 0 1.4rem 1rem;
		color: var(--fg-muted);
		font-size: 0.85rem;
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
	.loading-day { background: var(--bg-elev); display: grid; place-items: center; min-height: 3.45rem; }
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
	.day[aria-pressed='true'] { box-shadow: inset 0 0 0 2px var(--accent); }
	.day[aria-current='date'] { background: var(--accent-soft); }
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
	.legend-today { width: 0.65rem; height: 0.65rem; border-radius: 50%; background: var(--accent); }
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
	.deadline-note {
		margin-top: 0.85rem;
		padding: 0.65rem 0.8rem;
		border-radius: var(--radius-field);
		background: var(--info-soft);
		color: var(--fg);
		font-size: 0.8rem;
		line-height: 1.5;
	}
	.deadline-note a { color: var(--info); white-space: nowrap; text-underline-offset: 0.15em; }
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
		.calendar-title { flex: 1 1 calc(100% - 3.5rem); }
		.calendar-header h2 { font-size: 1.35rem; }
		.source-link { margin-inline-start: 0; }
		.filters { grid-template-columns: minmax(0, 1fr) auto; padding-inline: 0.85rem; }
		.day, .loading-day { padding-inline: 0.24rem; min-height: 3rem; }
	}
	@media (prefers-reduced-motion: reduce) { .day { transition: none; } }
</style>

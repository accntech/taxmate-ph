<script lang="ts">
	import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ArrowRight from '@solar-icons/svelte/linear/arrow-right';
	import ClockCircle from '@solar-icons/svelte/linear/clock-circle';
	import DangerCircle from '@solar-icons/svelte/linear/danger-circle';
	import { Badge, Button, ButtonLink, Card } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { manilaDate, watchManilaDate } from '#lib/tax-calendar/deadline-reminders.ts';
	import { watchTaxpayerChanges } from '#lib/tauri/profile-store.ts';
	import { filingChecklistKey } from '#lib/tauri/suite-workspaces.ts';
	import { filingDeadlines, loadChecklist, type FilingChecklist } from './filing-checklist.ts';

	let { taxpayerId, checklistHref }: { taxpayerId: string; checklistHref?: string } = $props();
	let today = $state(manilaDate());
	let checklist = $state.raw<FilingChecklist>();
	let failed = $state(false);
	let expanded = $state({ upcoming: false, overdue: false });
	let request = 0;
	const groups = ['upcoming', 'overdue'] as const;
	const previewSize = 2;
	const month = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' });
	const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
	const fullDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
	const summary = $derived(checklist && filingDeadlines(checklist, today));
	const hasDates = $derived(summary && (summary.upcoming.length > 0 || summary.overdue.length > 0));

	async function refresh() {
		const current = ++request;
		failed = false;
		try {
			const result = await loadChecklist(taxpayerId);
			if (current === request) checklist = result.data;
		} catch {
			if (current === request) {
				checklist = undefined;
				failed = true;
			}
		}
	}

	onMount(() => {
		const stop = watchManilaDate(date => { today = date; });
		const stopWatching = watchTaxpayerChanges(refresh);
		void refresh();
		return () => {
			stop();
			stopWatching();
		};
	});

	function relative(days: number) {
		if (days === 1) return 'Tomorrow';
		if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} late`;
		return `In ${days} days`;
	}
</script>

<svelte:window onfocus={refresh} onstorage={event => {
	if (event.key === null || event.key === filingChecklistKey(taxpayerId)) void refresh();
}} />

<Card padding="none" class="filing-deadlines">
	<section aria-labelledby="deadline-title" class={['summary', { populated: hasDates }]}>
		<div class="intro">
			<time class="calendar" datetime={today} aria-label={`Today, ${fullDate.format(Date.parse(today))}`}>
				<span>{month.format(Date.parse(today))}</span>
				<strong>{Number(today.slice(-2))}</strong>
			</time>
			<h2 id="deadline-title">Filing deadlines</h2>
			{#if !hasDates}
				<div class="message" aria-live="polite">
					{#if failed}
						<ErrorState variant="inline" description="Could not load deadlines." onRetry={refresh} />
					{:else if !summary}
						<ContentSkeleton label="Loading deadlines…" rows={1} />
					{:else if summary.scheduled}
						All scheduled filings have a submission date.
					{:else}
						Add deadlines to this taxpayer’s checklist to track upcoming and overdue filings.
					{/if}
				</div>
			{/if}
			<ButtonLink href={checklistHref ?? resolve('/ebirforms/taxpayers/[id]/checklist?from=forms', { id: taxpayerId })}
				variant="secondary" size="sm" class="open-checklist">
				Open checklist <ArrowRight size={15} color="currentColor" aria-hidden="true" />
			</ButtonLink>
		</div>
		{#if summary && hasDates}
			{#each groups as group (group)}
				{@const overdue = group === 'overdue'}
				{@const entries = summary[group]}
				<div class={['group', { overdue: overdue && entries.length > 0 }]}>
					<h3>
						{#if overdue}<DangerCircle size={16} color="currentColor" aria-hidden="true" />Overdue
						{:else}<ClockCircle size={16} color="currentColor" aria-hidden="true" />Upcoming{/if}
						<Badge size="sm" tone={!entries.length ? 'neutral' : overdue ? 'danger' : 'accent'}>{entries.length}</Badge>
					</h3>
					{#if entries.length}
						<ul>
							{#each entries.slice(0, expanded[group] ? entries.length : previewSize) as item (item.deadline + item.code)}
								{@const format = item.deadline.slice(0, 4) === today.slice(0, 4) ? shortDate : fullDate}
								<li>
									<strong>{item.code}</strong>
									<time datetime={item.deadline}>{format.format(Date.parse(item.deadline))}</time>
									<span class="timing">
										{#if item.daysUntil === 0}<Badge size="sm" tone="warn">Due today</Badge>
										{:else}{relative(item.daysUntil)}{/if}
									</span>
								</li>
							{/each}
						</ul>
						{#if entries.length > previewSize}
							{@const action = expanded[group] ? 'Show fewer' : `Show all ${entries.length}`}
							<Button variant="ghost" size="sm" aria-expanded={expanded[group]} aria-label={`${action} ${group} filings`}
								onclick={() => expanded[group] = !expanded[group]}>
								{action}
							</Button>
						{/if}
					{:else}
						<p>No {group} filings</p>
					{/if}
				</div>
			{/each}
		{/if}
	</section>
</Card>

<style>
	:global(.filing-deadlines) { container-type: inline-size; }
	.summary {
		display: grid;
		align-items: center;
		padding: 1.125rem 1.375rem;
		background: linear-gradient(105deg, color-mix(in srgb, var(--accent) 7%, transparent), transparent 38%);
		border-radius: inherit;
	}
	.populated { grid-template-columns: 16rem repeat(2, minmax(0, 1fr)); }
	.intro {
		display: grid;
		align-items: center;
		grid-template-columns: auto 1fr auto;
		gap: .3125rem 1rem;
	}
	.calendar {
		grid-row: span 2;
		width: 3.375rem;
		text-align: center;
		border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
		border-radius: .625rem;
		background: var(--bg-elev);
		box-shadow: 0 3px 0 -1px var(--bg-elev-2), 0 4px 0 -1px var(--border);
	}
	.calendar span {
		display: block;
		background: var(--accent);
		color: var(--accent-fg);
		border-radius: .55rem .55rem 0 0;
		font-size: .6875rem;
		font-weight: 750;
		line-height: 1.375rem;
		text-transform: uppercase;
		letter-spacing: .1em;
	}
	.calendar strong { display: block; font-size: 1.375rem; font-weight: 650; line-height: 2.125rem; }
	h2 { font-size: 1.0625rem; font-weight: 650; letter-spacing: -.02em; }
	.message { grid-column: 2; }
	.message, .group p { font-size: .84375rem; color: var(--fg-muted); line-height: 1.5; }
	.intro :global(.open-checklist) { grid-column: 3; grid-row: 1 / 3; justify-self: start; }
	.populated .intro { grid-template-columns: auto 1fr; row-gap: .5rem; }
	.populated .intro :global(.open-checklist) { grid-column: 2; grid-row: 2; }
	.group {
		align-self: stretch;
		padding-inline: clamp(1rem, 2cqi, 1.625rem);
		border-inline-start: 1px solid var(--border);
		font-size: .84375rem;
	}
	.group:last-child { padding-inline-end: 0; }
	h3 { display: flex; align-items: center; gap: .5rem; margin-bottom: .625rem; font-weight: 600; }
	h3 :global(svg) { color: var(--accent); }
	.overdue h3 :global(svg), .overdue .timing { color: var(--danger); }
	ul { display: grid; gap: .4375rem; }
	li { display: flex; align-items: baseline; gap: .625rem; font-variant-numeric: tabular-nums; line-height: 1.375rem; }
	li strong { overflow-wrap: anywhere; font-weight: 600; }
	li time, .timing { color: var(--fg-muted); white-space: nowrap; }
	.timing { margin-inline-start: auto; font-size: .8125rem; }
	.group :global(button) { margin: .375rem 0 -.375rem -.625rem; color: var(--accent); }
	@container (width < 58rem) {
		.populated { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem 0; }
		.populated .intro, .intro { grid-column: 1 / -1; grid-template-columns: auto 1fr auto; }
		.populated .intro :global(.open-checklist) { grid-column: 3; grid-row: 1; }
		.populated .calendar { grid-row: 1; }
		.populated .calendar, .calendar { width: 2.875rem; }
		.calendar strong { line-height: 1.75rem; font-size: 1.125rem; }
		.calendar span { line-height: 1.125rem; font-size: .625rem; }
		.group:nth-child(2) { padding-inline-start: 0; border: 0; }
	}
	@container (width < 40rem) {
		.summary { grid-template-columns: minmax(0, 1fr); padding: 1rem; }
		.intro, .populated .intro { gap: .75rem; }
		.message { grid-column: 1 / -1; }
		.calendar, .intro :global(.open-checklist) { grid-row: 1; }
		.group, .group:nth-child(2) { border: 0; padding: .875rem 0 0; border-top: 1px solid var(--border-soft); }
	}
	@container (width < 23rem) {
		.intro, .populated .intro { grid-template-columns: auto 1fr; gap: .375rem .875rem; }
		.calendar, .populated .calendar { grid-row: span 2; }
		.intro :global(.open-checklist), .populated .intro :global(.open-checklist) { grid-row: 2; grid-column: 2; }
		.message { margin-top: .5rem; }
		li { gap: .375rem; }
	}
</style>

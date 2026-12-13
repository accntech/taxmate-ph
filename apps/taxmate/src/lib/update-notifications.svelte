<script lang="ts">
	import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { ErrorState } from "#lib/components/ui/error-state/index.ts";
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { isTauri } from '@tauri-apps/api/core';
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { relaunch } from '@tauri-apps/plugin-process';
	import { check, type Update } from '@tauri-apps/plugin-updater';
	import { Button, Tooltip } from '#lib/components/ui/index.ts';
	import { glyphs } from '#lib/components/ui/glyphs.ts';
	import { loadFilingReminders, reminderDays } from '#lib/ebirforms/filing-checklist.ts';
	import { watchTaxpayerChanges } from '#lib/tauri/profile-store.ts';
	import { manilaDate, watchManilaDate } from '#lib/tax-calendar/deadline-reminders.ts';
	import { checkAndroidUpdate, getAppUpdateChannel, type AndroidUpdate, type AppUpdateChannel } from '#lib/tauri/app-updates.ts';

	type Phase = 'checking' | 'current' | 'check-error' | 'downloading' | 'download-error'
		| 'available' | 'ready' | 'installing' | 'install-error' | 'restarting' | 'restart-required';

	const statuses = {
		checking: { title: 'Checking for updates…', icon: glyphs.sync, tone: 'info' },
		current: { title: 'TaxMate PH is up to date.', icon: glyphs.checkCircle, tone: 'success' },
		'check-error': { title: 'Could not check for updates.', icon: glyphs.warningTriangle, tone: 'warn' },
		downloading: { title: 'Downloading update…', icon: glyphs.download, tone: 'info' },
		'download-error': { title: 'Could not download the update.', icon: glyphs.warningTriangle, tone: 'warn' },
		available: { title: 'Update available', icon: glyphs.download, tone: 'info' },
		ready: { title: 'Update ready to install', icon: glyphs.checkCircle, tone: 'success' },
		installing: { title: 'Installing update…', icon: glyphs.sync, tone: 'info' },
		'install-error': { title: 'Could not install the update.', icon: glyphs.warningTriangle, tone: 'warn' },
		restarting: { title: 'Restarting TaxMate PH…', icon: glyphs.refresh, tone: 'info' },
		'restart-required': { title: 'Restart required', icon: glyphs.refresh, tone: 'warn' }
	} satisfies Record<Phase, { title: string; icon: typeof glyphs.sync; tone: 'info' | 'success' | 'warn' }>;

	const deadlineDateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
	const checkInterval = 4 * 60 * 60 * 1000;
	const panelId = $props.id();
	let { restartBlocked }: { restartBlocked: boolean } = $props();
	let channel = $state<AppUpdateChannel | null>(null);
	let phase = $state<Phase>('checking');
	let version = $state('');
	let percent = $state<number>();
	let open = $state(false);
	let reminders = $state.raw<Awaited<ReturnType<typeof loadFilingReminders>>>();
	let request = 0;
	const deadlineCount = $derived(reminders?.items.length ?? 0);
	const overdueCount = $derived(reminders?.items.filter(item => item.daysUntil < 0).length ?? 0);
	let active = false;
	let interval: ReturnType<typeof setInterval> | undefined;
	let update: Update | null = null;
	let androidUpdate: AndroidUpdate | null = null;
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLElement>();
	const status = $derived(statuses[phase]);
	const updateBadge = $derived(
		phase === 'available' ? 'update available' :
		phase === 'ready' || phase === 'install-error' ? 'update ready' :
		phase === 'download-error' || phase === 'restart-required' ? 'update needs attention' : ''
	);

	const notificationLabel = $derived([
		'Notifications',
		updateBadge,
		deadlineCount && `${deadlineCount} filing ${deadlineCount === 1 ? 'deadline' : 'deadlines'}`,
		overdueCount && `${overdueCount} overdue`
	].filter(Boolean).join(', '));

	function dueLabel(daysUntil: number) {
		if (daysUntil < 0) return 'Overdue';
		if (daysUntil === 0) return 'Due today';
		if (daysUntil === 1) return 'Due tomorrow';
		return `Due in ${daysUntil} days`;
	}

	async function refreshDeadlines() {
		const current = ++request;
		try {
			const result = await loadFilingReminders(manilaDate());
			if (current === request) reminders = result;
		} catch {
			if (current === request) reminders = { items: [], failed: true };
		}
	}

	onMount(() => {
		const stopClock = watchManilaDate(refreshDeadlines);
		const stopWatching = watchTaxpayerChanges(refreshDeadlines);
		return () => {
			stopClock();
			stopWatching();
		};
	});

	onMount(() => {
		if (!isTauri()) return;
		active = true;
		void getAppUpdateChannel().then((value) => {
			if (!active || !value) return;
			channel = value;
			void checkForUpdates();
			interval = setInterval(() => {
				if (phase === 'current' || phase === 'check-error') void checkForUpdates();
			}, checkInterval);
		}).catch(() => {});
		return () => {
			active = false;
			clearInterval(interval);
			void update?.close().catch(() => {});
		};
	});

	function retryAndroidCheck() {
		if (channel === 'android' && phase === 'check-error' && !document.hidden) {
			void checkForUpdates();
		}
	}

	async function checkForUpdates() {
		phase = 'checking';
		version = '';
		try {
			if (channel === 'android') {
				androidUpdate = await checkAndroidUpdate();
				version = androidUpdate?.version ?? '';
				phase = androidUpdate ? 'available' : 'current';
				return;
			}
			const release = await check({ timeout: 15_000 });
			if (!active) {
				await release?.close();
				return;
			}
			update = release;
			if (!release) {
				phase = 'current';
				return;
			}
			version = release.version;
			await downloadUpdate();
		} catch {
			phase = 'check-error';
		}
	}

	async function downloadUpdate() {
		if (!update) return;
		phase = 'downloading';
		percent = undefined;
		let bytes = 0;
		let total = 0;
		try {
			await update.download((event) => {
				if (event.event === 'Started') total = event.data.contentLength ?? 0;
				if (event.event === 'Progress') {
					bytes += event.data.chunkLength;
					if (total > 0) percent = Math.min(100, Math.floor(bytes * 100 / total));
				}
			}, { timeout: 300_000 });
			phase = 'ready';
		} catch {
			phase = 'download-error';
		}
	}

	async function installUpdate() {
		if (!update || restartBlocked) return;
		phase = 'installing';
		try {
			await update.install();
		} catch {
			phase = 'install-error';
			return;
		}
		await restart();
	}

	async function restart() {
		phase = 'restart-required';
		if (restartBlocked) return;
		phase = 'restarting';
		try {
			await relaunch();
		} catch {
			phase = 'restart-required';
		}
	}

	let apkOpenError = $state(false);
	async function downloadApk() {
		if (!androidUpdate) return;
		apkOpenError = false;
		try {
			await openUrl(androidUpdate.url);
		} catch {
			apkOpenError = true;
		}
	}

	function dismissOutside(event: Event) {
		if (open && event.target instanceof Node &&
			!trigger?.contains(event.target) && !panel?.contains(event.target)) open = false;
	}

	function dismissOnEscape(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape') return;
		event.preventDefault();
		closePanel();
	}

	function closePanel() {
		open = false;
		trigger?.focus();
	}
</script>

<svelte:window ononline={retryAndroidCheck} onstorage={refreshDeadlines} onpointerdown={dismissOutside} onfocusin={dismissOutside} onkeydown={dismissOnEscape} />
<svelte:document onvisibilitychange={retryAndroidCheck} />

<Tooltip label="Notifications" disabled={open}>
	<button
		bind:this={trigger}
		type="button"
		class="titlebar-action notification-trigger"
		aria-label={notificationLabel}
		aria-expanded={open}
		aria-controls={open ? panelId : undefined}
		onclick={() => (open = !open)}
	>
		<glyphs.bell size={16} color="currentColor" aria-hidden="true" />
		{#if updateBadge || deadlineCount}
			<span class={['notification-dot', { 'deadline-dot': deadlineCount > 0, 'overdue-dot': overdueCount > 0 }]} aria-hidden="true"></span>
		{/if}
	</button>
</Tooltip>

{#if open}
	<section bind:this={panel} id={panelId} class="notifications" aria-labelledby={`${panelId}-title`}>
		<div class="notification-header">
			<h2 id={`${panelId}-title`}>Notifications</h2>
			<Button variant="ghost" size="icon" aria-label="Close notifications" onclick={closePanel}>
				<glyphs.closeCircle size={16} color="currentColor" aria-hidden="true" />
			</Button>
		</div>
		<div class="notification-content">
			{#if channel}
				<div class="notification-status" data-tone={status.tone}>
					<span class="status-icon" aria-hidden="true">
						<status.icon size={16} color="currentColor" />
					</span>
					<div class="status-copy" role="status">
						<div class="status-heading">
							<p class="status-title">{status.title}</p>
							{#if phase === 'downloading' && percent !== undefined}
								<span class="download-percent" aria-hidden="true">{percent}%</span>
							{/if}
						</div>
						{#if version}<p class="release-title">TaxMate PH {version}</p>{/if}
						{#if phase === 'available'}
							<p>Download the signed APK, then open it to install the update on Android.</p>
						{:else if phase === 'ready'}
							<p>{restartBlocked ? 'Save your return or wait for the current operation to finish.' : 'Save your work before restarting.'}</p>
						{:else if phase === 'install-error'}
							<p>Try again when your work is saved.</p>
						{:else if phase === 'restart-required'}
							<p>Restart TaxMate PH to use the installed update.</p>
						{/if}
					</div>
					{#if phase === 'downloading'}
						<div class="download-progress" role="progressbar" aria-label="Update download" aria-valuenow={percent}>
							<span
								class="download-progress-fill"
								style:inline-size={percent === undefined ? undefined : `${percent}%`}
							></span>
						</div>
					{/if}
				</div>
				{#if apkOpenError}<ErrorState variant="inline" description="Could not open the APK download. Try again." />{/if}
				<div class="notification-actions">
					{#if phase === 'current'}
						<Button size="sm" variant="secondary" onclick={checkForUpdates}>
							<glyphs.sync size={16} color="currentColor" aria-hidden="true" />
							Check for updates
						</Button>
					{:else if phase === 'check-error'}
						<Button size="sm" variant="secondary" onclick={checkForUpdates}>Try again</Button>
					{:else if phase === 'download-error'}
						<Button size="sm" variant="secondary" onclick={downloadUpdate}>Retry download</Button>
					{:else if phase === 'available'}
						<Button size="sm" onclick={downloadApk}>Download APK</Button>
					{:else if phase === 'ready' || phase === 'install-error'}
						<Button size="sm" onclick={installUpdate} disabled={restartBlocked}>Restart to update</Button>
					{:else if phase === 'restart-required'}
						<Button size="sm" onclick={restart} disabled={restartBlocked}>Restart TaxMate PH</Button>
					{/if}
				</div>
			{/if}
			<section class="deadline-reminders" aria-labelledby={`${panelId}-deadlines`}>
				<h3 id={`${panelId}-deadlines`}><glyphs.calendarDate size={16} color="currentColor" aria-hidden="true" /> Filing deadlines</h3>
				{#if !reminders}
					<ContentSkeleton label="Loading deadlines…" rows={2} />
				{:else if reminders.items.length}
					<ul>
						{#each reminders.items as { id, taxpayerName, code, deadline, daysUntil } (JSON.stringify([id, code, deadline]))}
							<li>
								<a href={resolve(`/ebirforms/taxpayers/[id]/checklist?year=${deadline.slice(0, 4)}`, { id })} onclick={() => (open = false)}>
									<span class="deadline-details">
										<strong data-record-text>{taxpayerName}</strong>
										<span>{code} · <time datetime={deadline}>{deadlineDateFormat.format(Date.parse(deadline))}</time></span>
									</span>
									<span class={['deadline-due', { 'due-today': daysUntil === 0, overdue: daysUntil < 0 }]}>{dueLabel(daysUntil)}</span>
									<glyphs.chevronRight size={14} color="currentColor" aria-hidden="true" />
								</a>
							</li>
						{/each}
					</ul>
				{:else if !reminders.failed}
					<p class="deadline-message">No taxpayer filings are overdue or due in the next {reminderDays} days.</p>
				{/if}
				{#if reminders?.failed}
					<ErrorState variant="inline" description="Could not load all filing deadlines." onRetry={refreshDeadlines} />
				{/if}
			</section>
		</div>
	</section>
{/if}

<style>
	.notification-trigger {
		position: relative;
	}

	.notification-dot {
		position: absolute;
		inset: 0;
		margin: auto;
		translate: 6px -6px;
		width: 8px;
		height: 8px;
		border: 1px solid var(--bg);
		border-radius: 50%;
		background: var(--accent);
	}

	.deadline-dot {
		background: var(--warn);
	}

	.overdue-dot {
		background: var(--danger);
	}

	@media (prefers-reduced-motion: no-preference) {
		.notification-dot::after {
			content: '';
			position: absolute;
			inset: 0;
			border-radius: inherit;
			background: inherit;
			pointer-events: none;
			animation: notification-pulse var(--animate-pulse-soft-duration) ease-out infinite;
		}
	}

	@keyframes notification-pulse {
		from { transform: scale(1); opacity: 0.55; }
		65%, to { transform: scale(2.4); opacity: 0; }
	}

	.notifications {
		--notification-width: 22rem;
		position: absolute;
		inset-block-start: calc(100% + 8px);
		inset-inline-end: clamp(12px, calc(var(--desktop-titlebar-right-inset, 0px) + 16px), 100vw - var(--notification-width) - 12px);
		inline-size: min(var(--notification-width), calc(100vw - 24px));
		max-block-size: calc(100dvh - var(--desktop-titlebar-height, 35px) - 20px);
		overflow: auto;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius-panel) + 4px);
		background: var(--bg-elev);
		box-shadow: var(--shadow-ui-md);
		color: var(--fg);
		font-size: 13px;
	}

	.notification-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px 8px 16px;
	}

	.notifications h2 {
		font-size: 14px;
		font-weight: 600;
	}

	.notification-content {
		display: grid;
		gap: 12px;
		padding: 0 12px 12px;
	}

	.deadline-reminders h3 {
		display: flex;
		align-items: center;
		gap: 7px;
		margin: 0;
		padding: 4px;
		font-size: 13px;
		font-weight: 650;
	}

	.deadline-reminders ul {
		--deadline-row-corner-radius: calc(var(--radius-panel) - 1px);
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-panel);
	}

	.deadline-reminders li + li {
		border-block-start: 1px solid var(--border-soft);
	}

	.deadline-reminders li a {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 8px;
		padding: 8px 10px;
		color: var(--fg);
		text-decoration: none;
	}

	.deadline-reminders li:first-child a {
		border-start-start-radius: var(--deadline-row-corner-radius);
		border-start-end-radius: var(--deadline-row-corner-radius);
	}

	.deadline-reminders li:last-child a {
		border-end-start-radius: var(--deadline-row-corner-radius);
		border-end-end-radius: var(--deadline-row-corner-radius);
	}

	.deadline-reminders li a:hover { background: var(--bg-hover); }
	.deadline-reminders a:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
	.deadline-details { display: grid; gap: 2px; overflow-wrap: anywhere; }
	.deadline-details strong { color: var(--fg); font-size: 13px; font-weight: 600; }
	.deadline-details, .deadline-message, .deadline-due { color: var(--fg-muted); font-size: 12px; }
	.deadline-message { margin: 4px; line-height: 1.5; }
	.deadline-details time, .deadline-due { white-space: nowrap; }
	.deadline-due.due-today, .deadline-due.overdue {
		padding: 2px 6px;
		border-radius: var(--radius-field);
		background: var(--warn-soft);
		color: var(--warn);
		font-weight: 650;
	}

	.deadline-due.overdue {
		background: var(--danger-soft);
		color: var(--danger);
	}

	.notification-status {
		--status-color: var(--info);
		--status-surface: var(--info-soft);
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
		gap: 10px 12px;
		padding: 12px;
		border-radius: var(--radius-panel);
		background: var(--status-surface);
	}

	.notification-status[data-tone='success'] {
		--status-color: var(--success);
		--status-surface: var(--success-soft);
	}

	.notification-status[data-tone='warn'] {
		--status-color: var(--warn);
		--status-surface: var(--warn-soft);
	}

	.status-icon {
		display: grid;
		place-items: center;
		inline-size: 32px;
		block-size: 32px;
		border-radius: var(--radius-field);
		background: color-mix(in oklch, var(--status-color) 12%, transparent);
		color: var(--status-color);
	}

	.status-copy {
		display: grid;
		gap: 4px;
		align-self: center;
		color: var(--fg-muted);
		line-height: 1.45;
		overflow-wrap: anywhere;
	}

	.status-title {
		color: var(--fg);
		font-size: 14px;
		font-weight: 600;
	}

	.status-heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}

	.download-percent {
		color: var(--status-color);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.release-title {
		font-size: 12px;
		font-weight: 500;
	}


	.notification-actions {
		display: flex;
		justify-content: flex-end;
	}

	.notification-actions:empty {
		display: none;
	}

	.download-progress {
		grid-column: 1 / -1;
		block-size: calc(var(--spacing) * 1.5);
		overflow: hidden;
		border-radius: 9999px;
		background-color: color-mix(in srgb, var(--status-color) 22%, var(--status-surface));
	}

	.download-progress-fill {
		display: block;
		block-size: 100%;
		border-radius: inherit;
		background-color: var(--status-color);
	}

	.download-progress:not([aria-valuenow]) .download-progress-fill {
		inline-size: 40%;
		animation: download-activity 1.4s ease-in-out infinite;
	}

	@keyframes download-activity {
		from { transform: translateX(-100%); }
		to { transform: translateX(250%); }
	}

	@media (prefers-reduced-motion: reduce) {
		.download-progress:not([aria-valuenow]) .download-progress-fill {
			animation: none;
			margin-inline: auto;
		}
	}
</style>

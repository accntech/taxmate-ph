<script lang="ts">
	import { onMount } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { relaunch } from '@tauri-apps/plugin-process';
	import { check, type Update } from '@tauri-apps/plugin-updater';
	import { Button } from '$lib/components/ui';
	import { glyphs } from '$lib/components/ui/glyphs';
	import { checkAndroidUpdate, getAppUpdateChannel, type AndroidUpdate, type AppUpdateChannel } from '$lib/tauri/app-updates';

	type Phase = 'checking' | 'current' | 'check-error' | 'downloading' | 'download-error'
		| 'available' | 'ready' | 'installing' | 'install-error' | 'restarting' | 'restart-required';

	const checkInterval = 4 * 60 * 60 * 1000;
	const panelId = $props.id();
	let { restartBlocked }: { restartBlocked: boolean } = $props();
	let channel = $state<AppUpdateChannel | null>(null);
	let phase = $state<Phase>('checking');
	let version = $state('');
	let percent = $state<number>();
	let open = $state(false);
	let active = false;
	let interval: ReturnType<typeof setInterval> | undefined;
	let update: Update | null = null;
	let androidUpdate: AndroidUpdate | null = null;
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLElement>();
	const badge = $derived(
		phase === 'available' ? 'update available' :
		phase === 'ready' || phase === 'install-error' ? 'update ready' :
		phase === 'download-error' || phase === 'restart-required' ? 'update needs attention' : ''
	);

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

	async function checkForUpdates() {
		phase = 'checking';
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
		open = false;
		trigger?.focus();
	}
</script>

<svelte:window onpointerdown={dismissOutside} onfocusin={dismissOutside} onkeydown={dismissOnEscape} />

{#if channel}
	<button
		bind:this={trigger}
		type="button"
		class="titlebar-action notification-trigger"
		title={open ? undefined : 'Notifications'}
		aria-label={badge ? `Notifications, ${badge}` : 'Notifications'}
		aria-expanded={open}
		aria-controls={open ? panelId : undefined}
		onclick={() => (open = !open)}
	>
		<glyphs.bell size={16} color="currentColor" aria-hidden="true" />
		{#if badge}<span class="notification-dot" aria-hidden="true"></span>{/if}
	</button>

	{#if open}
		<section bind:this={panel} id={panelId} class="notifications" aria-labelledby={`${panelId}-title`}>
			<h2 id={`${panelId}-title`}>Notifications</h2>
			<div class="notification-content">
				<div role="status">
					{#if version}<p class="release-title">TaxMate PH {version}</p>{/if}
					{#if phase === 'checking'}
						<p>Checking for updates…</p>
					{:else if phase === 'current'}
						<p>TaxMate PH is up to date.</p>
					{:else if phase === 'check-error'}
						<p>Could not check for updates.</p>
					{:else if phase === 'downloading'}
						<p>Downloading update…{percent === undefined ? '' : ` ${percent}%`}</p>
					{:else if phase === 'download-error'}
						<p>Could not download the update.</p>
					{:else if phase === 'available'}
						<p>Download the signed APK, then open it to install the update on Android.</p>
					{:else if phase === 'ready'}
						<p>{restartBlocked ? 'Save your return or wait for the current operation to finish.' : 'Ready to install. Save your work before restarting.'}</p>
					{:else if phase === 'installing'}
						<p>Installing update…</p>
					{:else if phase === 'install-error'}
						<p>Could not install the update. Try again when your work is saved.</p>
					{:else if phase === 'restarting'}
						<p>Restarting TaxMate PH…</p>
					{:else}
						<p>Update installed. Restart TaxMate PH to use it.</p>
					{/if}
					{#if apkOpenError}<p>Could not open the APK download. Try again.</p>{/if}
				</div>
				{#if phase === 'downloading'}
					<progress max="100" value={percent} aria-label="Update download"></progress>
				{:else if phase === 'current'}
					<Button size="sm" variant="secondary" onclick={checkForUpdates}>Check for updates</Button>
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
		</section>
	{/if}
{/if}

<style>
	.notification-trigger {
		position: relative;
	}

	.notification-dot {
		position: absolute;
		inset: 2px 2px auto auto;
		width: 8px;
		height: 8px;
		border: 1px solid var(--bg);
		border-radius: 50%;
		background: var(--accent);
	}

	.notifications {
		position: absolute;
		inset: calc(100% + 4px) clamp(12px, calc(var(--desktop-titlebar-right-inset, 0px) + 16px), 100vw - 332px) auto auto;
		width: min(320px, calc(100vw - 24px));
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-elev);
		box-shadow: var(--shadow-ui-md);
		color: var(--fg);
		font-size: 13px;
	}

	.notifications h2 {
		padding: 10px 12px;
		border-bottom: 1px solid var(--border);
		font-size: inherit;
		font-weight: 600;
	}

	.notification-content {
		display: grid;
		justify-items: start;
		gap: 10px;
		padding: 12px;
		color: var(--fg-muted);
	}

	.release-title {
		margin-bottom: 4px;
		color: var(--fg);
		font-weight: 600;
	}

	progress {
		width: 100%;
		accent-color: var(--accent);
	}
</style>

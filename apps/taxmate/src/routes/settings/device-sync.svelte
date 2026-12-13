<script lang="ts">
	import { onDestroy } from 'svelte';
	import makeQr from 'qrcode-generator';
	import SyncReview from '#lib/ebirforms/sync-review.svelte';
	import DeviceSyncCamera from './device-sync-camera.svelte';
	import DeviceSyncInvitation from './device-sync-invitation.svelte';
	import { Badge, Button, Dialog } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { deviceSync, syncSummary, type Device, type DeviceSyncAction, type DeviceSyncStatus } from '#lib/tauri/device-sync.ts';
	import { formatNativeError } from '#lib/tauri/format-native-error.ts';
	import CheckCircle from '@solar-icons/svelte/linear/check-circle';
	import LinkRound from '@solar-icons/svelte/linear/link-round';
	import MonitorSmartphone from '@solar-icons/svelte/linear/monitor-smartphone';
	import Radar2 from '@solar-icons/svelte/linear/radar-2';
	import Refresh from '@solar-icons/svelte/linear/refresh';
	import ShieldCheck from '@solar-icons/svelte/linear/shield-check';

	let open = $state(false);
	let status = $state.raw<DeviceSyncStatus | null>(null);
	let reconnectPeer = $state.raw<Device | null>(null);
	let busy = $state(false);
	let error = $state('');
	let updateTimer: ReturnType<typeof setTimeout> | undefined;
	let queue = Promise.resolve();
	let view = 0;
	const phase = $derived(status?.phase ?? 'idle');
	const invitation = $derived(phase === 'idle' ? status?.invitation : null);
	const qr = $derived.by(() => {
		if (!invitation) return '';
		const code = makeQr(0, 'M');
		code.addData(invitation, 'Byte');
		code.make();
		return code.createDataURL(6, 24);
	});

	let qrTrigger: string | undefined;
	let scanQr = $state<((data: string) => void) | null>(null);

	function startScan(event: MouseEvent) {
		if (!event.isTrusted || busy) return;
		error = '';
		qrTrigger = 'sync-scan-qr';
		scanQr = (data) => void act(event, 'scanQr', data);
	}

	function stopScan(message = '') {
		scanQr = null;
		error = message;
	}

	$effect(() => {
		if (!open || phase !== 'idle') {
			qrTrigger = undefined;
			return;
		}
		if (busy) return;
		if (invitation || scanQr) {
			document.getElementById('sync-qr-back')?.focus();
		} else if (qrTrigger) {
			document.getElementById(qrTrigger)?.focus();
			qrTrigger = undefined;
		}
	});

	const discoveryError = $derived(/network access|device discovery|network discovery/.test(status?.error ?? ''));
	const code = $derived(status?.code?.replace(/^(\d{3})(\d{3})$/, '$1 $2'));
	const hasActivity = $derived(
		Boolean(
			$syncSummary &&
				($syncSummary.sent ||
					$syncSummary.received ||
					$syncSummary.pending ||
					$syncSummary.skipped ||
					$syncSummary.reviews.length)
		)
	);

	function request(action: DeviceSyncAction, id?: string, target?: string) {
		const result = queue.then(() => deviceSync(action, id, target));
		queue = result.then(() => {}, () => {});
		return result;
	}

	async function update(action: DeviceSyncAction, id?: string, target?: string) {
		const currentView = view;
		try {
			const next = await request(action, id, target);
			if (currentView !== view || !open) return;
			if (next.phase !== 'idle' || next.invitation) scanQr = null;
			status = next;
		} catch (cause) {
			if (currentView === view && open) error = formatNativeError(cause);
		}
	}

	function poll(currentView: number) {
		updateTimer = setTimeout(async () => {
			if (!open || currentView !== view) return;
			if (!busy) await update('status');
			if (open && currentView === view) poll(currentView);
		}, 600);
	}

	function show(event: MouseEvent) {
		if (!event.isTrusted || open) return;
		open = true;
		view += 1;
		busy = false;
		void act(event, 'open');
	}

	function close() {
		if (!open) return;
		open = false;
		view += 1;
		status = null;
		scanQr = null;
		reconnectPeer = null;
		clearTimeout(updateTimer);
		void request('close').catch(() => {});
	}

	async function act(event: MouseEvent, action: DeviceSyncAction, id?: string, target?: string) {
		if (!event.isTrusted || busy) return;
		if (action === 'showQr') qrTrigger = `sync-show-${id}`;
		const currentView = view;
		busy = true;
		error = '';
		await update(action, id, target);
		if (currentView !== view) return;
		if (action === 'scanQr') scanQr = null;
		busy = false;
		if (action === 'open' && status) {
			clearTimeout(updateTimer);
			poll(currentView);
		}
	}

	function chooseReconnect(event: MouseEvent, peer: Device) {
		if (!event.isTrusted || busy || !status) return;
		if (status.peers.length === 1) {
			void act(event, 'reconnect', peer.id, status.peers[0].id);
		} else {
			reconnectPeer = peer;
		}
	}

	function connectToNearby(event: MouseEvent, target: string) {
		if (!event.isTrusted || busy || !reconnectPeer) return;
		const { id } = reconnectPeer;
		reconnectPeer = null;
		void act(event, 'reconnect', id, target);
	}

	onDestroy(close);
</script>

<Button variant="secondary" onclick={show}>
	<MonitorSmartphone size={16} color="currentColor" aria-hidden="true" />
	Sync devices
</Button>

<Dialog
	{open}
	onOpenChange={(next) => { if (!next) close(); }}
	size="md"
	title={scanQr ? 'Scan QR code' : invitation ? 'Pair with QR code' : 'Sync devices'}
	description={scanQr
		? 'Point your camera at the QR code on the other device. Then compare the codes on both screens.'
		: invitation
			? 'Open Sync devices on the other device and choose Scan QR code. Then compare the codes on both screens.'
			: 'Both devices must approve sharing taxpayer profiles, supported saved drafts, unfiled final returns and filing history.'}
>
	<div class="device-sync" data-agent-hidden>
		{#if !scanQr && (error || status?.error)}
			<ErrorState variant="inline" description={error || status?.error || ''} />
		{/if}

		{#if !status && busy}
			<section class="sync-card status-card">
				<span class="status-icon" aria-hidden="true">
					<Radar2 size={18} color="currentColor" />
				</span>
				<p class="status-text" role="status">Starting discovery…</p>
			</section>
		{:else if !status}
			<section class="sync-card status-card">
				<p class="empty-note">Discovery could not start. Check local network access and try again.</p>
				<Button variant="secondary" size="sm" onclick={(event) => act(event, 'open')}>Retry discovery</Button>
			</section>
		{:else if qr || scanQr}
			<div class="qr-showcase">
				{#if scanQr}
					{#if busy}
						<p role="status">Checking QR code…</p>
					{:else}
						<DeviceSyncCamera onScan={scanQr} onError={stopScan} />
					{/if}
				{:else}
					<img class="qr" src={qr} alt="TaxMate pairing invitation QR code" data-agent-hidden />
					{#if status.visibilityRemaining != null}
						<p class="qr-countdown">Invitation expires in {status.visibilityRemaining} seconds.</p>
					{/if}
				{/if}
				<Button id="sync-qr-back" variant="secondary" disabled={busy} onclick={(event) => scanQr ? stopScan() : act(event, 'hideQr')}>
					Back to sync options
				</Button>
			</div>
		{:else if phase === 'confirm' && status.session}
			<section class="sync-card comparison">
				<div class="sync-card-title">
					<span class="section-icon" aria-hidden="true">
						<ShieldCheck size={16} color="currentColor" />
					</span>
					<p class="confirm-heading">Pairing request from <strong>{status.peer || 'a nearby device'}</strong></p>
				</div>

				{#if code}
					<div class="code-box">
						<p class="code-prompt">Do the codes match?</p>
						<p class="comparison-code" data-agent-hidden>{code}</p>
						<p class="code-hint">Compare every digit on both screens. Confirm on both devices if all digits match.</p>
					</div>
				{:else}
					<p class="muted-copy">Accept the connection from this paired device?</p>
				{/if}

				<div class="scope-details">
					<p>Both devices will share eligible eBIRForms profiles, saved drafts, unfiled final returns and their synced versions, including archived and deleted records since sync was enabled.</p>
					<p>TaxMate can combine independent changes to Form 1601-EQ drafts. For other forms, review conflicting copies together.</p>
					<p>Sync includes filing status, supported history, available validated filing XML, payment records and corrections. It also includes manual TIN Library entries and supported VAT Relief listings. Alphalist data, passwords and app settings stay on this device.</p>
					{#if $syncSummary?.profiles != null}
						<p class="scope-count">This device has {$syncSummary.profiles} eligible profiles and {$syncSummary.drafts} saved returns. {$syncSummary.skipped} records are excluded.</p>
					{/if}
				</div>

				<div class="actions confirm-actions">
					<Button variant="secondary" disabled={busy} onclick={(event) => act(event, 'cancel', status?.session ?? undefined)}>Cancel</Button>
					<Button disabled={busy} onclick={(event) => act(event, 'confirm', status?.session ?? undefined)}>
						{code ? 'Codes match' : 'Accept connection'}
					</Button>
				</div>
			</section>
		{:else if phase === 'waiting' || phase === 'connecting'}
			<section class="sync-card status-card">
				<div class="status-row">
					<span class="status-icon" aria-hidden="true">
						<Radar2 size={18} color="currentColor" />
					</span>
					<p class="status-text" role="status">
						{phase === 'waiting' ? 'Waiting for the other device to confirm.' : 'Connecting to the other device…'}
					</p>
				</div>
				<Button variant="secondary" size="sm" disabled={busy || !status.session} onclick={(event) => act(event, 'cancel', status?.session ?? undefined)}>Cancel</Button>
			</section>
		{:else if phase === 'connected'}
			<section class="sync-card connected-card">
				<div class="connected-row">
					<span class="connected-icon" aria-hidden="true">
						<CheckCircle size={18} color="currentColor" />
					</span>
					<div class="connected-copy">
						<p class="connected-title" role="status">Connected to {status.peer || 'your paired device'}.</p>
						<p class="connected-status" role="status">
							{$syncSummary?.synced ? ($syncSummary.reviews.length ? 'Changes received · Needs review' : 'Synced') : 'Syncing saved records…'}
						</p>
					</div>
					<Button variant="secondary" size="sm" disabled={busy || !status.session} onclick={(event) => act(event, 'disconnect', status?.session ?? undefined)}>Disconnect</Button>
				</div>
			</section>
		{:else if reconnectPeer}
			<section class="sync-card" aria-label="Choose a visible device">
				<div class="sync-card-head">
					<div class="sync-card-title">
						<span class="section-icon" aria-hidden="true">
							<LinkRound size={16} color="currentColor" />
						</span>
						<h3>Connect to {reconnectPeer.label}</h3>
					</div>
					<Button variant="ghost" size="sm" onclick={() => { reconnectPeer = null; }}>Cancel</Button>
				</div>
				{#if status.peers.length}
					<p class="muted-copy">Choose the label shown on the other device.</p>
					<ul class="device-rows">
						{#each status.peers as peer (peer.id)}
							<li>
								<span class="device-name">
									<MonitorSmartphone size={15} color="currentColor" aria-hidden="true" />
									<span>{peer.label}</span>
								</span>
								<Button
									size="sm"
									disabled={busy}
									aria-label={`Connect to ${peer.label}`}
									onclick={(event) => connectToNearby(event, peer.id)}
								>Connect</Button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="empty-note" role="status">On the other device, open Sync devices and choose Make discoverable.</p>
				{/if}
			</section>
		{:else}
			<section class="sync-card" aria-label="Nearby devices">
				<div class="sync-card-head">
					<div class="sync-card-title">
						<span class="section-icon" aria-hidden="true">
							<Radar2 size={16} color="currentColor" />
						</span>
						<h3>Nearby devices</h3>
					</div>
					<Button variant="ghost" size="sm" disabled={busy} onclick={(event) => act(event, 'status')}>
						<Refresh size={14} color="currentColor" aria-hidden="true" />
						Refresh
					</Button>
				</div>

				{#if discoveryError}
					<div class="visibility-bar">
						<p class="muted-copy">Nearby discovery is unavailable.</p>
						<Button variant="secondary" size="sm" disabled={busy} onclick={(event) => act(event, 'open')}>Retry discovery</Button>
					</div>
				{:else if status.label}
					<div class="visibility-bar visibility-active">
						<div class="visibility-copy">
							<p class="visibility-title" role="status">
								<span class="live-dot" aria-hidden="true"></span>
								<span>This device is visible as <strong>{status.label}</strong>.</span>
							</p>
							{#if status.visibilityRemaining != null}
								<p class="visibility-countdown">Visibility ends in {status.visibilityRemaining} s.</p>
							{/if}
						</div>
						<Button variant="secondary" size="sm" disabled={busy} onclick={(event) => act(event, 'stopAdvertising')}>Stop discovery</Button>
					</div>
				{:else}
					<div class="visibility-bar">
						<p class="muted-copy">Hidden from nearby devices</p>
						<Button size="sm" disabled={busy} onclick={(event) => act(event, 'advertise')}>Make discoverable</Button>
					</div>
				{/if}

				{#if status.peers.length}
					<ul class="device-rows">
						{#each status.peers as peer (peer.id)}
							<li>
								<span class="device-name">
									<MonitorSmartphone size={15} color="currentColor" aria-hidden="true" />
									<span>{peer.label}</span>
								</span>
								<Button size="sm" disabled={busy} aria-label={`Pair with ${peer.label}`} onclick={(event) => act(event, 'pair', peer.id)}>Pair</Button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="empty-note" role="status">No devices found. On the other device, open Sync devices and choose Make discoverable.</p>
				{/if}
			</section>

			<DeviceSyncInvitation {status} {busy} {act} onScan={startScan} />

			{#if status.trusted.length}
				<section class="sync-card" aria-label="Paired devices">
					<div class="sync-card-head">
						<div class="sync-card-title">
							<span class="section-icon" aria-hidden="true">
								<LinkRound size={16} color="currentColor" />
							</span>
							<h3>Paired devices</h3>
						</div>
						<Badge size="sm">{status.trusted.length}</Badge>
					</div>
					<ul class="device-rows">
						{#each status.trusted as peer (peer.id)}
							<li>
								<span class="device-name">
									<MonitorSmartphone size={15} color="currentColor" aria-hidden="true" />
									<span>{peer.label}</span>
								</span>
								<div class="actions">
									<Button size="sm" disabled={busy} aria-label={`Connect to ${peer.label}`} onclick={(event) => chooseReconnect(event, peer)}>Connect</Button>
									<Button size="sm" variant="ghost" disabled={busy} aria-label={`Forget ${peer.label}`} onclick={(event) => act(event, 'forget', peer.id)}>Forget</Button>
								</div>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}

		{#if !invitation && !scanQr && $syncSummary}
			{#if $syncSummary.error}
				<ErrorState variant="inline" description={$syncSummary.error} />
			{/if}
			{#if hasActivity}
				<section class="sync-card" aria-label="Sync activity">
					<div class="sync-card-head">
						<h3 class="activity-title">Sync activity</h3>
					</div>
					<ul class="activity-grid">
						<li class="activity-tile">
							<span class="activity-label">Sent</span>
							<strong class="activity-value">{$syncSummary.sent}</strong>
						</li>
						<li class="activity-tile">
							<span class="activity-label">Received</span>
							<strong class="activity-value">{$syncSummary.received}</strong>
						</li>
						<li class="activity-tile">
							<span class="activity-label">Skipped</span>
							<strong class="activity-value">{$syncSummary.skipped}</strong>
						</li>
						<li class={['activity-tile', $syncSummary.reviews.length > 0 && 'activity-warn']}>
							<span class="activity-label">Needs review</span>
							<strong class="activity-value">{$syncSummary.reviews.length}</strong>
						</li>
						<li class="activity-tile activity-wide">
							<span class="activity-label">Saved locally, awaiting sync</span>
							<strong class="activity-value">{$syncSummary.pending}</strong>
						</li>
					</ul>
					<SyncReview reviews={$syncSummary.reviews} />
				</section>
			{/if}
		{/if}
	</div>
</Dialog>

<style>
	.device-sync {
		display: grid;
		gap: 0.875rem;
		width: 100%;
	}

	.qr-showcase {
		display: grid;
		justify-items: center;
		gap: 0.875rem;
	}

	.qr {
		display: block;
		inline-size: min(100%, 16rem, 48dvh);
		aspect-ratio: 1;
		background: white;
		image-rendering: pixelated;
	}

	.qr-countdown {
		margin: 0;
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
		color: var(--fg-muted);
	}

	.sync-card {
		display: grid;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-panel);
		background: var(--bg-elev-2);
	}

	.sync-card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.sync-card-title {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.sync-card h3,
	.activity-title {
		margin: 0;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		color: var(--fg);
	}

	.section-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: var(--radius-field);
		background: var(--accent-soft);
		color: var(--accent);
	}

	.visibility-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.625rem;
		padding: 0.625rem 0.75rem;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-field);
		background: var(--bg-elev);
	}

	.visibility-active {
		border-color: color-mix(in oklch, var(--accent) 32%, var(--border-soft));
		background: var(--accent-soft);
	}

	.visibility-copy {
		display: grid;
		gap: 0.125rem;
		min-width: 0;
	}

	.visibility-title {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		font-size: 0.8125rem;
		line-height: 1.4;
		color: var(--fg);
	}

	.live-dot {
		flex: none;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 999px;
		background: var(--accent);
	}

	.visibility-countdown {
		margin: 0;
		padding-inline-start: 1rem;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--fg-muted);
	}

	.muted-copy,
	.empty-note {
		margin: 0;
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--fg-muted);
	}

	.device-rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-field);
		background: var(--bg-elev);
		overflow: hidden;
	}

	.device-rows li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.625rem 0.75rem;
		overflow-wrap: anywhere;
	}

	.device-rows li + li {
		border-top: 1px solid var(--border-soft);
	}

	.device-name {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--fg);
	}

	.device-name :global(svg) {
		flex: none;
		color: var(--fg-muted);
	}

	.actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.status-card {
		justify-items: start;
	}

	.status-row {
		display: flex;
		align-items: center;
		gap: 0.625rem;
	}

	.status-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 2rem;
		height: 2rem;
		border-radius: var(--radius-field);
		background: var(--accent-soft);
		color: var(--accent);
	}

	.status-text {
		margin: 0;
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--fg);
	}

	.connected-card {
		border-color: color-mix(in oklch, var(--success) 32%, var(--border-soft));
		background: var(--success-soft);
	}

	.connected-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.connected-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 2rem;
		height: 2rem;
		border-radius: var(--radius-field);
		background: color-mix(in oklch, var(--success) 16%, transparent);
		color: var(--success);
	}

	.connected-copy {
		display: grid;
		gap: 0.125rem;
		flex: 1 1 11rem;
		min-width: 0;
	}

	.connected-title {
		margin: 0;
		font-size: 0.875rem;
		font-weight: 600;
		color: var(--fg);
	}

	.connected-status {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--fg-muted);
	}

	.confirm-heading {
		margin: 0;
		font-size: 0.875rem;
		color: var(--fg);
	}

	.code-box {
		display: grid;
		gap: 0.375rem;
		justify-items: center;
		text-align: center;
		padding: 0.875rem 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-field);
		background: var(--bg-elev);
	}

	.code-prompt {
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--fg-muted);
	}

	.comparison-code {
		margin: 0;
		font: 600 2rem/1.3 var(--font-mono);
		letter-spacing: 0.1em;
		font-variant-numeric: tabular-nums;
		color: var(--fg);
	}

	.code-hint {
		margin: 0;
		max-width: 34ch;
		font-size: 0.75rem;
		line-height: 1.45;
		color: var(--fg-muted);
	}

	.scope-details {
		display: grid;
		gap: 0.5rem;
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--fg-muted);
	}

	.scope-details p {
		margin: 0;
	}

	.scope-count {
		font-weight: 500;
		color: var(--fg);
	}

	.confirm-actions {
		justify-content: flex-end;
		padding-top: 0.25rem;
	}

	.activity-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.activity-tile {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-field);
		background: var(--bg-elev);
	}

	.activity-wide {
		grid-column: 1 / -1;
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.activity-label {
		font-size: 0.75rem;
		line-height: 1.35;
		color: var(--fg-muted);
	}

	.activity-value {
		font-family: var(--font-mono);
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.3;
		font-variant-numeric: tabular-nums;
		color: var(--fg);
	}

	.activity-warn {
		border-color: color-mix(in oklch, var(--warn) 38%, var(--border-soft));
		background: var(--warn-soft);
	}

	.activity-warn .activity-value {
		color: var(--warn);
	}
</style>

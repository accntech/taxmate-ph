<script lang="ts">
	import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { onDestroy, tick } from 'svelte';
	import makeQr from 'qrcode-generator';
	import SyncReview from '#lib/ebirforms/sync-review.svelte';
	import DeviceSyncCamera from './device-sync-camera.svelte';
	import DeviceSyncInvitation from './device-sync-invitation.svelte';
	import { Button, Dialog, Menu, MenuItem } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { deviceSync, syncSummary, watchPairing, type Device, type DeviceSyncAction, type DeviceSyncStatus } from '#lib/tauri/device-sync.ts';
	import { formatNativeError } from '#lib/tauri/format-native-error.ts';
	import AddCircle from '@solar-icons/svelte/linear/add-circle';
	import ChevronDown from '@solar-icons/svelte/linear/alt-arrow-down';
	import ChevronLeft from '@solar-icons/svelte/linear/alt-arrow-left';
	import ChevronRight from '@solar-icons/svelte/linear/alt-arrow-right';
	import CheckCircle from '@solar-icons/svelte/linear/check-circle';
	import MenuDots from '@solar-icons/svelte/linear/menu-dots';
	import MonitorSmartphone from '@solar-icons/svelte/linear/monitor-smartphone';
	import Radar2 from '@solar-icons/svelte/linear/radar-2';

	type Screen = 'overview' | 'add' | 'nearby';

	function pairingPhase(value: DeviceSyncStatus | null) {
		// With per-device rows, an established connection can coexist with pairing.
		if (value?.connections && (value.phase === 'connected' || value.phase === 'reconnecting')) return 'idle';
		return value?.phase ?? 'idle';
	}

	let open = $state(false);
	let screen = $state<Screen>('overview');
	let status = $state.raw<DeviceSyncStatus | null>(null);
	let reconnectPeer = $state.raw<Device | null>(null);
	let forgetPeer = $state.raw<Device | null>(null);
	let busy = $state(false);
	let error = $state('');
	let stopWatching: (() => void) | undefined;
	let secondsLeft = $state(0);
	let countdown: ReturnType<typeof setInterval> | undefined;
	let generation = 0;
	let qrTrigger: string | undefined;
	let scanQr = $state<((data: string) => void) | null>(null);
	let showQrAlternatives = $state(false);

	const phase = $derived(pairingPhase(status));
	const pairedDevices = $derived(status?.trusted.map((device) => ({
		device,
		connection: status?.connections?.find(({ id }) => id === device.id)
	})) ?? []);
	const invitation = $derived(phase === 'idle' ? status?.invitation : null);
	const qr = $derived.by(() => {
		if (!invitation) return '';
		const code = makeQr(0, 'M');
		code.addData(invitation, 'Byte');
		code.make();
		return code.createDataURL(6, 24);
	});
	const discoveryError = $derived(/network access|device discovery|network discovery|connect to Wi-Fi/i.test(status?.error ?? ''));
	const code = $derived(status?.code?.replace(/^(\d{3})(\d{3})$/, '$1 $2'));
	const reviewCount = $derived($syncSummary?.reviews.length ?? 0);
	const summaryError = $derived($syncSummary?.error ?? '');
	const hasActivity = $derived(
		Boolean($syncSummary && ($syncSummary.sent || $syncSummary.received ||
			$syncSummary.pending || $syncSummary.skipped || reviewCount || summaryError))
	);
	const waitingForConnection = $derived(status?.connections?.some(({ phase }) => phase === 'reconnecting'));
	const onOverview = $derived(screen === 'overview' && pairedDevices.length > 0);
	const title = $derived.by(() => {
		if (scanQr) return 'Scan QR code';
		if (invitation) return 'Pair with QR code';
		if (reconnectPeer) return 'Connect to ' + reconnectPeer.label;
		if (forgetPeer) return 'Forget device';
		if (phase === 'idle' && screen === 'nearby') return 'Nearby devices';
		if (phase === 'idle' && screen === 'add' && pairedDevices.length) return 'Add device';
		return 'Sync devices';
	});
	const description = $derived.by(() => {
		if (scanQr) return 'Point your camera at the QR code on the other device.';
		if (invitation) return 'On the other device, open Sync devices and choose Scan QR code. If you see paired devices, choose Add device first.';
		if (phase === 'idle' && screen === 'nearby' && !reconnectPeer) return 'Find another device on the same network.';
		return undefined;
	});

	async function update(action: DeviceSyncAction, id?: string, target?: string) {
		const current = generation;
		try {
			if (action === 'open' && !stopWatching) {
				const stop = await watchPairing(async () => {
					if (stopWatching && open && current === generation) await update('status');
				});
				if (!open || current !== generation) return stop();
				stopWatching = stop;
			}
			const next = await deviceSync(action, id, target);
			if (current !== generation || !open || (action === 'status' && !status)) return;
			if (pairingPhase(next) !== 'idle') {
				scanQr = null;
				reconnectPeer = null;
				forgetPeer = null;
			}
			if (next.invitation) scanQr = null;
			if (forgetPeer && (!next.trusted.some(({ id }) => id === forgetPeer?.id) || next.connections?.some(({ id }) => id === forgetPeer?.id))) {
				forgetPeer = null;
			}
			const completed = next.connections?.some(({ session }) =>
				!status?.connections?.some((connection) => connection.session === session)
			);
			if (completed || (!next.connections && next.phase === 'connected')) {
				screen = 'overview';
				reconnectPeer = null;
			}
			status = next;
			showCountdown(next.visibilityRemaining);
		} catch (cause) {
			if (current !== generation || !open) return;
			if (action === 'open' && !status) {
				stopWatching?.();
				stopWatching = undefined;
			}
			error = formatNativeError(cause);
		}
	}

	// Display only. Native expiry ends the invitation and sends a pairing event.
	function showCountdown(seconds?: number | null) {
		clearInterval(countdown);
		secondsLeft = seconds ?? 0;
		if (!seconds) return;
		const expires = Date.now() + seconds * 1000;
		countdown = setInterval(() => {
			secondsLeft = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
			if (!secondsLeft) clearInterval(countdown);
		}, 1000);
	}

	function show(event: MouseEvent) {
		if (!event.isTrusted || open) return;
		open = true;
		generation += 1;
		busy = false;
		void act(event, 'open');
	}

	function close() {
		if (!open) return;
		open = false;
		generation += 1;
		status = null;
		scanQr = null;
		qrTrigger = undefined;
		reconnectPeer = null;
		forgetPeer = null;
		screen = 'overview';
		showQrAlternatives = false;
		stopWatching?.();
		stopWatching = undefined;
		clearInterval(countdown);
		void deviceSync('close').catch(() => {});
	}

	async function act(event: Event, action: DeviceSyncAction, id?: string, target?: string) {
		if (!event.isTrusted || busy) return;
		if (action === 'showQr') qrTrigger = id === 'bluetooth' ? 'sync-other-qr' : 'sync-show-qr';
		const current = generation;
		busy = true;
		error = '';
		await update(action, id, target);
		if (current !== generation) return;
		if (action === 'scanQr') scanQr = null;
		busy = false;
		if (action === 'forget' && !forgetPeer) {
			await tick();
			document.getElementById(pairedDevices.length ? 'sync-add-device' : 'sync-show-qr')?.focus();
		}
	}

	async function showScreen(next: Screen, focusId: string) {
		reconnectPeer = null;
		forgetPeer = null;
		screen = next;
		error = '';
		await tick();
		document.getElementById(focusId)?.focus();
	}

	async function backFromNearby(event: MouseEvent) {
		const wasConnecting = Boolean(reconnectPeer);
		if (status?.label) await act(event, 'stopAdvertising');
		if (!open) return;
		if (wasConnecting) {
			await showScreen('overview', 'sync-add-device');
		} else {
			await showScreen(pairedDevices.length ? 'add' : 'overview', 'sync-find-nearby');
		}
	}

	async function showForget(peer: Device) {
		if (status?.connections?.some(({ id }) => id === peer.id)) return;
		forgetPeer = peer;
		error = '';
		await tick();
		document.getElementById('sync-forget-cancel')?.focus();
	}

	async function chooseReconnect(event: MouseEvent, peer: Device) {
		if (!event.isTrusted || busy || !status) return;
		if (status.connections?.some(({ id }) => id === peer.id)) return;
		if (status.peers.length === 1) {
			void act(event, 'reconnect', peer.id, status.peers[0].id);
		} else {
			reconnectPeer = peer;
			await tick();
			document.getElementById('sync-reconnect-back')?.focus();
		}
	}

	async function disconnect(event: MouseEvent, session: string, peerId: string) {
		if (!event.isTrusted || busy) return;
		await act(event, 'disconnect', session);
		await tick();
		if (open && onOverview && phase === 'idle') document.getElementById('sync-peer-' + peerId)?.focus();
	}

	function connectToNearby(event: MouseEvent, target: string) {
		if (!event.isTrusted || busy || !reconnectPeer) return;
		const { id } = reconnectPeer;
		reconnectPeer = null;
		void act(event, 'reconnect', id, target);
	}

	function startScan(event: MouseEvent) {
		if (!event.isTrusted || busy) return;
		error = '';
		qrTrigger = 'sync-scan-qr';
		scanQr = (data) => void act(event, 'scanQr', data);
	}

	function stopScan(message = '') {
		scanQr = null;
		error = message;
		if (message) showQrAlternatives = true;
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

	onDestroy(close);
</script>

{#snippet sharingScope()}
	<div class="sharing">
		<p class="muted">Pairing shares eligible taxpayer records in both directions. Changes can also reach other paired devices through this device.</p>
		<details>
			<summary>What syncs</summary>
			<p class="muted">Taxpayer profiles, filing checklists, supported saved drafts, unfiled final returns and their saved versions, including archive and deletion history.</p>
			<p class="muted">Filing status and history, review outcomes and evidence references, validated filing XML, payment records and corrections, manual TIN Library entries and supported VAT Relief listings also sync. Alphalist data, passwords and app settings stay on this device.</p>
		</details>
	</div>
{/snippet}

<Button variant="secondary" onclick={show}>
	<MonitorSmartphone size={16} color="currentColor" aria-hidden="true" />
	Sync devices
</Button>

<Dialog {open} onOpenChange={(next) => { if (!next) close(); }} size="md" {title} {description}>
	<div class="device-sync" data-agent-hidden>
		{#if !scanQr && (error || (status?.error && (!discoveryError || screen === 'nearby' || reconnectPeer)))}
			<ErrorState variant="inline" description={error || status?.error || ''} />
		{/if}

		{#if !status}
			{#if busy}
				<ContentSkeleton label="Loading sync devices…" />
			{:else}
				<Button variant="secondary" size="sm" onclick={(event) => act(event, 'open')}>Retry discovery</Button>
			{/if}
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
						<p class="muted">Invitation expires in {secondsLeft} seconds.</p>
					{/if}
				{/if}
				<Button id="sync-qr-back" variant="secondary" disabled={busy} onclick={(event) => scanQr ? stopScan() : act(event, 'hideQr')}>
					Back to sync options
				</Button>
			</div>
		{:else if phase === 'confirm' && status.session}
			<p class="state-title">
				{status.requesting ? 'Verify the code with' : 'Pairing request from'} <strong>{status.peer || 'a nearby device'}</strong>
			</p>
			{#if code}
				<div class="code-box">
					<p class="comparison-code" data-agent-hidden>{code}</p>
					<p class="muted">Check that all six digits match on the other device.</p>
				</div>
			{/if}
			{@render sharingScope()}
			<div class="actions end">
				<Button variant="secondary" disabled={busy} onclick={(event) => act(event, 'cancel', status?.session ?? undefined)}>Cancel</Button>
				<Button disabled={busy} onclick={(event) => act(event, 'confirm', status?.session ?? undefined)}>
					{status.requesting ? 'Request sync' : 'Accept and sync'}
				</Button>
			</div>
		{:else if phase === 'waiting' || phase === 'connecting' || phase === 'reconnecting'}
			<div class="status-row">
				<Radar2 size={20} color="currentColor" aria-hidden="true" />
				<div class="status-copy">
					{#if phase === 'reconnecting'}
						<p class="state-title" role="status">Reconnecting to {status.peer || 'your paired device'}…</p>
						<p class="muted">TaxMate will retry for up to two minutes.</p>
					{:else if phase === 'connecting'}
						<p class="state-title" role="status">Connecting to the other device…</p>
					{:else if code}
						<p class="state-title" role="status">
							{status.requesting ? 'Waiting for the other device to accept.' : 'Waiting for a sync request.'}
						</p>
					{:else}
						<p class="state-title" role="status">Finishing pairing…</p>
					{/if}
				</div>
			</div>
			{#if phase === 'waiting' && code}
				<div class="code-box">
					<p class="comparison-code" data-agent-hidden>{code}</p>
					<p class="muted">
						{status.requesting ? 'Compare this code on the other device. Approve the request there.' : 'Compare this code on the other device, then choose Request sync there.'}
					</p>
				</div>
			{/if}
			<div class="actions end">
				<Button variant="secondary" size="sm" disabled={busy || !status.session} onclick={(event) => act(event, phase === 'reconnecting' ? 'disconnect' : 'cancel', status?.session ?? undefined)}>
					{phase === 'reconnecting' ? 'Stop reconnecting' : 'Cancel'}
				</Button>
			</div>
		{:else if phase === 'connected'}
			<div class="status-row connected" aria-label="Active sync">
				<CheckCircle size={20} color="currentColor" aria-hidden="true" />
				<div class="status-copy">
					<p class="state-title" role="status">Connected to {status.peer || 'your paired device'}.</p>
					<p class="muted" role="status">{$syncSummary?.synced ? 'Synced' : 'Syncing saved records…'}</p>
				</div>
				<Button variant="secondary" size="sm" disabled={busy || !status.session} onclick={(event) => act(event, 'disconnect', status?.session ?? undefined)}>Disconnect</Button>
			</div>
		{:else if forgetPeer}
			<p class="muted">Remove the pairing with <strong>{forgetPeer.label}</strong>? Records already synced will be kept.</p>
			<div class="actions end">
				<Button id="sync-forget-cancel" size="sm" variant="secondary" disabled={busy} onclick={() => showScreen('overview', 'sync-add-device')}>Cancel</Button>
				<Button size="sm" variant="danger" disabled={busy} onclick={(event) => act(event, 'forget', forgetPeer?.id)}>Forget device</Button>
			</div>
		{:else if reconnectPeer}
			{#if status.label}
				<p class="state-title" role="status">Visible as {status.label}</p>
				<p class="muted">Choose Connect on the other device.</p>
			{:else if status.peers.length}
				<p class="muted">Choose the label shown on the other device.</p>
				<ul class="device-rows">
					{#each status.peers as peer (peer.id)}
						<li>
							<span class="device-name">{peer.label}</span>
							<Button size="sm" disabled={busy} aria-label={'Connect to ' + peer.label} onclick={(event) => connectToNearby(event, peer.id)}>Connect</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted" role="status">On the other device, open Sync devices and choose Connect. Then make one device discoverable.</p>
			{/if}
			<div class="actions end">
				<Button id="sync-reconnect-back" variant="secondary" size="sm" disabled={busy} onclick={backFromNearby}>Back</Button>
				{#if discoveryError}
					<Button variant="secondary" size="sm" disabled={busy} onclick={(event) => act(event, 'open')}>Retry discovery</Button>
				{:else if !status.label && !status.peers.length}
					<Button size="sm" disabled={busy} onclick={(event) => act(event, 'advertise', reconnectPeer?.id)}>Make discoverable</Button>
				{/if}
			</div>
		{:else if screen === 'nearby'}
			{#if discoveryError}
				<Button variant="secondary" size="sm" disabled={busy} onclick={(event) => act(event, 'open')}>Retry discovery</Button>
			{:else}
				<div class="visibility">
					<div>
						{#if status.label}
							<p class="state-title" role="status">Visible as {status.label}</p>
							{#if status.visibilityRemaining != null}
								<p class="muted">Visibility ends in {secondsLeft} s.</p>
							{/if}
						{:else}
							<p class="muted">Hidden from nearby devices</p>
						{/if}
					</div>
					<Button variant="secondary" id="sync-discoverable" size="sm" disabled={busy} onclick={(event) => act(event, status?.label ? 'stopAdvertising' : 'advertise')}>
						{status.label ? 'Stop discovery' : 'Make discoverable'}
					</Button>
				</div>

				{#if status.peers.length}
					<ul class="device-rows" aria-label="Nearby devices">
						{#each status.peers as peer (peer.id)}
							<li>
								<span class="device-name"><MonitorSmartphone size={16} color="currentColor" aria-hidden="true" />{peer.label}</span>
								<Button size="sm" disabled={busy} aria-label={'Select ' + peer.label} onclick={(event) => act(event, 'pair', peer.id)}>Select</Button>
							</li>
						{/each}
					</ul>
				{:else if !status.label}
					<p class="muted" role="status">No devices found. Make the other device discoverable to find it here.</p>
				{/if}
				{@render sharingScope()}
			{/if}
			<div class="actions">
				<Button variant="ghost" size="sm" disabled={busy} onclick={backFromNearby}><ChevronLeft size={14} aria-hidden="true" />Back to pairing</Button>
			</div>
		{:else if onOverview}
			<ul class="device-rows" aria-label="Paired devices">
				{#each pairedDevices as { device: peer, connection } (peer.id)}
					<li>
						<span class={['device-name', connection?.phase]}>
							{#if connection?.phase === 'connected'}
								<CheckCircle size={17} color="currentColor" aria-hidden="true" />
							{:else if connection?.phase === 'reconnecting'}
								<Radar2 size={17} color="currentColor" aria-hidden="true" />
							{:else}
								<MonitorSmartphone size={17} color="currentColor" aria-hidden="true" />
							{/if}
							<span>{peer.label}
								{#if connection}
									<span class="connection-status" role="status">{connection.phase === 'connected' ? 'Connected' : 'Reconnecting…'}</span>
								{/if}
							</span>
						</span>
						<div class="actions row-actions">
							{#if connection}
								{@const reconnecting = connection.phase === 'reconnecting'}
								<Button id={'sync-peer-' + peer.id} size="sm" variant="secondary" disabled={busy}
									aria-label={reconnecting ? 'Stop reconnecting to ' + peer.label : 'Disconnect from ' + peer.label}
									onclick={(event) => disconnect(event, connection.session, peer.id)}>
									{reconnecting ? 'Stop reconnecting' : 'Disconnect'}
								</Button>
							{:else}
								<Button id={'sync-peer-' + peer.id} size="sm" variant={pairedDevices.length === 1 ? 'primary' : 'secondary'} disabled={busy} aria-label={'Connect to ' + peer.label} onclick={(event) => chooseReconnect(event, peer)}>Connect</Button>
								<Menu label={'More actions for ' + peer.label} align="right" disabled={busy} triggerClass="sync-peer-menu">
									{#snippet trigger()}<MenuDots size={16} aria-hidden="true" />{/snippet}
									{#snippet content({ close: closeMenu })}
										<MenuItem size="compact" variant="destructive-soft" aria-label={'Forget ' + peer.label} onSelect={() => { closeMenu(); void showForget(peer); }}>Forget device…</MenuItem>
									{/snippet}
								</Menu>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
			{#if status.connections?.length}
				<p class="muted" role="status">
					{waitingForConnection ? 'Waiting for a device to reconnect…' : $syncSummary?.synced ? 'Synced' : 'Syncing saved records…'}
				</p>
			{/if}
			<div class="actions">
				<Button size="sm" variant="ghost" id="sync-add-device" disabled={busy} onclick={() => showScreen('add', 'sync-show-qr')}>
					<AddCircle size={16} color="currentColor" aria-hidden="true" />
					Add device
				</Button>
			</div>
		{:else}
			{@render sharingScope()}
			<DeviceSyncInvitation
				{busy} {act} onScan={startScan}
				canShowBluetooth={status.canShowBluetooth}
				bind:showAlternatives={showQrAlternatives}
			/>
			<div class="pair-navigation">
				{#if pairedDevices.length}
					<Button variant="ghost" size="sm" onclick={() => showScreen('overview', 'sync-add-device')}>
						<ChevronLeft size={14} aria-hidden="true" />
						Paired devices
					</Button>
				{/if}
				<Button id="sync-find-nearby" variant="ghost" size="sm" onclick={() => showScreen('nearby', 'sync-discoverable')}>
					Find nearby devices<ChevronRight size={14} aria-hidden="true" />
				</Button>
			</div>
		{/if}

		{#if $syncSummary && !qr && !scanQr && !reconnectPeer && !forgetPeer && (phase === 'connected' || (phase === 'idle' && screen === 'overview'))}
			<details class="activity" hidden={!hasActivity}>
				<summary>
					<span>Sync activity</span>
					<span class="activity-status">
						{#if summaryError}
							<span class="attention">Sync needs attention</span>
						{:else if reviewCount}
							<span class="attention">{reviewCount} to review</span>
						{:else if $syncSummary.pending}
							<span>{$syncSummary.pending} pending</span>
						{/if}
						<ChevronDown size={14} aria-hidden="true" />
					</span>
				</summary>
				{#if summaryError}
					<ErrorState variant="inline" description={summaryError} />
				{/if}
				<dl class="activity-list">
					<div><dt>Sent</dt><dd>{$syncSummary.sent}</dd></div>
					<div><dt>Received</dt><dd>{$syncSummary.received}</dd></div>
					<div><dt>Skipped</dt><dd>{$syncSummary.skipped}</dd></div>
					<div><dt>Saved locally, awaiting sync</dt><dd>{$syncSummary.pending}</dd></div>
				</dl>
				<SyncReview reviews={$syncSummary.reviews} />
			</details>
		{/if}
	</div>
</Dialog>

<style>
	.device-sync, .sharing {
		display: grid;
		gap: 0.75rem;
		min-width: 0;
	}

	.sharing {
		gap: 0.25rem;
		color: var(--fg-muted);
		font-size: 0.8125rem;
	}

	.sharing summary {
		width: fit-content;
		padding-block: 0.125rem;
		cursor: pointer;
	}

	.sharing details p {
		margin-block-start: 0.375rem;
	}

	.muted, .state-title {
		margin: 0;
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--fg-muted);
	}

	.state-title {
		color: var(--fg);
		font-size: 0.875rem;
	}

	.qr-showcase {
		display: grid;
		justify-items: center;
		gap: 0.75rem;
	}

	.qr {
		display: block;
		inline-size: min(100%, 16rem, 48dvh);
		aspect-ratio: 1;
		background: white;
		image-rendering: pixelated;
	}

	.device-rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-block: 1px solid var(--border-soft);
	}

	.device-rows li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-block: 0.4375rem;
	}

	.device-rows li + li {
		border-block-start: 1px solid var(--border-soft);
	}

	.device-name {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		overflow-wrap: anywhere;
		font-size: 0.875rem;
		font-weight: 500;
	}

	.device-name :global(svg) {
		flex: none;
		color: var(--fg-muted);
	}

	.device-name.connected :global(svg) {
		color: var(--success);
	}

	.device-name.reconnecting :global(svg) {
		color: var(--accent);
	}

	.connection-status {
		display: block;
		color: var(--fg-muted);
		font-size: 0.8125rem;
		font-weight: 400;
	}

	.actions, .pair-navigation {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.row-actions {
		flex: none;
		flex-wrap: nowrap;
	}

	:global(.sync-peer-menu) {
		padding: 0.375rem;
		min-height: 2rem;
		min-width: 2rem;
	}

	.actions.end {
		justify-content: flex-end;
	}

	.pair-navigation {
		justify-content: space-between;
	}

	.pair-navigation > :global(:last-child) {
		margin-inline-start: auto;
	}

	.visibility, .status-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.625rem;
	}

	.visibility {
		justify-content: space-between;
	}

	.status-row > :global(svg) {
		flex: none;
		color: var(--accent);
	}

	.status-row.connected > :global(svg) {
		color: var(--success);
	}

	.status-copy {
		flex: 1 1 10rem;
		min-width: 0;
	}

	.code-box {
		display: grid;
		gap: 0.25rem;
		justify-items: center;
		text-align: center;
		padding: 0.6875rem 0.75rem;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-field);
		background: var(--bg-elev-2);
	}

	.comparison-code {
		margin: 0;
		font: 600 2rem/1.25 var(--font-mono);
		letter-spacing: 0.1em;
	}

	.activity {
		border-block-start: 1px solid var(--border-soft);
		color: var(--fg-muted);
		font-size: 0.8125rem;
	}

	.activity summary {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.375rem;
		min-block-size: 2.25rem;
		list-style: none;
		cursor: pointer;
	}

	.activity summary::-webkit-details-marker {
		display: none;
	}

	.activity-status {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.attention {
		color: var(--warn);
	}

	.activity[open] .activity-status :global(svg) {
		rotate: 180deg;
	}

	.activity-list {
		display: grid;
		gap: 0.375rem;
		margin: 0.125rem 0 0.5rem;
	}

	.activity-list div {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.activity-list dd {
		margin: 0;
		color: var(--fg);
		font-family: var(--font-mono);
	}
</style>

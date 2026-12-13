<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Button } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import type { DeviceSyncAction, DeviceSyncStatus } from '#lib/tauri/device-sync.ts';
	import Bluetooth from '@solar-icons/svelte/linear/bluetooth';
	import Camera from '@solar-icons/svelte/linear/camera';
	import Gallery from '@solar-icons/svelte/linear/gallery';
	import QrCode from '@solar-icons/svelte/linear/qr-code';

	let {
		status,
		busy,
		act,
		onScan,
	}: {
		status: DeviceSyncStatus;
		onScan: (event: MouseEvent) => void;
		busy: boolean;
		act: (event: MouseEvent, action: DeviceSyncAction, id?: string, target?: string) => Promise<void>;
	} = $props();

	let input = $state<HTMLInputElement>();
	let issue = $state('');
	let fileAction: MouseEvent | undefined;
	let imageGeneration = 0;

	function chooseImage(event: MouseEvent) {
		if (!event.isTrusted) return;
		issue = '';
		imageGeneration += 1;
		fileAction = event;
		input?.click();
	}

	async function readImage(event: Event) {
		const picker = event.currentTarget as HTMLInputElement;
		const file = picker.files?.[0];
		const action = fileAction;
		fileAction = undefined;
		picker.value = '';
		if (!file || !action) return;
		const generation = imageGeneration;
		if (file.size > 12 * 1024 * 1024) {
			issue = 'Choose a QR image smaller than 12 MB.';
			return;
		}
		try {
			const { default: decode } = await import('jsqr');
			const bitmap = await createImageBitmap(file);
			let result: ReturnType<typeof decode>;
			try {
				const canvas = document.createElement('canvas');
				const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
				canvas.width = Math.round(bitmap.width * scale);
				canvas.height = Math.round(bitmap.height * scale);
				const context = canvas.getContext('2d');
				if (!context) throw new Error('Image decoding unavailable');
				context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
				const image = context.getImageData(0, 0, canvas.width, canvas.height);
				result = decode(image.data, image.width, image.height);
			} finally {
				bitmap.close();
			}
			if (!result) {
				issue = 'No QR code found. Choose a clear image of the entire code.';
				return;
			}
			if (generation === imageGeneration) await act(action, 'scanQr', result.data);
		} catch {
			issue = 'Could not read this QR image. Try using the camera.';
		}
	}

	onDestroy(() => { imageGeneration += 1; });
</script>

<section class="invitation" aria-label="QR pairing">
	<div class="invitation-head">
		<span class="invitation-icon" aria-hidden="true">
			<QrCode size={16} color="currentColor" />
		</span>
		<div class="invitation-copy">
			<h3>Pair with QR code</h3>
			<p>Use a QR code if nearby discovery doesn’t find your device.</p>
		</div>
	</div>

	<div class="qr-actions">
		<Button id="sync-show-lan" class="qr-action-btn" size="sm" variant="secondary" disabled={busy} onclick={(event) => act(event, 'showQr', 'lan')}>
			<QrCode size={15} color="currentColor" aria-hidden="true" />
			Show LAN QR
		</Button>
		{#if status.canShowBluetooth}
			<Button id="sync-show-bluetooth" class="qr-action-btn" size="sm" variant="secondary" disabled={busy} onclick={(event) => act(event, 'showQr', 'bluetooth')}>
				<Bluetooth size={15} color="currentColor" aria-hidden="true" />
				Show Bluetooth QR
			</Button>
		{/if}
		<Button id="sync-scan-qr" class="qr-action-btn" size="sm" variant="secondary" disabled={busy} onclick={onScan}>
			<Camera size={15} color="currentColor" aria-hidden="true" />
			Scan QR code
		</Button>
		<Button class="qr-action-btn" size="sm" variant="secondary" disabled={busy} onclick={chooseImage}>
			<Gallery size={15} color="currentColor" aria-hidden="true" />
			Choose QR image
		</Button>
	</div>
	<input type="file" accept="image/*" hidden bind:this={input} onchange={readImage} />

	{#if issue}
		<ErrorState variant="inline" description={issue} />
	{/if}
</section>

<style>
	.invitation {
		display: grid;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-panel);
		background: var(--bg-elev-2);
	}

	.invitation-head {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
	}

	.invitation-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: var(--radius-field);
		background: var(--accent-soft);
		color: var(--accent);
	}

	.invitation-copy {
		display: grid;
		gap: 0.125rem;
		min-width: 0;
	}

	.invitation-copy h3 {
		margin: 0;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		color: var(--fg);
	}

	.invitation-copy p {
		margin: 0;
		font-size: 0.8125rem;
		line-height: 1.4;
		color: var(--fg-muted);
	}

	.qr-actions {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}

	@media (max-width: 24rem) {
		.qr-actions {
			grid-template-columns: 1fr;
		}
	}

	.qr-actions :global(.qr-action-btn) {
		width: 100%;
		justify-content: flex-start;
	}

	.qr-actions :global(.qr-action-btn:last-child:nth-child(odd)) {
		grid-column: 1 / -1;
	}
</style>

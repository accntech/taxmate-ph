<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Button } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import type { DeviceSyncAction } from '#lib/tauri/device-sync.ts';
	import Bluetooth from '@solar-icons/svelte/linear/bluetooth';
	import ChevronDown from '@solar-icons/svelte/linear/alt-arrow-down';
	import Camera from '@solar-icons/svelte/linear/camera';
	import Gallery from '@solar-icons/svelte/linear/gallery';
	import QrCode from '@solar-icons/svelte/linear/qr-code';

	let {
		canShowBluetooth,
		showAlternatives = $bindable(false),
		busy,
		act,
		onScan,
	}: {
		canShowBluetooth?: boolean;
		showAlternatives?: boolean;
		onScan: (event: MouseEvent) => void;
		busy: boolean;
		act: (event: Event, action: DeviceSyncAction, id?: string, target?: string) => Promise<void>;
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
	<div class="qr-actions">
		<Button id="sync-show-qr" disabled={busy} onclick={(event) => act(event, 'showQr', 'lan')}>
			<QrCode size={16} color="currentColor" aria-hidden="true" />
			Show QR code
		</Button>
		<Button id="sync-scan-qr" variant="secondary" disabled={busy} onclick={onScan}>
			<Camera size={16} color="currentColor" aria-hidden="true" />
			Scan QR code
		</Button>
	</div>

	<details bind:open={showAlternatives}>
		<summary id="sync-other-qr">Other QR options<ChevronDown size={14} aria-hidden="true" /></summary>
		<div class="alternatives">
			{#if canShowBluetooth}
				<Button size="sm" variant="secondary" disabled={busy} onclick={(event) => act(event, 'showQr', 'bluetooth')}>
					<Bluetooth size={15} color="currentColor" aria-hidden="true" />
					Show Bluetooth QR
				</Button>
			{/if}
			<Button size="sm" variant="secondary" disabled={busy} onclick={chooseImage}>
				<Gallery size={15} color="currentColor" aria-hidden="true" />
				Choose QR image
			</Button>
		</div>
	</details>
	<input type="file" accept="image/*" hidden bind:this={input} onchange={readImage} />

	{#if issue}
		<ErrorState variant="inline" description={issue} />
	{/if}
</section>

<style>
	.invitation {
		display: grid;
		gap: 0.375rem;
	}

	.qr-actions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
		gap: 0.5rem;
	}

	summary {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		width: fit-content;
		min-block-size: 2rem;
		font-size: 0.8125rem;
		color: var(--fg-muted);
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	details[open] summary :global(svg) {
		rotate: 180deg;
	}

	.alternatives {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding-block-end: 0.125rem;
	}
</style>

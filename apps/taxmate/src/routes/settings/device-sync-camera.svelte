<script lang="ts">
	let { onScan, onError }: {
		onScan: (data: string) => void;
		onError: (message: string) => void;
	} = $props();

	let ready = $state(false);

	function startCamera(preview: HTMLVideoElement) {
		let stopped = false;
		let stream: MediaStream | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;

		function stop() {
			stopped = true;
			clearTimeout(timer);
			stream?.getTracks().forEach(track => track.stop());
			stream = undefined;
			preview.srcObject = null;
		}

		function fail() {
			if (stopped) return;
			stop();
			onError('Allow camera access or choose a QR image.');
		}

		async function start() {
			const { default: decode } = await import('jsqr');
			if (stopped) return;
			const camera = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: { facingMode: { ideal: 'environment' } },
			});
			if (stopped) {
				camera.getTracks().forEach(track => track.stop());
				return;
			}
			stream = camera;
			camera.getVideoTracks()[0]?.addEventListener('ended', fail, { once: true });
			preview.srcObject = camera;
			await preview.play();
			if (stopped) return;
			ready = true;
			const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
			if (!context) throw new Error('Camera unavailable');

			function frame() {
				if (stopped || !context) return;
				const width = preview.videoWidth;
				const height = preview.videoHeight;
				if (width && height) {
					const scale = Math.min(1, 960 / Math.max(width, height));
					context.canvas.width = Math.round(width * scale);
					context.canvas.height = Math.round(height * scale);
					context.drawImage(preview, 0, 0, context.canvas.width, context.canvas.height);
					const image = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
					const result = decode(image.data, image.width, image.height);
					if (result) {
						stop();
						onScan(result.data);
						return;
					}
				}
				timer = setTimeout(frame, 180);
			}

			frame();
		}

		void start().catch(fail);
		return stop;
	}
</script>

<div class="camera-preview">
	<video {@attach startCamera} muted playsinline aria-label="QR camera preview"></video>
	{#if !ready}
		<p role="status">Starting camera…</p>
	{/if}
</div>

<style>
	.camera-preview {
		position: relative;
		inline-size: min(100%, 22rem, 56dvh);
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: var(--radius-panel);
		background: #101114;
	}

	video {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	p {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		margin: 0;
		font-size: 0.875rem;
		color: white;
	}
</style>

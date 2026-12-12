<script lang="ts">
	import { Tooltip } from '#lib/components/ui/tooltip/index.ts';
	import { ErrorState } from "#lib/components/ui/error-state/index.ts";
	import { onMount, type Snippet } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { startWindowChrome } from './window-chrome';

	let { children }: { children: Snippet } = $props();
	let customCaption = $state(false);
	let maximized = $state(false);
	let captionError = $state('');

	async function refreshMaximized() {
		if (customCaption) maximized = await getCurrentWindow().isMaximized();
	}

	async function captionAction(action: 'minimize' | 'maximize' | 'close') {
		captionError = '';
		try {
			const appWindow = getCurrentWindow();
			if (action === 'minimize') await appWindow.minimize();
			else if (action === 'close') await appWindow.close();
			else {
				await appWindow.toggleMaximize();
				await refreshMaximized();
			}
		} catch {
			captionError = 'Unable to update the window. Please try again.';
		}
	}

	onMount(() => {
		if (!isTauri()) return;
		let active = true;
		const updateCaption = () => {
			const root = document.documentElement;
			customCaption = root.hasAttribute('data-windows-titlebar') || root.hasAttribute('data-linux-titlebar');
			void refreshMaximized().catch(() => {});
		};
		const observer = new MutationObserver(updateCaption);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-windows-titlebar', 'data-linux-titlebar']
		});
		updateCaption();
		const stopChrome = startWindowChrome();
		let unlisten: (() => void) | undefined;
		void getCurrentWindow().onResized(() => { void refreshMaximized().catch(() => {}); })
			.then(stop => { if (active) unlisten = stop; else stop(); })
			.catch(() => {});
		return () => {
			active = false;
			observer.disconnect();
			unlisten?.();
			stopChrome();
		};
	});
</script>

<header aria-label="Window title bar" data-tauri-drag-region class="window-titlebar">
	{@render children()}
	{#if customCaption}
		<div class="window-controls" aria-label="Window controls">
			<span class="caption-divider" aria-hidden="true"></span>
			<Tooltip label="Minimize">
				<button type="button" aria-label="Minimize window" onclick={() => captionAction('minimize')}>
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" /></svg>
				</button>
			</Tooltip>
			<Tooltip label={maximized ? 'Restore' : 'Maximize'}>
				<button id="window-maximize" type="button" aria-label={maximized ? 'Restore window' : 'Maximize window'} onclick={() => captionAction('maximize')}>
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
						{#if maximized}<path d="M2.5 2.5v-2h7v7h-2M.5 2.5h7v7h-7z" />{:else}<rect x=".5" y=".5" width="9" height="9" />{/if}
					</svg>
				</button>
			</Tooltip>
			<Tooltip label="Close">
				<button type="button" class="close" aria-label="Close window" onclick={() => captionAction('close')}>
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="m.5.5 9 9m0-9-9 9" /></svg>
				</button>
			</Tooltip>
		</div>
	{/if}
	{#if captionError}<ErrorState variant="inline" description={captionError} class="caption-error" />{/if}
</header>

<style>
	.window-titlebar {
		display: flex;
		position: fixed;
		inset: 0 0 auto;
		z-index: 50;
		align-items: center;
		height: var(--desktop-titlebar-height, 35px);
		--titlebar-button-size: 24px;
		padding-left: calc(var(--desktop-titlebar-left-inset, 0px) + 16px);
		padding-right: calc(var(--desktop-titlebar-right-inset, 0px) + 16px);
		background: var(--bg);
		color: var(--fg);
		user-select: none;
	}

	.window-titlebar :global([data-app-topbar]) {
		position: static;
		flex: 1;
		min-width: 0;
		min-height: 0;
		height: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		backdrop-filter: none;
	}

	.window-titlebar :global([data-app-topbar] svg) { width: 16px; height: 16px; }
	:global(html[data-linux-titlebar]) .window-titlebar { --desktop-titlebar-right-inset: 138px; }
	.window-controls { position: absolute; top: 0; right: 0; display: flex; height: 35px; }
	.caption-divider {
		position: absolute;
		right: 100%;
		align-self: center;
		width: 1px;
		height: 16px;
		background: var(--border);
		pointer-events: none;
	}
	.window-controls button { display: grid; place-items: center; width: 46px; height: 100%; color: var(--fg); background: transparent; border: 0; border-radius: 0; box-shadow: none; }
	.window-controls button:hover, .window-controls button:global(.is-hovered) { background: var(--bg-hover); }
	.window-controls button:active { background: var(--bg-active, var(--bg-hover)); }
	.window-controls button:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
	.window-controls button.close:hover, .window-controls button.close:active { background: #e81123; color: #fff; }
	.window-controls svg { fill: none; stroke: currentColor; stroke-width: 1; }
	.window-titlebar :global(.caption-error) { position: absolute; top: 100%; right: .5rem; max-inline-size: calc(100vw - 1rem); }
</style>

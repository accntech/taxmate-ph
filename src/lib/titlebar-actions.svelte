<script lang="ts">
	import { ThemeToggle, Tooltip } from '$lib/components/ui';
	import { settings } from '$lib/settings.svelte';
	import UpdateNotifications from './update-notifications.svelte';

	let {
		restartBlocked,
		showNotifications = true
	}: { restartBlocked: boolean; showNotifications?: boolean } = $props();
</script>

<ThemeToggle
	variant="cycle"
	class="titlebar-action"
	mode={settings.themeMode}
	onModeChange={(mode) => settings.setThemeMode(mode)}
/>

<Tooltip label="GitHub" placement="bottom">
	<a
		class="titlebar-action"
		href="https://github.com/accntech/taxmate-ph"
		target="_blank"
		rel="noreferrer"
		aria-label="GitHub"
	>
		<!-- Tabler Icons brand-github outline, MIT. -->
		<svg
			width="16"
			height="16"
			viewBox="2 2 20 20"
			fill="none"
			stroke="currentColor"
			stroke-width="1.25"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5" />
		</svg>
	</a>
</Tooltip>

{#if showNotifications}
	<UpdateNotifications {restartBlocked} />
{/if}

<style>
	:global(:is([data-app-topbar], .mobile-header-actions) .titlebar-action) {
		display: grid;
		place-items: center;
		width: var(--titlebar-button-size);
		height: var(--titlebar-button-size);
		border-radius: var(--radius-md);
		color: var(--fg);
	}

	:global(:is([data-app-topbar], .mobile-header-actions) .titlebar-action:hover) {
		background: var(--bg-hover);
	}

	:global(:is([data-app-topbar], .mobile-header-actions) .titlebar-action > [data-icon]) {
		width: 16px;
		height: 16px;
	}

	:global(:is([data-app-topbar], .mobile-header-actions) .titlebar-action:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
</style>

<script lang="ts">
	import Heart from '@solar-icons/svelte/bold/heart';
	import Star from '@solar-icons/svelte/bold/star';
	import Bug from '@solar-icons/svelte/linear/bug';
	import { ButtonLink, Dialog, ThemeToggle, Tooltip } from '#lib/components/ui/index.ts';
	import { settings } from '#lib/settings.svelte.ts';
	import UpdateNotifications from './update-notifications.svelte';

	let {
		restartBlocked,
		showNotifications = true
	}: { restartBlocked: boolean; showNotifications?: boolean } = $props();

	const githubLabel = 'Star us on GitHub';
	const bugReportLabel = 'Report a bug';
	const sponsorLabel = 'Support the project';
	let bugReportOpen = $state(false);
</script>

<ThemeToggle
	variant="cycle"
	class="titlebar-action"
	mode={settings.themeMode}
	onModeChange={(mode) => settings.setThemeMode(mode)}
/>

<Tooltip label={githubLabel} placement="bottom">
	{#snippet leadingIcon()}
		<Star size={14} color="var(--warn)" />
	{/snippet}
	<a
		class="titlebar-action"
		href="https://github.com/accntech/taxmate-ph"
		target="_blank"
		rel="noreferrer"
		aria-label={githubLabel}
	>
		<!-- Tabler Icons brand-github outline, MIT. -->
		<svg
			width="16"
			height="16"
			viewBox="1.25 1.25 21.5 21.5"
			fill="none"
			stroke="currentColor"
			stroke-width="1"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path
				vector-effect="non-scaling-stroke"
				d="M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5"
			/>
		</svg>
	</a>
</Tooltip>

<Tooltip label={bugReportLabel} placement="bottom">
	<button
		type="button"
		class="titlebar-action"
		aria-label={bugReportLabel}
		aria-haspopup="dialog"
		onclick={(event) => {
			event.currentTarget.focus({ preventScroll: true });
			bugReportOpen = true;
		}}
	>
		<Bug size={16} color="currentColor" aria-hidden="true" />
	</button>
</Tooltip>

<Tooltip label={sponsorLabel} placement="bottom">
	{#snippet leadingIcon()}
		<Heart size={14} color="var(--danger)" />
	{/snippet}
	<a
		class="titlebar-action"
		href="https://accntech.github.io/taxmate-ph/sponsor/"
		target="_blank"
		rel="noreferrer"
		aria-label={sponsorLabel}
	>
		<Heart size={16} color="var(--danger)" aria-hidden="true" />
	</a>
</Tooltip>

{#if showNotifications}
	<UpdateNotifications {restartBlocked} />
{/if}

<Dialog
	bind:open={bugReportOpen}
	size="sm"
	title={bugReportLabel}
	description="Tell us what happened and how to reproduce it. If you don’t have a GitHub account, email us."
>
	{#snippet footer()}
		<ButtonLink variant="secondary" href="mailto:accntech.dev@gmail.com" target="_blank" rel="noreferrer">
			Email support
		</ButtonLink>
		<ButtonLink href="https://github.com/accntech/taxmate-ph/issues/new" target="_blank" rel="noreferrer">
			Report on GitHub
		</ButtonLink>
	{/snippet}
</Dialog>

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

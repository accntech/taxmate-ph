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

<Tooltip label="Sponsor on Ko-fi" placement="bottom">
	{#snippet leadingIcon()}
		<Heart size={14} color="var(--danger)" />
	{/snippet}
	<a
		class="titlebar-action"
		href="https://ko-fi.com/accountech"
		target="_blank"
		rel="noreferrer"
		aria-label="Sponsor on Ko-fi"
	>
		<!-- Adapted from the Simple Icons Ko-fi brand mark, CC0. -->
		<svg
			style:width="20px"
			style:height="20px"
			viewBox="-0.5 -0.5 25 25"
			fill="currentColor"
			aria-hidden="true"
		>
			<path
				fill="none"
				stroke="currentColor"
				stroke-width="1"
				vector-effect="non-scaling-stroke"
				stroke-linejoin="round"
				d="M11.35 3.69c-2.76 0-4.9.03-6.62.26C2.42 4.26.97 5.87.97 8.62c0 3.43.2 5.82 1.44 8 1.33 2.5 3.79 3.69 6.84 3.69h.82c3.79 0 5.75-1.94 6.78-3.53.48-.78.9-1.65 1.17-2.65 2.9-.07 5.02-2.17 5.02-4.92V8.8c0-2.81-1.82-4.58-4.98-4.9-1.52-.14-2.5-.21-6.71-.21Z"
			/>
			<path
				d="M17.898 6.949c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.051-2.026ZM7.508 7.131c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.649 1.896a1.47 1.47 0 0 0 1.507 0c.78-.467 1.922-1.195 2.623-1.896 1.117-1.039 1.974-2.364 1.974-3.897 0-1.662-1.247-3.142-3.039-3.142-1.065 0-1.792.545-2.338 1.298-.493-.753-1.246-1.298-2.312-1.298Z"
			/>
		</svg>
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

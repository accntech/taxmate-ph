<script lang="ts">
	import Heart from '@solar-icons/svelte-v2/bold/heart';
	import Star from '@solar-icons/svelte-v2/bold/star';
	import Bug from '@solar-icons/svelte-v2/linear/bug';
	import { ButtonLink, Dialog, ThemeToggle, Tooltip } from '$lib/components/ui';
	import { settings } from '$lib/settings.svelte';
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
		<!-- Simple Icons Ko-fi brand mark, CC0. -->
		<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path
				d="M11.351 2.715c-2.7 0-4.986.025-6.83.26C2.078 3.285 0 5.154 0 8.61c0 3.506.182 6.13 1.585 8.493 1.584 2.701 4.233 4.182 7.662 4.182h.83c4.209 0 6.494-2.234 7.637-4a9.5 9.5 0 0 0 1.091-2.338C21.792 14.688 24 12.22 24 9.208v-.415c0-3.247-2.13-5.507-5.792-5.87-1.558-.156-2.65-.208-6.857-.208m0 1.947c4.208 0 5.09.052 6.571.182 2.624.311 4.13 1.584 4.13 4v.39c0 2.156-1.792 3.844-3.87 3.844h-.935l-.156.649c-.208 1.013-.597 1.818-1.039 2.546-.909 1.428-2.545 3.064-5.922 3.064h-.805c-2.571 0-4.831-.883-6.078-3.195-1.09-2-1.298-4.155-1.298-7.506 0-2.181.857-3.402 3.012-3.714 1.533-.233 3.559-.26 6.39-.26m6.547 2.287c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.052-2.026m-10.39.182c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.649 1.896a1.47 1.47 0 0 0 1.507 0c.78-.467 1.922-1.195 2.623-1.896 1.117-1.039 1.974-2.364 1.974-3.897 0-1.662-1.247-3.142-3.039-3.142-1.065 0-1.792.545-2.338 1.298-.493-.753-1.246-1.298-2.312-1.298"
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

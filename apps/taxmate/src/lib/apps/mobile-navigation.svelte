<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	import Settings from '@solar-icons/svelte/linear/settings';
	import MenuDots from '@solar-icons/svelte/linear/menu-dots';
	import { Dialog, type Crumb } from '#lib/components/ui/index.ts';
	import { glyphs } from '#lib/components/ui/icons.ts';
	import type { SuiteNavItem } from './app-shell';
	import { isSameUrlStateUpdate, type MobileBack } from './mobile-back';

	let {
		compact,
		showTabs,
		items,
		current,
		parent,
		mobileBack,
		onSettings,
		icon,
		actions
	}: {
		compact: boolean;
		showTabs: boolean;
		items: SuiteNavItem[];
		current?: SuiteNavItem;
		parent?: Crumb;
		mobileBack?: MobileBack;
		onSettings: boolean;
		icon: Snippet<[SuiteNavItem['id'], boolean, number]>;
		actions: Snippet;
	} = $props();

	const tabs = $derived(items.filter(item => item.id !== 'tin-library'));
	const parentHref = $derived(mobileBack?.href ?? parent?.href);
	const parentLabel = $derived(mobileBack?.label ?? parent?.label);
	const directory = $derived(items.find(item => item.id === 'tin-library'));
	const moreCurrent = $derived(onSettings || current?.id === 'tin-library');
	let moreOpen = $state(false);
	const activeTab = $derived(
		moreOpen || moreCurrent ? tabs.length : tabs.findIndex(tab => tab.id === current?.id)
	);

	$effect(() => {
		if (!compact || !showTabs) moreOpen = false;
	});

	afterNavigate(navigation => {
		if (!isSameUrlStateUpdate(navigation)) moreOpen = false;
	});

	function followParent(event: MouseEvent) {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		if (mobileBack?.onBack && !mobileBack.disabled) {
			event.preventDefault();
			mobileBack.onBack();
		}
	}
</script>

<header class="mobile-header" aria-label="Mobile navigation">
	{#if parentHref}
		<a class="parent" href={mobileBack?.disabled ? undefined : parentHref}
			aria-disabled={mobileBack?.disabled || undefined}
			data-sveltekit-replacestate={mobileBack?.replaceState ? 'true' : undefined}
			onclick={followParent}>
			<glyphs.chevronLeft size={20} color="currentColor" aria-hidden="true" />
			<span class:font-mono={!mobileBack?.label && parent?.monospace}>{parentLabel}</span>
		</a>
	{:else}
		<a class="mobile-brand" href={resolve('/')} aria-label="TaxMate PH home">
			<img src="/brand/taxmate-logo.png" alt="" width="30" height="30" />
			<span>TaxMate PH</span>
		</a>
	{/if}
	<div class="mobile-header-actions">
		{@render actions()}
	</div>
</header>

{#if showTabs}
	<nav class="mobile-tabs" aria-label="Workspaces" style:--tab-count={tabs.length + 1}>
		{#if activeTab >= 0}
			<span class="tab-highlight" data-tab-highlight aria-hidden="true" style:--tab-index={activeTab}></span>
		{/if}
		{#each tabs as item (item.id)}
			{@const selected = item.id === current?.id}
			<a href={item.href} aria-current={selected ? 'page' : undefined}>
				<span class="tab-icon">{@render icon(item.id, selected, 22)}</span>
				<span>{item.id === 'alphalist' ? item.name : item.shortName}</span>
			</a>
		{/each}
		<button
			type="button"
			aria-haspopup="dialog"
			aria-expanded={moreOpen}
			aria-current={moreCurrent ? 'true' : undefined}
			onclick={() => (moreOpen = true)}
		>
			<span class="tab-icon"><MenuDots size={22} color="currentColor" aria-hidden="true" /></span>
			<span>More</span>
		</button>
	</nav>
{/if}

{#if compact && showTabs}
	<Dialog bind:open={moreOpen} title="More" class="mobile-more">
		<nav aria-label="More destinations" class="more-destinations">
			{#if directory}
				<a
					href={directory.href}
					aria-current={current?.id === directory.id ? 'page' : undefined}
				>
					<span class="more-icon">{@render icon(directory.id, current?.id === directory.id, 20)}</span>
					<span class="more-label">
						<strong>{directory.name}</strong>
						<small>{directory.description}</small>
					</span>
					<glyphs.chevronRight size={16} color="currentColor" aria-hidden="true" />
				</a>
			{/if}
			<a href={resolve('/settings')} aria-current={onSettings ? 'page' : undefined}>
				<span class="more-icon"><Settings size={20} color="currentColor" aria-hidden="true" /></span>
				<span class="more-label">
					<strong>Settings</strong>
					<small>Appearance and preferences</small>
				</span>
				<glyphs.chevronRight size={16} color="currentColor" aria-hidden="true" />
			</a>
		</nav>
	</Dialog>
{/if}

<style>
	.mobile-header,
	.mobile-tabs {
		display: none;
	}

	@media screen and (width < 48rem) {
		:global(html:not([data-tauri-platform])) .mobile-header {
			position: fixed;
			inset: 0 0 auto;
			z-index: 50;
			display: flex;
			height: var(--app-shell-top);
			align-items: center;
			padding-block-start: env(safe-area-inset-top);
			padding-inline: max(1rem, env(safe-area-inset-left)) max(1rem, env(safe-area-inset-right));
			border-bottom: 1px solid var(--app-frame-border);
			background: var(--bg-elev);
		}

		.mobile-brand,
		.parent {
			display: flex;
			min-height: 44px;
			min-width: 0;
			align-items: center;
			gap: 0.5rem;
			border-radius: var(--radius-md);
			font-size: 0.875rem;
			font-weight: 650;
		}

		.mobile-header-actions {
			--titlebar-button-size: 36px;
			display: flex;
			flex: none;
			align-items: center;
			gap: 0.125rem;
			margin-inline-start: auto;
		}

		.mobile-brand img {
			border-radius: var(--radius-sm);
		}

		.parent { color: var(--accent); }
		.parent :global(svg) { flex: none; }
		.parent span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

		:global(html:not([data-tauri-platform])) .mobile-tabs {
			--tab-inline-start: max(0.375rem, env(safe-area-inset-left));
			--tab-inline-end: max(0.375rem, env(safe-area-inset-right));
			--tab-padding-start: 0.5rem;
			--tab-padding-end: calc(0.875rem + env(safe-area-inset-bottom));
			--tab-icon-height: 1.625rem;
			--tab-gap: 0.125rem;
			--tab-label-size: 0.6875rem;
			--tab-label-height: calc(var(--tab-label-size) * 1.25);
			position: fixed;
			inset: auto 0 0;
			z-index: 30;
			display: grid;
			grid-template-columns: repeat(var(--tab-count), minmax(0, 1fr));
			min-height: var(--mobile-tabs-height);
			padding-block: var(--tab-padding-start) var(--tab-padding-end);
			padding-inline: var(--tab-inline-start) var(--tab-inline-end);
			border-top: 1px solid var(--border-soft);
			background: var(--bg-elev);
		}

		.mobile-tabs :is(a, button) {
			position: relative;
			display: grid;
			grid-template-rows: var(--tab-icon-height) var(--tab-label-height);
			place-content: center;
			justify-items: center;
			gap: var(--tab-gap);
			min-height: 44px;
			border: 0;
			border-radius: var(--radius-md);
			background: transparent;
			color: var(--fg-muted);
			font-size: var(--tab-label-size);
			font-weight: 550;
			line-height: 1.25;
			white-space: nowrap;
		}

		.tab-highlight {
			position: absolute;
			inset-block: var(--tab-padding-start) var(--tab-padding-end);
			inset-inline-start: var(--tab-inline-start);
			width: calc((100% - var(--tab-inline-start) - var(--tab-inline-end)) / var(--tab-count));
			pointer-events: none;
			translate: calc(var(--tab-index) * 100%) 0;
			transition: translate 220ms var(--ease-ui);
		}

		.tab-highlight:dir(rtl) { translate: calc(-100% * var(--tab-index)) 0; }

		.tab-highlight::before {
			content: '';
			display: block;
			max-width: 4rem;
			height: 100%;
			margin-inline: auto;
			border-radius: var(--radius-md);
			background: var(--accent-soft);
		}

		.tab-icon {
			display: grid;
			width: 2.75rem;
			height: var(--tab-icon-height);
			place-items: center;
		}

		.mobile-tabs [aria-current] {
			color: var(--accent);
			font-weight: 650;
		}

		.mobile-header a:focus-visible,
		.mobile-tabs :is(a, button):focus-visible,
		.more-destinations a:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: -2px;
		}

		:global(dialog.taxmate-dialog:has(.mobile-more)) {
			top: auto;
			bottom: 0;
			/* Android WebView can paint the popover below the fixed tabs. */
			z-index: 60;
			margin: 0 auto;
			width: 100%;
			max-width: none;
		}

		:global(.mobile-more.taxmate-modal-panel) {
			padding-block-end: env(safe-area-inset-bottom);
			border-end-start-radius: 0;
			border-end-end-radius: 0;
		}

		:global(.mobile-more .taxmate-modal-close) {
			width: 44px;
			height: 44px;
			inset-block-start: 0.375rem;
			inset-inline-end: 0.375rem;
		}

		.more-destinations a {
			display: flex;
			min-height: 3.5rem;
			align-items: center;
			gap: 0.625rem;
			padding: 0.5rem 0.375rem;
			border-radius: var(--radius-md);
			color: var(--fg);
		}

		.more-destinations a + a { border-top: 1px solid var(--border-soft); }
		.more-destinations a:is(:active, [aria-current]) { background: var(--bg-hover); }

		.more-label { flex: 1; min-width: 0; }
		.more-label strong { display: block; font-size: 0.875rem; }
		.more-label small { display: block; color: var(--fg-muted); font-size: 0.75rem; }

		@media (prefers-reduced-motion: reduce) {
			.tab-highlight { transition: none; }
		}

		.more-icon {
			display: grid;
			width: 2rem;
			height: 2rem;
			flex: none;
			place-items: center;
			border-radius: var(--radius-md);
			background: var(--accent-soft);
			color: var(--accent);
		}
	}
</style>

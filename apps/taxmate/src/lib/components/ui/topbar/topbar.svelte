<script lang="ts">
	import { Tooltip } from '../tooltip';
	import * as stylex from '@stylexjs/stylex';
	import { wrapperStyles } from './topbar-wrapper.styles';
	import type { Snippet } from 'svelte';
	import type { Crumb } from '../types';
	import { glyphs } from '../icons';

	let {
		onMenu,
		sidebarExpanded,
		onBack,
		onForward,
		crumbs,
		shortcuts,
		actions
	}: {
		onMenu: () => void;
		sidebarExpanded?: boolean;
		onBack?: () => void;
		onForward?: () => void;
		crumbs: Crumb[];
		shortcuts?: Snippet;
		actions?: Snippet;
	} = $props();
</script>

<div
	data-app-topbar
	data-tauri-drag-region
	class={stylex.attrs(wrapperStyles.root).class}
>
	<button
		type="button"
		class={stylex.attrs(wrapperStyles.menuButton).class}
		onclick={onMenu}
		aria-label="Toggle sidebar"
		aria-expanded={sidebarExpanded}
	>
		<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
			<path d="M2 11C2 7.22876 2 5.34315 3.17157 4.17157C4.34315 3 6.22876 3 10 3H14C17.7712 3 19.6569 3 20.8284 4.17157C22 5.34315 22 7.22876 22 11V13C22 16.7712 22 18.6569 20.8284 19.8284C19.6569 21 17.7712 21 14 21H10C6.22876 21 4.34315 21 3.17157 19.8284C2 18.6569 2 16.7712 2 13V11Z" />
			<path class="sidebar-divider" d="M15 21V3" stroke-linecap="round" />
		</svg>
	</button>

	<nav aria-label="Page history" class={stylex.attrs(wrapperStyles.history).class}>
		<Tooltip label="Go back">
			<button
				type="button"
				class={stylex.attrs(wrapperStyles.menuButton).class}
				onclick={onBack}
				disabled={!onBack}
				aria-label="Go back"
			>
				<glyphs.chevronLeft size={18} color="currentColor" aria-hidden="true" />
			</button>
		</Tooltip>
		<Tooltip label="Go forward">
			<button
				type="button"
				class={stylex.attrs(wrapperStyles.menuButton).class}
				onclick={onForward}
				disabled={!onForward}
				aria-label="Go forward"
			>
				<glyphs.chevronRight size={18} color="currentColor" aria-hidden="true" />
			</button>
		</Tooltip>
	</nav>

	<nav data-tauri-drag-region aria-label="Breadcrumb" class={stylex.attrs(wrapperStyles.breadcrumbs).class}>
		{#each crumbs as crumb, index (index)}
			{#if index > 0}
				<span class={stylex.attrs(wrapperStyles.separator).class} aria-hidden="true">/</span>
			{/if}
			{#if crumb.href}
				<a
					href={crumb.href}
					class={[stylex.attrs(wrapperStyles.link).class, crumb.monospace && 'font-mono']}
				>
					{crumb.label}
				</a>
			{:else}
				<span data-tauri-drag-region aria-current={index === crumbs.length - 1 ? 'page' : undefined} class={[stylex.attrs(wrapperStyles.currentPage).class, crumb.monospace && 'font-mono']}>{crumb.label}</span>
			{/if}
		{/each}
	</nav>

	<div data-tauri-drag-region class={stylex.attrs(wrapperStyles.actions).class}>
		{@render shortcuts?.()}
		{@render actions?.()}
	</div>
</div>

<style>
	.sidebar-divider {
		transition: transform var(--sidebar-slide-duration) var(--sidebar-slide-easing);
	}

	button[aria-expanded='false'] .sidebar-divider {
		transform: translateX(-8px);
	}

	@media (prefers-reduced-motion: reduce) {
		.sidebar-divider {
			transition: none;
		}
	}
</style>

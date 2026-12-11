<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { StyleXStyles } from '@stylexjs/stylex';
	import Button from '../button/button.svelte';
	import ButtonLink from '../button/button-link.svelte';
	import DisclosureChevron from '../disclosure-chevron/disclosure-chevron.svelte';
	import { glyphs } from '../glyphs';
	import { styleAttributes } from '../styles/style-attributes';
	import { errorStateMessage } from './helpers';

	let {
		error,
		title,
		description,
		onRetry,
		retryLabel = 'Retry',
		backHref,
		backLabel,
		variant = 'card',
		announce = true,
		technicalDetails,
		children,
		actions,
		element = $bindable(),
		sx,
		class: className = ''
	}: {
		error?: unknown;
		title?: string;
		description?: string | null;
		onRetry?: () => void | Promise<void>;
		retryLabel?: string;
		backHref?: string;
		backLabel?: string;
		variant?: 'page' | 'card' | 'inline';
		announce?: boolean;
		technicalDetails?: string;
		children?: Snippet;
		actions?: Snippet;
		element?: HTMLDivElement;
		sx?: StyleXStyles;
		class?: string;
	} = $props();

	const attrs = $derived(styleAttributes([sx], className));
	const headingId = $props.id();
	const heading = $derived(title ?? (variant === 'inline' ? undefined : 'Could not load this section'));
	const message = $derived(description === '' || (!description && !error && children) ? '' : errorStateMessage(description ?? undefined, error));
	let retrying = $state(false);

	async function retry() {
		if (!onRetry || retrying) return;
		retrying = true;
		try {
			await onRetry();
		} finally {
			retrying = false;
		}
	}
</script>

<div
	style={attrs.style}
	class={['error-state', variant, attrs.class]}
	data-slot="error-state"
	role={heading && variant !== 'inline' ? 'region' : undefined}
	aria-labelledby={heading && variant !== 'inline' ? headingId : undefined}
	bind:this={element}
	tabindex="-1"
>
	<span class="error-icon" aria-hidden="true"><glyphs.warningTriangle size={variant === 'page' ? 24 : 16} color="currentColor" /></span>
	<div class="error-body">
		<div role={announce ? 'alert' : undefined}>
			{#if heading}
				{#if variant === 'page'}
					<h1 id={headingId} tabindex="-1">{heading}</h1>
				{:else if variant === 'card'}
					<h2 id={headingId}>{heading}</h2>
				{:else}
					<p class="inline-title">{heading}</p>
				{/if}
			{/if}
			{#if message}<p class="error-message">{message}</p>{/if}
			{@render children?.()}
		</div>
		{#if onRetry || (backHref && backLabel) || actions}
			<div class="error-actions">
				{#if onRetry}
					<Button size={variant === 'inline' ? 'sm' : 'md'} variant={variant === 'page' ? 'primary' : 'secondary'} disabled={retrying} onclick={retry}>
						{retrying ? 'Retrying…' : retryLabel}
					</Button>
				{/if}
				{#if backHref && backLabel}
					<ButtonLink href={backHref} variant={onRetry ? 'secondary' : 'primary'}>{backLabel}</ButtonLink>
				{/if}
				{@render actions?.()}
			</div>
		{/if}
		{#if technicalDetails}
			<details>
				<summary><DisclosureChevron />Technical details</summary>
				<p>{technicalDetails}</p>
			</details>
		{/if}
	</div>
</div>

<style>
	.error-state {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
		gap: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-xl);
		padding: clamp(1rem, 3vw, 1.5rem);
		background: var(--bg-elev);
		color: var(--fg);
		text-align: start;
		min-width: 0;
		max-width: 100%;
	}

	.page {
		grid-template-columns: minmax(0, 1fr);
		gap: 1.125rem;
		width: min(100%, 38rem);
		margin: clamp(1.5rem, 8vh, 5rem) auto;
		padding: clamp(1.25rem, 5vw, 2.5rem);
	}

	.inline {
		gap: 0.625rem;
		padding: 0.625rem 0.75rem;
		border-radius: var(--radius-md);
		border-color: color-mix(in oklab, var(--danger) 28%, var(--border));
		background: color-mix(in oklab, var(--danger-soft) 60%, var(--bg-elev));
	}

	.error-icon {
		display: grid;
		place-items: center;
		inline-size: 2.5rem;
		block-size: 2.5rem;
		border-radius: var(--radius-md);
		color: var(--danger);
		background: var(--danger-soft);
	}
	.page .error-icon { inline-size: 3rem; block-size: 3rem; }
	.inline .error-icon { inline-size: 1rem; block-size: 1.375rem; background: none; }

	.error-body { min-width: 0; overflow-wrap: anywhere; }
	h1, h2, .inline-title { margin: 0; color: var(--fg); font-weight: 600; }
	h1 { font-size: clamp(1.5rem, 3vw, 2rem); line-height: 1.2; letter-spacing: -0.025em; }
	h2 { font-size: 1rem; line-height: 1.4; }
	.error-message, .inline-title { font-size: 0.875rem; line-height: 1.5; }
	.error-message { color: var(--fg-muted); margin: 0; white-space: pre-line; max-inline-size: 65ch; }
	.inline .error-message { color: var(--fg); }
	h1 + .error-message, h2 + .error-message { margin-block-start: 0.375rem; }
	.error-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-block-start: 1rem; }
	.inline .error-actions { margin-block-start: 0.5rem; }

	details { border-top: 1px solid var(--border); margin-block-start: 1rem; padding-block-start: 0.75rem; font-size: 0.8125rem; }
	summary { color: var(--fg); cursor: pointer; width: fit-content; }
	details p { margin-block-start: 0.5rem; color: var(--fg-muted); white-space: pre-wrap; }
	summary:focus-visible, .error-state:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>

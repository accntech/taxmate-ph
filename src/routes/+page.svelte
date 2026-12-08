<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './home.styles';
	import { getFieldKitSteps, listSuiteApps } from '$lib/apps/app-shell';
	import { Badge, ButtonLink, Page } from '$lib/components/ui';
	import ArrowRight from '@solar-icons/svelte/category/arrows/Linear/ArrowRight.svelte';
	import ChevronRight from '@solar-icons/svelte/category/arrows/Linear/AltArrowRight.svelte';
	import Library from '@solar-icons/svelte/category/notes/Linear/Notebook.svelte';
	import CheckCircle from '@solar-icons/svelte/category/ui/Linear/CheckCircle.svelte';
	import DocumentText from '@solar-icons/svelte/category/notes/Linear/DocumentText.svelte';
	import BillList from '@solar-icons/svelte/category/money/Linear/BillList.svelte';
	import UsersGroupRounded from
		'@solar-icons/svelte/category/users/Linear/UsersGroupRounded.svelte';

	const suiteApps = listSuiteApps();
	const activeApps = suiteApps.filter((app) => app.status === 'active');
	const plannedApps = suiteApps.filter((app) => app.status !== 'active');
	const kitSteps = getFieldKitSteps();
</script>

{#snippet appIcon(id: string, size = 24)}
	{#if id === 'ebirforms'}
		<DocumentText {size} color="currentColor" />
	{:else if id === 'vat-relief'}
		<BillList {size} color="currentColor" />
	{:else}
		<UsersGroupRounded {size} color="currentColor" />
	{/if}
{/snippet}

<svelte:head>
	<title>TaxMate PH</title>
	<meta
		name="description"
		content="Open eBIRForms, VAT Relief, and Alphalist workspaces from TaxMate PH."
	/>
</svelte:head>

<Page size="lg" class={stylex.attrs(styles.container).class}>
	<div class="suite-home">
		<header class="suite-heading">
			<h1>Tax workspaces</h1>
			<p>Choose a workspace to prepare your Philippine tax files.</p>
		</header>

		<section aria-label="Available workspaces" class="available-workspaces">
			<h2 class="mobile-section-heading">Workspaces</h2>
			{#each activeApps as app (app.id)}
				<div class="active-workspace">
					<div class="workspace-icon" aria-hidden="true">
						{@render appIcon(app.id, 28)}
					</div>
					<div class="workspace-copy">
						<div class="workspace-title">
							<h2>{app.name}</h2>
							<span class="workspace-status">
								<Badge tone="success">
									<CheckCircle size={14} color="currentColor" />
									Available now
								</Badge>
							</span>
						</div>
						<p>{app.description}</p>
					</div>
					<ButtonLink href={app.href} size="touch" class="workspace-action">
						<span class="workspace-action-label">Open {app.name}</span>
						<span class="workspace-action-arrow" aria-hidden="true">
							<ArrowRight size={18} color="currentColor" />
						</span>
						<span class="workspace-action-chevron" aria-hidden="true">
							<ChevronRight size={18} color="currentColor" />
						</span>
					</ButtonLink>
				</div>
			{/each}
		</section>

		<section class="shared-directory" aria-labelledby="directory-heading">
			<h2 id="directory-heading">Shared directory</h2>
			<a class="directory-link" href="/tin-library" aria-label="TIN Library">
				<span class="workspace-icon" aria-hidden="true"><Library size={22} color="currentColor" /></span>
				<span class="workspace-copy">
					<span class="directory-title">TIN Library</span>
					<span class="directory-summary">Taxpayer and counterparty TINs</span>
				</span>
				<ChevronRight size={18} color="currentColor" aria-hidden="true" />
			</a>
		</section>

		{#if plannedApps.length}<section aria-labelledby="planned-heading" class="planned-workspaces">
			<div class="section-heading">
				<h2 id="planned-heading">Planned workspaces</h2>
				<p>Preview what’s coming to the suite.</p>
			</div>
			<div class="planned-list">
				{#each plannedApps as app (app.id)}
					<a href={app.href} class="planned-workspace">
						<span class="planned-icon" aria-hidden="true">
							{@render appIcon(app.id, 22)}
						</span>
						<span class="planned-copy">
							<span class="planned-title">{app.name}</span>
							<span class="planned-description">{app.description}</span>
						</span>
						<span class="preview-action">
							Preview <span class={stylex.attrs(styles.visuallyHidden).class}>{app.name}</span>
							<ArrowRight size={17} color="currentColor" />
						</span>
					</a>
				{/each}
			</div>
		</section>

		{/if}
		<section aria-labelledby="workflow-heading" class="workflow">
			<h2 id="workflow-heading">Your filing workflow</h2>
			<ol>
				{#each kitSteps as step, index (step.id)}
					<li>
						<div class="step-title">
							<span class="step-number" aria-hidden="true">{index + 1}</span>
							<h3>{step.label}</h3>
						</div>
						<p>{step.description}</p>
					</li>
				{/each}
			</ol>
		</section>
	</div>
</Page>

<style>
	.suite-home {
		display: grid;
		gap: 2.5rem;
		padding-block: 0.75rem;
	}

	h1, h2, h3, p { margin: 0; }

	.suite-heading h1 {
		font-size: 1.75rem;
		font-weight: 650;
		letter-spacing: -0.025em;
		line-height: 1.25;
	}

	.suite-heading p { margin-top: 0.5rem; color: var(--fg-muted); }
	.available-workspaces { display: grid; gap: 1rem; }
	.mobile-section-heading,
	.workspace-action-chevron,
	.shared-directory { display: none; }
	.workspace-action-arrow { display: contents; }

	.active-workspace {
		display: flex;
		align-items: center;
		gap: 1.25rem;
		padding: 2rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-panel);
		background: var(--bg-elev);
	}

	.workspace-icon {
		display: grid;
		flex-shrink: 0;
		place-items: center;
		width: 3.5rem;
		height: 3.5rem;
		border-radius: var(--radius-field);
		background: var(--accent-soft);
		color: var(--accent);
	}

	.workspace-copy { flex: 1; min-width: 0; }
	.workspace-title { display: flex; align-items: center; flex-wrap: wrap; gap: 0.75rem; }
	.workspace-title h2 { font-size: 1.375rem; font-weight: 650; letter-spacing: -0.02em; }
	.workspace-copy p { margin-top: 0.5rem; color: var(--fg-muted); line-height: 1.6; }
	.active-workspace :global(.workspace-action) {
		flex-shrink: 0;
		min-height: 3rem;
		padding-inline: 1rem;
		font-size: 0.9375rem;
	}

	.section-heading h2, .workflow > h2 { font-size: 1rem; font-weight: 600; }
	.section-heading p { margin-top: 0.25rem; color: var(--fg-muted); font-size: 0.875rem; }
	.planned-list { margin-top: 1rem; border-top: 1px solid var(--border); }

	.planned-workspace {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 1.25rem 0.75rem;
		border-bottom: 1px solid var(--border);
		color: var(--fg);
		text-decoration: none;
		transition: background-color 150ms ease-out;
	}

	.planned-workspace:hover { background: var(--bg-hover); }
	.planned-workspace:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
	.planned-icon { display: flex; color: var(--fg-muted); }
	.planned-copy { display: grid; gap: 0.25rem; flex: 1; min-width: 0; }
	.planned-title { font-weight: 600; }
	.planned-description { color: var(--fg-muted); font-size: 0.875rem; line-height: 1.5; }
	.preview-action { display: flex; align-items: center; gap: 0.5rem; color: var(--accent); font-size: 0.875rem; font-weight: 600; }

	.workflow { margin-top: 0.25rem; }
	.workflow ol { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1.5rem; list-style: none; padding: 0; margin: 1rem 0 0; }
	.step-title { display: flex; gap: 0.5rem; align-items: center; }
	.step-number { color: var(--fg-muted); font-size: 0.75rem; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
	.step-title h3 { font-size: 0.875rem; font-weight: 600; }
	.workflow li p { margin-top: 0.5rem; font-size: 0.8125rem; line-height: 1.6; color: var(--fg-muted); }

	@container (max-width: 48rem) {
		.active-workspace { flex-wrap: wrap; padding: 1.5rem; }
		.active-workspace :global(.workspace-action) { margin-left: 4.75rem; }
		.workflow ol { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}

	@container (max-width: 30rem) {
		.suite-home { gap: 2rem; padding-block: 0.25rem; }
		.active-workspace { gap: 1rem; padding: 1.25rem; }
		.workspace-title { gap: 0.5rem; }
		.workspace-icon { width: 2.75rem; height: 2.75rem; }
		.workspace-copy { flex-basis: calc(100% - 3.75rem); }
		.active-workspace :global(.workspace-action) { margin-left: 0; width: 100%; }
		.planned-workspace { flex-wrap: wrap; gap: 0.75rem; padding-inline: 0; }
		.planned-copy { flex-basis: calc(100% - 2.25rem); }
		.preview-action { margin-left: 2.125rem; }
		.workflow ol { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
	}

	@media (width < 48rem) {
		:global(html:not([data-tauri-platform])) .suite-home {
			gap: 1.25rem;
		}

		:global(html:not([data-tauri-platform])) .available-workspaces {
			gap: 0;
		}

		:global(html:not([data-tauri-platform])) .mobile-section-heading,
		:global(html:not([data-tauri-platform])) .shared-directory {
			display: block;
		}

		:global(html:not([data-tauri-platform])) .mobile-section-heading,
		:global(html:not([data-tauri-platform])) .shared-directory h2 {
			margin-bottom: 0.5rem;
			font-size: 1rem;
			font-weight: 650;
		}

		:global(html:not([data-tauri-platform])) .active-workspace,
		:global(html:not([data-tauri-platform])) .directory-link {
			position: relative;
			display: grid;
			grid-template-columns: 2.375rem minmax(0, 1fr) 1.125rem;
			align-items: center;
			gap: 0.75rem;
			min-height: 4.25rem;
			padding: 0.625rem 0.75rem;
			background: var(--bg-elev);
			color: var(--fg);
		}

		:global(html:not([data-tauri-platform])) .active-workspace {
			border-radius: 0;
		}

		:global(html:not([data-tauri-platform])) .active-workspace:first-of-type {
			border-start-start-radius: var(--radius-panel);
			border-start-end-radius: var(--radius-panel);
		}

		:global(html:not([data-tauri-platform])) .active-workspace:last-of-type {
			border-end-start-radius: var(--radius-panel);
			border-end-end-radius: var(--radius-panel);
		}

		:global(html:not([data-tauri-platform])) .active-workspace + .active-workspace {
			border-block-start: 0;
		}

		:global(html:not([data-tauri-platform])) .directory-link {
			border: 1px solid var(--border);
			border-radius: var(--radius-panel);
			text-decoration: none;
		}

		:global(html:not([data-tauri-platform])) .workspace-icon {
			width: 2.375rem;
			height: 2.375rem;
		}

		:global(html:not([data-tauri-platform])) .workspace-icon :global(svg) {
			width: 1.375rem;
			height: 1.375rem;
		}

		:global(html:not([data-tauri-platform])) .workspace-title h2,
		:global(html:not([data-tauri-platform])) .directory-title {
			font-size: 0.9375rem;
			font-weight: 650;
		}

		:global(html:not([data-tauri-platform])) .workspace-copy p,
		:global(html:not([data-tauri-platform])) .directory-summary {
			display: block;
			margin-top: 0.125rem;
			font-size: 0.8125rem;
			line-height: 1.4;
			color: var(--fg-muted);
		}

		:global(html:not([data-tauri-platform])) .workspace-status,
		:global(html:not([data-tauri-platform])) .workspace-action-arrow {
			display: none;
		}

		:global(html:not([data-tauri-platform])) .workspace-action-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		:global(html:not([data-tauri-platform])) .active-workspace :global(.workspace-action) {
			position: absolute;
			inset: 0;
			justify-content: flex-end;
			width: auto;
			min-height: 0;
			margin: 0;
			padding-inline: 0.75rem;
			border: 0;
			border-radius: inherit;
			background: transparent;
			color: var(--fg-muted);
		}

		:global(html:not([data-tauri-platform])) .workspace-action-chevron {
			display: flex;
		}

		:global(html:not([data-tauri-platform])) .active-workspace :global(.workspace-action:focus-visible),
		:global(html:not([data-tauri-platform])) .directory-link:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: -2px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.planned-workspace { transition: none; }
	}
</style>

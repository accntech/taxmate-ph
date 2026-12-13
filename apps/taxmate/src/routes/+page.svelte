<script lang="ts">
	import { resolve } from '$app/paths';
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './home.styles';
	import { getFieldKitSteps, listSuiteApps } from '#lib/apps/app-shell.ts';
	import { Page } from '#lib/components/ui/index.ts';
	import HomeTaxCalendar from '#lib/tax-calendar/home-tax-calendar.svelte';
	import ArrowRight from '@solar-icons/svelte/linear/arrow-right';
	import ChevronRight from '@solar-icons/svelte/linear/alt-arrow-right';
	import Library from '@solar-icons/svelte/linear/notebook';
	import DocumentText from '@solar-icons/svelte/linear/document-text';
	import BillList from '@solar-icons/svelte/linear/bill-list';
	import UsersGroupRounded from
		'@solar-icons/svelte/linear/users-group-rounded';

	const apps = listSuiteApps();
	const activeApps = apps.filter((app) => app.status === 'active');
	const plannedApps = apps.filter((app) => app.status !== 'active');
	const kitSteps = getFieldKitSteps();
	const icons = { ebirforms: DocumentText, 'vat-relief': BillList, alphalist: UsersGroupRounded };
</script>

<svelte:head>
	<title>TaxMate PH</title>
	<meta name="description" content="Open TaxMate workspaces and browse BIR tax deadlines by year." />
</svelte:head>

<Page class={stylex.attrs(styles.container).class}>
	<div class="suite-home">
		<header class="suite-heading">
			<h1>Tax workspaces</h1>
			<p>Prepare tax files and check BIR deadlines from Home.</p>
		</header>

		<section aria-label="Available workspaces" class="available-workspaces">
			{#each activeApps as app (app.id)}
				{@const Icon = icons[app.id]}
				<a class="workspace-link" href={resolve(app.href)} aria-label={`Open ${app.name}`}>
					<span class="workspace-icon" aria-hidden="true"><Icon size={23} color="currentColor" /></span>
					<div class="workspace-copy">
						<h2>{app.name}</h2>
						<p>{app.description}</p>
					</div>
					<span class="workspace-arrow" aria-hidden="true"><ArrowRight size={17} color="currentColor" /></span>
				</a>
			{/each}
		</section>

		<section class="shared-directory" aria-labelledby="directory-heading">
			<h2 id="directory-heading">Shared directory</h2>
			<a class="workspace-link" href={resolve('/tin-library')} aria-label="TIN Library">
				<span class="workspace-icon" aria-hidden="true"><Library size={21} color="currentColor" /></span>
				<div class="workspace-copy">
					<strong>TIN Library</strong>
					<p>Taxpayer and counterparty TINs</p>
				</div>
				<span class="workspace-arrow" aria-hidden="true"><ChevronRight size={17} color="currentColor" /></span>
			</a>
		</section>

		<HomeTaxCalendar />

		{#if plannedApps.length}
			<section aria-labelledby="planned-heading" class="planned-workspaces">
				<h2 id="planned-heading">Planned workspaces</h2>
				{#each plannedApps as app (app.id)}
					{@const Icon = icons[app.id]}
					<a href={resolve(app.href)} class="workspace-link" aria-label={`Preview ${app.name}`}>
						<span class="workspace-icon" aria-hidden="true"><Icon size={22} color="currentColor" /></span>
						<div class="workspace-copy">
							<h3>{app.name}</h3>
							<p>{app.description}</p>
						</div>
						<span class="workspace-arrow" aria-hidden="true"><ArrowRight size={17} color="currentColor" /></span>
					</a>
				{/each}
			</section>
		{/if}

		<section aria-labelledby="workflow-heading" class="workflow">
			<h2 id="workflow-heading">Your filing workflow</h2>
			<ol>
				{#each kitSteps as step (step.id)}
					<li>
						<h3>{step.label}</h3>
						<p>{step.description}</p>
					</li>
				{/each}
			</ol>
		</section>
	</div>
</Page>

<style>
	.suite-home { display: grid; gap: 1.4rem; padding-block: 0.75rem; }
	h1, h2, h3, p { margin: 0; }
	.suite-heading h1 { font-size: clamp(1.7rem, 3vw, 2.35rem); line-height: 1.13; letter-spacing: -0.025em; }
	.suite-heading p { margin-top: 0.4rem; color: var(--fg-muted); font-size: 0.95rem; }
	.available-workspaces { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.8rem; }
	.workspace-link {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: start;
		gap: 0.75rem;
		min-width: 0;
		padding: 1.05rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-panel);
		background: var(--bg-elev);
		box-shadow: var(--shadow-ui-sm);
		color: var(--fg);
		text-decoration: none;
		transition: background-color 130ms ease-out, border-color 130ms ease-out;
	}
	.workspace-link:hover { background: var(--bg-hover); border-color: var(--accent); }
	.workspace-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.workspace-icon {
		display: grid;
		place-items: center;
		width: 2.65rem;
		height: 2.65rem;
		border-radius: var(--radius-field);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.workspace-copy h2, .workspace-copy h3, .workspace-copy strong { font-size: 1rem; font-weight: 650; line-height: 1.25; }
	.workspace-copy p { margin-top: 0.2rem; color: var(--fg-muted); font-size: 0.81rem; line-height: 1.45; }
	.workspace-arrow { display: flex; align-self: center; color: var(--accent); }
	.shared-directory { display: none; }
	.shared-directory h2, .planned-workspaces h2 { margin-bottom: 0.5rem; font-size: 1rem; font-weight: 650; }
	.planned-workspaces .workspace-link + .workspace-link { margin-top: 0.55rem; }
	.workflow { padding: 1rem 1.4rem; background: var(--bg-elev); border: 1px solid var(--border); border-radius: var(--radius-panel); }
	.workflow h2 { font-size: 1rem; font-weight: 650; }
	.workflow ol { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1rem; margin: 0.65rem 0 0; padding: 0; list-style: none; }
	.workflow li { padding-top: 0.55rem; border-top: 1px solid var(--border-soft); }
	.workflow h3 { font-size: 0.84rem; font-weight: 650; }
	.workflow li p { margin-top: 0.2rem; font-size: 0.78rem; line-height: 1.5; color: var(--fg-muted); }

	@container (max-width: 56rem) {
		.workspace-link { grid-template-columns: auto minmax(0, 1fr); }
		.workspace-arrow { display: none; }
	}
	@container (max-width: 40rem) {
		.available-workspaces { grid-template-columns: 1fr; gap: 0; }
		.workspace-link {
			grid-template-columns: auto minmax(0, 1fr) auto;
			align-items: center;
			padding: 0.7rem 0.85rem;
		}
		.workspace-arrow { display: flex; }
		.available-workspaces .workspace-link + .workspace-link { margin-block-start: -1px; }
		.available-workspaces .workspace-link:hover { z-index: 1; }
		.available-workspaces .workspace-link:focus-visible { z-index: 2; outline-offset: -2px; }
		.available-workspaces .workspace-link:not(:first-child) { border-start-start-radius: 0; border-start-end-radius: 0; }
		.available-workspaces .workspace-link:not(:last-child) { border-end-start-radius: 0; border-end-end-radius: 0; }
		.workflow ol { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (width < 48rem) {
		:global(html:not([data-tauri-platform])) .shared-directory { display: block; }
	}
	@media (prefers-reduced-motion: reduce) { .workspace-link { transition: none; } }
</style>

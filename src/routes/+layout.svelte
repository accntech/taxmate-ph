<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './layout.styles';
	import { browser } from '$app/environment';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		listSuiteNavItems,
		buildTaxpayerRoute,
		type SuiteNavItem
	} from '$lib/apps/app-shell';
	import { setRegisterTaxpayerBreadcrumb, type ReadTaxpayerBreadcrumb } from '$lib/apps/taxpayer-breadcrumb';
	import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
	import { businessTaxFormNumber, getBusinessTaxForm } from '$lib/forms/business-tax';
	import { formatTinInput } from '$lib/profiles/profile';
	import { alphaFilingHref, alphaFilingsHref } from '$lib/alphalist/routes';
	import { vatListingHref, vatListingKind, vatListingsHref } from '$lib/vat-relief/routes';
	import { displayMonth, isMonth, lists as vatLists } from '$lib/vat-relief/relief.js';
	import { settings } from '$lib/settings.svelte';
	import Home2 from '@solar-icons/svelte/category/ui/Linear/Home2.svelte';
	import DocumentText from '@solar-icons/svelte/category/notes/Linear/DocumentText.svelte';
	import BillList from '@solar-icons/svelte/category/money/Linear/BillList.svelte';
	import UsersGroupRounded from
		'@solar-icons/svelte/category/users/Linear/UsersGroupRounded.svelte';
	import Settings from '@solar-icons/svelte/category/settings/Linear/Settings.svelte';
	import Home2Filled from '@solar-icons/svelte/category/ui/Bold/Home2.svelte';
	import DocumentTextFilled from '@solar-icons/svelte/category/notes/Bold/DocumentText.svelte';
	import BillListFilled from '@solar-icons/svelte/category/money/Bold/BillList.svelte';
	import UsersGroupRoundedFilled from '@solar-icons/svelte/category/users/Bold/UsersGroupRounded.svelte';
	import SettingsFilled from '@solar-icons/svelte/category/settings/Bold/Settings.svelte';
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import WindowTitlebar from '$lib/window-titlebar.svelte';
	import MobileNavigation from '$lib/apps/mobile-navigation.svelte';
	import { setRegisterMobileBack, type ReadMobileBack } from '$lib/apps/mobile-back';
	import TitlebarActions from '$lib/titlebar-actions.svelte';
	import { Sidebar, Topbar, type Crumb } from '$lib/components/ui';
	import { Tooltip } from '$lib/components/ui/tooltip';
	import { refreshDevStylesheet } from '$lib/components/ui/stylex-dev';
	import '@fontsource-variable/inter';
	import '@fontsource-variable/source-serif-4';
	import '@fontsource/arimo/400.css';
	import '@fontsource/arimo/700.css';
	import '$lib/components/ui/styles/scales.css';
	import '../app.css';

	let { children } = $props();
	const waitForStyleX = browser && import.meta.env.DEV;
	const native = browser && isTauri();
	const android = native && (
		document.documentElement.hasAttribute('data-android-system-bars') || navigator.userAgent.includes('Android')
	);
	const restartBlocked = $derived(
		workspace.isSavingDraft || workspace.isSubmitting || workspace.isPersisting ||
		(Boolean(page.params.formCode) && workspace.hasUnsavedChanges)
	);
	let stylesReady = $state(!waitForStyleX);
	let stopStyleXRefresh: (() => void) | undefined;
	let mobileOpen = $state(false);
	let isMobile = $state(browser && window.matchMedia('(not (min-width: 48rem))').matches);
	let historyPosition = $state(0);
	let firstHistoryPosition = $state(0);
	let lastHistoryPosition = $state(0);
	let returnsOpenedFromProfile = $state(false);
	const desktopScrollPositions = new Map<number, number>();
	beforeNavigate(() => {
		if (document.documentElement.hasAttribute('data-tauri-platform')) {
			desktopScrollPositions.set(historyPosition, document.body.scrollTop);
		}
	});
	afterNavigate((navigation) => {
		const { from, to } = navigation;
		if (to?.route.id === '/ebirforms/taxpayers/[id]/forms' &&
			(from?.route.id !== to.route.id || from.params?.id !== to.params?.id)) {
			returnsOpenedFromProfile = from?.route.id === '/ebirforms/taxpayers/[id]' &&
				from.params?.id === to.params?.id;
		}
		if (navigation.type === 'popstate') {
			historyPosition += navigation.delta;
			firstHistoryPosition = Math.min(firstHistoryPosition, historyPosition);
			lastHistoryPosition = Math.max(lastHistoryPosition, historyPosition);
		} else if (navigation.type !== 'enter' && navigation.from?.url.href !== navigation.to?.url.href) {
			historyPosition += 1;
			lastHistoryPosition = historyPosition;
		}
		if (document.documentElement.hasAttribute('data-tauri-platform')) {
			if (navigation.type === 'popstate') {
				document.body.scrollTop = desktopScrollPositions.get(historyPosition) ?? 0;
			} else if (navigation.from?.url.pathname !== navigation.to?.url.pathname && !navigation.to?.url.hash) {
				// Query-only navigation (including return pagination) keeps its scroll.
				document.body.scrollTop = 0;
			}
		}
	});

	function skipToContent(event: MouseEvent) {
		const main = document.getElementById('main-content');
		if (!main) return;
		event.preventDefault();
		main.scrollIntoView();
		main.focus({ preventScroll: true });
	}

	const navItems = listSuiteNavItems();
	let mobileBackReaders = $state.raw<ReadMobileBack[]>([]);
	setRegisterMobileBack((read) => {
		mobileBackReaders = [...mobileBackReaders, read];
		return () => { mobileBackReaders = mobileBackReaders.filter(reader => reader !== read); };
	});
	let readTaxpayerBreadcrumb = $state.raw<ReadTaxpayerBreadcrumb>();
	setRegisterTaxpayerBreadcrumb((readBreadcrumb) => {
		readTaxpayerBreadcrumb = readBreadcrumb;
		return () => {
			if (readTaxpayerBreadcrumb === readBreadcrumb) readTaxpayerBreadcrumb = undefined;
		};
	});

	let pathname = $derived(page.url.pathname);
	const taxpayerDetails = $derived(
		page.route.id === '/ebirforms/taxpayers/[id]' ||
		page.route.id === '/vat-relief/taxpayers/[id]' ||
		page.route.id === '/alphalist/taxpayers/[id]'
	);
	const taxpayerDetailsCrumb = { label: 'Taxpayer details' };
	let recordWorkspace = $derived(/^\/(?:ebirforms|vat-relief|alphalist|tin-library)(?:\/|$)/.test(pathname));
	let onSettings = $derived(pathname === '/settings' || pathname.startsWith('/settings/'));
	const taxpayerCrumbs: Crumb[] = $derived.by(() => {
		const taxpayer = readTaxpayerBreadcrumb?.();
		return taxpayer ? [{ ...taxpayer, monospace: true }] : [];
	});
	let crumbs: Crumb[] = $derived.by(() => {
		if (onSettings) return [{ label: 'Settings' }];

		if (pathname.startsWith('/alphalist/')) {
			const directory = { label: 'Alphalist', href: '/alphalist' };
			const { id, filingId, recordId } = page.params;
			const screen = page.data.alphaScreen;
			if (screen === 'profile-new') return [directory, { label: 'New taxpayer' }];
			if (taxpayerDetails) return [directory, taxpayerDetailsCrumb];
			const trail = [directory, ...taxpayerCrumbs];
			if (screen === 'profile-edit') return [...trail, { label: 'Edit taxpayer' }];
			const filings = { label: id ? 'Filings' : 'All filings', href: alphaFilingsHref(id) };
			if (screen === 'filing-new') return [...trail, filings, { label: 'Create filing' }];
			if (filingId) {
				if (screen === 'record-new' || screen === 'record-edit') {
					return [...trail, filings, { label: 'Filing', href: alphaFilingHref(filingId, id) },
						{ label: recordId ? 'Edit record' : 'Add record' }];
				}
				return [...trail, filings, { label: 'Filing' }];
			}
			return [...trail, { label: filings.label }];
		}

		if (pathname.startsWith('/vat-relief/taxpayers/')) {
			const directory = { label: 'VAT Relief', href: '/vat-relief' };
			if (pathname === '/vat-relief/taxpayers/new') return [directory, { label: 'New taxpayer' }];
			if (taxpayerDetails) return [directory, taxpayerDetailsCrumb];
			const { id, month, listingType } = page.params;
			const trail = [directory, ...taxpayerCrumbs];
			if (pathname.endsWith('/edit')) return [...trail, { label: 'Edit taxpayer' }];
			if (id && month && listingType) {
				const kind = vatListingKind(listingType);
				const listings = { label: 'VAT listings', href: vatListingsHref(id) };
				if (!kind || !isMonth(month)) return [...trail, listings, { label: 'VAT listing' }];
				const label = `${vatLists[kind].title} · ${displayMonth(month)}`;
				const entry = page.url.searchParams.get('entry');
				if (entry === 'add' || entry === 'edit') {
					const href = vatListingHref(id, month, kind, page.url.searchParams.get('new') === 'true');
					return [...trail, listings, { label, href }, { label: `${entry === 'edit' ? 'Edit' : 'Add'} ${vatLists[kind].singular}` }];
				}
				return [...trail, listings, { label }];
			}
			return [...trail, { label: 'VAT listings' }];
		}

		if (pathname === '/ebirforms/taxpayers' || pathname.startsWith('/ebirforms/taxpayers/')) {
			if (page.url.searchParams.get('from') === 'tin-library') {
				const library = { label: 'TIN Library', href: '/tin-library' };
				if (pathname === '/ebirforms/taxpayers/new') return [library, { label: 'New taxpayer' }];
				if (pathname.endsWith('/edit')) return [library, { label: 'Edit taxpayer' }];
			}
			const directory = { label: 'eBIRForms', href: '/ebirforms/taxpayers' };
			if (pathname === directory.href) return [{ label: directory.label }];
			if (pathname === `${directory.href}/new`) return [directory, { label: 'New taxpayer' }];
			if (taxpayerDetails) return [directory, taxpayerDetailsCrumb];

			const id = page.params.id;
			if (!id) return [directory];
			const taxpayerPath = buildTaxpayerRoute(id);
			const profile = workspace.profiles.find(profile => profile.id === id);
			const taxpayer = {
				label: profile ? formatTinInput(profile) : 'Taxpayer',
				href: taxpayerPath,
				monospace: !!profile
			};
			if (pathname === `${taxpayerPath}/edit`) return [directory, taxpayer, { label: 'Edit taxpayer' }];
			if (pathname === `${taxpayerPath}/forms`) return [directory, taxpayer, { label: 'Tax Returns' }];
			if (page.params.formCode) {
				const businessTax = getBusinessTaxForm(page.params.formCode);
				const formLabel = businessTax
					? `${businessTaxFormNumber(businessTax.code)} · ${businessTax.revision}`
					: page.params.formCode;
				return [directory, taxpayer, { label: 'Tax Returns', href: `${taxpayerPath}/forms` },
					{ label: `BIR Form ${formLabel}`, monospace: !businessTax }];
			}
			return [directory, { label: taxpayer.label, monospace: taxpayer.monospace }];
		}

		const current = navItems.find((item) => isCurrent(item));
		return [{ label: current?.name ?? 'Workspace' }];
	});

	const currentWorkspace = $derived(navItems.find(isCurrent));
	// Profile editor links are shortcuts, so keep mobile Back on the workspace hierarchy.
	const mobileParent = $derived(
		page.route?.id === '/ebirforms/taxpayers/[id]/forms' && !returnsOpenedFromProfile
			? crumbs[0]
			: crumbs.slice(0, -1).findLast(crumb => crumb.href && crumb !== taxpayerCrumbs[0])
	);
	const mobileBack = $derived(mobileBackReaders.map(read => read()).findLast(Boolean));
	const vatEntry = $derived(page.url.searchParams.get('entry'));
	const focusedEditor = $derived(
		Boolean(page.params.formCode) || /\/(?:new|edit)$/.test(pathname) ||
		(pathname.startsWith('/vat-relief/') && (vatEntry === 'add' || vatEntry === 'edit'))
	);

	function handleMenu() {
		if (isMobile) {
			mobileOpen = !mobileOpen;
			return;
		}

		settings.setSidebarCollapsed(!settings.sidebarCollapsed);
	}

	function isCurrent(item: SuiteNavItem) {
		if (item.id === 'home') {
			return pathname === '/';
		}

		if (item.id === 'ebirforms') {
			return pathname.startsWith('/ebirforms');
		}

		return pathname === item.href || pathname.startsWith(`${item.href}/`);
	}

	function finishStyleXStartup(event: Event) {
		const link = event.currentTarget;
		if (stylesReady || !(link instanceof HTMLLinkElement)) return;
		stylesReady = true;
		stopStyleXRefresh = refreshDevStylesheet(link);
	}

	onDestroy(() => stopStyleXRefresh?.());
	onMount(() => settings.init());
	onMount(() => {
		if (!isTauri()) return;
		const { body } = document;
		const thumbOpacity = 30;
		const idleDelay = 600;
		const fadeDuration = 240;
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
		let idleTimer: number | undefined;
		let fadeFrame = 0;

		function hidePageScrollbar() {
			body.style.removeProperty('--page-scrollbar-opacity');
		}

		function fadePageScrollbar() {
			idleTimer = undefined;
			if (reducedMotion.matches) {
				hidePageScrollbar();
				return;
			}

			const fadeStart = performance.now();
			// WebKit does not repaint the thumb during a CSS color transition.
			function drawFade() {
				const remaining = 1 - (performance.now() - fadeStart) / fadeDuration;
				if (remaining <= 0) {
					hidePageScrollbar();
					return;
				}
				body.style.setProperty('--page-scrollbar-opacity', `${thumbOpacity * remaining}%`);
				fadeFrame = window.requestAnimationFrame(drawFade);
			}
			fadeFrame = window.requestAnimationFrame(drawFade);
		}

		function showPageScrollbar() {
			if (idleTimer === undefined) {
				window.cancelAnimationFrame(fadeFrame);
				body.style.setProperty('--page-scrollbar-opacity', `${thumbOpacity}%`);
			}
			window.clearTimeout(idleTimer);
			idleTimer = window.setTimeout(fadePageScrollbar, idleDelay);
		}

		body.addEventListener('scroll', showPageScrollbar, { passive: true });
		return () => {
			body.removeEventListener('scroll', showPageScrollbar);
			window.clearTimeout(idleTimer);
			window.cancelAnimationFrame(fadeFrame);
			hidePageScrollbar();
		};
	});
	onMount(() => {
		if (!isTauri()) return;
		const subscription = import('$lib/ui-agent').then(({ listenForUiAgentRequests }) => listenForUiAgentRequests());
		void subscription.catch(error => console.warn('TaxMate UI agent could not start', error));
		return () => { void subscription.then(unlisten => unlisten?.()).catch(() => {}); };
	});
</script>

{#snippet sidebarLink(collapsed: boolean, label: string, link: Snippet)}
	{#if collapsed}
		<Tooltip {label} placement="right" floating sx={styles.sidebarTooltip}>
			{@render link()}
		</Tooltip>
	{:else}
		{@render link()}
	{/if}
{/snippet}

{#snippet appIcon(id: SuiteNavItem['id'], selected = false, size = 18)}
	<span class={stylex.attrs(styles.appIcon).class} aria-hidden="true">
		{#if id === 'home'}
			{@const Icon = selected ? Home2Filled : Home2}
			<Icon {size} color="currentColor" />
		{:else if id === 'ebirforms'}
			{@const Icon = selected ? DocumentTextFilled : DocumentText}
			<Icon {size} color="currentColor" />
		{:else if id === 'vat-relief'}
			{@const Icon = selected ? BillListFilled : BillList}
			<Icon {size} color="currentColor" />
		{:else if id === 'tin-library'}
			{@const squircle = 'M12 2C21.4 2 22 2.6 22 12S21.4 22 12 22 2 21.4 2 12 2.6 2 12 2Z'}
			{@const digits = `M6.4 8.7 8.6 7.3H10V15.2H11.3V16.7H6.4V15.2H8.4V9.2L6.4 10.4Z
				M12.4 9.9A2.8 2.8 0 0 1 18 9.9C18 12 15.1 13.4 14.2 15.2H18V16.7H12.3V16
				C12.3 13.3 16.4 11.5 16.4 9.9A1.2 1.2 0 0 0 14 9.9Z`}
			<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
				{#if selected}
					<path fill="currentColor" fill-rule="evenodd" d={`${squircle} ${digits}`} />
				{:else}
					<path fill="none" stroke="currentColor" stroke-width="1.5" d={squircle} />
					<path fill="currentColor" d={digits} />
				{/if}
			</svg>
		{:else}
			{@const Icon = selected ? UsersGroupRoundedFilled : UsersGroupRounded}
			<Icon {size} color="currentColor" />
		{/if}
	</span>
{/snippet}

<svelte:head>
	<title>TaxMate PH</title>
	{#if waitForStyleX}
		<!-- The first route's modules are loaded, so StyleX can serve their rules. -->
		<link
			rel="stylesheet"
			href="/virtual:stylex.css"
			onload={finishStyleXStartup}
			onerror={finishStyleXStartup}
		/>
	{/if}
</svelte:head>

{#if stylesReady}
	<a class="skip-link" href="#main-content" onclick={skipToContent}>Skip to content</a>

	<WindowTitlebar>
		<Topbar
			{crumbs}
			onMenu={handleMenu}
			sidebarExpanded={isMobile ? mobileOpen : !settings.sidebarCollapsed}
			onBack={historyPosition > firstHistoryPosition ? () => history.back() : undefined}
			onForward={historyPosition < lastHistoryPosition ? () => history.forward() : undefined}
		>
			{#snippet actions()}
				{#if !isMobile || (native && !android)}
					<TitlebarActions {restartBlocked} />
				{/if}
			{/snippet}
		</Topbar>
	</WindowTitlebar>

	<MobileNavigation
		compact={isMobile}
		showTabs={!focusedEditor}
		items={navItems}
		current={currentWorkspace}
		parent={mobileParent}
		{mobileBack}
		{onSettings}
		icon={appIcon}
	>
		{#snippet actions()}
			{#if isMobile}
				<TitlebarActions {restartBlocked} showNotifications={android || !native} />
			{/if}
		{/snippet}
	</MobileNavigation>

	<div class="app-shell" data-mobile-tabs={!focusedEditor || undefined} data-collapsed={settings.sidebarCollapsed && !isMobile ? 'true' : undefined}>
		<Sidebar
			collapsed={settings.sidebarCollapsed}
			bind:mobileOpen
			bind:isMobile
			storageKey="taxmate-ph-sidebar"
		>
			{#snippet header({ collapsed: sidebarCollapsed })}
				{#snippet link()}
					<a class={['brand', { collapsed: sidebarCollapsed }]} href="/" aria-label="TaxMate PH home" onclick={() => (mobileOpen = false)}>
						<img src="/brand/taxmate-logo.png" alt="TaxMate logo" width="36" height="36" />
						{#if !sidebarCollapsed}<span>TaxMate PH</span>{/if}
					</a>
				{/snippet}
				{@render sidebarLink(sidebarCollapsed, 'TaxMate PH home', link)}
			{/snippet}

			{#snippet content({ collapsed: sidebarCollapsed })}
				<span
					class={["sidebar-reveal-anim", (sidebarCollapsed ? stylex.attrs(styles.workspaceLabel, styles.collapsedLabel).class : stylex.attrs(styles.workspaceLabel).class)]}
				>
					Workspaces
				</span>
				{#each navItems as item (item.id)}
					{#snippet link()}
						<a
							aria-current={isCurrent(item) ? 'page' : undefined}
							aria-label={sidebarCollapsed ? item.name : undefined}
							data-taxmate-agent={item.id === 'ebirforms' ? 'eBIRForms' : undefined}
							class={["sidebar-row-anim", (sidebarCollapsed
								? (isCurrent(item) ? stylex.attrs(styles.navigationRow, styles.collapsedNavigation, styles.activeCollapsedNavigation).class : stylex.attrs(styles.navigationRow, styles.collapsedNavigation).class)
								: (isCurrent(item) ? stylex.attrs(styles.navigationRow, styles.expandedNavigation, styles.activeNavigation).class : stylex.attrs(styles.navigationRow, styles.expandedNavigation).class))]}
							href={item.href}
						>
							{@render appIcon(item.id, isCurrent(item))}
							<span
								class={["sidebar-reveal-anim", (sidebarCollapsed ? stylex.attrs(styles.navigationCopy, styles.collapsedLabel).class : stylex.attrs(styles.navigationCopy).class)]}
							>
								<span class={stylex.attrs(styles.navigationDetails).class}>
									<span class={stylex.attrs(styles.navigationHeading).class}>
										<span class={stylex.attrs(styles.truncatedLabel).class}>{item.name}</span>
									</span>
									<span class={stylex.attrs(styles.navigationDescription).class}>
										{item.description}
									</span>
								</span>
							</span>
						</a>
					{/snippet}
					{@render sidebarLink(sidebarCollapsed, item.name, link)}
				{/each}

			{/snippet}

			{#snippet footer({ collapsed: sidebarCollapsed })}
				<div class={stylex.attrs(styles.footer).class}>
					{#snippet link()}
						<a
							href="/settings"
							aria-current={onSettings ? 'page' : undefined}
							class={["sidebar-row-anim", (sidebarCollapsed
								? (onSettings ? stylex.attrs(styles.navigationRow, styles.collapsedNavigation, styles.activeCollapsedNavigation).class : stylex.attrs(styles.navigationRow, styles.collapsedNavigation).class)
								: (onSettings ? stylex.attrs(styles.navigationRow, styles.expandedSettings, styles.activeNavigation).class : stylex.attrs(styles.navigationRow, styles.expandedSettings).class))]}
						>
							<span class={stylex.attrs(styles.settingsIcon).class} aria-hidden="true">
								{#if onSettings}
									<SettingsFilled size={18} color="currentColor" />
								{:else}
									<Settings size={18} color="currentColor" />
								{/if}
							</span>
							<span
								class={["sidebar-reveal-anim", (sidebarCollapsed ? stylex.attrs(styles.settingsLabel, styles.collapsedLabel).class : stylex.attrs(styles.settingsLabel).class)]}
							>
								Settings
							</span>
						</a>
					{/snippet}
					{@render sidebarLink(sidebarCollapsed, 'Settings', link)}
				</div>
			{/snippet}
		</Sidebar>

		<div class={stylex.attrs(styles.mainColumn).class}>
			<main id="main-content" class={['app-main', { 'taxpayer-details-surface': taxpayerDetails }]} tabindex="-1"
				data-uppercase-records={recordWorkspace && settings.prefs.uppercaseRecordText ? '' : undefined}>
				{@render children()}
			</main>
		</div>
	</div>
{/if}

<style>
	.app-main.taxpayer-details-surface {
		background: var(--bg);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: .625rem;
		min-width: 0;
		color: var(--fg);
		font-size: .9375rem;
		font-weight: 600;
		white-space: nowrap;
		border-radius: var(--radius-md);
	}
	.brand.collapsed { width: 100%; justify-content: center; }
	.brand:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
	.brand img { flex-shrink: 0; border-radius: .5rem; background: #fff; }
</style>

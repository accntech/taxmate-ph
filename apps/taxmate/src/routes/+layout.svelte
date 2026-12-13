<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './layout.styles';
	import { browser } from '$app/env';
	import { afterNavigate, beforeNavigate, goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		listSuiteNavItems,
		buildTaxpayerRoute,
		type SuiteNavItem
	} from '#lib/apps/app-shell.ts';
	import { setRegisterTaxpayerBreadcrumb, type ReadTaxpayerBreadcrumb } from '#lib/apps/taxpayer-breadcrumb.ts';
	import { getEbirformsShellState } from '#lib/ebirforms/shell-state.svelte.ts';
	import { alphaFilingHref, alphaFilingsHref } from '#lib/alphalist/routes.ts';
	import { vatDirectoryData, vatListingHref, vatListingKind, vatListingsHref } from '#lib/vat-relief/routes.ts';
	import { displayMonth, isMonth, lists as vatLists } from '#lib/vat-relief/relief.ts';
	import { settings } from '#lib/settings.svelte.ts';
	import Home2 from '@solar-icons/svelte/linear/home-2';
	import DocumentText from '@solar-icons/svelte/linear/document-text';
	import BillList from '@solar-icons/svelte/linear/bill-list';
	import UsersGroupRounded from
		'@solar-icons/svelte/linear/users-group-rounded';
	import CupFirst from '@solar-icons/svelte/linear/cup-first';
	import CupFirstFilled from '@solar-icons/svelte/bold/cup-first';
	import Settings from '@solar-icons/svelte/linear/settings';
	import Home2Filled from '@solar-icons/svelte/bold/home-2';
	import DocumentTextFilled from '@solar-icons/svelte/bold/document-text';
	import BillListFilled from '@solar-icons/svelte/bold/bill-list';
	import UsersGroupRoundedFilled from '@solar-icons/svelte/bold/users-group-rounded';
	import SettingsFilled from '@solar-icons/svelte/bold/settings';
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { notifyTaxpayerChange } from '#lib/tauri/profile-store.ts';
	import { syncRecords, syncSummary } from '#lib/tauri/device-sync.ts';
	import WindowTitlebar from '#lib/window-titlebar.svelte';
	import MobileNavigation from '#lib/apps/mobile-navigation.svelte';
	import { isSameUrlStateUpdate, setRegisterMobileBack, type ReadMobileBack } from '#lib/apps/mobile-back.ts';
	import TitlebarActions from '#lib/titlebar-actions.svelte';
	import { Sidebar, Topbar, type Crumb } from '#lib/components/ui/index.ts';
	import { Tooltip } from '#lib/components/ui/tooltip/index.ts';
	import { Toaster } from '#lib/components/ui/toaster/index.ts';
	import { toastState } from '#lib/components/ui/toaster/toast-instance.svelte.ts';
	import { refreshDevStylesheet } from '#lib/components/ui/stylex-dev.ts';
	import '@fontsource-variable/inter';
	import '@fontsource-variable/source-serif-4';
	import '@fontsource/arimo/400.css';
	import '@fontsource/arimo/700.css';
	import '#lib/components/ui/styles/scales.css';
	import '../app.css';

	let { children } = $props();
	const waitForStyleX = browser && import.meta.env.DEV;
	const native = browser && isTauri();
	const sharedSidebarMotion = browser && typeof CSS.registerProperty === 'function';
	const android = native && (
		document.documentElement.hasAttribute('data-android-system-bars') || navigator.userAgent.includes('Android')
	);
	const restartBlocked = $derived(
		getEbirformsShellState()?.restartBlocked(Boolean(page.params.formCode)) ?? false
	);
	let stylesReady = $state(!waitForStyleX);
	let stopStyleXRefresh: (() => void) | undefined;
	let mobileOpen = $state(false);
	let isMobile = $state(browser && window.matchMedia('(not (min-width: 48rem))').matches);
	let historyPosition = $state(0);
	let firstHistoryPosition = $state(0);
	let lastHistoryPosition = $state(0);
	let departingState: App.PageState | undefined;
	const desktopScrollPositions = new Map<number, number>();
	beforeNavigate(navigation => {
		if (isSameUrlStateUpdate(navigation)) return;
		departingState = page.state;
		if (document.documentElement.hasAttribute('data-tauri-platform')) {
			desktopScrollPositions.set(historyPosition, document.body.scrollTop);
		}
	});
	afterNavigate((navigation) => {
		if (isSameUrlStateUpdate(navigation)) return;
		const { from, to } = navigation;
		if (to) toastState.dismissOutsidePage(to.url);
		if (from && to && navigation.type !== 'popstate' && from.url.href !== to.url.href && !page.state.returnListHistory) {
			const profilePath = to.url.pathname.match(/^(\/(?:alphalist|ebirforms|vat-relief)\/taxpayers\/[^/]+)\/(?:filings|forms|listings)(?:\/|$)/)?.[1];
			const previousProfile = departingState?.taxpayerListProfile;
			const returnListHistory = nextReturnListHistory(from, to, departingState?.returnListHistory);
			const profile = returnListHistory?.suspendedReturn ? previousProfile
				: to.route.id && profilePath && (from.url.pathname === profilePath || previousProfile === profilePath)
					? profilePath : undefined;
			if (profile || returnListHistory) {
				// Attach context to this visit so browser Back and Forward restore the right origin.
				void goto(to.url, {
					shallow: true, replace: true, persistState: true,
					state: { ...page.state, taxpayerListProfile: profile, returnListHistory }
				});
			}
		}
		if (navigation.type === 'popstate') {
			historyPosition += navigation.delta;
			firstHistoryPosition = Math.min(firstHistoryPosition, historyPosition);
			lastHistoryPosition = Math.max(lastHistoryPosition, historyPosition);
		} else if (navigation.type !== 'enter' && !page.state.replacedReturnEditor &&
			navigation.from?.url.href !== navigation.to?.url.href) {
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

	type NavigationTarget = { route: { id: string | null }; params: { id?: string } | null; url: URL };
	function nextReturnListHistory(
		from: NavigationTarget,
		to: NavigationTarget,
		previous: App.PageState['returnListHistory']
	): App.PageState['returnListHistory'] {
		if (!to.params?.id || from.params?.id !== to.params.id) return;
		const list = '/ebirforms/taxpayers/[id]/forms';
		const editor = '/ebirforms/taxpayers/[id]/forms/[formCode]';
		const correction = '/ebirforms/taxpayers/[id]/edit';
		if (to.route.id === correction && from.route.id === editor) {
			return { href: previous?.href, steps: (previous?.steps ?? 0) + 1, suspendedReturn: from.url.href };
		}
		if (to.route.id !== editor) return;
		if (from.route.id === list) return { href: from.url.pathname + from.url.search + from.url.hash, steps: 1 };
		if (from.route.id === editor) return { href: previous?.href, steps: (previous?.steps ?? 0) + 1 };
		if (from.route.id === correction && previous && previous.suspendedReturn === to.url.href) {
			return { href: previous.href, steps: previous.steps };
		}
	}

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
	let recordWorkspace = $derived(/^\/(?:ebirforms|vat-relief|alphalist|tin-library|tamp)(?:\/|$)/.test(pathname));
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
			if (screen === 'qap-2307') return [...trail, filings, { label: 'Create Form 2307' }];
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
			const taxpayerLabel = getEbirformsShellState()?.taxpayerLabel(id);
			const taxpayer = {
				label: taxpayerLabel ?? 'Taxpayer',
				href: taxpayerPath,
				monospace: taxpayerLabel !== undefined
			};
			if (pathname === `${taxpayerPath}/edit`) return [directory, taxpayer, { label: 'Edit taxpayer' }];
			if (pathname === `${taxpayerPath}/checklist`) return [directory, taxpayer, { label: 'Filing checklist' }];
			if (pathname === `${taxpayerPath}/forms`) return [directory, taxpayer, { label: 'Tax Returns' }];
			if (page.params.formCode) {
				const formLabel = getEbirformsShellState()?.formLabel(page.params.formCode);
				return [directory, taxpayer, { label: 'Tax Returns', href: `${taxpayerPath}/forms` },
					{ label: `BIR Form ${formLabel ?? page.params.formCode}`, monospace: formLabel === undefined }];
			}
			return [directory, { label: taxpayer.label, monospace: taxpayer.monospace }];
		}

		const current = navItems.find((item) => isCurrent(item));
		return [{ label: current?.name ?? 'Workspace' }];
	});

	const currentWorkspace = $derived(navItems.find(isCurrent));
	const mobileParent = $derived.by(() => {
		const route = page.route.id;
		if (route === '/ebirforms/taxpayers/[id]/forms' ||
			route === '/vat-relief/taxpayers/[id]/listings' ||
			route === '/alphalist/taxpayers/[id]/filings') {
			const profile = page.state.taxpayerListProfile;
			if (!profile) return crumbs[0];
			return crumbs.find(crumb => crumb.href === profile) ?? { label: 'Taxpayer details', href: profile };
		}
		return crumbs.slice(0, -1).findLast(crumb => crumb.href && crumb !== taxpayerCrumbs[0]);
	});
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
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let refreshedRevision = 0;
		let notifiedRevision = 0;
		const listRoutes = new Set([
			'/ebirforms/taxpayers', '/ebirforms/taxpayers/[id]/forms', '/ebirforms/taxpayers/[id]/checklist',
			'/tin-library', '/vat-relief'
		]);

		async function updateSync() {
			try {
				const summary = await syncRecords('summary');
				if (stopped || !summary) return;
				syncSummary.set(summary);
				// Reminders and checklist cards also live outside the list routes.
				if (summary.revision !== notifiedRevision) {
					notifiedRevision = summary.revision;
					notifyTaxpayerChange();
				}
				if (summary.jobs.length) {
					const { projectSyncJobs } = await import('#lib/tauri/sync-projection.ts');
					if (!stopped) await projectSyncJobs(summary.jobs);
				}
				if (summary.revision === refreshedRevision || !listRoutes.has(page.route.id ?? '')) return;
				const [{ ebirformsWorkspace }, { ebirformsListData }] = await Promise.all([
					import('#lib/ebirforms/ebirforms-workspace.svelte.ts'), import('#lib/ebirforms/list-data.ts')
				]);
				// Keep the saved revision and unsaved input of an open editor together.
				if (stopped || ebirformsWorkspace.isPersisting || ebirformsWorkspace.isSubmitting ||
					!listRoutes.has(page.route.id ?? '')) return;
				if (!await ebirformsWorkspace.loadCreatedReturns()) return;
				if (stopped || !listRoutes.has(page.route.id ?? '')) return;
				const route = page.route.id;
				const dependency = route === '/tin-library' ? 'taxmate:tin-library'
					: route === '/vat-relief' ? vatDirectoryData : ebirformsListData;
				await invalidate(dependency);
				refreshedRevision = summary.revision;
			} catch {
				// Keep the most recent status and retry after transient native failures.
			} finally {
				if (!stopped) timer = setTimeout(() => void updateSync(), 2_000);
			}
		}

		void updateSync();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	});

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
		const subscription = import('#lib/ui-agent.ts').then(({ listenForUiAgentRequests }) => listenForUiAgentRequests());
		void subscription.catch(error => console.warn('TaxMate UI agent could not start', error));
		return () => { void subscription.then(unlisten => unlisten?.()).catch(() => {}); };
	});
</script>

{#snippet sidebarLink(collapsed: boolean, label: string, link: Snippet)}
	<Tooltip {label} placement="right" floating disabled={!collapsed} sx={styles.sidebarTooltip}>
		{@render link()}
	</Tooltip>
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
		{:else if id === 'tamp'}
			{@const Icon = selected ? CupFirstFilled : CupFirst}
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

	<div
		class="app-shell"
		data-mobile-tabs={!focusedEditor || undefined}
		data-collapsed={settings.sidebarCollapsed && !isMobile ? 'true' : undefined}
		data-shared-sidebar-motion={sharedSidebarMotion || undefined}
	>
		<Sidebar
			collapsed={settings.sidebarCollapsed}
			bind:mobileOpen
			bind:isMobile
			storageKey="taxmate-ph-sidebar"
		>
			{#snippet header({ collapsed: sidebarCollapsed })}
				{#snippet link()}
					<a class="brand" href="/" aria-label="TaxMate PH home" onclick={() => (mobileOpen = false)}>
						<img src="/brand/taxmate-logo.png" alt="TaxMate logo" width="36" height="36" />
						<span class="sidebar-label">TaxMate PH</span>
					</a>
				{/snippet}
				{@render sidebarLink(sidebarCollapsed, 'TaxMate PH home', link)}
			{/snippet}

			{#snippet content({ collapsed: sidebarCollapsed })}
				<span
					class={["sidebar-label", stylex.attrs(styles.workspaceLabel).class]}
				>
					Workspaces
				</span>
				{#each navItems as item (item.id)}
					{#snippet link()}
						<a
							aria-current={isCurrent(item) ? 'page' : undefined}
							aria-label={sidebarCollapsed ? item.name : undefined}
							data-taxmate-agent={item.id === 'ebirforms' ? 'eBIRForms' : undefined}
							class={["sidebar-row-anim sidebar-control sidebar-workspace-control", stylex.attrs(styles.navigationRow, styles.expandedNavigation, isCurrent(item) && styles.activeNavigation).class]}
							href={item.href}
						>
							{@render appIcon(item.id, isCurrent(item))}
							<span
								class={["sidebar-label", stylex.attrs(styles.navigationCopy).class]}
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
							class={["sidebar-row-anim sidebar-control", stylex.attrs(styles.navigationRow, styles.expandedSettings, onSettings && styles.activeNavigation).class]}
						>
							<span class={stylex.attrs(styles.settingsIcon).class} aria-hidden="true">
								{#if onSettings}
									<SettingsFilled size={18} color="currentColor" />
								{:else}
									<Settings size={18} color="currentColor" />
								{/if}
							</span>
							<span
								class={["sidebar-label", stylex.attrs(styles.settingsLabel).class]}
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
		<Toaster />
	</div>
{/if}

<style>
	.app-main.taxpayer-details-surface {
		background: var(--bg);
	}

	.sidebar-label {
		--sidebar-label-duration: 75ms;
		--sidebar-label-delay: 150ms;
		overflow: hidden;
		white-space: nowrap;
		transition: opacity var(--sidebar-label-duration) var(--ease-ui) var(--sidebar-label-delay);
	}

	.app-shell[data-collapsed='true'] .sidebar-label {
		--sidebar-label-duration: 55ms;
		--sidebar-label-delay: 0ms;
		opacity: 0;
		pointer-events: none;
	}

	@media (min-width: 48rem) {
		.sidebar-control {
			position: relative;
			isolation: isolate;
		}

		.sidebar-workspace-control {
			block-size: calc(4rem + 2px);
			grid-template-rows: minmax(0, 1fr);
			padding-block: 0.1875rem;
		}

		.sidebar-workspace-control .sidebar-label {
			max-block-size: 100%;
			line-height: 1.25rem;
		}

		.sidebar-workspace-control .sidebar-label > span {
			gap: 0.125rem;
		}

		.app-shell[data-collapsed='true'] .sidebar-workspace-control {
			block-size: var(--sidebar-compact-row-width);
		}

		.sidebar-control::before {
			content: '';
			position: absolute;
			z-index: -1;
			inset-block-start: 50%;
			inset-inline-start: -1px;
			inline-size: var(--sidebar-compact-row-width);
			aspect-ratio: 1;
			border-radius: inherit;
			background-color: var(--bg-hover);
			opacity: 0;
			pointer-events: none;
			transform: translateY(-50%);
			transition: opacity 100ms var(--ease-ui);
		}

		.app-shell[data-collapsed='true'] .sidebar-control {
			background-color: transparent;
		}

		.app-shell[data-collapsed='true'] .sidebar-control:is([aria-current='page'], :hover)::before {
			opacity: 1;
		}

		.sidebar-control[aria-current='page']:hover::before {
			background-color: color-mix(in srgb, var(--bg-hover) 94%, var(--fg));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sidebar-label {
			transition: none;
		}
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
	.brand:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
	.brand img {
		flex-shrink: 0;
		aspect-ratio: 1;
		object-fit: contain;
		border-radius: .5rem;
		background: #fff;
	}
</style>

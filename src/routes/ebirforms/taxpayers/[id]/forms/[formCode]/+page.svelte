<script lang="ts">
	import { ErrorState } from '$lib/components/ui/error-state';
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './return.styles';
	import { onMount, setContext, type Snippet } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { businessTaxFields } from '$lib/forms/business-tax';
	import { corporateFieldLabel } from '$lib/forms/corporate-income';
	import type BusinessTaxEditor from '$lib/forms/business-tax/editor/business-tax-editor.svelte';
	import type CorporateEditor from '$lib/forms/corporate-income/editor/corporate-editor.svelte';
	import type IncomeEditor from '$lib/forms/individual-income/editor/income-editor.svelte';
	import type WithholdingEditor from '$lib/forms/withholding/withholding-editor.svelte';
	import { selectReturnEditor } from '$lib/forms/return-editor-selection';
	import FormSkeleton from '$lib/forms/shared/editor/form-skeleton.svelte';
	import {
		mobileReturnPaginationContext,
		returnHrefWithoutPage,
		returnReadOnlyContext,
		type RegisterMobileReturnPagination
	} from '$lib/forms/shared/editor/return-page-navigation';
	import ReturnPdfExport from '$lib/ebirforms/return-pdf-export.svelte';
	import ReturnErrors from '$lib/forms/shared/editor/return-errors.svelte';
	import ReturnTaxpayerInformation from '$lib/forms/shared/editor/return-taxpayer-information.svelte';
	import June1701CpaNotice from '$lib/ebirforms/june-1701-cpa-notice.svelte';
	import { june1701AuditorTinId } from '$lib/forms/individual-income/form-1701/annual-june-auditor';
	import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
	import { Badge, Button, ButtonLink, Dialog, Menu, Page } from '$lib/components/ui';
	import MenuItem from '$lib/components/ui/menu-item/menu-item.svelte';
	import Icon from '$lib/components/ui/icon/icon.svelte';
	import { glyphs } from '$lib/components/ui/icons';
	import { toast, Toaster } from '$lib/components/ui/toaster';

	let { params } = $props();
	let ready = $state(false);
	let isPrinting = $state(false);
	let pdfExport: ReturnType<typeof ReturnPdfExport>;
	let recordError = $state('');
	let saveError = $state('');
	let saving = $state(false);
	let pendingExit = $state.raw<(() => void) | null>(null);
	let businessTaxEditor = $state<ReturnType<typeof BusinessTaxEditor>>();
	let corporateEditor = $state<ReturnType<typeof CorporateEditor>>();
	let incomeEditor = $state<ReturnType<typeof IncomeEditor>>();
	let withholdingEditor = $state<ReturnType<typeof WithholdingEditor>>();
	// Keep the editor mounted when navigation changes only the return page.
	const formCode = $derived(params.formCode);
	const editorSelection = $derived(selectReturnEditor(formCode));
	const recordId = $derived(page.url.searchParams.get('return'));
	const returnHref = $derived(page.url.pathname + page.url.search + page.url.hash);
	const taxpayerHref = $derived(resolve('/ebirforms/taxpayers/[id]/edit', { id: params.id }));
	const readOnly = $derived(workspace.activeReturnAccess !== 'editable');
	const readOnlyMessage = $derived(workspace.activeReturnAccess === 'uploaded'
		? 'This saved working copy is read-only because a submission has been recorded.'
		: workspace.activeReturnAccess === 'archived'
			? 'Restore this return from the Tax Returns list before making changes.'
			: 'Reopen as draft from the Tax Returns list before making changes.');
	setContext(returnReadOnlyContext, () => readOnly);
	let mobilePagination = $state<Snippet<[busy: boolean]>>();
	setContext<RegisterMobileReturnPagination>(mobileReturnPaginationContext, (pagination) => {
		mobilePagination = pagination;
		return () => {
			if (mobilePagination === pagination) mobilePagination = undefined;
		};
	});
	const busy = $derived(saving || workspace.isSavingDraft || workspace.isSubmitting || workspace.isPersisting || isPrinting);
	let loadVersion = 0;
	let requestedHref: string | undefined;
	onMount(() => {
		loadRequestedReturn();
		const stopCloseGuard = isTauri() ? guardWindowClose() : undefined;
		return () => {
			loadVersion += 1;
			stopCloseGuard?.();
		};
	});

	function guardWindowClose() {
		const appWindow = getCurrentWindow();
		const listener = appWindow.onCloseRequested((event) => {
			if (busy) {
				event.preventDefault();
				toast.info('Wait for the current operation to finish before closing.');
			} else if (ready && !recordError && workspace.hasReturnEdits) {
				event.preventDefault();
				pendingExit ??= () => {
					void appWindow.destroy().catch(() => toast.error('Could not close the window. Your edits are still open.'));
				};
			}
		}).catch(() => undefined);
		return () => { void listener.then((unlisten) => unlisten?.()).catch(() => undefined); };
	}
	afterNavigate(loadRequestedReturn);
	function loadRequestedReturn() {
		const href = returnHrefWithoutPage(page.url.href);
		if (requestedHref === href) return;
		requestedHref = href;
		void loadReturn();
	}
	async function loadReturn() {
		const version = ++loadVersion;
		ready = false;
		saveError = '';
		await workspace.ensureReturnEditorData();
		if (version !== loadVersion) return;
		if (workspace.profileLoadState === 'loaded') openRequestedReturn();
		ready = true;
	}
	beforeNavigate(({ cancel, from, to, type, delta, willUnload }) => {
		if (busy) {
			workspace.statusMessage = 'Wait for the current operation to finish before leaving.';
			cancel();
			return;
		}
		if (from?.url && to?.url && returnHrefWithoutPage(to.url.href) === returnHrefWithoutPage(from.url.href)) return;
		if (ready && !recordError && !readOnly && to?.url.origin === page.url.origin && to.url.pathname === taxpayerHref && !to.url.search
			&& workspace.suspendReturnForProfile(params.id, params.formCode, recordId, returnHref)) return;
		if (ready && !recordError && workspace.hasReturnEdits) {
			cancel();
			// The browser supplies its own confirmation for reloads and tab closes.
			if (type === 'leave' || !to || pendingExit) return;
			const destination = to.url;
			pendingExit = () => {
				workspace.discardReturnChanges();
				if (type === 'popstate') history.go(delta);
				else if (willUnload) window.location.assign(destination);
				else void goto(destination);
			};
			return;
		}
		if (type !== 'leave') workspace.discardReturnChanges();
	});

	function discardAndLeave() {
		const leave = pendingExit;
		pendingExit = null;
		leave?.();
	}

	function openRequestedReturn() {
		if (workspace.resumeReturnAfterProfile(params.id, params.formCode, returnHref)) {
			recordError = '';
			return;
		}
		if (!recordId && page.url.searchParams.get('new') === 'true') {
			recordError = workspace.createReturn(params.id, params.formCode) ? '' : workspace.statusMessage;
			return;
		}
		const record = workspace.createdReturns.find(item => item.id === recordId);
		if (!record || record.taxpayerId !== params.id || record.formCode !== params.formCode) {
			recordError = 'Choose a saved form from this taxpayer’s forms list, or create a new form there.';
		} else {
			recordError = workspace.openReturn(record.id) ? '' : workspace.statusMessage;
			if (!recordError && !readOnly && page.url.searchParams.get('validate') === 'true') {
				workspace.validateReturn({ applyCalculations: false, showFilingNotice: false });
			}
		}
	}
	function validate() {
		if (busy || readOnly || !workspace.selectedForm) return;
		const passed = workspace.validateReturn({ applyCalculations: false });
		if (workspace.june1701CpaNoticeOpen) return;
		workspace.statusMessage = passed ? 'Return passed validation.' : 'Correct the highlighted fields and validate again.';
		if (passed) toast.success(workspace.statusMessage);
	}
	async function print(trigger?: HTMLElement) {
		const definition = workspace.selectedForm;
		if (busy || !definition) return;
		await pdfExport.generate(definition, { ...workspace.formValues }, workspace.currentReturnStatus, workspace.profile, trigger);
	}
	async function save() {
		if (busy || readOnly) return;
		saving = true;
		saveError = '';
		let saved: boolean;
		try {
			saved = await workspace.saveActiveReturn('Draft');
			if (!saved) saveError = workspace.statusMessage;
		} finally {
			saving = false;
		}
		if (!saved) return;
		workspace.savedReturnNotice = `Draft saved · BIR Form ${params.formCode} · ${workspace.returnPeriod}`;
		void goto(resolve('/ebirforms/taxpayers/[id]/forms', { id: params.id }));
	}

	function cancel() {
		if (busy) return;
		void goto(resolve('/ebirforms/taxpayers/[id]/forms', { id: params.id }));
	}
</script>

<svelte:head>
	<title>{params.formCode} | eBIRForms</title>
</svelte:head>

{#snippet backToForms()}
	<ButtonLink href={`/ebirforms/taxpayers/${params.id}/forms`} variant="ghost" size="sm" class={['return-editor-back', stylex.attrs(styles.backLink).class].join(' ')}>
		← Back to forms
	</ButtonLink>
{/snippet}

<Page size="xl" class="return-editor-page">
	{#if !ready}
		{@render backToForms()}
		<FormSkeleton />
	{:else if workspace.profileLoadState === 'error'}
		<ErrorState variant="page" title="Could not load taxpayer" description={workspace.profileLoadError}
			onRetry={loadReturn} backHref={resolve('/ebirforms/taxpayers/[id]/forms', { id: params.id })} backLabel="Back to forms" />
	{:else if recordError}
		<ErrorState variant="page" title="Could not open this return" description={recordError}
			backHref={resolve('/ebirforms/taxpayers/[id]/forms', { id: params.id })} backLabel="Back to forms" />
	{:else}
		{#await editorSelection}
			{@render backToForms()}
			<FormSkeleton />
		{:then editor}
			{@const corporateForm = editor?.kind === 'corporate' ? editor.form : undefined}
			{@render backToForms()}
			<section class="eq-workspace paper-workspace" aria-label={`BIR Form ${params.formCode} workspace`}>
				<header class="eq-header paper-status">
					<div class="eq-heading">
						<div class="eq-title-row">
							<Badge tone={workspace.currentReturnStatus === 'Submitted' ? 'success' : workspace.currentReturnStatus === 'Final' ? 'info' : 'neutral'}>
								{recordId ? workspace.activeReturnAccess === 'archived' ? 'Archived' : workspace.currentReturnStatus : 'New draft'}
							</Badge>
							{#if workspace.hasReturnEdits}
								<span class="eq-muted">Unsaved changes</span>
							{/if}
						</div>
						{#if readOnly}<p class="eq-muted">{readOnlyMessage}</p>{/if}
					</div>
				</header>
				{#if workspace.selectedForm}
					{#snippet taxpayerInformation()}
							<ReturnTaxpayerInformation formCode={params.formCode} values={workspace.formValues} profile={workspace.profile} {taxpayerHref} />
					{/snippet}
					{#if editor?.kind !== 'income' && Object.keys(workspace.validationErrors).length}
						<div class="eq-errors">
							<ReturnErrors definition={workspace.selectedForm} errors={workspace.validationErrors}
								{taxpayerHref} fieldLabel={corporateForm ? (id) => corporateFieldLabel(corporateForm, workspace.formValues, id)
									: editor?.kind === 'business-tax' ? (id) => businessTaxFields(editor.form, workspace.formValues).find(field => field.id === id)?.label
										?? editor.form.sections.find(section => section.repeat?.countKey === id)?.title.replace(/^\d+\s+·\s+/, '')
									: undefined}
								onreveal={corporateEditor?.revealField ?? withholdingEditor?.revealField ?? businessTaxEditor?.revealField} />
						</div>
					{/if}
					<fieldset disabled={busy || readOnly} class="eq-form-controls">
						<legend class={stylex.attrs(styles.visuallyHidden).class}>BIR form details</legend>
						{#if editor?.kind === 'income'}
							{#key editor.form.code}
									<editor.Component bind:this={incomeEditor} form={editor.form} profile={workspace.profile} values={workspace.formValues} errors={workspace.validationErrors} {taxpayerHref} onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{:else if editor?.kind === 'business-tax'}
							{#key `${params.formCode}:${recordId ?? ''}`}
								<editor.Component bind:this={businessTaxEditor} form={editor.form} values={workspace.formValues}
									errors={workspace.validationErrors} profile={workspace.profile} {taxpayerHref}
									onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{:else if editor?.kind === 'corporate'}
							{#key `${params.formCode}:${recordId ?? ''}`}
								<editor.Component bind:this={corporateEditor} form={editor.form} values={workspace.formValues}
									hasProfileBusinessLine={!!workspace.profile.lineOfBusiness?.trim()}
									profilePsicCode={workspace.profile.psicCode}
										errors={workspace.validationErrors} {taxpayerHref}
									onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{:else if editor?.kind === '1601EQ'}
							<editor.Component definition={workspace.selectedForm} values={workspace.formValues} errors={workspace.validationErrors} onvaluechange={(patch) => workspace.updateFormValues(patch)} {taxpayerInformation} />
						{:else if editor?.kind === '0605'}
							<editor.Component values={workspace.formValues} errors={workspace.validationErrors} onvaluechange={(patch) => workspace.updateFormValues(patch)} {taxpayerInformation} />
						{:else if editor?.kind === '0619'}
							<editor.Component code={editor.code} values={workspace.formValues} errors={workspace.validationErrors} onvaluechange={(patch) => workspace.updateFormValues(patch)} {taxpayerInformation} />
						{:else if editor?.kind === 'withholding'}
							{#key `${params.formCode}:${recordId ?? ''}`}
									<editor.Component bind:this={withholdingEditor} definition={editor.definition} values={workspace.formValues} errors={workspace.validationErrors} profile={workspace.profile} {taxpayerHref} onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{/if}
					</fieldset>
				{/if}
				<footer class="eq-action-bar" aria-label="Return actions">
					<div class="eq-actions">
						{@render mobilePagination?.(busy)}
						{#if !readOnly}
							<Button class="save-draft-action" data-taxmate-agent="Save draft" data-taxmate-agent-sdk="" disabled={busy} onclick={save}>{saving ? 'Saving…' : 'Save draft'}</Button>
						{/if}
						<Menu label="More return actions" align="right" disabled={busy} rootClass="mobile-return-menu"
							triggerClass="mobile-return-menu-trigger" panelClass="mobile-return-menu-panel">
							{#snippet trigger()}
								<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.more} /></span>
							{/snippet}
							{#snippet content({ close })}
								<div class="return-action-items">
									{#if !readOnly}
										<MenuItem variant="ghost" size="compact" onSelect={() => { close(); validate(); }}>
											<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.checkCircle} /></span>
											Validate
										</MenuItem>
									{/if}
									<MenuItem variant="ghost" size="compact" onSelect={() => { close(); void print(); }}>
										<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.printer} /></span>
										Print PDF
									</MenuItem>
									{#if !readOnly}
										<MenuItem variant="ghost" size="compact" onSelect={() => { close(); cancel(); }}>
											<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.closeCircle} /></span>
											Cancel
										</MenuItem>
									{/if}
								</div>
							{/snippet}
						</Menu>
						<div class={['secondary-actions', { 'editable-actions': !readOnly }]}>
							{#if !readOnly}
								<Button variant="secondary" disabled={busy} onclick={validate}>
									<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.checkCircle} /></span>
									Validate
								</Button>
							{/if}
							<Button variant="secondary" disabled={busy} onclick={event => void print(event.currentTarget)}>
								<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.printer} /></span>
								Print PDF
							</Button>
							{#if !readOnly}
								<Button variant="secondary" disabled={busy} onclick={cancel}>
									<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.closeCircle} /></span>
									Cancel
								</Button>
							{/if}
						</div>
					</div>
					{#if saveError}
						<ErrorState variant="inline" description={saveError} />
					{:else}
						<div class="eq-status" role="status">
							<span class="eq-status-dot" aria-hidden="true"></span>
							<span>{saving ? 'Saving draft…' : workspace.statusMessage}</span>
						</div>
					{/if}
				</footer>
			</section>
		{:catch}
			<ErrorState variant="page" title="Could not open the form editor"
				description="Return to the forms list and open this form again."
				backHref={resolve('/ebirforms/taxpayers/[id]/forms', { id: params.id })} backLabel="Back to forms" />
		{/await}
	{/if}
</Page>
<Dialog open={!!pendingExit} onOpenChange={(open) => { if (!open) pendingExit = null; }} hideCloseButton
	title="Discard unsaved changes?"
	description="Your changes to this return will be lost if you leave without saving.">
	{#snippet footer()}
		<Button variant="secondary" onclick={() => pendingExit = null}>Keep editing</Button>
		<Button variant="danger" onclick={discardAndLeave}>Discard changes</Button>
	{/snippet}
</Dialog>
{#if formCode === '1701'}
	<June1701CpaNotice onacknowledge={() => { void incomeEditor?.revealField(june1701AuditorTinId); }} />
{/if}
<Toaster />
<ReturnPdfExport bind:this={pdfExport} bind:busy={isPrinting} />

<style>
	.paper-status { min-height: 0; }
	.paper-workspace .eq-action-bar {
		flex-direction: column;
		align-items: stretch;
		gap: .5rem;
	}
	.paper-workspace .eq-status { justify-content: flex-start; }
	.paper-workspace .eq-actions > :global(.mobile-return-menu) { display: none; }
	.return-action-items { display: grid; gap: .125rem; }
	.secondary-actions { display: contents; }
	.editable-actions {
		display: flex;
		gap: .25rem;
	}
	.paper-workspace .editable-actions :global(button) {
		gap: .25rem;
		padding-inline: .5rem;
		white-space: nowrap;
	}
	.action-icon {
		display: inline-flex;
		flex: none;
		width: 1rem;
		height: 1rem;
	}
	@container return-workspace (max-width: 28rem) {
		.paper-workspace .eq-action-bar { gap: .375rem; padding: .5rem; }
		.paper-workspace .eq-actions { gap: .375rem; }
		.paper-workspace .eq-actions :global(button) {
			flex: 1 0 auto;
			min-height: 44px;
			padding-inline: .25rem;
			white-space: nowrap;
		}
		.paper-workspace .eq-actions :global(.save-draft-action) { flex-basis: 100%; }
		.editable-actions {
			display: grid;
			flex: 1 0 100%;
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	@media screen and (width < 48rem) {
		:global(html:not([data-tauri-platform]) .return-editor-back) { display: none; }
		:global(html:not([data-tauri-platform])) .paper-status {
			padding: .5rem .75rem;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace .eq-action-bar {
			padding-inline: .75rem;
			padding-block-end: calc(.5rem + env(safe-area-inset-bottom));
		}
		:global(html:not([data-tauri-platform])) .paper-workspace .secondary-actions {
			display: none;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace .eq-actions > :global(.mobile-return-menu) {
			display: inline-flex;
			margin-inline-start: auto;
		}
		:global(html:not([data-tauri-platform]) .mobile-return-menu-panel) {
			width: 10.5rem;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace .return-action-items :global([role='menuitem']) {
			justify-content: flex-start;
			min-height: 2.4rem;
			gap: .5rem;
			padding-inline: .625rem;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace :global(.mobile-return-menu-trigger) {
			min-width: 2.25rem;
			min-height: 2.25rem;
			padding: .375rem;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace .eq-actions > :global(.save-draft-action) {
			flex-basis: auto;
			min-height: 2.25rem;
			padding-inline: .625rem;
		}
		:global(html:not([data-tauri-platform])) .eq-actions:has(> :global(.mobile-return-pagination)) {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto auto;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace :global(.mobile-return-pagination .page-picker button) {
			padding-inline: .25rem;
		}
		:global(html:not([data-tauri-platform])) .paper-workspace :global(.mobile-return-pagination :is(.step-button, .disabled-step)) {
			min-width: 1.625rem;
			padding-inline: .25rem;
		}
	}
	@container return-workspace (min-width: 54rem) {
		.paper-workspace .eq-action-bar { flex-direction: row; align-items: center; }
		.paper-workspace .eq-actions { flex: none; }
	}
</style>

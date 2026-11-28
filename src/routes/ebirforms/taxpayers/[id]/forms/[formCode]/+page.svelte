<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './return.styles';
	import { onMount, setContext } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { corporateFieldLabel, getCorporateIncomeForm } from '$lib/forms/corporate-income';
	import type CorporateEditor from '$lib/forms/corporate-income/corporate-editor.svelte';
	import { getIndividualIncomeForm } from '$lib/forms/individual-income';
	import type WithholdingEditor from '$lib/forms/withholding-editor.svelte';
	import { getWithholdingDefinition } from '$lib/forms/withholding-definitions';
	import Form0605Editor from '$lib/forms/form-0605/form-0605-editor.svelte';
	import Form0619Editor from '$lib/forms/form-0619/form-0619-editor.svelte';
	import Form1601EQ from '$lib/forms/form-1601-eq/form-1601-eq.svelte';
	import FormSkeleton from '$lib/forms/form-skeleton.svelte';
	import { returnHrefWithoutPage, returnReadOnlyContext } from '$lib/forms/return-page-navigation';
	import ReturnPdfExport from '$lib/ebirforms/return-pdf-export.svelte';
	import ReturnErrors from '$lib/forms/return-errors.svelte';
	import ReturnTaxpayerInformation from '$lib/forms/return-taxpayer-information.svelte';
	import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
	import { Badge, Button, ButtonLink, Dialog, Page } from '$lib/components/ui';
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
	let corporateEditor = $state<ReturnType<typeof CorporateEditor>>();
	let withholdingEditor = $state<ReturnType<typeof WithholdingEditor>>();
	const corporateForm = $derived(getCorporateIncomeForm(params.formCode));
	const incomeForm = $derived(getIndividualIncomeForm(params.formCode));
	const withholdingDefinition = $derived(getWithholdingDefinition(params.formCode));
	const editorModule = $derived.by(() => {
		if (corporateForm) {
			return import('$lib/forms/corporate-income/corporate-editor.svelte')
				.then(({ default: Component }) => ({ kind: 'corporate' as const, Component }));
		}
		if (incomeForm) {
			return import('$lib/forms/individual-income/income-editor.svelte')
				.then(({ default: Component }) => ({ kind: 'income' as const, Component }));
		}
		if (withholdingDefinition && !['1601EQ', '0605', '0619E', '0619F'].includes(params.formCode)) {
			return import('$lib/forms/withholding-editor.svelte')
				.then(({ default: Component }) => ({ kind: 'withholding' as const, Component }));
		}
		return null;
	});
	const recordId = $derived(page.url.searchParams.get('return'));
	const returnHref = $derived(page.url.pathname + page.url.search + page.url.hash);
	const taxpayerHref = $derived(resolve('/ebirforms/taxpayers/[id]/edit', { id: params.id }));
	const readOnly = $derived(workspace.activeReturnAccess !== 'editable');
	const readOnlyMessage = $derived(workspace.activeReturnAccess === 'uploaded'
		? 'This saved working copy is read-only because the return has an upload record.'
		: workspace.activeReturnAccess === 'archived'
			? 'Restore this return from the Tax Returns list before making changes.'
			: 'Reopen as draft from the Tax Returns list before making changes.');
	setContext(returnReadOnlyContext, () => readOnly);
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
			if (!recordError && !readOnly && page.url.searchParams.get('validate') === 'true') workspace.validateReturn({ applyCalculations: false });
		}
	}
	function validate() {
		if (busy || readOnly || !workspace.selectedForm) return;
		const passed = workspace.validateReturn({ applyCalculations: false });
		workspace.statusMessage = passed ? 'Return passed validation.' : 'Correct the highlighted fields and validate again.';
		if (passed) toast.success(workspace.statusMessage);
	}
	async function print(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
		const definition = workspace.selectedForm;
		if (busy || !definition) return;
		await pdfExport.generate(definition, { ...workspace.formValues }, workspace.currentReturnStatus, workspace.profile, event.currentTarget);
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

<Page size="xl">
	<ButtonLink href={`/ebirforms/taxpayers/${params.id}/forms`} variant="ghost" size="sm" class={stylex.attrs(styles.backLink).class}>
		← Back to forms
	</ButtonLink>
	{#if !ready}
		<FormSkeleton />
	{:else if workspace.profileLoadState === 'error'}
		<div role="alert" class={stylex.attrs(styles.error).class}>{workspace.profileLoadError}</div>
		<Button variant="secondary" onclick={() => void loadReturn()}>Retry</Button>
	{:else if recordError}
		<p role="alert" class={stylex.attrs(styles.error).class}>{recordError}</p>
	{:else}
		{#await editorModule}
			<FormSkeleton />
		{:then editor}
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
					{#if !incomeForm && Object.keys(workspace.validationErrors).length}
						<div class="eq-errors">
							<ReturnErrors definition={workspace.selectedForm} errors={workspace.validationErrors}
								{taxpayerHref} fieldLabel={corporateForm ? (id) => corporateFieldLabel(corporateForm, workspace.formValues, id) : undefined}
								onreveal={corporateEditor?.revealField ?? withholdingEditor?.revealField} />
						</div>
					{/if}
					<fieldset disabled={busy || readOnly} class="eq-form-controls">
						<legend class={stylex.attrs(styles.visuallyHidden).class}>BIR form details</legend>
						{#if incomeForm && editor?.kind === 'income'}
							{#key incomeForm.code}
									<editor.Component form={incomeForm} profile={workspace.profile} values={workspace.formValues} errors={workspace.validationErrors} {taxpayerHref} onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{:else if corporateForm && editor?.kind === 'corporate'}
							{#key `${params.formCode}:${recordId ?? ''}`}
								<editor.Component bind:this={corporateEditor} form={corporateForm} values={workspace.formValues}
									hasProfileBusinessLine={!!workspace.profile.lineOfBusiness?.trim()}
									profilePsicCode={workspace.profile.psicCode}
										errors={workspace.validationErrors} {taxpayerHref}
									onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{:else if workspace.selectedForm.code === '1601EQ'}
							<Form1601EQ definition={workspace.selectedForm} values={workspace.formValues} errors={workspace.validationErrors} onvaluechange={(patch) => workspace.updateFormValues(patch)} {taxpayerInformation} />
						{:else if workspace.selectedForm.code === '0605'}
							<Form0605Editor values={workspace.formValues} errors={workspace.validationErrors} onvaluechange={(patch) => workspace.updateFormValues(patch)} {taxpayerInformation} />
						{:else if workspace.selectedForm.code === '0619E' || workspace.selectedForm.code === '0619F'}
							<Form0619Editor code={workspace.selectedForm.code} values={workspace.formValues} errors={workspace.validationErrors} onvaluechange={(patch) => workspace.updateFormValues(patch)} {taxpayerInformation} />
						{:else if withholdingDefinition && editor?.kind === 'withholding'}
							{#key `${params.formCode}:${recordId ?? ''}`}
									<editor.Component bind:this={withholdingEditor} definition={withholdingDefinition} values={workspace.formValues} errors={workspace.validationErrors} profile={workspace.profile} {taxpayerHref} onvaluechange={(patch) => workspace.updateFormValues(patch)} />
							{/key}
						{/if}
					</fieldset>
				{/if}
				<footer class="eq-action-bar" aria-label="Return actions">
					<div class="eq-actions">
						{#if !readOnly}
							<Button class="save-draft-action" data-taxmate-agent="Save draft" data-taxmate-agent-sdk="" disabled={busy} onclick={save}>{saving ? 'Saving…' : 'Save draft'}</Button>
						{/if}
						<div class={['secondary-actions', { 'editable-actions': !readOnly }]}>
							{#if !readOnly}
								<Button variant="secondary" disabled={busy} onclick={validate}>
									<span class="action-icon" aria-hidden="true"><Icon icon={glyphs.checkCircle} /></span>
									Validate
								</Button>
							{/if}
							<Button variant="secondary" disabled={busy} onclick={print}>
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
						<p role="alert" class={stylex.attrs(styles.error).class}>{saveError}</p>
					{:else}
						<div class="eq-status" role="status">
							<span class="eq-status-dot" aria-hidden="true"></span>
							<span>{saving ? 'Saving draft…' : workspace.statusMessage}</span>
						</div>
					{/if}
				</footer>
			</section>
		{:catch}
			<p role="alert" class={stylex.attrs(styles.error).class}>The form editor could not be loaded. Return to the forms list and try again.</p>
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
	@container return-workspace (min-width: 54rem) {
		.paper-workspace .eq-action-bar { flex-direction: row; align-items: center; }
		.paper-workspace .eq-actions { flex: none; }
	}
</style>

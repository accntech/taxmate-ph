<script lang="ts">
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './tax-returns.styles';
	import { onMount, untrack } from 'svelte';
	import { toast, Toaster } from '$lib/components/ui/toaster';
	import { resolve } from '$app/paths';
	import { beforeNavigate, goto, invalidate } from '$app/navigation';
	import type { PageProps } from './$types';
	import { ebirformsListData } from '$lib/ebirforms/list-data';
	import { buildTaxpayerFormsRoute } from '$lib/apps/app-shell';
	import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
	import {
		canRecordExternalSubmission, externalSubmissionChannels, formatExternalSubmissionTime, getReturnAccess,
		hasReturnUpload, isTaxpayerDraft, type CreatedReturn, type ExternalSubmissionChannel
	} from '$lib/ebirforms/created-returns';
	import { getReturnAmount, getManagedTaxpayerValues, validateReturnValues } from '$lib/forms/form-runtime';
	import { getFormDefinition } from '$lib/forms';
	import { isManualStockReturn } from '$lib/forms/business-tax/percentage/percentage-stock';
	import { registerAgentControls } from '$lib/ui-agent';
	import FormCommand from '$lib/ebirforms/form-command.svelte';
	import ReturnPdfExport from '$lib/ebirforms/return-pdf-export.svelte';
	import June1701CpaNotice from '$lib/ebirforms/june-1701-cpa-notice.svelte';
	import { Badge, Button, ButtonLink, DateTimeInput, Dialog, Page, Select } from '$lib/components/ui';
	import Menu from '$lib/components/ui/menu/menu.svelte';
	import MenuItem from '$lib/components/ui/menu-item/menu-item.svelte';
	import Icon from '$lib/components/ui/icon/icon.svelte';
	import { glyphs } from '$lib/components/ui/icons';
	import RecordTable from '$lib/ebirforms/record-table.svelte';
	import { formatTinInput } from '$lib/profiles/profile';
	import AddCircle from '@solar-icons/svelte/category/ui/Linear/AddCircle.svelte';

	let { data, params }: PageProps = $props();
	const storageReady = $derived(data.list.storageReady);
	let retrying = $state(false);
	let createOpen = $state(false);
	let createError = $state('');
	let deleteId = $state('');
	let deleting = $state(false);
	let deleteError = $state('');
	let reopenId = $state('');
	let reopening = $state(false);
	let reopenError = $state('');
	let externalRecord = $state.raw<CreatedReturn>();
	let externalChannel = $state<ExternalSubmissionChannel | ''>('');
	let externalDate = $state('');
	let externalTime = $state('');
	let externalError = $state('');
	let savingExternal = $state(false);
	const filingMethods = Object.entries(externalSubmissionChannels).map(([value, label]) => ({
		value: value as ExternalSubmissionChannel, label
	}));
	let draftDeletion: { taxpayerId: string; confirmationId: string; ids: string[] } | null = null;
	let isPrinting = $state(false);
	let pdfExport: ReturnType<typeof ReturnPdfExport>;
	let errorRecordId = $state('');
	let actionErrors = $state<Record<string, string>>({});
	let submissionNotice = $state<{ message: string; error: boolean } | null>(null);
	let archivedNotice = $state<string | null>(null);
	let recordNotice = $state<{ message: string; error?: boolean } | null>(null);
	const profile = $derived(workspace.profiles.find(profile => profile.id === params.id));
	const archived = $derived(workspace.archivedTaxpayerIds.includes(params.id));
	const busy = $derived(workspace.isSavingDraft || workspace.isSubmitting || workspace.isPersisting || isPrinting);
	const deletingRecord = $derived(workspace.createdReturns.find(record => record.id === deleteId));
	const reopeningRecord = $derived(workspace.createdReturns.find(record => record.id === reopenId));
	const drafts = $derived(workspace.createdReturns.filter(record => isTaxpayerDraft(record, params.id)));
	const errorRecord = $derived(workspace.createdReturns.find(record => record.id === errorRecordId));
	const columns = [
		{ key: 'form', label: 'BIR form', locked: true },
		{ key: 'period', label: 'Return period' },
		{ key: 'status', label: 'Status' },
		{ key: 'submittedAt', label: 'Date submitted', numeric: true },
		{ key: 'updatedAt', label: 'Last updated', numeric: true },
		{ key: 'amount', label: 'Amount due', numeric: true }
	];
	const filters = [
		{ key: 'status', label: 'Status', options: ['Draft', 'Final', 'Submitted', 'Simulated', 'For resubmission', 'Archived'].map(value => ({ value, label: value })) },
		{ key: 'form', label: 'Form type', options: workspace.forms.map(form => ({ value: form.code, label: `BIR Form ${form.code}` })) }
	];
	const rows = $derived(workspace.createdReturns.filter(record => record.taxpayerId === params.id).map(record => ({
		id: record.id, form: record.formCode, period: record.returnPeriod,
		status: record.archived ? 'Archived' : record.status, submittedAt: record.submittedAt ?? '', updatedAt: record.updatedAt,
		access: getReturnAccess(record), canRecordExternal: Number(canRecordExternalSubmission(record)),
		submissionChannel: record.submissionChannel ? externalSubmissionChannels[record.submissionChannel] : '',
		manualStock: Number(isManualStockReturn(record.formCode, record.values)), canDelete: Number(!hasReturnUpload(record)),
		amount: getReturnAmount(record.formCode, record.values) === undefined ? '—' : Number(getReturnAmount(record.formCode, record.values)!.replaceAll(',', ''))
	})));
	function route(id: string, code: string) {
		return `${buildTaxpayerFormsRoute(params.id, code)}?return=${encodeURIComponent(id)}`;
	}
	function create(formCode: string) {
		if (busy || !profile || archived || !storageReady) return;
		createOpen = false;
		void goto(resolve('/ebirforms/taxpayers/[id]/forms/[formCode]?new=true', { id: params.id, formCode }));
	}
	function recordForAction(id: string): CreatedReturn | undefined {
		if (busy || !storageReady) return;
		return workspace.createdReturns.find(record => record.id === id && record.taxpayerId === params.id);
	}
	function clearErrors() { errorRecordId = ''; actionErrors = {}; submissionNotice = null; }
	function captureErrors(id: string) {
		errorRecordId = id;
		actionErrors = { ...workspace.validationErrors };
	}
	function returnDescription(record: CreatedReturn) {
		return `BIR Form ${record.formCode}, ${record.returnPeriod}`;
	}
	function openExternalSubmission(id: string) {
		const record = recordForAction(id);
		if (!record || !canRecordExternalSubmission(record)) return;
		externalChannel = record.submissionChannel ?? '';
		const dateTime = record.submittedAt === undefined ? '' : formatExternalSubmissionTime(record.submittedAt);
		externalDate = dateTime.slice(0, 10);
		externalTime = dateTime.slice(11);
		externalError = '';
		externalRecord = record;
	}
	async function saveExternalSubmission(event: SubmitEvent) {
		event.preventDefault();
		const record = externalRecord && recordForAction(externalRecord.id);
		if (!record || savingExternal) return;
		if (!externalChannel) {
			externalError = 'Choose the filing method.';
			return;
		}
		savingExternal = true;
		externalError = '';
		try {
			if (!await workspace.recordExternalSubmission(record.id, externalChannel, `${externalDate}T${externalTime}`)) {
				externalError = workspace.statusMessage;
				return;
			}
			clearErrors();
			recordNotice = { message: `External submission saved for ${returnDescription(record)}.` };
			externalRecord = undefined;
		} finally {
			savingExternal = false;
		}
	}
	async function archiveForm(id: string) {
		const record = recordForAction(id);
		if (!record) return;
		if (await workspace.archiveReturn(id)) {
			archivedNotice = id;
			clearErrors();
			recordNotice = { message: `${returnDescription(record)} archived. Use the Archived status filter to find it later.` };
		} else {
			recordNotice = { message: workspace.statusMessage, error: true };
		}
	}
	async function restoreForm(id: string) {
		const record = recordForAction(id);
		if (!record) return;
		if (await workspace.restoreReturn(id)) {
			if (archivedNotice === id) archivedNotice = null;
			recordNotice = { message: `${returnDescription(record)} restored.` };
		} else {
			recordNotice = { message: workspace.statusMessage, error: true };
		}
	}
	async function deleteForm() {
		const record = recordForAction(deleteId);
		if (!record || deleting || hasReturnUpload(record)) return;
		deleting = true;
		deleteError = '';
		try {
			if (!await workspace.deleteReturn(record.id)) {
				deleteError = workspace.statusMessage;
				return;
			}
			if (errorRecordId === record.id) clearErrors();
			if (archivedNotice === record.id) archivedNotice = null;
			recordNotice = { message: `Saved form deleted. ${returnDescription(record)} submission history has been kept.` };
			deleteId = '';
		} finally {
			deleting = false;
		}
	}
	function prepareDraftDeletion() {
		if (busy || !storageReady || !profile || !drafts.length) {
			return { ok: false as const, error: 'No drafts are available for deletion right now.' };
		}
		const confirmationId = crypto.randomUUID();
		draftDeletion = { taxpayerId: profile.id, confirmationId, ids: drafts.map(record => record.id) };
		return { ok: true as const, result: {
			taxpayerName: profile.taxpayerName,
			draftCount: draftDeletion.ids.length,
			confirmationId,
			requiresUserConsent: true,
			confirmationLocation: 'agent',
			instructions: 'Ask the user in this conversation to approve permanent deletion for this taxpayer and draft count. Use the Confirm draft deletion action with this confirmation ID and their approval decision. Set approved to true only after explicit approval.'
		} };
	}
	async function confirmDraftDeletion(confirmationId: string, approved: boolean) {
		const pending = draftDeletion;
		if (!pending || pending.confirmationId !== confirmationId ||
			pending.taxpayerId !== params.id || !profile || busy || !storageReady) {
			return { ok: false as const, error: 'This confirmation is no longer valid. Request a new preview.' };
		}
		draftDeletion = null;
		if (!approved) return { ok: true as const, result: { canceled: true } };
		const deletedIds = await workspace.deleteDrafts(pending.taxpayerId, pending.ids);
		if (deletedIds === null) {
			return { ok: false as const, error: workspace.statusMessage };
		}
		if (deletedIds.includes(errorRecordId)) clearErrors();
		return { ok: true as const, result: { deletedCount: deletedIds.length } };
	}
	async function finalize(id: string) {
		const record = recordForAction(id);
		if (!record || getReturnAccess(record) !== 'editable') return;
		clearErrors();
		const description = returnDescription(record);
		recordNotice = { message: `Marking ${description} as final…` };
		if (workspace.openReturn(id)) {
			if (await workspace.markFinalCopy()) {
				recordNotice = { message: `${description} marked as final.` };
				return;
			}
			if (workspace.june1701CpaNoticeOpen) { recordNotice = null; return; }
			captureErrors(id);
		}
		recordNotice = Object.keys(actionErrors).length
			? null
			: { message: `Could not mark ${description} as final. ${workspace.statusMessage}`, error: true };
	}
	function askToReopen(id: string) {
		const record = recordForAction(id);
		if (!record || getReturnAccess(record) !== 'final') return;
		reopenError = '';
		reopenId = id;
	}
	async function reopenForm() {
		const record = recordForAction(reopenId);
		if (!record || reopening || getReturnAccess(record) !== 'final') return;
		reopening = true;
		reopenError = '';
		try {
			if (!await workspace.reopenReturn(record.id)) {
				reopenError = workspace.statusMessage;
				return;
			}
			clearErrors();
			recordNotice = { message: `${returnDescription(record)} reopened as a draft.` };
			reopenId = '';
		} finally {
			reopening = false;
		}
	}
	async function submit(id: string) {
		const record = recordForAction(id);
		if (!record || !workspace.canSubmitReturn(record.formCode)) return;
		const access = getReturnAccess(record);
		if ((access !== 'editable' && access !== 'final') || !workspace.openReturn(id)) return;
		clearErrors();
		const live = workspace.submissionModeFor(record.formCode) === 'legacy_sftp';
		submissionNotice = { message: live ? 'Submitting to BIR…' : 'Preparing local package…', error: false };
		await workspace.submitCurrentReturn();
		if (workspace.june1701CpaNoticeOpen) { submissionNotice = null; return; }
		captureErrors(id);
		submissionNotice = Object.keys(actionErrors).length ? null : {
			message: workspace.statusMessage,
			error: !workspace.submissionReceipt || workspace.submissionReceipt.status === 'failed'
		};
	}
	async function print(id: string) {
		const record = recordForAction(id);
		const definition = record && getFormDefinition(record.formCode);
		if (!record || !definition || !profile) return;
		const values = getReturnAccess(record) === 'editable'
			? { ...record.values, ...getManagedTaxpayerValues(record.formCode, profile, record.status, record.values) }
			: { ...record.values };
		const manualFiling = isManualStockReturn(record.formCode, values);
		if (manualFiling) {
			clearErrors();
			const errors = validateReturnValues(record.formCode, values);
			if (Object.keys(errors).length) {
				errorRecordId = id;
				actionErrors = errors;
				return;
			}
		}
		// Use the unwatermarked PDF format for filing without changing the saved return's status.
		await pdfExport.generate(definition, values, manualFiling ? 'Final' : record.status, profile);
	}
	function date(timestamp: number) { return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Manila' }).format(timestamp); }
	function amount(value: number) { return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value); }
	$effect.pre(() => {
		const { list, taxpayerId } = data;
		untrack(() => workspace.applyTaxpayerProfiles(list.profileResult, taxpayerId));
	});

	async function retryRecords() {
		retrying = true;
		try {
			await invalidate(ebirformsListData);
		} finally {
			retrying = false;
		}
	}
	onMount(() => {
		const savedReturnNotice = workspace.savedReturnNotice;
		workspace.savedReturnNotice = null;
		if (savedReturnNotice) recordNotice = { message: savedReturnNotice };
		return registerAgentControls(() => {
			if (data.list.profileResult.error !== null || !storageReady || !profile || busy) return [];
			const editControls = [...drafts]
				.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
				.map(record => ({
					target: `Edit BIR Form ${record.formCode} Draft (${record.id})`,
					formCode: record.formCode,
					returnPeriod: record.returnPeriod,
					updatedAt: record.updatedAt,
					amountDue: getReturnAmount(record.formCode, record.values),
					href: route(record.id, record.formCode)
				}));
			return [
				...(drafts.length ? [{ target: 'Delete all drafts', press: prepareDraftDeletion }] : []),
				...(draftDeletion?.taxpayerId === params.id
					? [{ target: 'Confirm draft deletion', confirm: confirmDraftDeletion }]
					: []),
				...editControls
			];
		});
	});
	beforeNavigate(({ cancel }) => {
		if (busy) {
			toast.info('Wait for the current operation to finish before leaving.');
			cancel();
			return;
		}
		draftDeletion = null;
		externalRecord = undefined;
	});
</script>

<svelte:head><title>Tax Returns | eBIRForms</title></svelte:head>
<Page size="full">
	<ButtonLink href="/ebirforms/taxpayers" variant="ghost" size="sm" class={`return-list-back ${stylex.attrs(styles.backLink).class}`}>← Back to taxpayers</ButtonLink>
	{#if data.list.profileResult.error !== null}
		<div role="alert"><h1 class={stylex.attrs(styles.notFoundHeading).class}>Could not load taxpayer</h1><p class={stylex.attrs(styles.notFoundDescription).class}>{data.list.profileResult.error.message}</p></div>
		<Button variant="secondary" disabled={retrying} onclick={() => void retryRecords()}>
			{retrying ? 'Retrying…' : 'Retry'}
		</Button>
	{:else if !profile}
		<div role="alert"><h1 class={stylex.attrs(styles.notFoundHeading).class}>Taxpayer not found</h1><p class={stylex.attrs(styles.notFoundDescription).class}>Return to the taxpayers list and select a saved profile.</p></div>
	{:else}
		<header class={["returns-header", stylex.attrs(styles.header).class]}>
			<div><h1 class={stylex.attrs(styles.heading).class}>Tax Returns</h1><p class={stylex.attrs(styles.description).class}><span data-record-text>{profile.taxpayerName}</span> · <span class={stylex.attrs(styles.tin).class}>{formatTinInput(profile)}</span> · <span class="font-mono">{rows.length}</span> {rows.length === 1 ? 'return' : 'returns'}</p></div>
			<Button data-taxmate-agent="Create return" data-taxmate-agent-sdk="" disabled={busy || archived || !storageReady} onclick={() => { createError = ''; createOpen = true; }}><AddCircle size={18} color="currentColor" />Create return</Button>
		</header>
		{#if archived}<p class={stylex.attrs(styles.status).class}>This taxpayer is archived. Restore the profile to create new returns.</p>{/if}
		{#if recordNotice || archivedNotice}
			<div class={stylex.attrs(styles.archiveNotice).class}>
				{#if recordNotice}<p role={recordNotice.error ? 'alert' : 'status'} class={stylex.attrs(recordNotice.error ? styles.error : styles.statusMessage).class}>{recordNotice.message}</p>{/if}
				{#if archivedNotice}<Button variant="secondary" size="sm" disabled={busy} onclick={() => archivedNotice && restoreForm(archivedNotice)}>Undo archive</Button>{/if}
			</div>
		{/if}
		{#if errorRecord && Object.keys(actionErrors).length}
			{@const issueRecord = errorRecord}
			<div role="alert" class={stylex.attrs(styles.validationNotice).class}>
				<p class={stylex.attrs(styles.validationHeading).class}>Review BIR Form {errorRecord.formCode}, {errorRecord.returnPeriod} before continuing.</p>
				<ul class={stylex.attrs(styles.validationList).class}>
					{#each Object.entries(actionErrors) as [id, message] (id)}
						<li>{getFormDefinition(errorRecord.formCode)?.fields.find(field => field.id === id)?.label.replace(/^\d+[A-Z]?\s+/, '') || (id.endsWith(':overpaymentOption') ? 'Over-remittance treatment' : 'Return details')}: {message}</li>
					{/each}
				</ul>
				{#if getReturnAccess(errorRecord) === 'editable'}
					<ButtonLink href={`${route(errorRecord.id, errorRecord.formCode)}&validate=true`} variant="secondary" size="sm">Edit return to fix errors</ButtonLink>
				{:else if getReturnAccess(errorRecord) === 'final'}
					<Button variant="secondary" size="sm" disabled={busy} onclick={() => askToReopen(issueRecord.id)}>Reopen as draft…</Button>
				{/if}
			</div>
		{/if}
		{#if submissionNotice}
			<p role={submissionNotice.error ? 'alert' : 'status'} class={(submissionNotice.error ? stylex.attrs(styles.submissionNotice, styles.errorTone).class : stylex.attrs(styles.submissionNotice, styles.normalTone).class)}>
				{submissionNotice.message}
			</p>
		{/if}
		{#if !storageReady}<p role="alert" class={stylex.attrs(styles.error).class}>{data.list.storageError}</p>{/if}
		<RecordTable {rows} {columns} {filters} label="Tax returns" stateKey={`forms-${params.id}`} compactActions
			mobileSummary={{ primary: "form", secondary: "period", status: "status" }}
			initialFilters={{ status: ['Draft', 'Final', 'Submitted', 'Simulated', 'For resubmission'] }}
			emptyMessage="No returns created yet. Choose Create return to get started.">
			{#snippet cell(row, key)}
				{#if key === 'form'}
					<span class={stylex.attrs(styles.formCode).class}>BIR Form {row.form}</span>
					<a
						class="mobile-return-link"
						href={route(row.id, String(row.form))}
						aria-label={`${row.access === 'editable' ? 'Edit' : 'View'} BIR Form ${row.form}, ${row.period}`}
					></a>
				{:else if key === 'status'}
					<Badge size="sm" tone={row.status === 'Submitted' ? 'success' : row.status === 'Final' ? 'info' : row.status === 'For resubmission' ? 'warn' : 'neutral'}>
						{row.status}{row.access === 'uploaded' && row.status !== 'Submitted' && typeof row.submittedAt === 'number' ? ' · prior upload' : ''}
					</Badge>
					{#if row.submissionChannel}<small class="external-submission-channel">{row.submissionChannel}</small>{/if}
				{:else if key === 'submittedAt'}
					<span class={stylex.attrs(styles.updatedAt).class}>{typeof row.submittedAt === 'number' ? date(row.submittedAt) : '—'}</span>
				{:else if key === 'updatedAt'}<span class={[stylex.attrs(styles.updatedAt).class, "font-mono"]}>{date(Number(row.updatedAt))}</span>
				{:else if key === 'amount'}<span class="font-mono">{row.amount === '—' ? '—' : amount(Number(row.amount))}</span>
				{:else if key === 'period'}<span class="font-mono">{row.period}</span>
				{:else}{row[key]}{/if}
			{/snippet}
			{#snippet actions(row)}
				{@const editable = row.access === 'editable'}
				{@const primaryAction = editable ? 'Edit' : 'View'}
				{@const primaryLabel = `${primaryAction} BIR Form ${row.form}, ${row.period}`}
				<Menu label={`More actions for BIR Form ${row.form}, ${row.period}`} tooltip="More actions" align="right" disabled={busy || !storageReady} triggerClass="form-actions-trigger" panelClass="form-actions-panel">
					{#snippet trigger()}<span class="action-icon vertical-trigger"><Icon icon={glyphs.more} /></span>{/snippet}
					{#snippet content({ close })}
						<div class={stylex.attrs(styles.menuContent).class}>
						<MenuItem href={route(row.id, String(row.form))} aria-label={primaryLabel} variant="ghost" size="compact" class="form-action" onSelect={close}>
							<span class="action-icon"><Icon icon={editable ? glyphs.pencil : glyphs.folder} /></span>{primaryAction}
						</MenuItem>
						<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); row.access === 'archived' ? restoreForm(row.id) : archiveForm(row.id); }}><span class="action-icon"><Icon icon={row.access === 'archived' ? glyphs.refresh : glyphs.archive} /></span>{row.access === 'archived' ? 'Restore' : 'Archive'}</MenuItem>
						{#if editable}
							<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); void finalize(row.id); }}><span class="action-icon"><Icon icon={glyphs.checkCircle} /></span>Mark as final</MenuItem>
						{:else if row.access === 'final'}
							<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); askToReopen(row.id); }}><span class="action-icon"><Icon icon={glyphs.refresh} /></span>Reopen as draft…</MenuItem>
						{/if}
						{#if !row.manualStock && (editable || row.access === 'final') && workspace.canSubmitReturn(String(row.form))}
							{@const live = workspace.submissionModeFor(String(row.form)) === 'legacy_sftp'}
							<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); void submit(row.id); }}>
								<span class="action-icon"><Icon icon={live ? glyphs.send : glyphs.folder} /></span>
								{live ? 'Submit to BIR' : 'Prepare locally'}
							</MenuItem>
						{/if}
						{#if row.canRecordExternal}
							<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); openExternalSubmission(row.id); }}>
								<span class="action-icon"><Icon icon={glyphs.checkCircle} /></span>
								Set manual submission date
							</MenuItem>
						{/if}
						<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); void print(row.id); }}><span class="action-icon"><Icon icon={glyphs.printer} /></span>{row.manualStock ? 'Print for manual filing' : 'Print PDF'}</MenuItem>
						{#if row.canDelete}
							<div class="action-separator" role="separator"></div>
							<MenuItem variant="destructive-soft" size="compact" class="form-action" onSelect={() => { close(); deleteError = ''; deleteId = row.id; }}><span class="action-icon"><Icon icon={glyphs.trash} /></span>Delete…</MenuItem>
						{/if}
						</div>
					{/snippet}
				</Menu>
			{/snippet}
		</RecordTable>
	{/if}
</Page>
<Dialog bind:open={createOpen} layout="command" size="2xl" hideCloseButton title="Create a tax return" description={`Choose the form type for a new return for ${profile?.taxpayerName || 'this taxpayer'}.`}>
	{#if createOpen}
		<FormCommand forms={workspace.forms} taxpayerName={profile?.taxpayerName} status={createError} disabled={busy || !profile || archived || !storageReady} onselect={create} oncancel={() => createOpen = false} />
	{/if}
</Dialog>
<Dialog open={!!deleteId} onOpenChange={(open) => { if (!open && !deleting) deleteId = ''; }} closedByBackdrop={!deleting} closedByEscape={!deleting} title="Delete return?"
	description={`Delete BIR Form ${deletingRecord?.formCode || ''}, ${deletingRecord?.returnPeriod || ''}? This removes the working copy permanently. Submitted return history is kept.`}>
	{#if deleteError}<p role="alert" class={stylex.attrs(styles.error).class}>{deleteError}</p>{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={deleting} onclick={() => deleteId = ''}>Cancel</Button>
		<Button variant="danger" data-agent-confirm="delete" disabled={deleting || busy || !storageReady} onclick={deleteForm}>{deleting ? 'Deleting…' : 'Delete return'}</Button>
	{/snippet}
</Dialog>
<Dialog open={!!reopenId} onOpenChange={(open) => { if (!open && !reopening) reopenId = ''; }} closedByBackdrop={!reopening} closedByEscape={!reopening}
	hideCloseButton title="Reopen as draft?"
	description={reopeningRecord ? `${returnDescription(reopeningRecord)} will change from Final to Draft so you can edit it again.` : undefined}>
	{#if reopenError}<p role="alert" class={stylex.attrs(styles.error).class}>{reopenError}</p>{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={reopening} onclick={() => reopenId = ''}>Cancel</Button>
		<Button disabled={reopening || busy || !storageReady} onclick={reopenForm}>{reopening ? 'Reopening…' : 'Reopen as draft'}</Button>
	{/snippet}
</Dialog>
<Dialog open={!!externalRecord}
	onOpenChange={(open) => { if (!open && !savingExternal) externalRecord = undefined; }}
	closedByBackdrop={!savingExternal} closedByEscape={!savingExternal} hideCloseButton
	title="Set manual submission date"
	description={externalRecord ? `${returnDescription(externalRecord)}. Saving marks this copy as submitted and read-only.` : undefined}>
	<form id="external-submission" class="external-submission-form" onsubmit={saveExternalSubmission}>
		<Select label="Filing method" placeholder="Choose a filing method" bind:value={externalChannel}
			options={filingMethods} required disabled={savingExternal} />
		<DateTimeInput dateLabel="Date submitted" timeLabel="Time submitted" help="Philippine time (UTC+8)"
			bind:date={externalDate} bind:time={externalTime} required disabled={savingExternal} />
		{#if externalError}<p role="alert" class={stylex.attrs(styles.error).class}>{externalError}</p>{/if}
	</form>
	{#snippet footer()}
		<Button variant="secondary" disabled={savingExternal} onclick={() => externalRecord = undefined}>Cancel</Button>
		<Button type="submit" form="external-submission" disabled={savingExternal || busy || !storageReady}>
			{savingExternal ? 'Saving…' : 'Save submission'}
		</Button>
	{/snippet}
</Dialog>
{#if workspace.june1701CpaNoticeOpen}<June1701CpaNotice />{/if}
<Toaster />
<ReturnPdfExport bind:this={pdfExport} bind:busy={isPrinting} />

<style>
	.external-submission-channel { display: block; margin-top: .25rem; color: var(--fg-muted); }
	.external-submission-form { display: grid; gap: .75rem; }
	:global(.form-actions-trigger) { min-width: 1.875rem; min-height: 1.875rem; padding: .375rem; background: var(--bg); color: var(--fg-muted); }
	:global(.form-actions-panel) { min-width: 12.5rem; max-width: calc(100vw - 1rem); }
	.action-icon { display: block; flex: none; width: 1rem; height: 1rem; }
	.vertical-trigger { rotate: 90deg; }
	:global(.form-action) { width: 100%; min-height: 2rem; justify-content: flex-start; gap: .5rem; padding: .375rem .625rem; font-size: 12.5px; }
	:global(.form-action[data-button-variant="ghost"]) { font-weight: 400; }
	.action-separator { height: 1px; margin: .25rem 0; background: var(--border-soft); }
	.mobile-return-link {
		display: none;
	}

	@media (width < 48rem) {
		:global(html:not([data-tauri-platform]) .return-list-back) {
			display: none;
		}

		:global(html:not([data-tauri-platform])) .returns-header {
			display: grid;
			gap: 0.75rem;
		}

		:global(html:not([data-tauri-platform]) .record-summary) .mobile-return-link {
			display: block;
			position: absolute;
			inset: 0;
		}

		.mobile-return-link:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: -2px;
		}
	}
</style>

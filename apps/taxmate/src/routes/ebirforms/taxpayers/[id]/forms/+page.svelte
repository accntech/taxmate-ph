<script lang="ts">
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './tax-returns.styles';
	import { onMount, tick, untrack } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { syncRecords, syncSummary } from '#lib/tauri/device-sync.ts';
	import SyncReview from '#lib/ebirforms/sync-review.svelte';
	import { formatNativeError } from '#lib/tauri/format-native-error.ts';
	import { toast } from '#lib/components/ui/toaster/index.ts';
	import { resolve } from '$app/paths';
	import { beforeNavigate, goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import { ebirformsListData } from '#lib/ebirforms/list-data.ts';
	import { buildTaxpayerFormsRoute } from '#lib/apps/app-shell.ts';
	import { isSameUrlStateUpdate } from '#lib/apps/mobile-back.ts';
	import { ebirformsWorkspace as workspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
	import { settings } from '#lib/settings.svelte.ts';
	import {
		canRecordExternalSubmission, canRecordNativePayment, externalSubmissionChannels, formatExternalSubmissionTime, getReturnAccess,
		hasReturnUpload, isTaxpayerDraft, normalizeExternalPaymentEvidence, parseExternalSubmissionTime,
		supportsExternalPaymentEvidence,
		type CreatedReturn, type ExternalPaymentEvidence, type ExternalSubmissionChannel
	} from '#lib/ebirforms/created-returns.ts';
	import { getReturnAmount, getManagedTaxpayerValues, validateReturnValues } from '#lib/forms/form-runtime.ts';
	import { getFormDefinition } from '#lib/forms/index.ts';
	import { isManualStockReturn } from '#lib/forms/business-tax/percentage/percentage-stock.ts';
	import { registerAgentControls } from '#lib/ui-agent.ts';
	import { agentFileExport, type AgentFileDelivery } from '#lib/agent-files.ts';
	import FilingDeadlines from '#lib/ebirforms/filing-deadlines.svelte';
	import FormCommand from '#lib/ebirforms/form-command.svelte';
	import ReturnPdfExport from '#lib/ebirforms/return-pdf-export.svelte';
	import { supportsPdfExport } from '#lib/tauri/pdf-export.ts';
	import ReturnXmlExport from '#lib/ebirforms/return-xml-export.svelte';
	import RestoredFilingReview from '#lib/ebirforms/restored-filing-review.svelte';
	import June1701CpaNotice from '#lib/ebirforms/june-1701-cpa-notice.svelte';
	import { Badge, Button, ButtonLink, CheckboxInput, CurrencyInput, DateInput, DateTimeInput, Dialog, Input, Page, Select } from '#lib/components/ui/index.ts';
	import Menu from '#lib/components/ui/menu/menu.svelte';
	import MenuItem from '#lib/components/ui/menu-item/menu-item.svelte';
	import Icon from '#lib/components/ui/icon/icon.svelte';
	import { glyphs } from '#lib/components/ui/icons.ts';
	import RecordTable from '#lib/ebirforms/record-table.svelte';
	import { formatTinInput } from '#lib/profiles/profile.ts';
	import AddCircle from '@solar-icons/svelte/linear/add-circle';
	import Download from '@solar-icons/svelte/linear/download';

	let { data, params }: PageProps = $props();
	const storageReady = $derived(data.list.storageReady);
	let createOpen = $state(false);
	let createError = $state('');
	let deleteId = $state('');
	let deleteRevision: number | undefined;
	let deleting = $state(false);
	let deleteError = $state('');
	let reopenId = $state('');
	let reopening = $state(false);
	let reopenError = $state('');
	let externalRecord = $state.raw<CreatedReturn>();
	const nativePaymentOnly = $derived(!!externalRecord && canRecordNativePayment(externalRecord));
	let externalChannel = $state<ExternalSubmissionChannel | ''>('');
	let externalDate = $state('');
	let externalTime = $state('');
	let recordExternalPayment = $state(false);
	let externalPaymentStep = $state(false);
	let externalPayment = $state<ExternalPaymentEvidence>({ taxPaid: '', penaltiesPaid: '', paidOn: '', bank: '', reference: '' });
	let externalError = $state('');
	let savingExternal = $state(false);
	let annualPaymentWarning = $state.raw<number[] | 'unavailable'>();
	const missingQuarterLabels = $derived(Array.isArray(annualPaymentWarning)
		? annualPaymentWarning.map(quarter => `Q${quarter}`).join(', ') : '');
	const filingMethods = Object.entries(externalSubmissionChannels).map(([value, label]) => ({
		value: value as ExternalSubmissionChannel, label
	}));
	let draftDeletion: { taxpayerId: string; confirmationId: string; ids: string[]; revisions: Record<string, number> } | null = null;
	let isPrinting = $state(false);
	let pdfExport: ReturnType<typeof ReturnPdfExport>;
	const pdfExportAvailable = supportsPdfExport();
	let isDownloadingXml = $state(false);
	let xmlExport: ReturnType<typeof ReturnXmlExport>;
	let errorRecordId = $state('');
	let actionErrors = $state<Record<string, string>>({});
	let submissionNotice = $state<{ message: string; error: boolean } | null>(null);
	let reviewRestoreOpen = $state(false);
	let checkingFiling = $state(false);
	let offlineFiling = $state.raw<{ record: CreatedReturn; lastSyncAt?: number | null } | null>(null);
	const syncReviews = $derived($syncSummary?.reviews.filter(review => review.keys.some(key =>
		key === `profile:${params.id}` || workspace.createdReturns.some(record =>
			record.taxpayerId === params.id && key === `draft:${record.id}`))) ?? []);
	let archivedNotice = $state<string | null>(null);
	let recordNotice = $state<{ message: string; error?: boolean } | null>(null);
	const archiveNoticeId = $props.id();
	const cancelFilingId = `${archiveNoticeId}-cancel-filing`;
	const archivedNoticeRecord = $derived(workspace.createdReturns.find(record =>
		record.id === archivedNotice && record.taxpayerId === params.id && record.archived));
	const profile = $derived(workspace.profiles.find(profile => profile.id === params.id));
	const archived = $derived(workspace.archivedTaxpayerIds.includes(params.id));
	const busy = $derived(checkingFiling || workspace.isSubmitting || workspace.isPersisting || isPrinting || isDownloadingXml);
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
		canRecordNativePayment: Number(canRecordNativePayment(record)),
		preparedXmlCount: record.preparedXml?.length ?? 0, hasWorkingXml: Number(!hasReturnUpload(record)),
		submissionHistoryId: record.submissionHistoryId ?? '',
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
		if (!record) return;
		const receiptOnly = canRecordNativePayment(record);
		if (!receiptOnly && !canRecordExternalSubmission(record)) return;
		externalChannel = record.submissionChannel ?? '';
		const dateTime = record.submittedAt === undefined ? '' : formatExternalSubmissionTime(record.submittedAt);
		externalDate = dateTime.slice(0, 10);
		externalTime = dateTime.slice(11);
		const payment = workspace.recordedPayment(id);
		recordExternalPayment = receiptOnly || !!payment;
		externalPaymentStep = false;
		externalPayment = payment
			? { ...payment, bank: payment.bank ?? '', reference: payment.reference ?? '' }
			: { taxPaid: '', penaltiesPaid: '', paidOn: '', bank: '', reference: '' };
		externalError = '';
		annualPaymentWarning = undefined;
		externalRecord = record;
		if (receiptOnly) void showExternalPaymentStep(true);
	}
	async function showExternalPaymentStep(showPayment: boolean) {
		externalPaymentStep = showPayment;
		externalError = '';
		await tick();
		document.getElementById(showPayment ? 'external-tax-paid' : 'external-submission-continue')?.focus();
	}
	async function saveExternalSubmission(acknowledgeWarning = false) {
		const record = externalRecord && recordForAction(externalRecord.id);
		if (!record || savingExternal) return;
		const receiptOnly = canRecordNativePayment(record);
		const channel = externalChannel;
		if (!receiptOnly && !channel) {
			externalError = 'Choose the filing method.';
			return;
		}
		const supportsPayment = supportsExternalPaymentEvidence(record.formCode);
		const dateTime = `${externalDate}T${externalTime}`;
		if (!receiptOnly) {
			const submittedAt = parseExternalSubmissionTime(dateTime);
			if (submittedAt === undefined || submittedAt > Date.now()) {
				externalError = submittedAt === undefined ? 'Enter a valid submission date and time.' : 'The submission date and time cannot be in the future.';
				return;
			}
		}
		if (supportsPayment && recordExternalPayment && !externalPaymentStep) {
			await showExternalPaymentStep(true);
			return;
		}
		const payment = recordExternalPayment && supportsPayment ? normalizeExternalPaymentEvidence(externalPayment) : undefined;
		if (recordExternalPayment && supportsPayment && !payment) {
			externalError = 'Enter a valid payment date and tax paid. Use up to two decimal places for amounts.';
			return;
		}
		savingExternal = true;
		externalError = '';
		try {
			if (record.formCode === '1604Ev2018' && record.status !== 'Submitted') {
				const missing = await workspace.missingAnnualPaymentQuarters(record).catch(() => 'unavailable' as const);
				if ((missing === 'unavailable' || missing.length) &&
					(!acknowledgeWarning || String(annualPaymentWarning) !== String(missing))) {
					annualPaymentWarning = missing;
					savingExternal = false;
					await tick();
					document.getElementById('annual-payment-review')?.focus();
					return;
				}
			}
			const saved = receiptOnly
				? !!payment && await workspace.recordNativePayment(record.id, payment)
				: !!channel && await workspace.recordExternalSubmission(record.id, channel, dateTime, supportsPayment ? payment ?? null : undefined);
			if (!saved) {
				externalError = workspace.statusMessage;
				return;
			}
			clearErrors();
			recordNotice = { message: receiptOnly
				? `Payment details saved for ${returnDescription(record)}.`
				: `External submission saved for ${returnDescription(record)}.` };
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
			recordNotice = null;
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
			if (deleteRevision !== undefined && record.updatedAt !== deleteRevision) {
				deleteError = 'This saved form changed. Close this dialog and review it before deleting.';
				return;
			}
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
		draftDeletion = { taxpayerId: profile.id, confirmationId, ids: drafts.map(record => record.id), revisions: Object.fromEntries(drafts.map(record => [record.id, record.updatedAt])) };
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
		const deletedIds = await workspace.deleteDrafts(pending.taxpayerId, pending.ids, pending.revisions);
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
	async function requestSubmit(id: string) {
		const record = recordForAction(id);
		if (!record || busy) return;
		if (isTauri() && workspace.submissionModeFor(record.formCode) === 'legacy_sftp') {
			checkingFiling = true;
			try {
				const filing = await syncRecords('filing', record.id);
				if (filing.error) throw new Error(filing.error);
				if (filing.reviews.some(review => review.kind !== 'match' && review.keys.some(key =>
					key === `draft:${record.id}` || key === `profile:${record.taxpayerId}`))) {
					submissionNotice = { message: 'This return has a sync conflict. Review the saved versions before filing.', error: true };
					return;
				}
				if (filing.warn) {
					offlineFiling = { record, lastSyncAt: filing.lastSyncAt };
					return;
				}
			} catch (cause) {
				submissionNotice = { message: formatNativeError(cause), error: true };
				return;
			} finally {
				checkingFiling = false;
			}
		}
		await submit(id);
	}

	function proceedOffline(event: MouseEvent) {
		if (!event.isTrusted || busy || !offlineFiling) return;
		const { record } = offlineFiling;
		offlineFiling = null;
		const current = recordForAction(record.id);
		if (!current || current.updatedAt !== record.updatedAt) {
			submissionNotice = { message: 'This return changed during review. Open the latest return before filing.', error: true };
			return;
		}
		void submit(current.id);
	}

	async function submit(id: string) {
		const record = recordForAction(id);
		if (!record || !workspace.canSubmitReturn(record.formCode)) return;
		const access = getReturnAccess(record);
		if ((access !== 'editable' && access !== 'final') || !workspace.openReturn(id)) return;
		clearErrors();
		const live = workspace.submissionModeFor(record.formCode) === 'legacy_sftp';
		submissionNotice = { message: live ? 'Submitting to BIR…' : 'Preparing local package…', error: false };
		const completed = await workspace.submitCurrentReturn();
		if (workspace.june1701CpaNoticeOpen) { submissionNotice = null; return; }
		captureErrors(id);
		submissionNotice = Object.keys(actionErrors).length ? null : {
			message: workspace.statusMessage,
			error: !completed
		};
	}

	async function downloadXml(id: string, prepared = false, deliver?: AgentFileDelivery) {
		const record = recordForAction(id);
		if (!record) {
			if (deliver) throw new Error('This return is no longer available.');
			return;
		}
		if (prepared) await xmlExport.downloadPrepared(record.preparedXml, deliver);
		else await xmlExport.generate(workspace.workingReturnXml(record.id), deliver);
	}

	async function print(id: string, deliver?: AgentFileDelivery) {
		const record = recordForAction(id);
		const definition = record && getFormDefinition(record.formCode);
		if (!record || !definition || !profile) {
			if (deliver) throw new Error('This return is no longer available to print.');
			return;
		}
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
				if (deliver) throw new Error('Correct the highlighted fields before printing this return.');
				return;
			}
		}
		// Use the unwatermarked PDF format for filing without changing the saved return's status.
		await pdfExport.generate(definition, values, manualFiling ? 'Final' : record.status, profile, undefined, deliver);
	}
	function date(timestamp: number) { return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Manila' }).format(timestamp); }
	function amount(value: number) { return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value); }
	$effect.pre(() => {
		const { list, taxpayerId } = data;
		untrack(() => workspace.applyTaxpayerProfiles(list.profileResult, taxpayerId));
	});

	async function retryRecords() {
		await invalidate(ebirformsListData);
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
				...workspace.createdReturns
					.filter(record => record.taxpayerId === params.id && canRecordExternalSubmission(record))
					.map(record => ({
						target: `Set manual submission date for ${returnDescription(record)} (${record.id})`,
						press: () => {
							openExternalSubmission(record.id);
							return { ok: true as const, result: { opened: true } };
						}
					})),
				...editControls
			];
		});
	});
	beforeNavigate(navigation => {
		if (isSameUrlStateUpdate(navigation)) return;
		if (busy || savingExternal) {
			toast.info('Wait for the current operation to finish before leaving.');
			navigation.cancel();
			return;
		}
		draftDeletion = null;
		externalRecord = undefined;
		offlineFiling = null;
		reviewRestoreOpen = false;
		workspace.restoredFilingReview = undefined;
	});
</script>

<svelte:head><title>Tax Returns | eBIRForms</title></svelte:head>
<Page>
	{#if data.list.profileResult.error !== null}
		<ErrorState variant="page" title="Could not load taxpayer" description={data.list.profileResult.error.message}
			onRetry={retryRecords} backHref={resolve('/ebirforms/taxpayers')} backLabel="Back to taxpayers" />
	{:else if !profile}
		<ErrorState variant="page" title="Taxpayer not found" description="Select a saved taxpayer profile to continue."
			backHref={resolve('/ebirforms/taxpayers')} backLabel="Back to taxpayers" announce={false} />
	{:else}
		<ButtonLink href="/ebirforms/taxpayers" variant="ghost" size="sm" class={`return-list-back ${stylex.attrs(styles.backLink).class}`}>← Back to taxpayers</ButtonLink>
		<header class={["returns-header", stylex.attrs(styles.header).class]}>
			<div><h1 class={stylex.attrs(styles.heading).class}>Tax Returns</h1><p class={stylex.attrs(styles.description).class}><span data-record-text>{profile.taxpayerName}</span> · <span class={stylex.attrs(styles.tin).class}>{formatTinInput(profile)}</span> · <span class="font-mono">{rows.length}</span> {rows.length === 1 ? 'return' : 'returns'}</p></div>
			<Button class="create-return-action" data-taxmate-agent="Create return" data-taxmate-agent-sdk="" disabled={busy || archived || !storageReady} onclick={() => { createError = ''; createOpen = true; }}><AddCircle size={18} color="currentColor" />Create return</Button>
		</header>
		{#key profile.id}
			<FilingDeadlines taxpayerId={profile.id} />
		{/key}
		{#if archived}<p class={stylex.attrs(styles.status).class}>This taxpayer is archived. Restore the profile to create new returns.</p>{/if}
		{#if archivedNoticeRecord}
			{@const archivedRecord = archivedNoticeRecord}
			<div class={stylex.attrs(styles.archiveNotice).class}>
				<p id={archiveNoticeId} role="status" class={stylex.attrs(styles.statusMessage).class}>
					{returnDescription(archivedRecord)} archived.
				</p>
				<Button variant="secondary" size="sm" aria-describedby={archiveNoticeId} disabled={busy}
					onclick={() => restoreForm(archivedRecord.id)}>Undo archive</Button>
			</div>
		{/if}
		{#if recordNotice}
			<div class={stylex.attrs(styles.archiveNotice).class}>
				{#if recordNotice.error}
					<ErrorState variant="inline" description={recordNotice.message} />
				{:else}
					<p role="status" class={stylex.attrs(styles.statusMessage).class}>{recordNotice.message}</p>
				{/if}
			</div>
		{/if}
		{#if errorRecord && Object.keys(actionErrors).length}
			{@const issueRecord = errorRecord}
			<ErrorState variant="inline" title={`Review BIR Form ${issueRecord.formCode}, ${issueRecord.returnPeriod}`}>
				<ul class={stylex.attrs(styles.validationList).class}>
					{#each Object.entries(actionErrors) as [id, message] (id)}
						<li>{getFormDefinition(errorRecord.formCode)?.fields.find(field => field.id === id)?.label.replace(/^\d+[A-Z]?\s+/, '') || (id.endsWith(':overpaymentOption') ? 'Over-remittance treatment' : 'Return details')}: {message}</li>
					{/each}
				</ul>
				{#snippet actions()}
					{#if getReturnAccess(issueRecord) === 'editable'}
						<ButtonLink href={`${route(issueRecord.id, issueRecord.formCode)}&validate=true`} variant="secondary" size="sm">Edit return to fix errors</ButtonLink>
					{:else if getReturnAccess(issueRecord) === 'final'}
						<Button variant="secondary" size="sm" disabled={busy} onclick={() => askToReopen(issueRecord.id)}>Reopen as draft…</Button>
					{/if}
				{/snippet}
			</ErrorState>
		{/if}
		{#if submissionNotice?.error}
			<ErrorState variant="inline" description={submissionNotice.message}>
				{#snippet actions()}
					{#if workspace.restoredFilingReview}
						<Button variant="secondary" size="sm" onclick={() => { reviewRestoreOpen = true; }}>Review filing history</Button>
					{/if}
				{/snippet}
			</ErrorState>
		{:else if submissionNotice}
			<p role="status" class={stylex.attrs(styles.submissionNotice, styles.normalTone).class}>{submissionNotice.message}</p>
			{#if workspace.restoredFilingReview}
				<Button variant="secondary" size="sm" onclick={() => { reviewRestoreOpen = true; }}>Review filing history</Button>
			{/if}
		{/if}
		{#if !storageReady}<ErrorState variant="inline" description={data.list.storageError} />{/if}
		{#if syncReviews.length}
			<ErrorState variant="inline" title="Sync changes need review">
				<SyncReview reviews={syncReviews} />
			</ErrorState>
		{/if}
		<RecordTable {rows} {columns} {filters} label="Tax returns" stateKey={`forms-${params.id}`} compactActions pinActions
			mobileSummary={{ primary: "form", secondary: "period", status: "status" }}
			emptyMessage="No returns created yet. Choose Create return to get started.">
			{#snippet cell(row, key)}
				{#if key === 'form'}
					<a
						class={['return-link', stylex.attrs(styles.formCode).class]}
						href={route(row.id, String(row.form))}
						aria-label={`${row.access === 'editable' ? 'Edit' : 'View'} BIR Form ${row.form}, ${row.period}`}
					>
						BIR Form {row.form}
					</a>
				{:else if key === 'status'}
					<div class="return-status">
						<Badge size="sm" tone={row.status === 'Submitted' ? 'success' : row.status === 'Final' ? 'info' : row.status === 'For resubmission' ? 'warn' : 'neutral'}>
							{row.status}{row.access === 'uploaded' && row.status !== 'Submitted' && typeof row.submittedAt === 'number' ? ' · prior upload' : ''}
						</Badge>
						{#if row.submissionChannel}
							<span class="external-submission-channel">via <span>{row.submissionChannel}</span></span>
						{/if}
					</div>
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
							{#if settings.preferencesReady}
								<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); void requestSubmit(row.id); }}>
									<span class="action-icon"><Icon icon={live ? glyphs.send : glyphs.folder} /></span>
									{live ? 'Submit to BIR' : 'Prepare locally'}
								</MenuItem>
							{:else if settings.preferencesLoadError}
								<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => {
									close();
									const origin = page.url;
									void settings.whenReady().catch(() => {
										if (page.url === origin) toast.error('Could not load sending preferences.');
									});
								}}>Retry loading sending preferences</MenuItem>
							{/if}
						{/if}
						{#if row.hasWorkingXml}
							<MenuItem variant="ghost" size="compact" class="form-action" data-agent-native-dialog onSelect={() => { close(); void downloadXml(row.id); }}
								{@attach agentFileExport(deliver => { close(); return downloadXml(row.id, false, deliver); })}>
								<span class="action-icon"><Icon icon={Download} /></span>Download XML
							</MenuItem>
						{/if}
						{#if Number(row.preparedXmlCount) > 0}
							<MenuItem variant="ghost" size="compact" class="form-action" data-agent-native-dialog={row.preparedXmlCount === 1 ? '' : undefined}
								onSelect={() => { close(); void downloadXml(row.id, true); }}
								{@attach row.preparedXmlCount === 1 ? agentFileExport(deliver => { close(); return downloadXml(row.id, true, deliver); }) : undefined}>
								<span class="action-icon"><Icon icon={Download} /></span>Download prepared XML
							</MenuItem>
						{/if}
						{#if row.submissionHistoryId}
							<MenuItem variant="ghost" size="compact" class="form-action" data-agent-native-dialog onSelect={() => {
								close();
								void xmlExport.generateFiled(String(row.submissionHistoryId));
							}} {@attach agentFileExport(deliver => { close(); return xmlExport.generateFiled(String(row.submissionHistoryId), deliver); })}>
								<span class="action-icon"><Icon icon={Download} /></span>Download filed XML
							</MenuItem>
						{/if}
						{#if row.canRecordExternal}
							<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); openExternalSubmission(row.id); }}>
								<span class="action-icon"><Icon icon={glyphs.checkCircle} /></span>
								Set manual submission date
							</MenuItem>
						{/if}
						{#if row.canRecordNativePayment}
							<MenuItem variant="ghost" size="compact" class="form-action" onSelect={() => { close(); openExternalSubmission(row.id); }}>
								<span class="action-icon"><Icon icon={glyphs.checkCircle} /></span>
								{workspace.recordedPayment(row.id) ? 'Edit payment details' : 'Record payment details'}
							</MenuItem>
						{/if}
						{#if pdfExportAvailable}
							<MenuItem variant="ghost" size="compact" class="form-action" data-agent-native-dialog onSelect={() => { close(); void print(row.id); }}
								{@attach agentFileExport(deliver => { close(); return print(row.id, deliver); })}>
								<span class="action-icon"><Icon icon={glyphs.printer} /></span>{row.manualStock ? 'Print for manual filing' : 'Print PDF'}
							</MenuItem>
						{/if}
						{#if row.canDelete}
							<div class="action-separator" role="separator"></div>
							<MenuItem variant="destructive-soft" size="compact" class="form-action" onSelect={() => { close(); deleteError = ''; deleteId = row.id; deleteRevision = Number(row.updatedAt); }}><span class="action-icon"><Icon icon={glyphs.trash} /></span>Delete…</MenuItem>
						{/if}
						</div>
					{/snippet}
				</Menu>
			{/snippet}
		</RecordTable>
	{/if}
</Page>
<Dialog
	open={Boolean(offlineFiling)}
	onOpenChange={(next) => { if (!next) offlineFiling = null; }}
	onOpenChangeComplete={(next) => { if (next) document.getElementById(cancelFilingId)?.focus(); }}
	title="Send this return to BIR?"
	description="TaxMate can’t verify whether the other device has already submitted this return. Sending it again could create a duplicate filing."
>
	{#if offlineFiling}
		<p>{profile?.taxpayerName} · {returnDescription(offlineFiling.record)}</p>
		{#if offlineFiling.lastSyncAt}
			<p>Last successful sync · {date(offlineFiling.lastSyncAt)}</p>
		{/if}
	{/if}
	{#snippet footer()}
		<Button id={cancelFilingId} variant="secondary" onclick={() => { offlineFiling = null; }}>Cancel</Button>
		<Button onclick={proceedOffline}>Send anyway</Button>
	{/snippet}
</Dialog>
<Dialog bind:open={createOpen} layout="command" size="2xl" hideCloseButton title="Create a tax return" description={`Choose the form type for a new return for ${profile?.taxpayerName || 'this taxpayer'}.`}>
	{#if createOpen}
		<FormCommand forms={workspace.forms} taxpayerName={profile?.taxpayerName} status={createError} disabled={busy || !profile || archived || !storageReady} onselect={create} oncancel={() => createOpen = false} />
	{/if}
</Dialog>
<Dialog open={!!deleteId} onOpenChange={(open) => { if (!open && !deleting) deleteId = ''; }} closedByBackdrop={!deleting} closedByEscape={!deleting} title="Delete return?"
	description={`Delete BIR Form ${deletingRecord?.formCode || ''}, ${deletingRecord?.returnPeriod || ''}? This removes the working copy permanently. Submitted return history is kept.`}>
	{#if deleteError}<ErrorState variant="inline" description={deleteError} />{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={deleting} onclick={() => deleteId = ''}>Cancel</Button>
		<Button variant="danger" data-agent-confirm="delete" disabled={deleting || busy || !storageReady} onclick={deleteForm}>{deleting ? 'Deleting…' : 'Delete return'}</Button>
	{/snippet}
</Dialog>
<Dialog open={!!reopenId} onOpenChange={(open) => { if (!open && !reopening) reopenId = ''; }} closedByBackdrop={!reopening} closedByEscape={!reopening}
	hideCloseButton title="Reopen as draft?"
	description={reopeningRecord ? `${returnDescription(reopeningRecord)} will change from Final to Draft so you can edit it again.` : undefined}>
	{#if reopenError}<ErrorState variant="inline" description={reopenError} />{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={reopening} onclick={() => reopenId = ''}>Cancel</Button>
		<Button disabled={reopening || busy || !storageReady} onclick={reopenForm}>{reopening ? 'Reopening…' : 'Reopen as draft'}</Button>
	{/snippet}
</Dialog>
<Dialog open={!!externalRecord}
	onOpenChange={(open) => { if (!open && !savingExternal) externalRecord = undefined; }}
	closedByBackdrop={!savingExternal} closedByEscape={!savingExternal} hideCloseButton
	title={annualPaymentWarning === 'unavailable' ? 'Couldn’t check Schedule 1 payments'
		: annualPaymentWarning ? `Schedule 1 is missing amounts for ${missingQuarterLabels}` : externalPaymentStep ? 'Payment details' : 'Set manual submission date'}
	description={externalRecord ? annualPaymentWarning ? `Form 1604-E · Filing year ${externalRecord.returnPeriod}` : returnDescription(externalRecord) + (externalPaymentStep
		? '. For an amendment, enter only the additional amount paid with that filing.'
		: '. Saving marks this copy as submitted and read-only.') : undefined}>
	<form id="external-submission" class="external-submission-form" onsubmit={(event) => { event.preventDefault(); void saveExternalSubmission(); }}>
		{#if annualPaymentWarning}
			<div class="external-filing-warning">
				{#if annualPaymentWarning === 'unavailable'}
					<p id="annual-payment-warning">Open the return to review Schedule 1 before saving.</p>
				{:else}
					<p id="annual-payment-warning">{annualPaymentWarning.length === 1 ? 'This quarter has' : 'These quarters have'} recorded payments. Enter the amounts in Schedule 1 before saving.</p>
				{/if}
				<p class="external-warning-consequence">Saving anyway locks this copy as submitted.</p>
			</div>
		{:else if externalPaymentStep}
			<div class="external-payment-fields">
				<CurrencyInput id="external-tax-paid" label="Tax paid" bind:value={externalPayment.taxPaid} required disabled={savingExternal} />
				<CurrencyInput label="Penalties paid" bind:value={externalPayment.penaltiesPaid} disabled={savingExternal} />
				<div class="external-payment-bank">
					<Input label="Bank or agency" bind:value={externalPayment.bank} maxlength={120} disabled={savingExternal} />
				</div>
				<DateInput id="external-payment-date" label="Date paid" bind:value={externalPayment.paidOn} required disabled={savingExternal} />
				<Input label="Payment reference" bind:value={externalPayment.reference} maxlength={120} disabled={savingExternal} />
			</div>
		{:else}
			<Select label="Filing method" placeholder="Choose a filing method" bind:value={externalChannel}
				options={filingMethods} required disabled={savingExternal} />
			<DateTimeInput dateLabel="Date submitted" timeLabel="Time submitted" help="Philippine time (UTC+8)"
				bind:date={externalDate} bind:time={externalTime} required disabled={savingExternal} />
			{#if externalRecord && supportsExternalPaymentEvidence(externalRecord.formCode)}
				<div class="external-payment">
					<CheckboxInput label="Record payment details" bind:checked={recordExternalPayment} disabled={savingExternal}
						aria-describedby="external-payment-help" />
					<p id="external-payment-help">Optional. Include any payment made with this filing.</p>
				</div>
			{/if}
		{/if}
		{#if externalError}<ErrorState variant="inline" description={externalError} />{/if}
	</form>
	{#snippet footer()}
		{#if annualPaymentWarning}
			<div class="external-warning-actions">
				<Button class="external-warning-back" variant="ghost" disabled={savingExternal} onclick={async () => {
					annualPaymentWarning = undefined;
					externalError = '';
					await tick();
					document.getElementById('external-submission-save')?.focus();
				}}>Back</Button>
				<Button variant="secondary" disabled={savingExternal || busy || !storageReady} onclick={() => void saveExternalSubmission(true)}>
					{savingExternal ? 'Saving…' : 'Save anyway'}
				</Button>
				{#if externalRecord}
					<ButtonLink id="annual-payment-review" class="external-warning-open" href={route(externalRecord.id, externalRecord.formCode) +
						(Array.isArray(annualPaymentWarning) ? `&schedule1Quarter=${annualPaymentWarning[0]}` : '')}
						aria-describedby="annual-payment-warning" aria-disabled={savingExternal}>Open return</ButtonLink>
				{/if}
			</div>
		{:else}
			{#if externalPaymentStep && !nativePaymentOnly}
				<Button variant="secondary" disabled={savingExternal} onclick={() => showExternalPaymentStep(false)}>Back</Button>
			{:else}
				<Button variant="secondary" disabled={savingExternal} onclick={() => externalRecord = undefined}>Cancel</Button>
			{/if}
			{#if recordExternalPayment && !externalPaymentStep}
				<Button id="external-submission-continue" type="submit" form="external-submission" disabled={busy || !storageReady}>Continue to payment</Button>
			{:else}
				<Button id="external-submission-save" type="submit" form="external-submission" disabled={savingExternal || busy || !storageReady}>
					{savingExternal ? 'Saving…' : nativePaymentOnly ? 'Save payment details' : 'Save submission'}
				</Button>
			{/if}
		{/if}
	{/snippet}
</Dialog>
{#if workspace.june1701CpaNoticeOpen}<June1701CpaNotice />{/if}
<ReturnPdfExport bind:this={pdfExport} bind:busy={isPrinting} />
<ReturnXmlExport bind:this={xmlExport} bind:busy={isDownloadingXml} />
{#if reviewRestoreOpen && workspace.restoredFilingReview}
	<RestoredFilingReview request={workspace.restoredFilingReview}
		onclose={() => { reviewRestoreOpen = false; }}
		onsaved={() => {
			reviewRestoreOpen = false;
			workspace.restoredFilingReview = undefined;
			submissionNotice = { error: false, message: 'Filing review saved. Choose Submit to BIR when you are ready.' };
		}} />
{/if}

<style>
	.return-status {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.25rem;
	}
	.external-submission-channel {
		color: var(--fg-muted);
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		white-space: nowrap;
	}
	.external-submission-form { display: grid; gap: .75rem; }
	.external-filing-warning { display: grid; gap: .5rem; }
	.external-filing-warning p { margin: 0; font-size: .9rem; line-height: 1.45; }
	.external-warning-consequence { color: var(--fg-subtle); }
	.external-warning-actions { display: flex; gap: .5rem; width: 100%; }
	.external-warning-actions :global(.external-warning-back) { margin-inline-end: auto; }
	@media (max-width: 27rem) {
		.external-warning-actions { display: grid; grid-template-columns: auto auto; justify-content: space-between; }
		.external-warning-actions :global(.external-warning-open) { grid-column: 1 / -1; }
	}
	.external-payment { display: grid; gap: .5rem; padding-block-start: .75rem; border-block-start: 1px solid var(--border-soft); }
	.external-payment p { margin: 0; color: var(--fg-muted); font-size: .8125rem; }
	.external-payment-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
	.external-payment-bank { grid-column: 1 / -1; }
	.external-payment-fields :global([data-slot='currency-input'] > [data-slot='form-item']) {
		grid-template-columns: minmax(0, 1fr);
	}
	@media (19rem <= width < 34rem) {
		.external-payment-fields > :global([data-slot='form-item']) { grid-template-columns: minmax(0, 1fr); }
		.external-payment-fields :global([data-slot='date-input'] [role='group']) {
			padding-inline: var(--spacing);
			gap: var(--spacing);
		}
		.external-payment-fields :global([data-slot='date-input'] [role='group'] > div) {
			gap: calc(var(--spacing) * .5);
		}
	}
	@media (width < 19rem) {
		.external-payment-fields { grid-template-columns: minmax(0, 1fr); }
	}
	:global(.form-actions-trigger) { min-width: 1.875rem; min-height: 1.875rem; padding: .375rem; background: var(--bg); color: var(--fg-muted); }
	:global(.form-actions-panel) { min-width: 12.5rem; max-width: calc(100vw - 1rem); }
	.action-icon { display: block; flex: none; width: 1rem; height: 1rem; }
	.vertical-trigger { rotate: 90deg; }
	:global(.form-action) { width: 100%; min-height: 2rem; justify-content: flex-start; gap: .5rem; padding: .375rem .625rem; font-size: 12.5px; }
	:global(.form-action[data-button-variant="ghost"]) { font-weight: 400; }
	.action-separator { height: 1px; margin: .25rem 0; background: var(--border-soft); }
	@media (width < 48rem) {
		:global(html:not([data-tauri-platform]) .return-list-back) {
			display: none;
		}

		:global(html:not([data-tauri-platform])) .returns-header {
			flex-direction: column;
			align-items: stretch;
			gap: 0.75rem;
		}

		:global(html:not([data-tauri-platform])) .returns-header :global(.create-return-action) {
			inline-size: 100%;
		}

		:global(html:not([data-tauri-platform]) .record-summary) .return-status {
			align-items: flex-end;
		}

		:global(html:not([data-tauri-platform]) .record-summary) .return-link:focus-visible {
			box-shadow: none;
		}

		:global(html:not([data-tauri-platform]) .record-summary) .return-link:focus-visible::after {
			outline: 2px solid var(--accent);
			outline-offset: -2px;
		}
	}
</style>

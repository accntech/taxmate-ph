<script lang="ts">
	import { ErrorState } from '$lib/components/ui/error-state';
	import * as stylex from '@stylexjs/stylex';
	import { styles } from './return.styles';
	import { onMount, setContext, untrack, type Snippet } from 'svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { isSawtReturnForm, loadReturnWithholdingItems, openRelatedSawt, relatedSawtDetails, saveReturnWithholdingItems, type ReturnWithholdingChanges } from '$lib/alphalist/lib/related-sawt';
	import { filingKey, type Entry } from '$lib/alphalist/lib/domain';
	import { alphaFilingHref } from '$lib/alphalist/routes';
	import { businessTaxFields } from '$lib/forms/business-tax';
	import { corporateFieldLabel } from '$lib/forms/corporate-income';
	import { getCarryForwardRule } from '$lib/forms/carry-forward/coverage';
	import type { CarryForwardProposal } from '$lib/forms/carry-forward/types';
	import type BusinessTaxEditor from '$lib/forms/business-tax/editor/business-tax-editor.svelte';
	import type CorporateEditor from '$lib/forms/corporate-income/editor/corporate-editor.svelte';
	import type IncomeEditor from '$lib/forms/individual-income/editor/income-editor.svelte';
	import type WithholdingEditor from '$lib/forms/withholding/withholding-editor.svelte';
	import { selectReturnEditor } from '$lib/forms/return-editor-selection';
	import FormSkeleton from '$lib/forms/shared/editor/form-skeleton.svelte';
	import {
		mobileReturnPaginationContext,
		returnHrefWithoutPage,
		returnCalculatedWithholdingContext,
		returnReadOnlyContext,
		type RegisterMobileReturnPagination
	} from '$lib/forms/shared/editor/return-page-navigation';
	import ReturnPdfExport from '$lib/ebirforms/return-pdf-export.svelte';
	import ReturnXmlExport from '$lib/ebirforms/return-xml-export.svelte';
	import ReturnWithholdingItems from '$lib/ebirforms/return-withholding-items.svelte';
	import { nativeSawtScheduleKey, sawtReturnRows } from '$lib/forms/sawt-return-rows';
	import { sawtCreditOptions, sawtCreditTarget, sawtCreditTotals } from '$lib/forms/sawt-credit-totals';
	import Download from '@solar-icons/svelte/category/arrows-action/Linear/Download.svelte';
	import { hasReturnUpload } from '$lib/ebirforms/created-returns';
	import ReturnErrors from '$lib/forms/shared/editor/return-errors.svelte';
	import ReturnTaxpayerInformation from '$lib/forms/shared/editor/return-taxpayer-information.svelte';
	import June1701CpaNotice from '$lib/ebirforms/june-1701-cpa-notice.svelte';
	import { june1701AuditorTinId } from '$lib/forms/individual-income/form-1701/annual-june-auditor';
	import { ebirformsWorkspace as workspace } from '$lib/ebirforms/ebirforms-workspace.svelte';
	import { Badge, Button, ButtonLink, CurrencyInput, Dialog, Menu, Page } from '$lib/components/ui';
	import { normalizeCurrencyInput } from '$lib/components/ui/currency-input/currency';
	import MenuItem from '$lib/components/ui/menu-item/menu-item.svelte';
	import Icon from '$lib/components/ui/icon/icon.svelte';
	import { glyphs } from '$lib/components/ui/icons';
	import { toast, Toaster } from '$lib/components/ui/toaster';
	import WithholdingReceiptReview from './withholding-receipt-review.svelte';

	let { params } = $props();
	let ready = $state(false);
	let isPrinting = $state(false);
	let pdfExport: ReturnType<typeof ReturnPdfExport>;
	let isDownloadingXml = $state(false);
	let xmlExport: ReturnType<typeof ReturnXmlExport>;
	let recordError = $state('');
	let saveError = $state('');
	let saving = $state(false);
	let openingSawt = $state(false);
	let sawtError = $state('');
	let withholdingError = $state('');
	let withholdingScope = $state<string>();
	let withholdingChanges = $state.raw<ReturnWithholdingChanges>({ upsert: [], remove: [] });
	let withholdingSession = $state.raw<{
		key: string; previewKey: string; data: Awaited<ReturnType<typeof loadReturnWithholdingItems>>;
	}>();
	let loadingWithholding: { key: string; task: Promise<void> } | undefined;
	const stagedCreditOriginals = new Map<string, string>();
	const stagedCreditApplied = new Map<string, string>();
	let pendingExit = $state.raw<(() => void) | null>(null);
	let businessTaxEditor = $state<ReturnType<typeof BusinessTaxEditor>>();
	let corporateEditor = $state<ReturnType<typeof CorporateEditor>>();
	let incomeEditor = $state<ReturnType<typeof IncomeEditor>>();
	let withholdingEditor = $state<ReturnType<typeof WithholdingEditor>>();
	let annualReceiptReview = $state<ReturnType<typeof WithholdingReceiptReview>>();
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
	const busy = $derived(saving || openingSawt || workspace.isSubmitting || workspace.isPersisting || isPrinting || isDownloadingXml);
	const hasWithholdingChanges = $derived(withholdingChanges.upsert.length + withholdingChanges.remove.length > 0);
	const saveBeforeOpeningSawt = $derived(!readOnly && (workspace.hasUnsavedChanges || hasWithholdingChanges));
	const withholdingDetails = $derived(ready && isSawtReturnForm(formCode)
		? relatedSawtDetails(params.id, formCode, workspace.returnPeriod, workspace.formValues) : undefined);
	const withholdingKey = $derived(withholdingDetails && workspace.activeReturnId
		? `${workspace.activeReturnId}:${filingKey(withholdingDetails)}` : undefined);
	const withholdingPreviewKey = $derived(withholdingKey && withholdingDetails
		? `${withholdingKey}:${JSON.stringify(sawtReturnRows(formCode, workspace.formValues, withholdingDetails.year))}` : undefined);
	const withholdingScopeChanged = $derived(hasWithholdingChanges && withholdingScope !== withholdingKey);
	const nativeWithholdingSchedule = $derived(nativeSawtScheduleKey(formCode));
	const withholdingView = $derived(withholdingSession && (withholdingSession.key === withholdingKey || withholdingScopeChanged)
		? withholdingSession.data : undefined);
	const withholdingEntries = $derived.by(() => {
		const entries = new Map(withholdingView?.entries.map(entry => [entry.id, entry]));
		for (const entry of withholdingChanges.remove) entries.delete(entry.id);
		for (const entry of withholdingChanges.upsert) entries.set(entry.id, entry);
		return [...entries.values()];
	});
	const creditOptions = $derived(withholdingDetails && !nativeWithholdingSchedule
		? sawtCreditOptions(formCode, workspace.formValues) : []);
	const creditTotals = $derived(creditOptions.length && withholdingView && !withholdingScopeChanged
		? sawtCreditTotals(creditOptions, withholdingEntries) : undefined);
	const managedCreditFields = $derived.by(() => {
		const fields = new Set<string>();
		if (!creditTotals) return fields;
		for (const item of [...(withholdingView?.entries ?? []), ...withholdingEntries]) {
			const field = sawtCreditTarget(creditOptions, item);
			if (field) fields.add(field);
		}
		return fields;
	});
	const creditAllocationError = $derived(creditOptions.length > 0 && withholdingEntries.length > 0 && !creditTotals
		? 'Choose a valid return credit line for each withholding item to update the return totals.' : '');
	setContext<(fieldId: string) => boolean>(returnCalculatedWithholdingContext, id => managedCreditFields.has(id));
	const savedReturn = $derived(workspace.createdReturns.find(record => record.id === recordId && record.taxpayerId === params.id));
	const related = $derived(workspace.relatedReturns);
	// Missing historical returns do not offer a credit to carry into an itemized return.
	const hasRelatedReview = $derived(related?.review.some(issue => !creditOptions.length || issue.sourceIds.length > 0));
	const amendmentRule = $derived(getCarryForwardRule(formCode)?.amendment);
	const amendmentSelected = $derived(!!amendmentRule && workspace.formValues[amendmentRule.field] === amendmentRule.yes);
	const relatedAmounts = $derived((related?.proposals ?? []).filter(proposal => !managedCreditFields.has(proposal.field)).map(proposal => {
		const current = workspace.formValues[proposal.field]?.trim();
		const numericValue = current ? Number(current.replaceAll(',', '')) : NaN;
		const currentAmount = Number.isFinite(numericValue) ? numericValue : undefined;
		const provenance = workspace.carryForward[proposal.field];
		const paymentConfirmed = provenance?.paymentConfirmed && provenance.sourceIds.length === proposal.sourceIds.length
			&& proposal.sourceIds.every(id => provenance.sourceIds.includes(id));
		const status = provenance?.manual ? 'edited'
			: paymentConfirmed ? 'confirmed-payment'
			: proposal.requiresPaymentConfirmation ? 'needs-payment'
			: currentAmount === proposal.amount ? 'applied' : 'suggested';
		return { ...proposal, status, currentAmount };
	}));
	const suggestedFields = $derived(relatedAmounts.filter(amount => amount.status === 'suggested').map(amount => amount.field));
	const pendingPayments = $derived(relatedAmounts.filter(amount => amount.status === 'needs-payment'));
	const orderedAmounts = $derived([...pendingPayments, ...relatedAmounts.filter(amount => amount.status !== 'needs-payment')]);
	const hasDraftAmounts = $derived(relatedAmounts.some(amount => !['needs-payment', 'suggested'].includes(amount.status)));
	const relatedSummary = $derived.by(() => {
		const messages: string[] = [];
		if (related?.amendment.status === 'confirmed') {
			messages.push(amendmentSelected ? 'Amendment selected' : 'Amendment needs review');
		} else if (related?.amendment.status === 'ambiguous') {
			messages.push('Choose a prior filing');
		} else if (related?.amendment.status === 'unavailable' && confirmedReview !== related) {
			messages.push('Filing history unavailable');
		} else if (related?.review.some(issue => issue.candidateIds?.length)) {
			messages.push('Prior filings need review');
		}
		if (pendingPayments.length) messages.push(`${pendingPayments.length} ${pendingPayments.length === 1 ? 'payment' : 'payments'} to confirm`);
		if (suggestedFields.length) messages.push(`${suggestedFields.length} suggested ${suggestedFields.length === 1 ? 'amount' : 'amounts'}`);
		if (!messages.length && relatedAmounts.length) {
			messages.push(`${relatedAmounts.length} ${relatedAmounts.length === 1 ? 'amount' : 'amounts'} in this draft`);
		}
		return messages.join(' · ') || 'No amounts available';
	});
	const uid = $props.id();
	const paymentFormId = `${uid}-payment-confirmation`;
	let paymentReview = $state.raw<{ proposal: CarryForwardProposal; draftId: string | null }>();
	let confirmedPaymentAmount = $state('');
	let paymentError = $state('');
	let confirmedReview = $state.raw<typeof related>();
	const filingDateTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
	const filingMonth = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
	const filingAmount = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

	const carriedAmountLabels: Record<string, string> = {
		'frm1601EQ:txtRemittanceFirstMonth': 'Item 20 · First-month remittance',
		'frm1601EQ:txtRemittanceSecondMonth': 'Item 21 · Second-month remittance',
		'frm1601EQ:txtOverremittancePreviousQuarter': 'Item 23 · Over-remittance from the previous quarter',
		'frm1701q:txt35A': 'Item 35 · Taxable income from previous quarters',
		'frm1701q:txt35B': 'Item 35 · Spouse’s taxable income from previous quarters',
		'frm1701q:txt42A': 'Item 42 · Taxable income from previous quarters',
		'frm1701q:txt42B': 'Item 42 · Spouse’s taxable income from previous quarters',
		'frm1701q:txt50A': 'Item 50 · Taxable income from the previous quarter',
		'frm1701q:txt50B': 'Item 50 · Spouse’s taxable income from the previous quarter',
		'frm1701:txtPg4IPart7_3A': 'Part VII, Item 3 · Creditable tax withheld for the first three quarters',
		'frm1701A:txt59A': 'Item 59 · Creditable tax withheld for the first three quarters',
		'frm1701MS:txtCreditableTaxNo3a': 'Item 3 · Creditable tax withheld for the first three quarters',
		'frm1702q:Sched1:txtTax8A': 'Schedule 1, Item 8A · Exempt taxable income from previous quarters',
		'frm1702q:Sched1:txtTax8B': 'Schedule 1, Item 8B · Special-rate taxable income from previous quarters',
		'frm1702q:Sched2:txtTax8': 'Schedule 2, Item 8 · Taxable income from previous quarters',
		'frm2550qv2024:inputTaxCarried': 'Item 38B · Input tax carried over from the previous quarter'
	};

	function relatedAmountLabel(field: string) {
		const annual = /^frm1604e:txtSched1(TaxWithheld|Penalties)([1-4])$/.exec(field);
		if (annual) {
			return `Schedule 1, Q${annual[2]} · ${annual[1] === 'TaxWithheld' ? 'Taxes withheld' : 'Penalties'}`;
		}
		return carriedAmountLabels[field] ?? workspace.selectedForm?.fields.find(item => item.id === field)?.label ?? 'Carry-forward amount';
	}

	function filingLabel(code: string, period: string) {
		const form = code.replace(/^1601EQ$/, '1601-EQ').replace(/^0619E$/, '0619-E').replace(/v(\d{4})$/, ' ($1)');
		const quarter = /^(\d{4})-?Q([1-4])$/i.exec(period);
		const month = /^(\d{4})-?(0[1-9]|1[0-2])$/.exec(period);
		const label = quarter ? `Q${quarter[2]} ${quarter[1]}`
			: month ? filingMonth.format(new Date(`${month[1]}-${month[2]}-01T00:00:00Z`)) : period;
		return `Form ${form} · ${label}`;
	}

	function reviewRelatedPayment(proposal: CarryForwardProposal) {
		paymentReview = { proposal, draftId: workspace.activeReturnId };
		confirmedPaymentAmount = '';
		paymentError = '';
	}

	function confirmRelatedPayment(event: SubmitEvent) {
		event.preventDefault();
		if (!paymentReview || busy) return;
		const { proposal, draftId } = paymentReview;
		const paid = normalizeCurrencyInput(confirmedPaymentAmount);
		if (!paid) {
			paymentError = 'Enter a valid tax amount actually paid.';
			return;
		}
		if (formCode === '1604Ev2018' && Number(paid) !== proposal.amount) {
			paymentError = 'The payment differs from the filed taxes withheld. Reconcile them and complete the Schedule 1 row manually.';
			return;
		}
		if (draftId !== workspace.activeReturnId ||
			!workspace.confirmRelatedPayment(proposal.field, paid, proposal.sourceIds)) {
			paymentError = 'The related filing may have changed. Close this dialog and review the current suggestion.';
			return;
		}
		paymentReview = undefined;
	}

	async function goToRelatedAmount(field: string) {
		if (incomeEditor) {
			await incomeEditor.revealField(field);
			return;
		}
		if (formCode === '1604Ev2018' && withholdingEditor) {
			await withholdingEditor.revealRelatedField(field);
			return;
		}
		const target = document.getElementById(
			await corporateEditor?.revealField(field) ?? await businessTaxEditor?.revealField(field) ?? field
		);
		const disclosure = target?.closest('details');
		if (disclosure) disclosure.open = true;
		target?.focus({ preventScroll: true });
		target?.scrollIntoView({ block: 'center', behavior: 'instant' });
	}

	let loadVersion = 0;
	let requestedHref: string | undefined;
	let openedSchedule1Quarter = false;
	$effect(() => {
		if (ready && !recordError && withholdingPreviewKey && !hasWithholdingChanges && withholdingSession?.previewKey !== withholdingPreviewKey) {
			void loadWithholdingItems();
		}
	});
	$effect(() => {
		if (!ready || readOnly || busy || withholdingScopeChanged || !creditTotals) return;
		const totals = creditTotals;
		const fields = managedCreditFields;
		// Track manual or carried changes to the calculated lines without making the write reactive.
		for (const id of fields) void workspace.formValues[id];
		untrack(() => applyCreditTotals(totals, fields));
	});
	$effect(() => {
		const quarter = page.url.searchParams.get('schedule1Quarter');
		if (!ready || recordError || formCode !== '1604Ev2018' || !recordId || workspace.activeReturnId !== recordId ||
			!quarter || !/^[1-4]$/.test(quarter) || openedSchedule1Quarter) return;
		if (readOnly ? !annualReceiptReview : !withholdingEditor) return;
		openedSchedule1Quarter = true;
		if (readOnly) void annualReceiptReview?.openReview(Number(quarter));
		else void withholdingEditor?.revealRelatedField(`frm1604e:txtSched1TaxWithheld${quarter}`);
	});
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
			} else if (ready && !recordError && (workspace.hasReturnEdits || hasWithholdingChanges)) {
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
		openedSchedule1Quarter = false;
		saveError = '';
		sawtError = '';
		withholdingError = '';
		withholdingSession = undefined;
		loadingWithholding = undefined;
		discardWithholdingChanges(false);
		confirmedReview = undefined;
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
		if (ready && !recordError && !readOnly && !hasWithholdingChanges && to?.url.origin === page.url.origin && to.url.pathname === taxpayerHref && !to.url.search
			&& workspace.suspendReturnForProfile(params.id, params.formCode, recordId, returnHref)) return;
		if (ready && !recordError && (workspace.hasReturnEdits || hasWithholdingChanges)) {
			cancel();
			// The browser supplies its own confirmation for reloads and tab closes.
			if (type === 'leave' || !to || pendingExit) return;
			const destination = to.url;
			pendingExit = () => {
				workspace.discardReturnChanges();
				discardWithholdingChanges(false);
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
	function downloadXml(prepared = false) {
		if (busy || !savedReturn) return;
		if (prepared) xmlExport.downloadPrepared(savedReturn.preparedXml);
		else void xmlExport.generate(workspace.workingReturnXml(savedReturn.id));
	}

	function loadWithholdingItems(): Promise<void> {
		const key = withholdingKey;
		const previewKey = withholdingPreviewKey;
		const returnId = workspace.activeReturnId;
		if (!key || !previewKey || !returnId) {
			withholdingError = 'Check the filing period before adding withholding items.';
			return Promise.resolve();
		}
		if (withholdingScopeChanged || withholdingSession?.previewKey === previewKey) return Promise.resolve();
		if (loadingWithholding?.key === previewKey) return loadingWithholding.task;
		withholdingError = '';
		const task = loadReturnWithholdingItems(params.id, formCode, workspace.returnPeriod, { ...workspace.formValues }, returnId)
			.then(data => {
				if (withholdingPreviewKey === previewKey) withholdingSession = { key, previewKey, data };
			}, error => {
				if (withholdingPreviewKey === previewKey) {
					withholdingError = error instanceof Error ? error.message : 'Could not load withholding items. Try again.';
				}
			}).finally(() => {
				if (loadingWithholding?.task === task) loadingWithholding = undefined;
			});
		loadingWithholding = { key: previewKey, task };
		return task;
	}

	async function addNativeWithholdingItem() {
		if (!nativeWithholdingSchedule) return;
		withholdingError = '';
		const id = await businessTaxEditor?.revealField(nativeWithholdingSchedule);
		const add = id ? document.getElementById(id) : null;
		if (add instanceof HTMLButtonElement && !add.disabled) {
			add.focus();
			add.click();
		} else {
			withholdingError = 'Use Add item in the withholding schedule to add another claim.';
		}
	}

	function upsertWithholdingItem(entry: Entry) {
		if (!withholdingKey || withholdingScopeChanged) return;
		withholdingScope = withholdingKey;
		withholdingChanges = {
			upsert: [...withholdingChanges.upsert.filter(item => item.id !== entry.id), entry],
			remove: withholdingChanges.remove.filter(item => item.id !== entry.id)
		};
	}

	function removeWithholdingItem(entry: Entry) {
		if (!withholdingKey || withholdingScopeChanged) return;
		withholdingScope = withholdingKey;
		withholdingChanges = {
			upsert: withholdingChanges.upsert.filter(item => item.id !== entry.id),
			remove: withholdingView?.entries.some(item => item.id === entry.id) ? [...withholdingChanges.remove, entry] : withholdingChanges.remove
		};
	}

	function sameCreditAmount(first: string, second: string) {
		return Number(first.replaceAll(',', '') || '0') === Number(second.replaceAll(',', '') || '0');
	}

	function applyCreditTotals(totals: Record<string, string>, fields: ReadonlySet<string>) {
		const patch: Record<string, string> = {};
		for (const [id, applied] of stagedCreditApplied) {
			if (fields.has(id)) continue;
			if ((workspace.formValues[id] ?? '') === applied) patch[id] = stagedCreditOriginals.get(id) ?? '';
			stagedCreditOriginals.delete(id);
			stagedCreditApplied.delete(id);
		}
		for (const id of fields) {
			const current = workspace.formValues[id] ?? '';
			const amount = totals[id];
			if (sameCreditAmount(current, amount)) continue;
			if (hasWithholdingChanges) {
				if (!stagedCreditOriginals.has(id)) stagedCreditOriginals.set(id, current);
				stagedCreditApplied.set(id, amount);
			}
			patch[id] = amount;
		}
		if (Object.keys(patch).length) workspace.updateFormValues(patch);
	}

	function discardWithholdingChanges(restoreCredits = true) {
		if (restoreCredits) applyCreditTotals({}, new Set());
		stagedCreditApplied.clear();
		stagedCreditOriginals.clear();
		withholdingChanges = { upsert: [], remove: [] };
		withholdingScope = undefined;
	}

	async function saveWithholdingItems() {
		const returnId = workspace.activeReturnId;
		if (!hasWithholdingChanges || !returnId) return;
		const data = await saveReturnWithholdingItems(params.id, formCode, workspace.returnPeriod, { ...workspace.formValues }, returnId, withholdingChanges);
		if (withholdingKey && withholdingPreviewKey) {
			withholdingSession = { key: withholdingKey, previewKey: withholdingPreviewKey, data };
		}
		discardWithholdingChanges(false);
	}

	const withholdingPeriodChanged = 'Restore the original filing period and amendment status, or discard the unsaved withholding items.';
	async function save() {
		if (busy || readOnly) return;
		if (withholdingScopeChanged) {
			saveError = withholdingPeriodChanged;
			return;
		}
		if (hasWithholdingChanges && creditAllocationError) {
			saveError = creditAllocationError;
			return;
		}
		if (creditTotals) applyCreditTotals(creditTotals, managedCreditFields);
		saving = true;
		saveError = '';
		let saved: boolean;
		try {
			saved = await workspace.saveActiveReturn('Draft');
			if (!saved) saveError = workspace.statusMessage;
			else await saveWithholdingItems();
		} catch (error) {
			saveError = error instanceof Error ? error.message : 'Could not save withholding items. Try saving the draft again.';
			return;
		} finally {
			saving = false;
		}
		if (!saved) return;
		workspace.savedReturnNotice = `Draft saved · BIR Form ${params.formCode} · ${workspace.returnPeriod}`;
		void goto(resolve('/ebirforms/taxpayers/[id]/forms', { id: params.id }));
	}

	async function openSawt() {
		const returnId = workspace.activeReturnId;
		if (busy || !returnId) return;
		const id = params.id;
		const code = formCode;
		sawtError = '';
		if (withholdingScopeChanged) {
			sawtError = withholdingPeriodChanged;
			return;
		}
		if (hasWithholdingChanges && creditAllocationError) {
			sawtError = creditAllocationError;
			return;
		}
		if (!readOnly && creditTotals) applyCreditTotals(creditTotals, managedCreditFields);
		if (!relatedSawtDetails(id, code, workspace.returnPeriod, workspace.formValues)) {
			sawtError = 'Check the filing period before opening the related SAWT.';
			return;
		}
		openingSawt = true;
		try {
			if (saveBeforeOpeningSawt && !await workspace.saveActiveReturn('Draft')) {
				sawtError = workspace.statusMessage;
				return;
			}
			await saveWithholdingItems();
			const filingId = await openRelatedSawt(id, code, workspace.returnPeriod, workspace.formValues, returnId);
			const returnQuery = new URLSearchParams({ return: returnId });
			const currentPage = page.url.searchParams.get('page');
			if (currentPage) returnQuery.set('page', currentPage);
			const returnTo = `${resolve('/ebirforms/taxpayers/[id]/forms/[formCode]', { id, formCode: code })}?${returnQuery}`;
			const filingQuery = new URLSearchParams({ returnTo });
			openingSawt = false;
			await goto(`${alphaFilingHref(filingId, id)}?${filingQuery}`);
		} catch (error) {
			sawtError = error instanceof Error ? error.message : 'Could not open the related SAWT. Try again.';
		} finally {
			openingSawt = false;
		}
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

<Page class="return-editor-page">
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
							{#if isSawtReturnForm(formCode)}
								<Button size="sm" variant="secondary" disabled={busy} onclick={openSawt}>
									{openingSawt ? 'Opening SAWT…' : saveBeforeOpeningSawt ? 'Save draft and open SAWT' : 'Open related SAWT'}
								</Button>
							{/if}
							{#if workspace.hasReturnEdits || hasWithholdingChanges}
								<span class="eq-muted">Unsaved changes</span>
							{/if}
						</div>
						{#if readOnly}<p class="eq-muted">{readOnlyMessage}</p>{/if}
						{#if sawtError}<ErrorState variant="inline" description={sawtError} />{/if}
					</div>
				</header>
				{#if isSawtReturnForm(formCode)}
					<ReturnWithholdingItems filing={withholdingView?.filing} entries={withholdingEntries}
						recipients={withholdingView?.recipients ?? []} {busy}
						readOnly={readOnly || withholdingScopeChanged || !!withholdingView?.filing.archived}
						error={withholdingScopeChanged ? withholdingPeriodChanged : withholdingError || creditAllocationError}
						{creditOptions}
						onopen={loadWithholdingItems} onupsert={upsertWithholdingItem} onremove={removeWithholdingItem}
						onnativeadd={nativeWithholdingSchedule ? addNativeWithholdingItem : undefined}
						pending={hasWithholdingChanges} ondiscard={discardWithholdingChanges} />
				{/if}
				{#if !readOnly && related && (related.amendment.status !== 'none' || relatedAmounts.length || hasRelatedReview || workspace.relatedCandidates.length)}
					<section class="related-section" aria-label="Related returns">
						<details>
							<summary class="related-summary">
								<span class="related-summary-icon" aria-hidden="true"><Icon icon={glyphs.chevronRight} /></span>
								<span class="related-summary-copy">
									<strong>Related returns</strong>
									<span>{relatedSummary}</span>
								</span>
							</summary>
							<div class="related-returns">
								{#if related.amendment.status === 'confirmed'}
									<div class="related-message">
										<h2>Amended return</h2>
										<p role="status">
											A prior submission matches this filing.
											{amendmentSelected ? 'Amended return is selected.' : 'Mark this draft as amended before preparing it.'}
										</p>
										{#if !amendmentSelected}
											<Button size="sm" variant="secondary" disabled={busy}
												onclick={() => workspace.applyRelatedReturns(true, { fields: [] })}>
												Mark as amended
											</Button>
										{/if}
									</div>
								{:else if related.amendment.status === 'ambiguous'}
									<div class="related-message">
										<h2>Which filing does this return amend?</h2>
										<p>Select the earlier filing or continue as a separate transaction.</p>
										<div class="related-actions">
											{#each workspace.relatedCandidates.filter(source => related.amendment.candidates.includes(source.id)) as source (source.id)}
												<Button size="sm" variant="secondary" disabled={busy} onclick={() => void workspace.selectRelatedFiling(source.id)}>
													{filingLabel(source.formCode, source.returnPeriod)} · {filingDateTime.format(source.submittedAt)}
												</Button>
											{/each}
											<Button size="sm" variant="secondary" disabled={busy} onclick={() => void workspace.selectRelatedFiling()}>
												Separate transaction
											</Button>
										</div>
									</div>
								{:else if related.amendment.status === 'unavailable'}
									<div class="related-message">
										<h2>Filing history unavailable</h2>
										<p role="status">Check whether this is an amended return before preparing it.</p>
										<div class="related-actions">
											<Button size="sm" variant="secondary" disabled={busy} onclick={() => void workspace.refreshRelatedReturns(true)}>
												Retry filing history
											</Button>
											{#if confirmedReview === related}
												<span>Filing choice confirmed</span>
											{:else}
												<Button size="sm" variant="secondary" disabled={busy} onclick={() => {
													workspace.confirmUnavailableFilingHistory();
													confirmedReview = related;
												}}>Confirm current filing choice</Button>
											{/if}
										</div>
									</div>
								{/if}
								{#if relatedAmounts.length}
									<div class="related-message">
										{#if pendingPayments.length}
											<h2>{pendingPayments.length} {pendingPayments.length === 1 ? 'payment' : 'payments'} to confirm</h2>
										{:else}
											<h2>{hasDraftAmounts ? 'Brought forward from filed returns' : 'Available from filed returns'}</h2>
											{#if suggestedFields.length}<p>Review the filed amounts before applying them to this draft.</p>{/if}
										{/if}
										<ul class="related-amounts" aria-label="Amounts from related returns">
											{#each orderedAmounts as amount (amount.field)}
												{@const label = relatedAmountLabel(amount.field)}
												{@const pending = amount.status === 'needs-payment'}
												{@const shownAmount = amount.status === 'edited' || amount.status === 'confirmed-payment'
													? amount.currentAmount : amount.amount}
												<li class:pending-payment={pending}>
													<div class="related-amount-source">
														<span class="related-field-label">{label}</span>
														<span>
															From {filingLabel(amount.formCode, amount.returnPeriod)}
															{#if amount.status === 'edited' || amount.status === 'confirmed-payment'}
																· {amount.amountBasis === 'recorded-payment' ? 'Recorded payment' : 'Filed amount'} {filingAmount.format(amount.amount)}
															{/if}
														</span>
													</div>
													<div class="related-amount-value">
														<strong>{shownAmount === undefined ? 'Cleared' : filingAmount.format(shownAmount)}{pending ? ' filed' : ''}</strong>
														{#if amount.status === 'edited'}
															<span>Edited in this draft</span>
														{:else if amount.status === 'confirmed-payment'}
															<span>Payment confirmed in this draft</span>
														{:else if pending}
															<span>Payment not verified</span>
														{:else if amount.status === 'suggested'}
															<span>Suggested{amount.currentAmount ? ' · Draft has ' + filingAmount.format(amount.currentAmount) : ''}</span>
														{:else}
															<span>{amount.amountBasis === 'recorded-payment' ? 'Applied from recorded payment' : 'In this draft'}</span>
														{/if}
													</div>
													{#if pending}
														<div class="related-payment-action">
														<p>{formCode === '1601EQ' ? `Enter the tax actually paid to fill ${label.split(' · ')[0]}.` : 'Check the actual tax paid for this quarter.'}</p>
															<Button size="sm" disabled={busy}
																aria-label={`Confirm payment for ${label}`} onclick={() => reviewRelatedPayment(amount)}>
																Confirm payment
															</Button>
														</div>
													{:else}
														<Button size="sm" variant="ghost" disabled={busy} aria-label={'Go to ' + label}
															onclick={() => void goToRelatedAmount(amount.field)}>
															Go to field
														</Button>
													{/if}
												</li>
											{/each}
										</ul>
										{#if suggestedFields.length}
											<Button size="sm" variant="secondary" disabled={busy}
												onclick={() => workspace.applyRelatedReturns(true, { fields: suggestedFields, amendment: false })}>
												Apply suggested amounts
											</Button>
										{/if}
									</div>
								{/if}
								{#if related.review.length}
									<ul class="related-review" aria-label="Prior-return amounts that need review">
										{#each related.review as issue (JSON.stringify([issue.reason, issue.sourceIds]))}
											<li>
												<p>{issue.reason}</p>
												{#if issue.candidateIds?.length}
													<div class="related-actions">
														{#each workspace.relatedCandidates.filter(source => issue.candidateIds?.includes(source.id)) as source (source.id)}
															<Button size="sm" variant="secondary" disabled={busy} onclick={() => void workspace.selectRelatedFiling(source.id)}>
																Use {filingLabel(source.formCode, source.returnPeriod)} · {filingDateTime.format(source.submittedAt)}
															</Button>
														{/each}
													</div>
												{/if}
											</li>
										{/each}
									</ul>
								{/if}
							</div>
						</details>
					</section>
				{/if}
				{#if workspace.selectedForm}
					{#snippet receiptReview()}
						<WithholdingReceiptReview bind:this={annualReceiptReview} year={workspace.formValues['frm1604e:txtYear'] ?? ''}
							load={(quarter) => workspace.loadQuarterReceipts(quarter)} />
					{/snippet}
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
					{#if formCode === '1604Ev2018' && readOnly && (page.url.searchParams.get('page') ?? '1') === '1'}
						<div class="related-returns">
							{@render receiptReview()}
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
								<editor.Component bind:this={withholdingEditor} definition={editor.definition} values={workspace.formValues}
									errors={workspace.validationErrors} profile={workspace.profile} {taxpayerHref}
									receiptReview={formCode === '1604Ev2018' && !readOnly ? receiptReview : undefined}
									onvaluechange={(patch) => workspace.updateFormValues(patch)} />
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
									{#if savedReturn && !hasReturnUpload(savedReturn)}
										<MenuItem variant="ghost" size="compact" onSelect={() => { close(); downloadXml(); }}>
											<span class="action-icon" aria-hidden="true"><Icon icon={Download} /></span>
											Download saved XML
										</MenuItem>
									{/if}
									{#if savedReturn?.preparedXml?.length}
										<MenuItem variant="ghost" size="compact" onSelect={() => { close(); downloadXml(true); }}>
											<span class="action-icon" aria-hidden="true"><Icon icon={Download} /></span>
											Download prepared XML
										</MenuItem>
									{/if}
									{#if savedReturn?.submissionHistoryId}
										{@const historyId = savedReturn.submissionHistoryId}
										<MenuItem variant="ghost" size="compact" onSelect={() => { close(); void xmlExport.generateFiled(historyId); }}>
											<span class="action-icon" aria-hidden="true"><Icon icon={Download} /></span>
											Download filed XML
										</MenuItem>
									{/if}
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
<Dialog open={!!paymentReview} onOpenChange={(open) => { if (!open) paymentReview = undefined; }} hideCloseButton
	title="Confirm payment amount"
	description={formCode === '1604Ev2018'
		? 'Check the payment records for this quarter. Enter the total tax paid, excluding penalties, to confirm it matches the filed taxes withheld.'
		: 'Check the payment records for this month. Enter the total tax paid, excluding penalties.'}>
	{#if paymentReview}
		<form id={paymentFormId} class="related-payment-form" onsubmit={confirmRelatedPayment}>
			<p>
				<strong>{relatedAmountLabel(paymentReview.proposal.field)}</strong>
				<span>{filingLabel(paymentReview.proposal.formCode, paymentReview.proposal.returnPeriod)} reported {filingAmount.format(paymentReview.proposal.amount)}.</span>
			</p>
			<CurrencyInput id={paymentFormId + '-amount'} label="Tax amount actually paid" required disabled={busy}
				bind:value={confirmedPaymentAmount} error={paymentError} onchange={() => paymentError = ''} />
		</form>
	{/if}
	{#snippet footer()}
		<Button variant="secondary" onclick={() => paymentReview = undefined}>Cancel</Button>
		<Button type="submit" form={paymentFormId} disabled={busy}>Use confirmed amount</Button>
	{/snippet}
</Dialog>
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
<ReturnXmlExport bind:this={xmlExport} bind:busy={isDownloadingXml} />

<style>
	.paper-status { min-height: 0; }
	.related-returns {
		min-width: 0;
		padding: .75rem 1rem;
		display: grid;
		gap: .75rem;
		border-bottom: 1px solid var(--border-soft);
	}
	.related-section { min-width: 0; border-bottom: 1px solid var(--border-soft); }
	.related-section .related-returns { border-block-start: 1px solid var(--border-soft); border-block-end: 0; }
	.related-summary {
		display: flex;
		align-items: start;
		gap: .375rem;
		padding: .5rem 1rem;
		min-width: 0;
		cursor: pointer;
		list-style: none;
		font-size: .8rem;
		line-height: 1.4;
	}
	.related-summary::-webkit-details-marker { display: none; }
	.related-summary:hover { background: var(--bg-hover); }
	.related-summary:focus-visible { outline-offset: -3px; }
	.related-summary-icon { display: inline-flex; flex: none; width: 1rem; height: 1rem; }
	.related-section details[open] .related-summary-icon { rotate: 90deg; }
	.related-summary-copy { display: flex; flex-wrap: wrap; gap: .125rem .625rem; min-width: 0; }
	.related-summary-copy > span { color: var(--fg-muted); overflow-wrap: anywhere; }
	.related-message {
		display: grid;
		justify-items: start;
		gap: .375rem;
		min-width: 0;
	}
	.related-message h2 {
		margin: 0;
		font: 600 .875rem/1.35 var(--font-sans);
	}
	.related-message p, .related-review p {
		margin: 0;
	}
	.related-message p, .related-review, .related-amount-source span:last-child, .related-amount-value span {
		color: var(--fg-muted);
		font-size: .8rem;
		line-height: 1.4;
	}
	.related-amounts, .related-review {
		display: grid;
		gap: .375rem;
		margin: 0;
		list-style: none;
	}
	.related-amounts, .related-review { padding: 0; }
	.related-amounts { width: 100%; }
	.related-amounts li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: start;
		gap: .25rem .75rem;
		min-width: 0;
		padding-block: .5rem;
		border-top: 1px solid var(--border-soft);
	}
	.related-amount-source, .related-amount-value {
		display: grid;
		gap: .125rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.related-field-label, .related-amount-value strong {
		font-size: .875rem;
		font-weight: 600;
	}
	.related-amount-source .related-field-label { color: var(--fg); font-size: .875rem; }
	.related-amount-value {
		max-width: 13rem;
		text-align: end;
	}
	.related-amount-value strong { font-variant-numeric: tabular-nums; }
	.pending-payment .related-amount-value span { font-weight: 600; }
	.related-payment-action {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: .375rem .75rem;
	}
	.related-amounts li > :global(button) { grid-column: 1 / -1; justify-self: start; }
	.related-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem .5rem; }
	.related-actions :global(button) { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
	.related-review .related-actions { margin-top: .375rem; }
	.related-payment-form, .related-payment-form p { display: grid; gap: .375rem; }
	.related-payment-form { gap: .875rem; }
	.related-payment-form p { margin: 0; }
	.related-payment-form p span { color: var(--fg-muted); font-size: .875rem; }
	@container return-workspace (min-width: 24rem) {
		.related-returns, .related-summary { padding-inline: 1.25rem; }
	}
	@container return-workspace (min-width: 36rem) {
		.related-amounts li { grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; }
		.related-amounts li > :global(button) { grid-column: auto; }
		.related-amounts .pending-payment { grid-template-columns: minmax(0, 1fr) auto; }
	}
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

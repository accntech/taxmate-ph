import * as Effect from 'effect/Effect';
import { getCorporateIncomeForm } from '#lib/forms/corporate-income/index.ts';
import { isManualStockReturn } from '#lib/forms/business-tax/percentage/percentage-stock.ts';
import { withRevisedVatPeriod } from '#lib/forms/business-tax/vat/vat-revised.ts';
import { getIndividualIncomeForm } from '#lib/forms/individual-income/index.ts';
import { importRevisedActivityFields, isRevisedActivityFieldId, usesRevisedActivityAttachments } from '#lib/forms/individual-income/form-1701/annual-2018-activities.ts';
import { isRevisedActivityRollupField } from '#lib/forms/individual-income/form-1701/annual-activity-calculations.ts';
import { shouldShowJune1701CpaNotice } from '#lib/forms/individual-income/form-1701/annual-june-auditor.ts';
import { isShortAnnualEligibilityInput } from '#lib/forms/individual-income/short-returns/annual-short.ts';
import { incomeIncludesSpouse } from '#lib/forms/individual-income/profile-fields.ts';
import { normalizeCurrencyInput } from '#lib/components/ui/currency-input/currency.ts';
import {
	canRecordExternalSubmission, canRecordNativePayment, deleteStoredDrafts, getReturnAccess, hasReturnUpload,
	loadCreatedReturnsData, normalizeExternalPaymentEvidence, parseExternalSubmissionTime, saveBrowserWorkingReturns, supportsExternalPaymentEvidence,
	type CreatedReturn, type CreatedReturnsData, type CreatedReturnStatus, type ExternalFilingEvent,
	type ExternalPaymentEvidence, type ExternalSubmissionChannel, type NativePaymentReceipt, type PreparedReturnXml
} from './created-returns';
import type { ReturnXmlSource } from './return-xml-export';
import { registerEbirformsShellState } from './shell-state.svelte';
import { getFormDefinition, listForms } from '#lib/forms/index.ts';
import { createInitialFormValues, calculateReturn, validateReturnValues, getReturnPeriod, getReturnTin, getManagedTaxpayerValues, getReturnEmail, getReturnExportValues, getReturnAmount, getReturnAmended, withSubmissionBranchCodes } from '#lib/forms/form-runtime.ts';
import { businessTaxFormNumber, getBusinessTaxForm, getWorkpaperDraftDefaults } from '#lib/forms/business-tax/index.ts';
import { getWithholdingDefinition } from '#lib/forms/withholding/withholding-definitions.ts';
import { createWorkingReturnsClient } from '#lib/tauri/working-returns.ts';
import { createFilingHistoryClient, type FilingHistoryEvent } from '#lib/tauri/return-history.ts';
import { reviewAnnualWithholdingReceipts } from '#lib/forms/carry-forward/annual-withholding-receipts.ts';
import {
	compensationProjectionFields, compensationRemittanceSources, reviewAnnualCompensationRemittances,
	withSubmittedCompensationDeclaration
} from '#lib/forms/carry-forward/annual-compensation-remittances.ts';
import { annualYear, cents } from '#lib/forms/carry-forward/withholding-payments.ts';
import { getCarryForwardRule, projectCarryForwardValues, projectFilingIdentity } from '#lib/forms/carry-forward/coverage.ts';
import { hasSawtWithholdingFields, reportedSawtWithholding } from '#lib/forms/sawt-withholding.ts';
import { hasSawtReturnRows, sawtReturnRows } from '#lib/forms/sawt-return-rows.ts';
import { filingPeriodBounds, filingQueryBounds, resolveRelatedReturns } from '#lib/forms/carry-forward/resolve.ts';
import { settings } from '#lib/settings.svelte.ts';
import { isTauri } from '@tauri-apps/api/core';
import { parseLegacyXml, serializeLegacyXml } from '#lib/legacy/xml.ts';
import { serializeLegacySubmission, supportsLegacySubmission } from '#lib/legacy/submission-payload.ts';
import {
	buildProfileFilename,
	buildReturnFilename,
	formatTinInput,
	mapRegisteredLines,
	normalizeTinNumber,
	normalizeTinParts,
	formatFiveDigitBranchCode,
	registeredAddressLines,
	findMatchingTaxpayerProfile,
	upsertTaxpayerProfile,
	validateTaxpayerProfile,
	type TaxpayerProfile
} from '#lib/profiles/profile.ts';
import { createProfileStoreClient, formatProfileStoreError, notifyTaxpayerChange } from '#lib/tauri/profile-store.ts';
import {
	createSubmissionClient,
	formatSubmissionError,
	type SubmissionMode,
	type SubmissionReceipt,
	type SubmissionRequest
} from '#lib/tauri/submission.ts';

export const initialProfile: TaxpayerProfile = {
	id: '1234567880000',
	tin1: '123',
	tin2: '456',
	tin3: '788',
	branchCode: '00000',
	rdoCode: '040',
	taxpayerName: 'Sample Taxpayer',
	address: '',
	address2: '',
	zipCode: '',
	contactNumber: '',
	category: 'P',
	email: 'taxpayer@example.com'
};

export { createInitialFormValues };

const newDraftMessage = 'Save draft to keep this return on this device.';
const installerLineOfBusinessControls: Partial<Record<string, string>> = {
	'1707A': 'frm1707A:lineOfBusiness',
	'1707v2018': 'frm1707v2018:lineOfBusiness',
	'1707v2021': 'frm1707v2021:lineOfBusiness',
	'1707Av2021': 'frm1707Av2021:lineOfBusiness',
	'1800v2018': 'frm1800v2018:txtLineBus',
	'2000v2018': 'frm2000:txtLineBus',
	'2000OTv2018': 'frm2000OT:txtLineBus',
	'2200Cv2018': 'frm2200Cv2018:lineOfBusiness'
};

type TaxpayerProfilesResult =
	| { profiles: TaxpayerProfile[]; error: null }
	| { profiles: null; error: { message: string; details: string } };

type ProfileCorrection = {
	returnTo: string;
	record: CreatedReturn;
	values: Record<string, string>;
	finalFlag: string;
	status: CreatedReturnStatus;
	validate: boolean;
	isNew: boolean;
	carryForward: NonNullable<CreatedReturn['carryForward']>;
};

type RelatedReturnContext = Parameters<typeof resolveRelatedReturns>[0];
type RelatedReturnResult = ReturnType<typeof resolveRelatedReturns>;

function filingSnapshot(code: string, period: string, values: Record<string, string>) {
	const bounds = filingPeriodBounds(code, period, values);
	if (!bounds && !hasSawtWithholdingFields(code)) return;
	const projected = getReturnExportValues(code, values);
	const periodEnd = bounds?.periodEnd ?? period;
	const hasCreditableWithholding = reportedSawtWithholding(code, projected, periodEnd);
	const sawtRows = hasSawtReturnRows(code) && /^\d{4}/.test(periodEnd)
		? sawtReturnRows(code, projected, Number(periodEnd.slice(0, 4))) : undefined;
	return {
		version: 1 as const, ...bounds,
		...(hasCreditableWithholding === undefined ? {} : { hasCreditableWithholding }),
		...(sawtRows === undefined ? {} : { sawtRows }),
		identity: projectFilingIdentity(code, values),
		fields: projectCarryForwardValues(code, projected)
	};
}

class EbirformsWorkspace {
	#pendingReturn = $state<CreatedReturn | null>(null);
	#openedValues = '';
	#profileCorrection: ProfileCorrection | null = null;
	#profileLoad: Promise<void> | null = null;
	#workingCopiesLoaded = false;
	#workingCopiesLoadFailed = false;
	#workingCopiesLoad: Promise<boolean> | null = null;
	#externalFilings: ExternalFilingEvent[] = [];
	#nativePaymentReceipts: NativePaymentReceipt[] = [];

	get recordedExternalFilings(): readonly ExternalFilingEvent[] {
		return this.#externalFilings;
	}
	#relatedContextKey = '';
	#relatedGeneration = 0;
	#relatedTouched = new Set<string>();
	#relatedCheckInFlight = false;
	#autoAmendment: { field: string; previous: string } | undefined;
	#relatedManualConfirmation = '';
	carryForward = $state<NonNullable<CreatedReturn['carryForward']>>({});
	relatedReturns = $state.raw<RelatedReturnResult>();
	relatedCandidates = $state.raw<{ id: string; formCode: string; returnPeriod: string; submittedAt: number }[]>([]);
	#relatedSelection: { selectedEventIds?: string[]; distinctEventIds?: string[] } | undefined;
	#savedFilingReview: CreatedReturn['filingReview'];
	createdReturns = $state<CreatedReturn[]>([]);
	archivedTaxpayerIds = $state<string[]>([]);
	activeReturnId = $state<string | null>(null);
	forms = listForms();
	selectedForm = getFormDefinition('1601EQ');
	importBuffer = $state('');
	finalFlag = $state('0');
	validationErrors = $state<Record<string, string>>({});
	june1701CpaNoticeOpen = $state(false);
	#june1701CpaNoticeAcknowledged = false;
	historyRevision = $state(0);
	isPersisting = $state(false);
	isSubmitting = $state(false);
	isLoadingProfiles = $state(false);
	profileLoadState = $state<'idle' | 'loading' | 'loaded' | 'error'>('idle');
	profileLoadError = $state('');
	profileLoadErrorDetails = $state('');
	hasLoadedProfiles = $state(false);
	savedReturnNotice: string | null = null;
	statusMessage = $state('Choose a taxpayer to begin a return.');
	submissionReceipt = $state<SubmissionReceipt | null>(null);
	restoredFilingReview = $state.raw<SubmissionRequest>();
	selectedProfileId = $state(initialProfile.id);
	profile = $state<TaxpayerProfile>({ ...initialProfile });
	profiles = $state<TaxpayerProfile[]>([{ ...initialProfile }]);
	formValues = $state<Record<string, string>>(createInitialFormValues(initialProfile));

	get #activeSavedReturn(): CreatedReturn | undefined {
		return this.createdReturns.find(item => item.id === this.activeReturnId);
	}

	get activeReturnAccess() {
		const active = this.#activeSavedReturn;
		return active ? getReturnAccess(active) : 'editable';
	}

	get hasReturnEdits(): boolean {
		return this.activeReturnId !== null && this.activeReturnAccess === 'editable'
			&& this.#openedValues !== JSON.stringify(this.formValues);
	}

	get hasUnsavedChanges(): boolean {
		return this.#pendingReturn?.id === this.activeReturnId || this.hasReturnEdits;
	}

	get currentReturnStatus(): CreatedReturnStatus {
		if (this.hasUnsavedChanges) return 'Draft';
		return this.#activeSavedReturn?.status ?? 'Draft';
	}

	editFormField(id: string, value: string): void {
		this.updateFormValues({ [id]: value });
	}

	updateFormValues(patch: Record<string, string>): void {
		if (this.isPersisting || this.activeReturnAccess !== 'editable') return;
		for (const id of Object.keys(patch)) {
			this.#relatedTouched.add(id);
			if (this.carryForward[id]) this.carryForward[id].manual = true;
		}
		this.#updateWorkingValues(patch);
		void this.refreshRelatedReturns();
	}

	#updateWorkingValues(patch: Record<string, string>): void {
		if (!Object.entries(patch).some(([id, value]) => this.formValues[id] !== value)) return;
		Object.assign(this.formValues, patch);
		const income = this.selectedForm && getIndividualIncomeForm(this.selectedForm.code);
		if (income && this.currentReturnStatus === 'Draft') {
			Object.assign(this.formValues, getManagedTaxpayerValues(income.code, this.profile, 'Draft', this.formValues, {
				openingDraft: false
			}));
		}
		this.finalFlag = '0';
		this.submissionReceipt = null;
		this.statusMessage = this.#pendingReturn?.id === this.activeReturnId
			? newDraftMessage
			: 'Save draft to keep your changes.';
		if (Object.keys(this.validationErrors).length) {
			this.validationErrors = validateReturnValues(this.selectedForm?.code ?? '1601EQ', this.formValues);
		}
	}

	#resetRelatedReturns() {
		this.#relatedGeneration += 1;
		this.#relatedContextKey = '';
		this.#relatedTouched.clear();
		this.#autoAmendment = undefined;
		this.#relatedSelection = undefined;
		this.#savedFilingReview = undefined;
		this.carryForward = {};
		this.relatedReturns = undefined;
		this.relatedCandidates = [];
	}

	#filingContext(): RelatedReturnContext | undefined {
		const code = this.selectedForm?.code;
		if (!this.activeReturnId || !code) return;
		return {
			formCode: code,
			returnPeriod: this.returnPeriod,
			tin: normalizeTinNumber(this.returnTin),
			branch: formatFiveDigitBranchCode(this.returnTin.branchCode),
			values: code === '2550Qv2024' ? withRevisedVatPeriod(this.formValues) : { ...this.formValues },
			identity: projectFilingIdentity(code, this.formValues)
		};
	}

	#filingKey(context: RelatedReturnContext, rule: NonNullable<ReturnType<typeof getCarryForwardRule>>) {
		return JSON.stringify([this.activeReturnId, context.formCode, context.returnPeriod, context.tin, context.branch,
			projectFilingIdentity(context.formCode, context.values), rule.contextFields?.map(id => context.values[id])]);
	}

	async #readWorkingReturns() {
		return isTauri() ? await createWorkingReturnsClient().load() : loadCreatedReturnsData();
	}

	#historicalExternalMarks(data: Pick<CreatedReturnsData, 'externalFilings' | 'returns'>, context: RelatedReturnContext, formCodes: string[], activeId: string | null, profiles: readonly TaxpayerProfile[]): (FilingHistoryEvent | ExternalFilingEvent)[] {
		const recorded = new Set(data.externalFilings?.map(event => event.workingCopyId));
		return data.returns.flatMap<FilingHistoryEvent | ExternalFilingEvent>(record => {
			if (!record.submittedAt || !record.submissionChannel || record.status !== 'Submitted' ||
				recorded.has(record.id) || record.id === activeId || !formCodes.includes(record.formCode)) return [];
			const profile = profiles.find(item => item.id === record.taxpayerId);
			if (!profile) return [];
			const parts = getReturnTin(record.formCode, record.values, profile);
			const tin = normalizeTinNumber(parts);
			const branch = formatFiveDigitBranchCode(parts.branchCode);
			if (tin !== context.tin || branch !== context.branch) return [];
			const mark: FilingHistoryEvent = {
				id: `external-mark:${record.id}`, source: 'legacy', tin, branch,
				submittedAt: record.submittedAt, formCode: record.formCode, returnPeriod: record.returnPeriod,
				amended: getReturnAmended(record.formCode, record.values)
			};
			if (context.formCode === '1604C') {
				const recovered = withSubmittedCompensationDeclaration({
					...mark, source: 'external', channel: record.submissionChannel, workingCopyId: record.id,
					previousUpdatedAt: record.updatedAt
				}, record);
				if (recovered.snapshot) return [recovered];
			}
			return [mark];
		});
	}

	async #loadRelatedFilingHistory(context: RelatedReturnContext, bounds: NonNullable<ReturnType<typeof filingPeriodBounds>>, formCodes: string[], fresh: boolean, activeId = this.activeReturnId, profiles: readonly TaxpayerProfile[] = this.profiles, sqliteOnly = false) {
		const query = {
			tin: context.tin, branch: context.branch, formCodes, from: bounds.periodStart, to: bounds.periodEnd,
			fieldIds: [...new Set(formCodes.flatMap(code => getCarryForwardRule(code)?.projectionFields ?? []))]
		};
		const [native, data] = await Promise.all([
			isTauri() ? createFilingHistoryClient().load(query, sqliteOnly) : [],
			fresh ? this.#readWorkingReturns() : {
				returns: this.createdReturns, externalFilings: this.#externalFilings, nativePaymentReceipts: this.#nativePaymentReceipts
			}
		]);
		const payments = new Map(data?.nativePaymentReceipts?.map(receipt => [receipt.historyId, receipt]));
		const uploads = native.map(event => {
			const receipt = payments.get(event.id);
			return event.source === 'upload' && receipt?.formCode === event.formCode && receipt.payment
				? { ...event, payment: receipt.payment } : event;
		});
		const events = data?.externalFilings ?? [];
		const external = events.filter(event =>
			event.tin === context.tin && event.branch === context.branch && formCodes.includes(event.formCode) &&
			event.workingCopyId !== activeId);
		if (context.formCode === '1604C') {
			const copies = new Map(data?.returns.map(record => [record.id, record]));
			const latest = new Map(events.map(event => [event.workingCopyId, event.id]));
			for (const [index, event] of external.entries()) {
				if (latest.get(event.workingCopyId) === event.id)
					external[index] = withSubmittedCompensationDeclaration(event, copies.get(event.workingCopyId));
			}
		}
		return [...uploads, ...external,
			...(data ? this.#historicalExternalMarks(data, context, formCodes, activeId, profiles) : [])];
	}

	async loadQuarterReceipts(quarter: number) {
		const context = this.#filingContext();
		const activeId = this.activeReturnId;
		if (context?.formCode !== '1604Ev2018' || ![1, 2, 3, 4].includes(quarter)) {
			throw new Error('Open Schedule 1 of the January 2018 Form 1604-E to review receipts.');
		}
		const bounds = filingPeriodBounds('1601EQ', `${context.returnPeriod}Q${quarter}`);
		if (!bounds) throw new Error('Enter the filing year to review receipts.');
		const history = await this.#loadRelatedFilingHistory(context, bounds, ['0619E', '1601EQ'], true);
		const current = this.#filingContext();
		if (this.activeReturnId !== activeId || current?.formCode !== context.formCode ||
			current.returnPeriod !== context.returnPeriod || current.tin !== context.tin || current.branch !== context.branch) {
			throw new Error('The annual return changed. Open the receipt review again.');
		}
		const review = reviewAnnualWithholdingReceipts(context, history).find(item => item.quarter === quarter);
		if (!review) throw new Error('Receipts are unavailable for this quarter.');
		return review;
	}

	async refreshRelatedReturns(force = false): Promise<RelatedReturnResult | undefined> {
		const context = this.#filingContext();
		if (!context || this.activeReturnAccess === 'uploaded' || this.activeReturnAccess === 'archived') return;
		const rule = getCarryForwardRule(context.formCode);
		if (!rule || (!rule.amendment && !rule.getAmounts)) return;
		const key = this.#filingKey(context, rule);
		if (!force && key === this.#relatedContextKey) return this.relatedReturns;
		const changedContext = key !== this.#relatedContextKey;
		if (changedContext) {
			const review = this.#savedFilingReview?.context === key ? this.#savedFilingReview : undefined;
			this.#relatedSelection = review;
			if (review?.historyUnavailableConfirmed) this.#relatedManualConfirmation = key;
			this.relatedReturns = undefined;
			this.relatedCandidates = [];
			const previous = this.#autoAmendment;
			if (previous && this.formValues[previous.field] === rule.amendment?.yes) {
				this.#updateWorkingValues({ [previous.field]: previous.previous });
			}
			this.#autoAmendment = undefined;
			for (const [field, provenance] of Object.entries(this.carryForward)) {
				if (provenance.context === key) continue;
				if (!provenance.manual && this.formValues[field] === provenance.amount) {
					this.#updateWorkingValues({ [field]: '' });
					delete this.carryForward[field];
				}
			}
		}
		this.#relatedContextKey = key;
		const generation = ++this.#relatedGeneration;
		const bounds = filingQueryBounds(context, rule);
		if (!bounds) return;
		const formCodes = [...new Set([...rule.sourceCodes, ...(rule.amendment?.sourceCodes ?? [])])];
		let history: Parameters<typeof resolveRelatedReturns>[1] = null;
		try {
			history = await this.#loadRelatedFilingHistory(context, bounds, formCodes, force);
		} catch {
			// Filing history is unavailable. Keep the draft editable and offer a retry.
		}
		const current = this.#filingContext();
		if (generation !== this.#relatedGeneration || !current || this.#filingKey(current, rule) !== key) return;
		const result = resolveRelatedReturns(current, history, rule, this.#relatedSelection);
		this.relatedReturns = result;
		const candidates = new Set([...result.amendment.candidates, ...result.review.flatMap(item => item.candidateIds ?? [])]);
		this.relatedCandidates = (history ?? []).filter(event => candidates.has(event.id));
		if (this.#pendingReturn?.id === this.activeReturnId) this.applyRelatedReturns(false);
		return result;
	}

	applyRelatedReturns(reviewed = true, selection?: { fields?: readonly string[]; amendment?: boolean }) {
		const result = this.relatedReturns;
		const context = this.#filingContext();
		if (!result || !context || this.activeReturnAccess !== 'editable') return;
		const amendment = getCarryForwardRule(context.formCode)?.amendment;
		if (selection?.amendment !== false && result.amendment.status === 'confirmed' && amendment && this.formValues[amendment.field] !== amendment.yes) {
			this.#autoAmendment = { field: amendment.field, previous: this.formValues[amendment.field] ?? amendment.no };
			this.#updateWorkingValues({ [amendment.field]: amendment.yes });
		}
		for (const proposal of result.proposals) {
			const provenance = this.carryForward[proposal.field];
			if (proposal.requiresPaymentConfirmation || (selection?.fields && !selection.fields.includes(proposal.field)) ||
				provenance?.manual || provenance?.paymentConfirmed) continue;
			const existing = this.formValues[proposal.field]?.trim();
			if (!reviewed && (this.#relatedTouched.has(proposal.field) || provenance ||
				(existing && !/^0+(?:\.0+)?$/.test(existing)))) continue;
			this.#applyRelatedAmount(proposal, String(proposal.amount));
			for (const [field, value] of Object.entries(proposal.paymentDetails ?? {})) {
				if (this.#relatedTouched.has(field) || this.carryForward[field]?.manual || this.formValues[field]?.trim()) continue;
				this.#applyRelatedAmount({ ...proposal, field }, value);
			}
		}
	}

	#applyRelatedAmount(proposal: RelatedReturnResult['proposals'][number], amount: string, paymentConfirmed = false) {
		this.#updateWorkingValues({ [proposal.field]: amount });
		this.carryForward[proposal.field] = {
			context: this.#relatedContextKey, amount, sourceIds: proposal.sourceIds, ruleRevision: proposal.ruleRevision,
			...(paymentConfirmed && { paymentConfirmed })
		};
	}

	confirmRelatedPayment(field: string, input: string, sourceIds?: readonly string[]): boolean {
		const amount = normalizeCurrencyInput(input);
		const proposal = this.relatedReturns?.proposals.find(item => item.field === field && item.requiresPaymentConfirmation);
		const context = this.#filingContext();
		const rule = context && getCarryForwardRule(context.formCode);
		if (!amount || !/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(Math.round(Number(amount) * 100)) ||
			!proposal || !context || !rule || this.#filingKey(context, rule) !== this.#relatedContextKey ||
			this.activeReturnAccess !== 'editable' || this.isPersisting ||
			(context.formCode === '1604Ev2018' && Number(amount) !== proposal.amount) ||
			(sourceIds && (sourceIds.length !== proposal.sourceIds.length || sourceIds.some(id => !proposal.sourceIds.includes(id))))) return false;
		this.#applyRelatedAmount(proposal, amount, true);
		return true;
	}

	async selectRelatedFiling(id?: string) {
		this.#relatedSelection = id
			? { selectedEventIds: [id] }
			: { distinctEventIds: this.relatedReturns?.amendment.candidates ?? [] };
		await this.refreshRelatedReturns(true);
	}

	confirmUnavailableFilingHistory() {
		this.#relatedManualConfirmation = this.#relatedContextKey;
	}

	async #checkFilingBeforeSerialization(): Promise<boolean> {
		const context = this.#filingContext();
		const rule = context && getCarryForwardRule(context.formCode);
		if (!context || !rule?.amendment || !filingQueryBounds(context, rule)) return true;
		if (this.#relatedCheckInFlight) return false;
		this.#relatedCheckInFlight = true;
		try {
			const key = this.#filingKey(context, rule);
			const result = await this.refreshRelatedReturns(true);
			const current = this.#filingContext();
			if (!result || !current || key !== this.#filingKey(current, rule)) return false;
			const status = result.amendment.status;
			if (status === 'confirmed' && !getReturnAmended(context.formCode, this.formValues)) {
				this.statusMessage = 'A submission already exists for this filing. Open the draft, review the match, and save it as amended.';
				return false;
			}
			if (status === 'ambiguous' || (status === 'unavailable' && this.#relatedManualConfirmation !== this.#relatedContextKey)) {
				this.statusMessage = 'Open the draft and review its filing history before preparing or submitting it.';
				return false;
			}
			return true;
		} finally {
			this.#relatedCheckInFlight = false;
		}
	}

	discardReturnChanges(): void {
		if (this.isPersisting) return;
		this.june1701CpaNoticeOpen = false;
		this.#profileCorrection = null;
		this.#pendingReturn = null;
		if (this.activeReturnId && this.createdReturns.some(item => item.id === this.activeReturnId)
			&& this.openReturn(this.activeReturnId)) return;
		this.activeReturnId = null;
		this.#resetRelatedReturns();
		this.formValues = createInitialFormValues(this.profile);
		this.finalFlag = '0';
		this.validationErrors = {};
		this.submissionReceipt = null;
		this.importBuffer = '';
		this.statusMessage = 'Unsaved form discarded.';
	}

	suspendReturnForProfile(taxpayerId: string, formCode: string, returnId: string | null, returnTo: string): boolean {
		const record = returnId ? this.createdReturns.find(item => item.id === returnId) : this.#pendingReturn;
		if (!record || record.id !== this.activeReturnId || record.taxpayerId !== taxpayerId || record.formCode !== formCode) return false;
		this.#profileCorrection = {
			returnTo, record: { ...record, values: { ...record.values } }, values: { ...this.formValues }, finalFlag: this.finalFlag, status: this.currentReturnStatus,
			validate: Object.keys(this.validationErrors).length > 0, isNew: !returnId,
			carryForward: $state.snapshot(this.carryForward)
		};
		return true;
	}

	profileCorrectionReturnTo(taxpayerId: string): string | undefined {
		return this.#profileCorrection?.record.taxpayerId === taxpayerId ? this.#profileCorrection.returnTo : undefined;
	}

	resumeReturnAfterProfile(taxpayerId: string, formCode: string, returnTo: string): boolean {
		const correction = this.#profileCorrection;
		if (!correction || correction.returnTo !== returnTo || correction.record.taxpayerId !== taxpayerId || correction.record.formCode !== formCode) return false;
		this.#profileCorrection = null;
		this.#pendingReturn = correction.isNew ? correction.record : null;
		if (!this.openReturn(correction.record.id)) return false;
		this.formValues = {
			...correction.values,
			...getManagedTaxpayerValues(formCode, this.profile, correction.status, correction.values)
		};
		this.finalFlag = correction.finalFlag;
		this.carryForward = correction.carryForward;
		void this.refreshRelatedReturns();
		if (correction.validate) this.validationErrors = validateReturnValues(formCode, this.formValues);
		this.statusMessage = correction.isNew ? newDraftMessage : this.hasUnsavedChanges ? 'Save draft to keep your changes.' : 'Saved form opened.';
		return true;
	}

	returnPeriod = $derived(getReturnPeriod(this.selectedForm?.code ?? '1601EQ', this.formValues));
	profileFilename = $derived(buildProfileFilename(this.profile));
	returnTin = $derived(getReturnTin(this.selectedForm?.code ?? '1601EQ', this.formValues, this.profile));
	returnFilename = $derived(buildReturnFilename({ ...this.returnTin, formCode: this.selectedForm?.code ?? '1601EQ', returnPeriod: this.returnPeriod }));
	activeTin = $derived(normalizeTinParts(this.returnTin));
	dispatcherTin = $derived(normalizeTinNumber(this.returnTin));
	#returnXmlValues(code: string, values: Record<string, string>, profile: TaxpayerProfile, finalFlag: string) {
		const exportValues = withSubmissionBranchCodes(code, values);
		return {
			...getReturnExportValues(code, exportValues),
			txtEmail: getReturnEmail(code, exportValues, profile),
			txtFinalFlag: finalFlag
		};
	}

	workingReturnXml(id: string): ReturnXmlSource | undefined {
		const record = this.createdReturns.find(item => item.id === id);
		if (!record || hasReturnUpload(record)) return;
		const profile = this.profiles.find(item => item.id === record.taxpayerId);
		if (!profile) return;
		return {
			version: 1,
			filename: buildReturnFilename({
				...getReturnTin(record.formCode, record.values, profile),
				formCode: record.formCode,
				returnPeriod: record.returnPeriod
			}),
			values: this.#returnXmlValues(record.formCode, record.values, profile, record.finalFlag)
		};
	}

	async ensureReturnEditorData(): Promise<void> {
		await Promise.all([
			this.ensureWorkingCopiesLoaded(),
			this.#profileLoad ?? (this.profileLoadState === 'loaded' ? undefined : this.loadTaxpayerProfiles())
		]);
	}

	ensureWorkingCopiesLoaded(): Promise<boolean> {
		return this.#workingCopiesLoad ?? (this.#workingCopiesLoaded && !this.#workingCopiesLoadFailed
			? Promise.resolve(true)
			: this.loadCreatedReturns());
	}

	loadCreatedReturns(): Promise<boolean> {
		if (this.isPersisting) return Promise.resolve(this.#workingCopiesLoaded && !this.#workingCopiesLoadFailed);
		if (this.#workingCopiesLoad) return this.#workingCopiesLoad;
		this.#workingCopiesLoad = this.#loadCreatedReturns().finally(() => { this.#workingCopiesLoad = null; });
		return this.#workingCopiesLoad;
	}

	async #loadCreatedReturns(): Promise<boolean> {
		try {
			const store = isTauri() ? createWorkingReturnsClient() : null;
			let data = store ? await store.load() : loadCreatedReturnsData();
			if (data === null) {
				data = loadCreatedReturnsData();
				await store!.save(data, { revisions: [], archivedTaxpayerIds: [] });
			}
			this.createdReturns = data.returns;
			this.archivedTaxpayerIds = data.archivedTaxpayerIds;
			this.#externalFilings = data.externalFilings ?? [];
			this.#nativePaymentReceipts = data.nativePaymentReceipts ?? [];
			this.#workingCopiesLoaded = true;
			this.#workingCopiesLoadFailed = false;
			return true;
		} catch (error) {
			this.#workingCopiesLoadFailed = true;
			this.statusMessage = `Could not load saved forms: ${formatSubmissionError(error)}`;
			return false;
		}
	}

	#writeWorkingCopies(write: () => Promise<void>): Promise<boolean> {
		this.isPersisting = true;
		return Effect.runPromise(Effect.tryPromise(write).pipe(
			Effect.match({
				onSuccess: () => true,
				onFailure: error => {
					this.statusMessage = `Changes were not saved: ${formatSubmissionError(error.cause)}`;
					return false;
				}
			}),
			Effect.ensuring(Effect.sync(() => { this.isPersisting = false; }))
		));
	}

	async #persistWorkingCopies(returns: CreatedReturn[], archivedTaxpayerIds = this.archivedTaxpayerIds, externalFiling?: ExternalFilingEvent, nativeReceipt?: NativePaymentReceipt): Promise<boolean> {
		if (this.isPersisting || this.#workingCopiesLoad || this.#workingCopiesLoadFailed || (!this.#workingCopiesLoaded && !await this.loadCreatedReturns())) return false;
		return this.#writeWorkingCopies(async () => {
			const data = { version: 1 as const, returns: JSON.parse(JSON.stringify(returns)) as CreatedReturn[], archivedTaxpayerIds: [...archivedTaxpayerIds],
				...(externalFiling ? { externalFilings: [externalFiling] } : {}),
				...(nativeReceipt ? { nativePaymentReceipts: [nativeReceipt] } : {}) };
			if (isTauri()) await createWorkingReturnsClient().save(data, {
				revisions: this.createdReturns.map(item => [item.id, item.updatedAt,
					Array.isArray(item.preparedXml) ? item.preparedXml.at(-1)?.id ?? null : null]),
				archivedTaxpayerIds: [...this.archivedTaxpayerIds]
			});
			else await saveBrowserWorkingReturns(data, { returns: this.createdReturns, archivedTaxpayerIds: this.archivedTaxpayerIds });
			this.createdReturns = returns;
			this.archivedTaxpayerIds = archivedTaxpayerIds;
			if (externalFiling) this.#externalFilings = [...this.#externalFilings, externalFiling];
			if (nativeReceipt) this.#nativePaymentReceipts = [...this.#nativePaymentReceipts, nativeReceipt];
		});
	}

	/** Save the monthly and quarterly drafts together without opening either editor. */
	async saveQapDrafts(changes: CreatedReturn[]): Promise<boolean> {
		if (this.isSubmitting || !this.#workingCopiesLoaded) return false;
		const returns = new Map(this.createdReturns.map(record => [record.id, record]));
		for (const draft of changes) {
			const prior = returns.get(draft.id);
			if (!draft.qapSource || !['1601EQ', '0619E'].includes(draft.formCode) ||
				draft.status !== 'Draft' || getReturnAccess(draft) !== 'editable' || this.archivedTaxpayerIds.includes(draft.taxpayerId) ||
				(prior && (getReturnAccess(prior) !== 'editable' || prior.status !== 'Draft' ||
					prior.taxpayerId !== draft.taxpayerId || prior.formCode !== draft.formCode || prior.returnPeriod !== draft.returnPeriod))) return false;
			returns.set(draft.id, draft);
		}
		return this.#persistWorkingCopies([...returns.values()]);
	}

	async #persistEditorReturn(record: CreatedReturn, previous: CreatedReturn | null, index: number): Promise<boolean> {
		if (!isTauri()) {
			const returns = index < 0 ? [...this.createdReturns, record] : this.createdReturns.with(index, record);
			return this.#persistWorkingCopies(returns);
		}
		if (!this.#workingCopiesLoaded || this.#workingCopiesLoadFailed) return false;
		return this.#writeWorkingCopies(async () => {
			await createWorkingReturnsClient().saveOne(record, previous);
			if (index < 0) this.createdReturns.push(record);
			else this.createdReturns[index] = record;
		});
	}

	createReturn(taxpayerId: string, formCode: string): string | null {
		if (this.isSubmitting || this.isPersisting) return null;
		if (this.#workingCopiesLoad || !this.#workingCopiesLoaded || this.#workingCopiesLoadFailed) return null;
		const profile = this.profiles.find(item => item.id === taxpayerId);
		const form = getFormDefinition(formCode);
		if (!profile || !form || form.status !== 'ready' || this.archivedTaxpayerIds.includes(taxpayerId)) {
			this.statusMessage = 'Choose an active taxpayer and an available form.';
			return null;
		}
		const values = createInitialFormValues(profile, formCode);
		const id = crypto.randomUUID();
		const record: CreatedReturn = {
			id, taxpayerId, formCode, values, returnPeriod: getReturnPeriod(formCode, values),
			status: 'Draft', finalFlag: '0', updatedAt: Date.now()
		};
		this.#pendingReturn = record;
		this.openReturn(id);
		this.statusMessage = newDraftMessage;
		return id;
	}

	openReturn(id: string): boolean {
		if (this.isSubmitting || this.isPersisting) return false;
		if (this.#workingCopiesLoad || !this.#workingCopiesLoaded || this.#workingCopiesLoadFailed) return false;
		const record = this.createdReturns.find(item => item.id === id) ?? (this.#pendingReturn?.id === id ? this.#pendingReturn : undefined);
		const form = record && getFormDefinition(record.formCode);
		if (!record || !form || !this.profiles.some(item => item.id === record.taxpayerId)) {
			this.statusMessage = 'The saved form or its taxpayer could not be found.';
			return false;
		}
		this.selectTaxpayerProfile(record.taxpayerId);
		if (this.activeReturnId !== id) {
			this.june1701CpaNoticeOpen = false;
			this.#june1701CpaNoticeAcknowledged = false;
		}
		this.activeReturnId = id;
		this.#resetRelatedReturns();
		this.#savedFilingReview = record.filingReview ? $state.snapshot(record.filingReview) : undefined;
		this.carryForward = structuredClone($state.snapshot(record.carryForward ?? {}));
		this.selectedForm = form;
		this.formValues = getReturnAccess(record) === 'editable'
			? { ...getWorkpaperDraftDefaults(form.code, record.values), ...record.values,
				...getManagedTaxpayerValues(form.code, this.profile, record.status, record.values) }
			: { ...record.values };
		this.#openedValues = JSON.stringify(this.formValues);
		this.finalFlag = record.finalFlag;
		this.validationErrors = {};
		this.submissionReceipt = null;
		this.importBuffer = '';
		this.statusMessage = 'Saved form opened.';
		void this.refreshRelatedReturns();
		return true;
	}

	#calculateWorkingReturn(formCode: string): Record<string, string> {
		const calculated = calculateReturn(formCode, this.formValues);
		if (formCode === '1701A' || formCode === '1701MS') {
			for (const [id, value] of Object.entries(this.formValues)) {
				if (isShortAnnualEligibilityInput(formCode, id)) calculated[id] = value;
			}
		}
		if (formCode === '1701v2018') {
			// Keep eligibility inputs that can carry centavos in an imported draft.
			for (const item of ['26A', '27A', '26B', '27B']) {
				const id = `frm1701:txtPg3IShed3_${item}`;
				if (id in this.formValues) calculated[id] = this.formValues[id];
			}
			if (usesRevisedActivityAttachments(this.formValues, incomeIncludesSpouse(formCode, this.formValues))) {
				// Preserve separately entered Part X values when Part XI supplies the displayed rollups.
				for (const id of Object.keys(calculated)) {
					if (!isRevisedActivityRollupField(id)) continue;
					if (id in this.formValues) calculated[id] = this.formValues[id];
					else delete calculated[id];
				}
			}
		}
		return calculated;
	}

	async saveActiveReturn(status?: CreatedReturnStatus): Promise<boolean> {
		if (this.isPersisting || this.#workingCopiesLoad) return false;
		const index = this.createdReturns.findIndex(item => item.id === this.activeReturnId);
		const previous = this.createdReturns[index] ?? null;
		const active = previous ?? (this.#pendingReturn?.id === this.activeReturnId ? this.#pendingReturn : undefined);
		if (!active || active.taxpayerId !== this.selectedProfileId) {
			this.statusMessage = 'Open or create a saved form before saving changes.';
			return false;
		}
		if (getReturnAccess(active) !== 'editable') {
			this.statusMessage = 'This return is read-only.';
			return false;
		}
		const nextStatus = status ?? (this.hasUnsavedChanges ? 'Draft' : active.status);
		const calculated = this.#calculateWorkingReturn(active.formCode);
		const values = getCorporateIncomeForm(active.formCode) ? calculated : { ...this.formValues };
		if (active.formCode === '1601EQ') {
			if ('txtEmail' in calculated) values.txtEmail = calculated.txtEmail;
			for (const name of ['txtTotalTaxesWithheld', 'txtTotalRemittances', 'txtTaxStillDue', 'txtTotalPenalties', 'txtTotalAmountDue',
				...[13, 14, 15, 16, 17, 18].flatMap(row => [`txtTaxRate${row}`, `txtTaxWithheld${row}`])]) {
				const id = `frm1601EQ:${name}`;
				if (id in calculated) values[id] = calculated[id];
			}
		} else Object.assign(values, calculated);
		const record: CreatedReturn = { ...active, values, returnPeriod: this.returnPeriod,
			status: nextStatus, finalFlag: nextStatus === 'Draft' ? '0' : this.finalFlag, updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1) };
		if (Object.keys(this.carryForward).length) record.carryForward = $state.snapshot(this.carryForward);
		else delete record.carryForward;
		const historyUnavailableConfirmed = !!this.#relatedContextKey && this.#relatedManualConfirmation === this.#relatedContextKey;
		if (this.#relatedSelection || historyUnavailableConfirmed) {
			record.filingReview = {
				context: this.#relatedContextKey,
				selectedEventIds: this.#relatedSelection?.selectedEventIds,
				distinctEventIds: this.#relatedSelection?.distinctEventIds,
				historyUnavailableConfirmed
			};
		} else delete record.filingReview;
		if (record.returnPeriod !== active.returnPeriod) delete record.submittedAt;
		if (!await this.#persistEditorReturn(record, previous, index)) return false;
		this.#pendingReturn = null;
		this.formValues = { ...values };
		this.#openedValues = JSON.stringify(values);
		this.finalFlag = record.finalFlag;
		this.statusMessage = 'Form changes saved on this device.';
		return true;
	}

	#returnForLifecycleChange(id: string): CreatedReturn | undefined {
		if (this.isSubmitting || this.isPersisting) {
			this.statusMessage = 'Wait for the current operation to finish before changing saved forms.';
			return;
		}
		if (this.#workingCopiesLoad || !this.#workingCopiesLoaded || this.#workingCopiesLoadFailed) return;
		const record = this.createdReturns.find(item => item.id === id);
		if (!record) this.statusMessage = 'The saved form could not be found.';
		return record;
	}

	recordedPayment(id: string): ExternalPaymentEvidence | undefined {
		const record = this.createdReturns.find(item => item.id === id);
		if (record && canRecordNativePayment(record)) {
			return this.#nativePaymentReceipts.findLast(receipt => receipt.historyId === record.submissionHistoryId)?.payment ?? undefined;
		}
		return this.#externalFilings.findLast(event => event.workingCopyId === id)?.payment;
	}

	async recordNativePayment(id: string, payment: ExternalPaymentEvidence | null): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record || !canRecordNativePayment(record)) {
			this.statusMessage = 'A filed 1601-C return is required to record a payment.';
			return false;
		}
		const evidence = payment === null ? null : normalizeExternalPaymentEvidence(payment);
		if (evidence === undefined) {
			this.statusMessage = 'Enter valid payment details for this return.';
			return false;
		}
		const previous = this.#nativePaymentReceipts.findLast(item => item.historyId === record.submissionHistoryId);
		if (JSON.stringify(previous?.payment ?? null) !== JSON.stringify(evidence)) {
			const receipt: NativePaymentReceipt = {
				id: crypto.randomUUID(), historyId: record.submissionHistoryId, workingCopyId: record.id,
				formCode: record.formCode, payment: evidence,
				...(previous ? { supersedesId: previous.id } : {})
			};
			if (!await this.#persistWorkingCopies(this.createdReturns, this.archivedTaxpayerIds, undefined, receipt)) return false;
			if (!await this.loadCreatedReturns()) {
				this.statusMessage = 'Payment details saved. Saved forms could not be refreshed.';
				return true;
			}
		}
		this.statusMessage = evidence ? 'Payment details saved.' : 'Payment details removed.';
		return true;
	}

	async annualExpandedRemittanceReview(context: RelatedReturnContext, profiles: readonly TaxpayerProfile[] = this.profiles, sqliteOnly = false) {
		const { formCode, returnPeriod, values } = context;
		const bounds = filingPeriodBounds(formCode, returnPeriod);
		if (formCode !== '1604Ev2018' || !bounds || values[annualYear] !== returnPeriod) {
			throw new Error('Missing annual filing context.');
		}
		const history = await this.#loadRelatedFilingHistory(context, bounds, ['0619E', '1601EQ'], true, null, profiles, sqliteOnly);
		return reviewAnnualWithholdingReceipts(context, history);
	}

	async annualCompensationRemittanceReview(context: RelatedReturnContext, profiles: readonly TaxpayerProfile[]) {
		const { formCode, returnPeriod } = context;
		const bounds = filingPeriodBounds(formCode, returnPeriod);
		if (formCode !== '1604C' || !/^\d{4}$/.test(returnPeriod) || !bounds) throw new Error('Missing annual filing context.');
		const history = await this.#loadRelatedFilingHistory(context, bounds, [...compensationRemittanceSources], true, null, profiles, true);
		return reviewAnnualCompensationRemittances(context, history);
	}

	async missingAnnualPaymentQuarters(record: CreatedReturn): Promise<number[]> {
		if (record.formCode !== '1604Ev2018' || record.status === 'Submitted') return [];
		const { formCode, returnPeriod, values } = record;
		const profile = this.profiles.find(item => item.id === record.taxpayerId);
		if (!profile) throw new Error('Missing annual filing context.');
		const parts = getReturnTin(formCode, values, profile);
		const context = {
			formCode, returnPeriod, values,
			tin: normalizeTinNumber(parts), branch: formatFiveDigitBranchCode(parts.branchCode)
		};
		return (await this.annualExpandedRemittanceReview(context))
			.filter(({ quarter, receipts }) => receipts.length && !cents(values[`frm1604e:txtSched1TaxWithheld${quarter}`]) &&
				!cents(values[`frm1604e:txtSched1Penalties${quarter}`]))
			.map(({ quarter }) => quarter);
	}

	async recordExternalSubmission(id: string, channel: ExternalSubmissionChannel, dateTime: string, payment?: ExternalPaymentEvidence | null): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record) return false;
		if (!canRecordExternalSubmission(record)) {
			this.statusMessage = 'This return cannot be updated with an external submission.';
			return false;
		}
		const submittedAt = parseExternalSubmissionTime(dateTime);
		if (submittedAt === undefined) {
			this.statusMessage = 'Enter a valid submission date and time.';
			return false;
		}
		const updatedAt = Date.now();
		if (submittedAt > updatedAt) {
			this.statusMessage = 'The submission date and time cannot be in the future.';
			return false;
		}
		const evidence = payment ? normalizeExternalPaymentEvidence(payment) : undefined;
		if (payment && (!evidence || !supportsExternalPaymentEvidence(record.formCode))) {
			this.statusMessage = 'Enter valid payment details for this return.';
			return false;
		}
		const submitted: CreatedReturn = {
			...record, status: 'Submitted', finalFlag: '1', submittedAt, submissionChannel: channel, updatedAt
		};
		let event: ExternalFilingEvent | undefined;
		if (isTauri() || globalThis.navigator?.locks || payment !== undefined) {
			try {
				const profile = this.profiles.find(item => item.id === record.taxpayerId);
				if (!profile) return false;
				const parts = getReturnTin(record.formCode, record.values, profile);
				const data = await this.#readWorkingReturns();
				const previous = data?.externalFilings?.filter(item => item.workingCopyId === id).at(-1);
				const nextPayment = payment === undefined ? previous?.payment : evidence;
				if (previous?.submittedAt !== submittedAt || previous?.channel !== channel ||
					JSON.stringify(previous?.payment) !== JSON.stringify(nextPayment)) {
					event = {
						id: crypto.randomUUID(), workingCopyId: id, previousUpdatedAt: record.updatedAt,
						formCode: record.formCode, returnPeriod: record.returnPeriod, submittedAt, channel, source: 'external',
						tin: normalizeTinNumber(parts), branch: formatFiveDigitBranchCode(parts.branchCode),
						amended: getReturnAmended(record.formCode, record.values),
						supersedesId: previous?.id,
						snapshot: previous?.snapshot ?? filingSnapshot(record.formCode, record.returnPeriod, record.values),
						...(nextPayment && { payment: nextPayment })
					};
					if (compensationProjectionFields(record.formCode).length && record.status === 'Submitted' &&
						record.submissionChannel && record.submittedAt) {
						const source = previous ?? {
							...event, channel: record.submissionChannel, submittedAt: record.submittedAt, snapshot: undefined
						};
						event.snapshot = withSubmittedCompensationDeclaration(source, record).snapshot;
					}
				}
			} catch (error) {
				this.statusMessage = `Could not read filing history: ${formatSubmissionError(error)}`;
				return false;
			}
		}
		if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === id ? submitted : item), this.archivedTaxpayerIds, event)) return false;
		this.historyRevision += 1;
		if (this.activeReturnId === id) this.openReturn(id);
		this.statusMessage = 'External submission saved.';
		return true;
	}

	archiveReturn(id: string): Promise<boolean> {
		return this.#setReturnArchived(id, true);
	}

	restoreReturn(id: string): Promise<boolean> {
		return this.#setReturnArchived(id, false);
	}

	async #setReturnArchived(id: string, archived: boolean): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record) return false;
		const updated = { ...record, archived, updatedAt: Date.now() };
		if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === id ? updated : item))) return false;
		this.statusMessage = archived ? 'Form archived. The saved return has been retained.' : 'Form restored.';
		return true;
	}

	async reopenReturn(id: string): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record) return false;
		if (getReturnAccess(record) !== 'final') {
			this.statusMessage = 'Only active final returns can be reopened as drafts.';
			return false;
		}
		const draft: CreatedReturn = { ...record, status: 'Draft', finalFlag: '0', updatedAt: Date.now() };
		if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === id ? draft : item))) return false;
		if (this.activeReturnId === id) this.openReturn(id);
		this.statusMessage = 'Return reopened as a draft.';
		return true;
	}

	async deleteReturn(id: string): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record) return false;
		if (hasReturnUpload(record)) {
			this.statusMessage = 'Submitted returns can be archived.';
			return false;
		}
		if (!await this.#persistWorkingCopies(this.createdReturns.filter(item => item.id !== id))) return false;
		if (this.activeReturnId === id) this.#resetDeletedReturnEditor();
		this.statusMessage = 'Saved form deleted. Submission history has been kept.';
		return true;
	}

	async deleteDrafts(taxpayerId: string, confirmedIds: string[]): Promise<string[] | null> {
		if (this.isSubmitting || this.isPersisting ||
			this.#workingCopiesLoad || !this.#workingCopiesLoaded || this.#workingCopiesLoadFailed) {
			this.statusMessage = 'Saved forms are unavailable or another operation is still running.';
			return null;
		}
		this.isPersisting = true;
		try {
			const { data, deletedIds } = isTauri()
				? await createWorkingReturnsClient().deleteDrafts(taxpayerId, confirmedIds)
				: deleteStoredDrafts(taxpayerId, confirmedIds);
			this.createdReturns = data.returns;
			this.archivedTaxpayerIds = data.archivedTaxpayerIds;
			if (this.activeReturnId && deletedIds.includes(this.activeReturnId)) this.#resetDeletedReturnEditor();
			return deletedIds;
		} catch (error) {
			this.statusMessage = `Could not delete drafts: ${formatSubmissionError(error)}`;
			return null;
		} finally {
			this.isPersisting = false;
		}
	}

	#resetDeletedReturnEditor() {
		this.activeReturnId = null;
		this.formValues = createInitialFormValues(this.profile);
		this.finalFlag = '0';
		this.validationErrors = {};
		this.submissionReceipt = null;
		this.importBuffer = '';
	}

	async archiveTaxpayerProfile(id: string): Promise<boolean> {
		if (!this.#workingCopiesLoaded && !await this.loadCreatedReturns()) return false;
		if (!this.profiles.some(item => item.id === id)) return false;
		if (!await this.#persistWorkingCopies(this.createdReturns, [...new Set([...this.archivedTaxpayerIds, id])])) return false;
		notifyTaxpayerChange();
		this.statusMessage = 'Taxpayer archived. Their saved forms are retained.';
		return true;
	}

	async restoreTaxpayerProfile(id: string): Promise<boolean> {
		if (!this.#workingCopiesLoaded && !await this.loadCreatedReturns()) return false;
		if (!await this.#persistWorkingCopies(this.createdReturns, this.archivedTaxpayerIds.filter(item => item !== id))) return false;
		notifyTaxpayerChange();
		this.statusMessage = 'Taxpayer restored.';
		return true;
	}

	async readTaxpayerProfiles(): Promise<TaxpayerProfilesResult> {
		try {
			const profiles = await createProfileStoreClient().load();
			return { profiles, error: null };
		} catch (error) {
			return {
				profiles: null,
				error: {
					message: 'Taxpayer profiles could not be loaded. Try again.',
					details: formatProfileStoreError(error)
				}
			};
		}
	}

	applyTaxpayerProfiles(result: TaxpayerProfilesResult, taxpayerId = this.selectedProfileId) {
		this.profileLoadError = '';
		this.profileLoadErrorDetails = '';
		if (result.profiles === null) {
			this.profileLoadState = 'error';
			this.profileLoadError = result.error.message;
			this.profileLoadErrorDetails = result.error.details;
			this.statusMessage = this.profileLoadError;
			return;
		}

		this.profileLoadState = 'loaded';
		this.hasLoadedProfiles = true;
		this.profiles = result.profiles;
		if (result.profiles.length === 0) {
			this.startNewTaxpayerProfile();
			this.statusMessage = 'No saved taxpayers. Create a taxpayer to begin.';
			return;
		}

		const selected = result.profiles.find(item => item.id === taxpayerId) ?? result.profiles[0];
		this.selectTaxpayerProfile(selected.id);
		this.statusMessage = '';
	}

	loadTaxpayerProfiles(): Promise<void> {
		if (this.#profileLoad) return this.#profileLoad;
		this.isLoadingProfiles = true;
		this.profileLoadState = 'loading';
		this.profileLoadError = '';
		this.profileLoadErrorDetails = '';
		this.#profileLoad = this.readTaxpayerProfiles()
			.then(result => this.applyTaxpayerProfiles(result))
			.finally(() => {
				this.isLoadingProfiles = false;
				this.#profileLoad = null;
			});
		return this.#profileLoad;
	}

	startNewTaxpayerProfile() {
		if (this.isPersisting) return;
		this.#pendingReturn = null;
		this.profile = {
			id: '',
			tin1: '',
			tin2: '',
			tin3: '',
			branchCode: '00000',
			rdoCode: '',
			taxpayerName: '',
			address: '',
			address2: '',
			zipCode: '',
			contactNumber: '',
			category: 'P',
			email: ''
		};
		this.selectedProfileId = '';
		this.activeReturnId = null;
		this.finalFlag = '0';
		this.submissionReceipt = null;
		this.validationErrors = {};
		this.importBuffer = '';
		this.formValues = createInitialFormValues(this.profile);
		this.statusMessage = 'Ready for a new taxpayer profile.';
	}

	async saveTaxpayerProfile(rawTin?: string, profileToSave = this.profile, registeredTin?: string) {
		if (Object.keys(validateTaxpayerProfile(profileToSave, rawTin, this.profiles, registeredTin)).length > 0) {
			this.statusMessage = 'Profile not saved. Correct the highlighted details and try again.';
			return false;
		}
		const profiles = upsertTaxpayerProfile(this.profiles, profileToSave);
		const profile = { ...findMatchingTaxpayerProfile(profiles, profileToSave)! };
		const id = profile.id;
		try {
			const store = createProfileStoreClient();
			const receipt = await store.save(profile);
			notifyTaxpayerChange();
			this.profiles = profiles;
			this.selectedProfileId = id;
			this.profile = profile;
			this.statusMessage = `Taxpayer profile saved to ${receipt.path}.`;
			return true;
		} catch (error) {
			this.statusMessage = `Taxpayer profile was not saved to disk: ${formatProfileStoreError(error)}`;
			return false;
		}
	}

	selectTaxpayerProfile(id: string) {
		if (this.isPersisting) return;
		const foundProfile = this.profiles.find((item) => item.id === id);

		if (!foundProfile) {
			return;
		}

		if (this.selectedProfileId !== id) {
			this.formValues = createInitialFormValues(foundProfile);
			this.finalFlag = '0';
			this.validationErrors = {};
			this.submissionReceipt = null;
			this.activeReturnId = null;
			this.importBuffer = '';
		}
		this.profile = { ...foundProfile };
		this.selectedProfileId = id;
		if (!this.activeReturnId) {
			this.formValues = { ...this.formValues, ...getManagedTaxpayerValues('1601EQ', foundProfile) };
		}
		this.statusMessage = 'Taxpayer profile selected.';
	}

	async #prepareLocalReturn(): Promise<boolean> {
		const record = this.#activeSavedReturn;
		if (!record) {
			this.statusMessage = 'Save the return before preparing XML.';
			return false;
		}
		const filename = this.returnFilename;
		const values = this.#returnXmlValues(record.formCode, this.formValues, this.profile, '2');
		const previous = record.preparedXml?.at(-1);
		if (previous?.version !== 1 || previous.filename !== filename || JSON.stringify(previous.values) !== JSON.stringify(values)) {
			const revision: PreparedReturnXml = {
				id: crypto.randomUUID(),
				version: 1,
				preparedAt: Date.now(),
				filename,
				values
			};
			const revised = { ...record, preparedXml: [...(record.preparedXml ?? []), revision] };
			if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === record.id ? revised : item))) return false;
		}
		this.statusMessage = 'Package prepared locally.';
		return true;
	}

	acknowledgeJune1701CpaNotice(): void {
		if (!this.june1701CpaNoticeOpen) return;
		this.#june1701CpaNoticeAcknowledged = true;
		this.june1701CpaNoticeOpen = false;
		this.statusMessage = 'CPA certificate notice acknowledged. Validate the return again.';
	}

	validateReturn({ applyCalculations = true, showFilingNotice = true }: {
		applyCalculations?: boolean;
		showFilingNotice?: boolean;
	} = {}) {
		const code = this.selectedForm?.code ?? '1601EQ';
		this.validationErrors = validateReturnValues(code, this.formValues);
		if (code === '1701' && showFilingNotice && !this.#june1701CpaNoticeAcknowledged &&
			shouldShowJune1701CpaNotice(calculateReturn(code, this.formValues), this.validationErrors)) {
			this.june1701CpaNoticeOpen = true;
			this.statusMessage = 'Review the CPA certificate notice.';
			return false;
		}
		if (Object.keys(this.validationErrors).length) {
			this.statusMessage =
				'Correct the highlighted return details before finalizing or submitting.';
			return false;
		}
		if (applyCalculations) this.formValues = this.#calculateWorkingReturn(code);
		return true;
	}

	async markFinalCopy(): Promise<boolean> {
		if (this.isPersisting || this.isSubmitting) return false;
		if (this.activeReturnAccess !== 'editable') {
			this.statusMessage = 'Only editable returns can be marked as final.';
			return false;
		}
		if (!this.validateReturn()) return false;
		const previousFlag = this.finalFlag;
		this.finalFlag = '1';
		if (this.activeReturnId && !await this.saveActiveReturn('Final')) {
			this.finalFlag = previousFlag;
			return false;
		}
		this.statusMessage = 'Return validated and marked final locally.';
		return true;
	}

	importLegacyXml() {
		if (this.activeReturnAccess !== 'editable') return;
		let parsed = parseLegacyXml(this.importBuffer);
		if (this.selectedForm?.code === '1701v2018') {
			parsed = importRevisedActivityFields(parsed);
			if (Object.keys(parsed).some(isRevisedActivityFieldId)) {
				this.formValues = Object.fromEntries(Object.entries(this.formValues).filter(([id]) => !isRevisedActivityFieldId(id)));
			}
		}
		this.formValues = { ...this.formValues, ...parsed };
		this.finalFlag = parsed.txtFinalFlag ?? this.finalFlag;
		this.statusMessage = 'Imported legacy pseudo-XML into the active form.';
	}

	canSubmitReturn(formCode: string): boolean {
		return getFormDefinition(formCode)?.submission !== 'local-only';
	}

	submissionModeFor(formCode: string): SubmissionMode {
		return supportsLegacySubmission(formCode) ? settings.prefs.submissionMode : 'dry_run';
	}

	async submitCurrentReturn(): Promise<boolean> {
		if (this.isSubmitting || this.isPersisting) return false;
		const requestedReturnId = this.activeReturnId;
		try {
			await settings.whenReady();
		} catch (error) {
			this.statusMessage = `Could not load sending preferences. ${formatSubmissionError(error)}`;
			return false;
		}
		if (requestedReturnId !== this.activeReturnId || this.isSubmitting || this.isPersisting) return false;
		const access = this.activeReturnAccess;
		if (access === 'uploaded' || access === 'archived') {
			this.statusMessage = 'This return is read-only and cannot be sent from the working copy.';
			return false;
		}
		const code = this.selectedForm?.code ?? '1601EQ';
		if (!this.canSubmitReturn(code)) {
			this.statusMessage = 'This form is available for preparation and PDF export.';
			return false;
		}
		if (isManualStockReturn(code, this.formValues)) {
			this.statusMessage = 'Print Form 2552 for manual filing from Tax Returns.';
			return false;
		}
		const submissionMode = this.submissionModeFor(code);
		if (this.activeReturnId && !await this.#checkFilingBeforeSerialization()) return false;
		if (requestedReturnId !== this.activeReturnId || this.isSubmitting || this.isPersisting) return false;
		if (!this.validateReturn()) return false;
		if (submissionMode === 'dry_run') return this.#prepareLocalReturn();
		// Capture the exact return being transmitted before yielding to the client.
		// Navigation and edits while the upload runs must not alter its saved identity.
		const returnId = this.activeReturnId;
		const taxpayerId = this.selectedProfileId;
		const savedRevision = this.#activeSavedReturn;
		const workingValues = { ...this.formValues };
		const submittedValues = withSubmissionBranchCodes(code, workingValues);
		const email = getReturnEmail(code, submittedValues, this.profile);
		const submittedPeriod = this.returnPeriod;
		const nameField = this.selectedForm?.fields.find(field => field.profileKey === 'taxpayerName')?.id ?? 'frm1601EQ:txtTaxpayerName';
		const history = {
			returnPeriod: submittedPeriod,
			taxpayerName: submittedValues[nameField] || this.profile.taxpayerName,
			amountDue: getReturnAmount(code, submittedValues) ?? '',
			amended: getReturnAmended(code, submittedValues)
		};
		this.isSubmitting = true;
		this.submissionReceipt = null;
		this.restoredFilingReview = undefined;
		this.statusMessage = 'Preparing submission package...';

		let request: SubmissionRequest | undefined;
		try {
			const values: Record<string, string> = {
				...getReturnExportValues(code, submittedValues),
				txtEmail: email,
				txtFinalFlag: this.finalFlag === '2' ? '2' : '0'
			};
			const withholding = getWithholdingDefinition(code);
			const lineOfBusiness = withholding ? `${withholding.prefix}txtLineBus` : installerLineOfBusinessControls[code];
			if (lineOfBusiness) values[lineOfBusiness] ??= this.profile.lineOfBusiness ?? '';
			if (code === '2200Cv2018') {
				Object.assign(values, mapRegisteredLines(
					['frm2200Cv2018:registeredAddress', 'frm2200Cv2018:registeredAddress2'], registeredAddressLines(this.profile)
				));
			}
			const copy = serializeLegacySubmission(code, values);
			if (!copy) throw new Error('Could not prepare the installer payload for this revision.');
			const submitReturn = createSubmissionClient();
			request = {
				xml: serializeLegacyXml(this.#returnXmlValues(code, workingValues, this.profile, this.finalFlag)),
				rdoXml: copy.xml,
				rdoFilename: buildReturnFilename({ ...this.returnTin, formCode: copy.formCode, returnPeriod: copy.returnPeriod }),
				history,
				filingSnapshot: filingSnapshot(code, submittedPeriod, submittedValues),
				...(savedRevision && {
					workingCopyId: savedRevision.id,
					workingCopyUpdatedAt: savedRevision.updatedAt
				}),
				returnFilename: this.returnFilename,
				formCode: code,
				tin: this.dispatcherTin,
				email,
				mode: submissionMode,
				dispatcher: undefined,
				dispatcherConfig: { ...settings.prefs.birDispatcher },
				fetchDispatcher: true
			};
			const receipt = await submitReturn(request);
			const current = this.activeReturnId === returnId && this.selectedProfileId === taxpayerId;
			const unchanged = current && JSON.stringify(this.formValues) === JSON.stringify(workingValues);
			if (current) {
				this.submissionReceipt = unchanged ? receipt : null;
				this.finalFlag = unchanged ? receipt.finalFlag : '0';
				this.statusMessage = receipt.message;
				if (receipt.message.includes('Review filing history before sending')) this.restoredFilingReview = request;
			}
			if (receipt.status === 'submitted') this.historyRevision += 1;
			if (receipt.workingCopyCommitted !== undefined && receipt.status === 'submitted') {
				if (!await this.loadCreatedReturns() || !receipt.workingCopyCommitted) {
					this.statusMessage = `${receipt.message} The working revision was not updated. Review the filing in history.`;
				}
				return true;
			}
			if (returnId && receipt.status !== 'failed') {
				const active = this.createdReturns.find(item => item.id === returnId && item.taxpayerId === taxpayerId);
				if (active) {
					const status: CreatedReturnStatus = receipt.status === 'submitted' ? 'Submitted' : active.status === 'Final' || receipt.finalFlag === '1' ? 'Final' : 'Draft';
					const updatedAt = Date.now();
					const record: CreatedReturn = { ...active, values: submittedValues, returnPeriod: submittedPeriod,
						status, finalFlag: status === 'Final' ? '1' : receipt.finalFlag, updatedAt };
					if (receipt.status === 'submitted' && receipt.submittedAt !== undefined) {
						record.submittedAt = receipt.submittedAt;
						record.submissionHistoryId = receipt.historyId;
					} else if (record.returnPeriod !== active.returnPeriod) delete record.submittedAt;
					if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === returnId ? record : item))) {
						this.statusMessage = `${receipt.message} The working copy could not be updated on this device.`;
					} else if (unchanged && this.activeReturnId === returnId && this.selectedProfileId === taxpayerId
						&& JSON.stringify(this.formValues) === JSON.stringify(workingValues)) {
						this.formValues = submittedValues;
					}
				}
			}
			return receipt.status !== 'failed';
		} catch (error) {
			if (this.activeReturnId === returnId && this.selectedProfileId === taxpayerId) {
				const message = formatSubmissionError(error);
				if (request && message.includes('Review filing history before sending')) this.restoredFilingReview = request;
				this.statusMessage = `Submission failed: ${message}`;
			}
			return false;
		} finally {
			this.isSubmitting = false;
		}
	}
}

export const ebirformsWorkspace = new EbirformsWorkspace();

registerEbirformsShellState({
	restartBlocked: returnEditor => ebirformsWorkspace.isSubmitting || ebirformsWorkspace.isPersisting ||
		(returnEditor && ebirformsWorkspace.hasUnsavedChanges),
	taxpayerLabel: id => {
		const profile = ebirformsWorkspace.profiles.find(item => item.id === id);
		return profile ? formatTinInput(profile) : undefined;
	},
	formLabel: code => {
		const form = getBusinessTaxForm(code);
		return form ? `${businessTaxFormNumber(code)} · ${form.revision}` : undefined;
	}
});

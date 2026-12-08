import { getCorporateIncomeForm } from '$lib/forms/corporate-income';
import { isManualStockReturn } from '$lib/forms/business-tax/percentage/percentage-stock';
import { getIndividualIncomeForm } from '$lib/forms/individual-income';
import { importRevisedActivityFields, isRevisedActivityFieldId, usesRevisedActivityAttachments } from '$lib/forms/individual-income/form-1701/annual-2018-activities';
import { isRevisedActivityRollupField } from '$lib/forms/individual-income/form-1701/annual-activity-calculations';
import { shouldShowJune1701CpaNotice } from '$lib/forms/individual-income/form-1701/annual-june-auditor';
import { isShortAnnualEligibilityInput } from '$lib/forms/individual-income/short-returns/annual-short';
import { incomeIncludesSpouse } from '$lib/forms/individual-income/profile-fields';
import {
	canRecordExternalSubmission, deleteStoredDrafts, getReturnAccess, hasReturnUpload,
	loadCreatedReturnsData, parseExternalSubmissionTime, saveCreatedReturnsData,
	type CreatedReturn, type CreatedReturnStatus, type ExternalSubmissionChannel
} from './created-returns';
import { getFormDefinition, listForms } from '$lib/forms';
import { createInitialFormValues, calculateReturn, validateReturnValues, getReturnPeriod, getReturnTin, getManagedTaxpayerValues, getReturnEmail, getReturnEmailFieldId, getReturnExportValues, getReturnAmount, getReturnAmended, withSubmissionBranchCodes } from '$lib/forms/form-runtime';
import { getWorkpaperDraftDefaults } from '$lib/forms/business-tax';
import { getWithholdingDefinition } from '$lib/forms/withholding/withholding-definitions';
import { createWorkingReturnsClient } from '$lib/tauri/working-returns';
import { settings } from '$lib/settings.svelte';
import { isTauri } from '@tauri-apps/api/core';
import { parseLegacyXml, serializeLegacyXml } from '$lib/legacy/xml';
import { serializeLegacySubmission, supportsLegacySubmission } from '$lib/legacy/submission-payload';
import {
	buildProfileFilename,
	buildReturnFilename,
	mapRegisteredLines,
	normalizeTinNumber,
	normalizeTinParts,
	registeredAddressLines,
	findMatchingTaxpayerProfile,
	taxpayerEmailError,
	upsertTaxpayerProfile,
	validateTaxpayerProfile,
	type TaxpayerProfile
} from '$lib/profiles/profile';
import { createProfileStoreClient, formatProfileStoreError } from '$lib/tauri/profile-store';
import {
	createSubmissionClient,
	formatSubmissionError,
	type SubmissionMode,
	type SubmissionReceipt
} from '$lib/tauri/submission';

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
};

class EbirformsWorkspace {
	#pendingReturn = $state<CreatedReturn | null>(null);
	#openedValues = '';
	#profileCorrection: ProfileCorrection | null = null;
	#profileLoad: Promise<void> | null = null;
	#workingCopiesLoaded = false;
	#workingCopiesLoadFailed = false;
	#workingCopiesLoad: Promise<boolean> | null = null;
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
	isSavingDraft = $state(false);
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

	discardReturnChanges(): void {
		if (this.isPersisting) return;
		this.june1701CpaNoticeOpen = false;
		this.#profileCorrection = null;
		this.#pendingReturn = null;
		if (this.activeReturnId && this.createdReturns.some(item => item.id === this.activeReturnId)
			&& this.openReturn(this.activeReturnId)) return;
		this.activeReturnId = null;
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
			validate: Object.keys(this.validationErrors).length > 0, isNew: !returnId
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
	generatedXml = $derived.by(() => {
		const code = this.selectedForm?.code ?? '1601EQ';
		const values = withSubmissionBranchCodes(code, this.formValues);
		return serializeLegacyXml({
			...getReturnExportValues(code, values),
			txtEmail: getReturnEmail(code, values, this.profile),
			txtFinalFlag: this.finalFlag
		});
	});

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
				await store!.save(data);
			}
			this.createdReturns = data.returns;
			this.archivedTaxpayerIds = data.archivedTaxpayerIds;
			this.#workingCopiesLoaded = true;
			this.#workingCopiesLoadFailed = false;
			return true;
		} catch (error) {
			this.#workingCopiesLoadFailed = true;
			this.statusMessage = `Could not load saved forms: ${formatSubmissionError(error)}`;
			return false;
		}
	}

	async #persistWorkingCopies(returns: CreatedReturn[], archivedTaxpayerIds = this.archivedTaxpayerIds): Promise<boolean> {
		if (this.isPersisting || this.#workingCopiesLoad || this.#workingCopiesLoadFailed || (!this.#workingCopiesLoaded && !await this.loadCreatedReturns())) return false;
		this.isPersisting = true;
		try {
			const data = { version: 1 as const, returns: JSON.parse(JSON.stringify(returns)) as CreatedReturn[], archivedTaxpayerIds: [...archivedTaxpayerIds] };
			if (isTauri()) await createWorkingReturnsClient().save(data);
			else saveCreatedReturnsData(data);
			this.createdReturns = returns;
			this.archivedTaxpayerIds = archivedTaxpayerIds;
			return true;
		} catch (error) {
			this.statusMessage = `Changes were not saved: ${formatSubmissionError(error)}`;
			return false;
		} finally { this.isPersisting = false; }
	}

	createReturn(taxpayerId: string, formCode: string): string | null {
		if (this.isSavingDraft || this.isSubmitting || this.isPersisting) return null;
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
		if (this.isSavingDraft || this.isSubmitting || this.isPersisting) return false;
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
		const active = this.createdReturns.find(item => item.id === this.activeReturnId)
			?? (this.#pendingReturn?.id === this.activeReturnId ? this.#pendingReturn : undefined);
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
			status: nextStatus, finalFlag: nextStatus === 'Draft' ? '0' : this.finalFlag, updatedAt: Date.now() };
		if (record.returnPeriod !== active.returnPeriod) delete record.submittedAt;
		const returns = this.createdReturns.some(item => item.id === active.id)
			? this.createdReturns.map(item => item.id === active.id ? record : item)
			: [...this.createdReturns, record];
		if (!await this.#persistWorkingCopies(returns)) return false;
		this.#pendingReturn = null;
		this.formValues = { ...values };
		this.#openedValues = JSON.stringify(values);
		this.finalFlag = record.finalFlag;
		this.statusMessage = 'Form changes saved on this device.';
		return true;
	}

	#returnForLifecycleChange(id: string): CreatedReturn | undefined {
		if (this.isSavingDraft || this.isSubmitting || this.isPersisting) {
			this.statusMessage = 'Wait for the current operation to finish before changing saved forms.';
			return;
		}
		if (this.#workingCopiesLoad || !this.#workingCopiesLoaded || this.#workingCopiesLoadFailed) return;
		const record = this.createdReturns.find(item => item.id === id);
		if (!record) this.statusMessage = 'The saved form could not be found.';
		return record;
	}

	async recordExternalSubmission(id: string, channel: ExternalSubmissionChannel, dateTime: string): Promise<boolean> {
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
		const submitted: CreatedReturn = {
			...record, status: 'Submitted', finalFlag: '1', submittedAt, submissionChannel: channel, updatedAt
		};
		if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === id ? submitted : item))) return false;
		if (this.activeReturnId === id) this.openReturn(id);
		this.statusMessage = 'External submission saved.';
		return true;
	}

	async archiveReturn(id: string): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record) return false;
		const archived = { ...record, archived: true, updatedAt: Date.now() };
		if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === id ? archived : item))) return false;
		this.statusMessage = 'Form archived. The saved return has been retained.';
		return true;
	}

	async restoreReturn(id: string): Promise<boolean> {
		const record = this.#returnForLifecycleChange(id);
		if (!record) return false;
		const restored = { ...record, archived: false, updatedAt: Date.now() };
		if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === id ? restored : item))) return false;
		this.statusMessage = 'Form restored.';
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
		if (this.isSavingDraft || this.isSubmitting || this.isPersisting ||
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
		this.statusMessage = 'Taxpayer archived. Their saved forms are retained.';
		return true;
	}

	async restoreTaxpayerProfile(id: string): Promise<boolean> {
		if (!this.#workingCopiesLoaded && !await this.loadCreatedReturns()) return false;
		if (!await this.#persistWorkingCopies(this.createdReturns, this.archivedTaxpayerIds.filter(item => item !== id))) return false;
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

	async saveDraft() {
		if (this.isSavingDraft || this.isSubmitting || this.isPersisting) return;
		if (this.activeReturnId && !await this.saveActiveReturn('Draft')) return;
		const code = this.selectedForm?.code ?? '1601EQ';
		const email = getReturnEmail(code, this.formValues, this.profile);
		const emailError = taxpayerEmailError(email, true);
		if (emailError) {
			this.validationErrors = { ...this.validationErrors, [getReturnEmailFieldId(code)]: emailError };
			this.statusMessage = 'Correct the taxpayer email before preparing the draft package.';
			return;
		}
		const draftId = this.activeReturnId;
		const taxpayerId = this.selectedProfileId;
		const draftValues = { ...this.formValues };
		this.isSavingDraft = true;
		this.submissionReceipt = null;
		this.statusMessage = 'Saving draft return...';

		try {
			const submitReturn = createSubmissionClient();
			const receipt = await submitReturn({
				xml: serializeLegacyXml({
					...withSubmissionBranchCodes(code, draftValues),
					txtEmail: email,
					txtFinalFlag: '2'
				}),
				returnFilename: this.returnFilename,
				formCode: code,
				tin: this.dispatcherTin,
				email,
				mode: 'dry_run',
				dispatcher: undefined,
				fetchDispatcher: false
			});

			if (this.activeReturnId === draftId && this.selectedProfileId === taxpayerId) {
				const unchanged = JSON.stringify(this.formValues) === JSON.stringify(draftValues);
				this.submissionReceipt = unchanged ? receipt : null;
				this.finalFlag = unchanged ? receipt.finalFlag : '0';
				this.statusMessage = receipt.message;
			}
		} catch (error) {
			if (this.activeReturnId === draftId && this.selectedProfileId === taxpayerId) {
				this.statusMessage = `Draft save failed: ${formatSubmissionError(error)}`;
			}
		} finally {
			this.isSavingDraft = false;
		}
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
		if (this.isPersisting || this.isSubmitting || this.isSavingDraft) return false;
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

	async submitCurrentReturn() {
		if (this.isSubmitting || this.isSavingDraft || this.isPersisting) return;
		const access = this.activeReturnAccess;
		if (access === 'uploaded' || access === 'archived') {
			this.statusMessage = 'This return is read-only and cannot be sent from the working copy.';
			return;
		}
		const code = this.selectedForm?.code ?? '1601EQ';
		if (!this.canSubmitReturn(code)) {
			this.statusMessage = 'This form is available for preparation and PDF export.';
			return;
		}
		if (isManualStockReturn(code, this.formValues)) {
			this.statusMessage = 'Print Form 2552 for manual filing from Tax Returns.';
			return;
		}
		const submissionMode = this.submissionModeFor(code);
		const live = submissionMode === 'legacy_sftp';
		if (!this.validateReturn()) return;
		// Capture the exact return being transmitted before yielding to the client.
		// Navigation and edits while the upload runs must not alter its saved identity.
		const returnId = this.activeReturnId;
		const taxpayerId = this.selectedProfileId;
		const workingValues = { ...this.formValues };
		const submittedValues = withSubmissionBranchCodes(code, workingValues);
		const email = getReturnEmail(code, submittedValues, this.profile);
		const submittedPeriod = this.returnPeriod;
		const nameField = this.selectedForm?.fields.find(field => field.profileKey === 'taxpayerName')?.id ?? 'frm1601EQ:txtTaxpayerName';
		const history = live ? {
			returnPeriod: submittedPeriod,
			taxpayerName: submittedValues[nameField] || this.profile.taxpayerName,
			amountDue: getReturnAmount(code, submittedValues) ?? '',
			amended: getReturnAmended(code, submittedValues)
		} : undefined;
		this.isSubmitting = true;
		this.submissionReceipt = null;
		this.statusMessage = 'Preparing submission package...';

		try {
			let rdoXml: string | undefined;
			let rdoFilename: string | undefined;
			if (live) {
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
				rdoXml = copy.xml;
				rdoFilename = buildReturnFilename({ ...this.returnTin, formCode: copy.formCode, returnPeriod: copy.returnPeriod });
			}
			const submitReturn = createSubmissionClient();
			const receipt = await submitReturn({
				xml: this.generatedXml,
				rdoXml,
				rdoFilename,
				history,
				returnFilename: this.returnFilename,
				formCode: code,
				tin: this.dispatcherTin,
				email,
				mode: submissionMode,
				dispatcher: undefined,
				dispatcherConfig: live ? { ...settings.prefs.birDispatcher } : undefined,
				fetchDispatcher: live
			});
			const current = this.activeReturnId === returnId && this.selectedProfileId === taxpayerId;
			const unchanged = current && JSON.stringify(this.formValues) === JSON.stringify(workingValues);
			if (current) {
				this.submissionReceipt = unchanged ? receipt : null;
				this.finalFlag = unchanged ? receipt.finalFlag : '0';
				this.statusMessage = receipt.message;
			}
			if (receipt.status === 'submitted') this.historyRevision += 1;
			if (returnId && receipt.status !== 'failed') {
				const active = this.createdReturns.find(item => item.id === returnId && item.taxpayerId === taxpayerId);
				if (active) {
					const status: CreatedReturnStatus = receipt.status === 'submitted' ? 'Submitted' : active.status === 'Final' || receipt.finalFlag === '1' ? 'Final' : 'Draft';
					const updatedAt = Date.now();
					const record: CreatedReturn = { ...active, values: live ? submittedValues : workingValues, returnPeriod: submittedPeriod,
						status, finalFlag: status === 'Final' ? '1' : receipt.finalFlag, updatedAt };
					if (receipt.status === 'submitted' && receipt.submittedAt !== undefined) {
						record.submittedAt = receipt.submittedAt;
					} else if (record.returnPeriod !== active.returnPeriod) delete record.submittedAt;
					if (!await this.#persistWorkingCopies(this.createdReturns.map(item => item.id === returnId ? record : item))) {
						this.statusMessage = `${receipt.message} The working copy could not be updated on this device.`;
					} else if (live && unchanged && this.activeReturnId === returnId && this.selectedProfileId === taxpayerId
						&& JSON.stringify(this.formValues) === JSON.stringify(workingValues)) {
						this.formValues = submittedValues;
					}
				}
			}
		} catch (error) {
			if (this.activeReturnId === returnId && this.selectedProfileId === taxpayerId) {
				this.statusMessage = `Submission failed: ${formatSubmissionError(error)}`;
			}

		} finally {
			this.isSubmitting = false;
		}
	}
}

export const ebirformsWorkspace = new EbirformsWorkspace();

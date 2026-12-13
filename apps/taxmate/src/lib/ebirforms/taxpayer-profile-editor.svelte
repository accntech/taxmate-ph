<script lang="ts">
	import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import * as stylex from '@stylexjs/stylex';
	import { profileEditor } from './taxpayer-profile-editor.styles';
	import { onMount, tick, type Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { buildTaxpayerRoute } from '#lib/apps/app-shell.ts';
	import { isSameUrlStateUpdate, useMobileBack } from '#lib/apps/mobile-back.ts';
	import { ebirformsWorkspace as workspace } from '#lib/ebirforms/ebirforms-workspace.svelte.ts';
	import { Button, ButtonLink, Card, Combobox, DateInput, Dialog, FieldErrors, Input, Label, Page, Select, Textarea, TinInput } from '#lib/components/ui/index.ts';
	import { formatTinInput, individualTaxpayerTypeOptions, normalizeTinParts, parseTinInput, validateTaxpayerProfile } from '#lib/profiles/profile.ts';
	import { psocOptions } from '#lib/profiles/psoc.ts';
	import { psicOptionsForCode } from '#lib/profiles/psic.ts';
	import type { CivilStatus, TaxpayerProfile, TaxpayerSize, TaxpayerSpouse } from '#lib/profiles/profile.ts';

	let {
		profileId,
		fromTinLibrary = false,
		vatRelief = false,
		alphalist = false,
		fallbackProfile,
		additionalFields,
		getAdditionalValue,
		validateAdditional,
		onSaved
	}: {
		profileId?: string;
		fromTinLibrary?: boolean;
		vatRelief?: boolean;
		alphalist?: boolean;
		fallbackProfile?: TaxpayerProfile;
		additionalFields?: Snippet;
		getAdditionalValue?: () => string;
		validateAdditional?: (profile: TaxpayerProfile) => string | undefined;
		onSaved?: (id: string) => Promise<void>;
	} = $props();
	const appName = $derived(alphalist ? 'Alphalist' : vatRelief ? 'VAT Relief' : 'eBIRForms');
	const mobileViewport = new MediaQuery('(width < 48rem)');
	const correctionReturnTo = $derived(!vatRelief && !alphalist && profileId ? workspace.profileCorrectionReturnTo(profileId) : undefined);
	const exitHref = $derived(correctionReturnTo ?? resolve(fromTinLibrary ? '/tin-library' : alphalist ? '/alphalist' : vatRelief ? '/vat-relief' : '/ebirforms/taxpayers'));
	useMobileBack(() => ({
		href: exitHref,
		label: correctionReturnTo ? 'Return' : fromTinLibrary ? 'TIN Library' : alphalist ? 'Alphalist' : vatRelief ? 'VAT Relief' : 'eBIRForms',
		disabled: isSavingProfile,
		replaceState: !!correctionReturnTo
	}));
	let ready = $state(false);
	let notFound = $state(false);
	const categoryOptions = [
		{ value: 'P', label: 'Private', meta: 'individuals, corporations, estates, trusts' },
		{ value: 'G', label: 'Government', meta: 'national agencies and LGUs' }
	];
	const civilStatusOptions = [
		{ value: '', label: 'Not specified' },
		{ value: 'Single', label: 'Single' },
		{ value: 'Married', label: 'Married' },
		{ value: 'Separated', label: 'Legally separated' },
		{ value: 'Widowed', label: 'Widowed' }
	];
	const spouseFields = [
		{ key: 'citizenship', label: 'Spouse citizenship' },
		{ key: 'address', label: 'Spouse address line 1' },
		{ key: 'address2', label: 'Spouse address line 2' },
		{ key: 'zipCode', label: 'Spouse ZIP code' },
		{ key: 'email', label: 'Spouse email' },
		{ key: 'contactNumber', label: 'Spouse contact number' }
	] as const;

	let profileForm: HTMLFormElement | undefined = $state();
	let validationAttempted = $state(false);
	let additionalError = $state('');
	let isSavingProfile = $state(false);
	let pendingExit = $state.raw<(() => void) | null>(null);
	let discardDestination: string | undefined;
	let savedProfileSnapshot: string | undefined;
	let openedProfile: TaxpayerProfile | null = null;
	let savedAdditionalValue: string | undefined;
	let tinInput = $state(formatTinInput(workspace.profile));
	let isIndividual = $derived(workspace.profile.taxpayerClassification === 'I');
	let savedProfile = $derived(workspace.profiles.find((profile) => profile.id === profileId));
	// Historical Alphalist registrations were saved before checksum validation.
	const alphalistRegistration = $derived(alphalist && profileId ? savedProfile ?? fallbackProfile : undefined);
	const registeredTin = $derived(alphalistRegistration ? normalizeTinParts(alphalistRegistration) : undefined);
	let taxpayerTypeOptions = $derived(individualTaxpayerTypeOptions.filter(
		(option) => !('legacy' in option) || option.value === savedProfile?.taxpayerType
	));
	let profileToSave = $derived(isIndividual ? workspace.profile : {
		...workspace.profile,
		spouse: savedProfile?.spouse
	});
	let validationErrors = $derived(
		validationAttempted ? validateTaxpayerProfile(profileToSave, tinInput, workspace.profiles, registeredTin) : {}
	);
	let activeProfileRoute = $derived(
		workspace.selectedProfileId ? `${buildTaxpayerRoute(workspace.selectedProfileId)}/forms` : ''
	);
	let spouse = $derived(workspace.profile.spouse);
	let spouseTin = $derived(
		spouse && (spouse.tin1 || spouse.tin2 || spouse.tin3 || spouse.branchCode)
			? `${spouse.tin1 ?? ''}${spouse.tin2 ?? ''}${spouse.tin3 ?? ''}${spouse.branchCode ?? ''}`
			: ''
	);
	let showPersonalDetails = $derived(
		workspace.profile.taxpayerClassification !== 'N' ||
		!!(workspace.profile.birthDate || workspace.profile.citizenship || workspace.profile.civilStatus || spouse)
	);
	let showSpouseDetails = $derived(isIndividual && (workspace.profile.civilStatus === 'Married' || !!spouse));
	let spouseFieldErrors = $derived({
		zipCode: validationErrors.spouseZipCode,
		email: validationErrors.spouseEmail
	});

	let mounted = false;
	onMount(() => {
		mounted = true;
		void loadProfile();
		return () => { mounted = false; };
	});
	async function loadProfile() {
		ready = false;
		await workspace.loadTaxpayerProfiles();
		if (!mounted) return;
		if (workspace.profileLoadState === 'loaded') {
			if (profileId) {
				notFound = !workspace.profiles.some((profile) => profile.id === profileId);
				if (!notFound) workspace.selectTaxpayerProfile(profileId);
				else if (fallbackProfile) {
					workspace.startNewTaxpayerProfile();
					workspace.profile = { ...fallbackProfile };
					workspace.statusMessage = 'Taxpayer profile loaded.';
					notFound = false;
				}
			} else {
				workspace.startNewTaxpayerProfile();
			}
			openedProfile = profileId && savedProfile ? $state.snapshot(savedProfile) : null;
			const profile = workspace.profile;
			profile.address ??= '';
			profile.address2 ??= '';
			profile.zipCode ??= '';
			profile.email ??= '';
			profile.contactNumber ??= '';
			tinInput = profileId ? formatTinInput(workspace.profile) : '';
			savedProfileSnapshot = profileSnapshot();
			savedAdditionalValue = getAdditionalValue?.();
		}
		ready = true;
	}

	function profileSnapshot() {
		// Blank optional fields and an empty spouse section are equivalent to absent fields.
		return JSON.stringify({ ...profileToSave, ...parseTinInput(tinInput) }, (key, value) =>
			value === '' || (key === 'spouse' && value && !Object.values(value).some(Boolean)) ? undefined : value
		);
	}

	beforeNavigate((navigation) => {
		if (isSameUrlStateUpdate(navigation)) return;
		const { cancel, from, to, type, willUnload } = navigation;
		if (isSavingProfile) {
			workspace.statusMessage = 'Wait for the profile to finish saving before leaving.';
			cancel();
			return;
		}
		const destination = to?.url;
		const returnsToCorrection = !!destination && destination.origin === from?.url.origin
			&& destination.pathname + destination.search + destination.hash === correctionReturnTo;
		const confirmed = discardDestination !== undefined && discardDestination === (destination?.href ?? 'leave');
		if (confirmed) discardDestination = undefined;
		if (!confirmed && ready && !notFound && savedProfileSnapshot !== undefined
			&& (profileSnapshot() !== savedProfileSnapshot || getAdditionalValue?.() !== savedAdditionalValue)) {
			cancel();
			// Reloading or closing a tab uses the browser's unsaved changes prompt.
			if (type === 'leave' || !destination) return;
			pendingExit ??= () => {
				discardDestination = willUnload ? 'leave' : destination.href;
				if (navigation.type === 'popstate') history.go(navigation.delta);
				else if (willUnload) window.location.assign(destination);
				else void goto(destination, { replace: returnsToCorrection }).finally(() => { discardDestination = undefined; });
			};
			return;
		}
		// A canceled profile edit can resume the exact suspended return with its unsaved values.
		if (correctionReturnTo && !returnsToCorrection && !willUnload) workspace.discardReturnChanges();
	});

	function discardAndLeave() {
		const leave = pendingExit;
		pendingExit = null;
		leave?.();
	}

	function updateTinParts(value: string) {
		tinInput = value;
		const parts = parseTinInput(value);

		workspace.profile.tin1 = parts.tin1;
		workspace.profile.tin2 = parts.tin2;
		workspace.profile.tin3 = parts.tin3;
		workspace.profile.branchCode = parts.branchCode;
	}

	function updateSpouse(patch: TaxpayerSpouse) {
		workspace.profile.spouse = { ...workspace.profile.spouse, ...patch };
	}

	async function saveProfile() {
		if (isSavingProfile) return;
		validationAttempted = true;
		if (Object.keys(validationErrors).length > 0) {
			await tick();
			profileForm?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		additionalError = validateAdditional?.(profileToSave) ?? '';
		if (additionalError) return;
		isSavingProfile = true;
		let saved = false;
		try {
			saved = await workspace.saveTaxpayerProfile(tinInput, profileToSave, registeredTin, openedProfile);
			if (saved) {
				openedProfile = $state.snapshot(workspace.profile);
				savedProfileSnapshot = profileSnapshot();
				await onSaved?.(workspace.profile.id);
				savedAdditionalValue = getAdditionalValue?.();
			}
		} catch (error) {
			saved = false;
			workspace.statusMessage = `Profile saved. Could not save ${appName} settings: ${error instanceof Error ? error.message : String(error)}`;
		} finally {
			isSavingProfile = false;
		}
		if (saved) {
			await goto(exitHref, {
				replaceState: !!correctionReturnTo,
				invalidateAll: exitHref === resolve('/ebirforms/taxpayers') || exitHref === resolve('/tin-library')
			});
		}
	}
</script>

<svelte:head>
	<title>{profileId ? 'Edit taxpayer' : 'New taxpayer'} | {appName}</title>
</svelte:head>

{#snippet back(variant: 'ghost' | 'primary' | 'secondary')}
	<ButtonLink href={isSavingProfile ? undefined : exitHref} aria-disabled={isSavingProfile || undefined} data-sveltekit-replacestate={correctionReturnTo ? 'true' : undefined} {variant} size={variant === 'ghost' ? 'sm' : 'md'} class={variant === 'ghost' ? ['mobile-inline-back', stylex.attrs(profileEditor.backLink).class].join(' ') : undefined}>
		{correctionReturnTo ? 'Back to return' : fromTinLibrary ? 'Back to TIN Library' : 'Back to taxpayers'}
	</ButtonLink>
{/snippet}

<Page class="profile-editor-page">
	{#if !ready || (workspace.profileLoadState !== 'error' && !notFound)}
		{@render back('ghost')}
	{/if}
	{#if !ready}
		<Card>
			<ContentSkeleton label="Loading taxpayer profile…" variant="fields" />
		</Card>
	{:else if workspace.profileLoadState === 'error'}
		<ErrorState variant="page" title="Could not load taxpayer" description={workspace.profileLoadError} onRetry={loadProfile}>
			{#snippet actions()}{@render back('secondary')}{/snippet}
		</ErrorState>
	{:else if notFound}
		<ErrorState variant="page" title="Taxpayer not found" description="This profile is unavailable." announce={false}>
			{#snippet actions()}{@render back('primary')}{/snippet}
		</ErrorState>
	{:else}
		<form
			class="profile-workspace"
			bind:this={profileForm}
			aria-label="Taxpayer profile"
			aria-busy={isSavingProfile}
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				void saveProfile();
			}}>
			<header class="editor-heading">
				<h1>{profileId ? 'Edit taxpayer' : 'New taxpayer'}</h1>
				{#if profileId && activeProfileRoute && !correctionReturnTo && !vatRelief && !alphalist}
					<ButtonLink href={isSavingProfile ? undefined : activeProfileRoute} aria-disabled={isSavingProfile || undefined} variant="ghost" size="sm">
						Open forms
					</ButtonLink>
				{/if}
			</header>

			{#if Object.keys(validationErrors).length > 0}
				<ErrorState variant="inline" title="Profile not saved" description="Correct the highlighted fields and try again." />
			{/if}
			{#if additionalError}
				<ErrorState variant="inline" description={additionalError} />
			{/if}

			<div class="editor-fields">
				<fieldset>
					<legend>Identity</legend>
					<div class="field-grid identity-grid">
						<div class="full-width">
							<Input
								label="Taxpayer name"
								help={alphalist && isIndividual ? 'Enter last name, first name, and optional middle name, separated by commas.' : undefined}
								required
								error={validationErrors.taxpayerName}
								bind:value={workspace.profile.taxpayerName} />
						</div>
						<div class="identity-name-line">
							<Input label="Registered name line 2"
								bind:value={() => workspace.profile.taxpayerName2 ?? '', (value) => workspace.profile.taxpayerName2 = value} />
						</div>
						<div class="identity-name-line">
							<Input label="Registered name line 3"
								bind:value={() => workspace.profile.taxpayerName3 ?? '', (value) => workspace.profile.taxpayerName3 = value} />
						</div>
						<div class="full-width">
							<TinInput
								label="TIN and branch code"
								required
								readonly={(vatRelief || alphalist) && !!profileId}
								error={validationErrors.tin}
								inputmode="numeric"
								placeholder="000-000-000-00000"
								value={tinInput}
								onchange={updateTinParts}
								class={stylex.attrs(profileEditor.tin).class} />
						</div>
						<div class="identity-short">
							<Input
								label="RDO code"
								class="font-mono"
								maxlength={4}
								pattern={'[0-9A-Za-z]{3,4}'}
								required
								error={validationErrors.rdoCode}
								bind:value={workspace.profile.rdoCode} />
						</div>
						<div class="identity-short">
							<Select
								label="Category"
								required
								error={validationErrors.category}
								options={categoryOptions}
								bind:value={workspace.profile.category} />
						</div>
					</div>
				</fieldset>

				{#if showPersonalDetails}
					<fieldset>
						<legend>Personal details</legend>
						<div class="field-grid">
							<Select
								label="Civil status"
								options={civilStatusOptions}
								error={validationErrors.civilStatus}
								value={workspace.profile.civilStatus ?? ''}
								onchange={(value) => workspace.profile.civilStatus = value as CivilStatus | ''} />
							<DateInput
								id="taxpayer-birth-date"
								label="Date of birth"
								error={validationErrors.birthDate}
								value={workspace.profile.birthDate ?? ''}
								onchange={(value) => workspace.profile.birthDate = value} />
							<Input
								label="Citizenship"
								value={workspace.profile.citizenship ?? ''}
								oninput={(event) => workspace.profile.citizenship = event.currentTarget.value} />
							{#if isIndividual}
								<div class="classification-picker">
									<Label for="taxpayer-psoc">Occupation code (PSOC)</Label>
									<Combobox
										id="taxpayer-psoc"
										monospace="secondary"
										options={psocOptions}
										value={workspace.profile.psocCode || null}
										placeholder="Choose occupation"
										searchPlaceholder="Search code or occupation"
										emptyMessage="No matching occupations."
										invalid={!!validationErrors.psocCode}
										aria-describedby={validationErrors.psocCode ? 'taxpayer-psoc-error' : undefined}
										wrapOptions
										itemHeight={40}
										maxVisibleItems={6}
										onValueChange={(value) => workspace.profile.psocCode = typeof value === 'string' ? value : ''} />
									{#if validationErrors.psocCode}
										<FieldErrors id="taxpayer-psoc-error" errors={[validationErrors.psocCode]} />
									{/if}
								</div>
							{/if}
						</div>
					</fieldset>
				{/if}

				<fieldset>
					<legend>Taxpayer information</legend>
					<div class="field-grid">
						<div class="full-width">
							<Input
								label="Trade name"
								value={workspace.profile.tradeName ?? ''}
								oninput={(event) => workspace.profile.tradeName = event.currentTarget.value} />
						</div>
						<Input
							label={mobileViewport.current ? 'Line of business' : 'Line of business / occupation'}
							value={workspace.profile.lineOfBusiness ?? ''}
							oninput={(event) => workspace.profile.lineOfBusiness = event.currentTarget.value} />
						<div class="classification-picker">
							<Label for="taxpayer-psic">PSIC code</Label>
							<Combobox
								id="taxpayer-psic"
								monospace="secondary"
								options={psicOptionsForCode(workspace.profile.psicCode)}
								value={workspace.profile.psicCode || null}
								placeholder="Choose industry"
								searchPlaceholder="Search code or industry"
								emptyMessage="No matching industries."
								invalid={!!validationErrors.psicCode}
								aria-describedby={validationErrors.psicCode ? 'taxpayer-psic-error' : undefined}
								wrapOptions
								itemHeight={40}
								maxVisibleItems={6}
								onValueChange={(value) => workspace.profile.psicCode = typeof value === 'string' ? value : ''} />
							{#if validationErrors.psicCode}
								<FieldErrors id="taxpayer-psic-error" errors={[validationErrors.psicCode]} />
							{/if}
						</div>
						<Select
							label="Tax classification"
							error={validationErrors.taxpayerClassification}
							options={[{ value: 'I', label: 'Individual' }, { value: 'N', label: 'Non-individual' }]}
							value={workspace.profile.taxpayerClassification ?? ''}
							onchange={(value) => workspace.profile.taxpayerClassification = value as 'I' | 'N' | ''} />
						{#if isIndividual}
							<Select
								label="Taxpayer type"
								error={validationErrors.taxpayerType}
								options={taxpayerTypeOptions}
								value={workspace.profile.taxpayerType ?? ''}
								onchange={(value) => workspace.profile.taxpayerType = value}
							/>
						{/if}
							<Select
								label="Taxpayer size classification"
								error={validationErrors.taxpayerSize}
								options={[
									{ value: '', label: 'Not specified' },
									{ value: 'micro', label: 'Micro' },
									{ value: 'small', label: 'Small' },
									{ value: 'medium', label: 'Medium' },
									{ value: 'large', label: 'Large' }
								]}
								value={workspace.profile.taxpayerSize ?? ''}
								onchange={(value) => workspace.profile.taxpayerSize = value as TaxpayerSize} />
					</div>
				</fieldset>

				<fieldset>
					<legend>Registered address</legend>
					<div class="field-grid">
						<div class="full-width">
							<Textarea rows={2} label="Address line 1" bind:value={workspace.profile.address} />
						</div>
						<Textarea rows={2} label="Address line 2" bind:value={workspace.profile.address2} />
						<Textarea rows={2} label="Address line 3"
							bind:value={() => workspace.profile.address3 ?? '', (value) => workspace.profile.address3 = value} />
						<Input
							label="ZIP code"
							maxlength={4}
							pattern="[0-9]{4}"
							error={validationErrors.zipCode}
							inputmode="numeric"
							bind:value={workspace.profile.zipCode} />
					</div>
				</fieldset>

				<fieldset>
					<legend>Contact</legend>
					<div class="field-grid">
						<Input
							label="Email"
							error={validationErrors.email}
							type="email"
							bind:value={workspace.profile.email} />
						<Input
							label="Contact number"
							type="tel"
							inputmode="tel"
							bind:value={workspace.profile.contactNumber} />
					</div>
				</fieldset>

				{#if showSpouseDetails}
					<fieldset>
						<legend>Spouse details</legend>
						<div class="field-grid">
							<div class="full-width">
								<Input
									label="Spouse name"
									value={spouse?.taxpayerName ?? ''}
									oninput={(event) => updateSpouse({ taxpayerName: event.currentTarget.value })} />
							</div>
							<TinInput
								label="Spouse TIN and branch code"
								error={validationErrors.spouseTin}
								value={spouseTin}
								onchange={(value) => updateSpouse(parseTinInput(value))}
								class={stylex.attrs(profileEditor.tin).class} />
							<Input
								label="Spouse RDO code"
								maxlength={4}
								pattern={'[0-9A-Za-z]{3,4}'}
								error={validationErrors.spouseRdoCode}
								value={spouse?.rdoCode ?? ''}
								oninput={(event) => updateSpouse({ rdoCode: event.currentTarget.value })} />
							<DateInput
								id="spouse-birth-date"
								label="Spouse date of birth"
								error={validationErrors.spouseBirthDate}
								value={spouse?.birthDate ?? ''}
								onchange={(value) => updateSpouse({ birthDate: value })} />
							{#each spouseFields as { key, label } (key)}
								<div class={key === 'address' ? 'full-width' : undefined}>
									<Input
										{label}
										type={key === 'email' ? 'email' : key === 'contactNumber' ? 'tel' : 'text'}
										inputmode={key === 'zipCode' ? 'numeric' : key === 'contactNumber' ? 'tel' : undefined}
										maxlength={key === 'zipCode' ? 4 : undefined}
										error={key === 'zipCode' || key === 'email' ? spouseFieldErrors[key] : undefined}
										value={spouse?.[key] ?? ''}
										oninput={(event) => updateSpouse({ [key]: event.currentTarget.value })} />
								</div>
							{/each}
						</div>
					</fieldset>
				{/if}
				{#if additionalFields}
					<fieldset>
						<legend>{appName}</legend>
						<div class="field-grid">
							{@render additionalFields()}
						</div>
					</fieldset>
				{/if}
			</div>

			<footer class="editor-footer" aria-label="Taxpayer actions">
				<div class="editor-actions">
					<Button type="submit" disabled={isSavingProfile}>
						{isSavingProfile ? 'Saving…' : 'Save profile'}
					</Button>
					{#if isSavingProfile}
						<Button variant="secondary" disabled>Cancel</Button>
					{:else}
						<ButtonLink href={exitHref} data-sveltekit-replacestate={correctionReturnTo ? 'true' : undefined} variant="secondary">Cancel</ButtonLink>
					{/if}
				</div>
				<div class="workspace-status" role="status" aria-live="polite">
					<span class="status-dot" aria-hidden="true"></span>
					<span>{workspace.statusMessage}</span>
				</div>
			</footer>
		</form>
	{/if}
</Page>

<Dialog open={!!pendingExit} onOpenChange={(open) => { if (!open) pendingExit = null; }} hideCloseButton
	title="Discard unsaved changes?"
	description="Your changes to this taxpayer profile will be lost if you leave without saving.">
	{#snippet footer()}
		<Button variant="secondary" onclick={() => pendingExit = null}>Keep editing</Button>
		<Button variant="danger" onclick={discardAndLeave}>Discard changes</Button>
	{/snippet}
</Dialog>

<style>
	:global(.profile-editor-page) {
		grid-template-columns: minmax(0, 56rem);
		justify-content: center;
	}
	.profile-workspace {
		container: taxpayer-workspace / inline-size;
		overflow: clip;
		border: 1px solid var(--border-soft);
		border-radius: 14px;
		background: var(--bg-elev);
	}
	.editor-heading {
		display: flex;
		min-height: 4rem;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border-soft);
	}
	h1 {
		margin: 0;
		min-width: 0;
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: -0.015em;
		overflow-wrap: anywhere;
	}
	.editor-heading :global(a) {
		flex-shrink: 0;
	}
	fieldset {
		min-width: 0;
		margin: 0;
		padding: 1.25rem 1rem;
		border: 0;
	}
	fieldset + fieldset {
		border-top: 1px solid var(--border-soft);
	}
	legend {
		float: left;
		width: 100%;
		margin-bottom: 1rem;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.field-grid {
		clear: both;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--form-field-row-gap) var(--form-field-column-gap);
		align-items: start;
	}
	.field-grid > * {
		min-width: 0;
	}
	.editor-fields :global(input),
	.editor-fields :global(button),
	.editor-fields :global(textarea),
	.editor-fields :global([role='combobox']) {
		scroll-margin-block: 5rem 9rem;
	}
	.editor-footer {
		position: sticky;
		bottom: 0;
		z-index: 10;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border-top: 1px solid var(--border-soft);
		background: var(--bg-elev);
	}
	.editor-actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.workspace-status {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.625rem;
		color: var(--fg-muted);
		font-size: 0.8rem;
		overflow-wrap: anywhere;
		line-height: 1.5;
	}
	.classification-picker {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: var(--form-label-gap);
		min-width: 0;
	}

	.status-dot {
		width: 0.5rem;
		height: 0.5rem;
		flex-shrink: 0;
		border-radius: 50%;
		background: var(--fg-subtle);
	}
	@container taxpayer-workspace (min-width: 24rem) {
		.editor-heading,
		fieldset,
		.editor-footer {
			padding-inline: 1.25rem;
		}
		.field-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.full-width {
			grid-column: 1 / -1;
		}
	}
	@container taxpayer-workspace (width < 27rem) {
		.field-grid > :global([data-slot='date-input']) {
			grid-column: 1 / -1;
		}
	}
	@media screen and (width < 48rem) {
		:global(html:not([data-tauri-platform])) .profile-workspace {
			--form-label-gap: .375rem;
			--form-field-row-gap: .75rem;
			--form-field-column-gap: .75rem;
		}
		:global(html:not([data-tauri-platform])) .editor-heading {
			min-height: 0;
			gap: .5rem;
			padding: .75rem .875rem;
		}
		:global(html:not([data-tauri-platform])) .editor-heading h1 {
			font-size: 1.375rem;
		}
		:global(html:not([data-tauri-platform])) fieldset {
			padding: .875rem;
		}
		:global(html:not([data-tauri-platform])) legend {
			margin-bottom: .625rem;
		}
		:global(html:not([data-tauri-platform])) .editor-footer {
			flex-direction: column;
			align-items: stretch;
			gap: .375rem;
			padding: .625rem .875rem calc(.625rem + env(safe-area-inset-bottom));
		}
		:global(html:not([data-tauri-platform])) .editor-actions {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		@container taxpayer-workspace (min-width: 17rem) {
			:global(html:not([data-tauri-platform])) .identity-grid {
				grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
			}
			:global(html:not([data-tauri-platform])) .identity-grid > :is(.full-width, .identity-name-line) {
				grid-column: 1 / -1;
			}
			:global(html:not([data-tauri-platform])) .identity-short :global([data-slot='form-item']) {
				grid-template-columns: minmax(0, 1fr);
			}
		}
	}
	@container taxpayer-workspace (min-width: 36rem) {
		.editor-footer {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
		}
		.workspace-status {
			justify-content: flex-end;
		}
	}
</style>

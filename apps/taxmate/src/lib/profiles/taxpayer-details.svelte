<script lang="ts">
	import { ButtonLink, Page } from '#lib/components/ui/index.ts';
	import { glyphs } from '#lib/components/ui/icons.ts';
	import { formatTinValue } from '#lib/components/ui/tin-input/tin.ts';
	import {
		buildProfileFilename,
		formatFiveDigitBranchCode,
		formatTinInput,
		joinRegisteredLines,
		registeredAddressLines,
		type TaxpayerProfile
	} from '#lib/profiles/profile.ts';
	import { describePsoc } from '#lib/profiles/psoc.ts';

	let { profile, recordsHref, recordsLabel, checklistHref, editHref, formFiles }: {
		profile: TaxpayerProfile;
		recordsHref: string;
		recordsLabel: string;
		checklistHref?: string;
		editHref: string;
		formFiles?: { returnFilename?: string };
	} = $props();
	const spouse = $derived(profile.spouse);
	const taxpayerTin = $derived(formatTinValue(profile.tin1 + profile.tin2 + profile.tin3));
	const branchCode = $derived(formatFiveDigitBranchCode(profile.branchCode));
	const registeredAddress = $derived(
		[joinRegisteredLines(registeredAddressLines(profile)), profile.zipCode].filter(Boolean).join(' ')
	);
	const numericLabels = ['TIN and branch code', 'RDO code', 'Date of birth', 'ZIP code', 'Contact number'];
	const dateFormatter = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' });

	function birthDate(value: string | undefined) {
		if (!value) return '';
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
	}

	const personalDetails = $derived([
		['Civil status', profile.civilStatus === 'Separated' ? 'Legally separated' : profile.civilStatus],
		['Date of birth', birthDate(profile.birthDate)],
		['Citizenship', profile.citizenship],
		['Occupation (PSOC)', profile.taxpayerClassification === 'I' ? describePsoc(profile.psocCode) : undefined]
	].filter(([, value]) => !!value));
	const spouseDetails = $derived([
		['Name', spouse?.taxpayerName],
		['TIN and branch code', spouse?.tin1 && spouse.tin2 && spouse.tin3 && spouse.branchCode
			? formatTinInput({ tin1: spouse.tin1, tin2: spouse.tin2, tin3: spouse.tin3, branchCode: spouse.branchCode })
			: ''],
		['RDO code', spouse?.rdoCode],
		['Date of birth', birthDate(spouse?.birthDate)],
		['Citizenship', spouse?.citizenship],
		['Address', joinRegisteredLines([spouse?.address, spouse?.address2])],
		['ZIP code', spouse?.zipCode],
		['Email', spouse?.email],
		['Contact number', spouse?.contactNumber]
	].filter(([, value]) => !!value));
</script>

{#snippet field(label: string, value: string | undefined, mono = false)}
	<div>
		<dt>{label}</dt>
		<dd
			class={{ 'font-mono': mono }}
			data-record-text={['Name', 'Citizenship', 'Address', 'Registered address'].includes(label) ? '' : undefined}
		>
			{value}
		</dd>
	</div>
{/snippet}

{#snippet details(id: string, title: string, rows: (string | undefined)[][])}
	<section class="detail-section" aria-labelledby={id}>
		<h2 id={id}>{title}</h2>
		{#if rows.length}
			<dl class="detail-rows">
				{#each rows as [label, value] (label)}
					{#if label === 'Occupation (PSOC)'}
						<div>
							<dt>{label}</dt>
							<dd>
								<span class="font-mono">{value?.split(' · ')[0]}</span>{value?.includes(' · ') ? value.slice(value.indexOf(' · ')) : ''}
							</dd>
						</div>
					{:else if label}
						{@render field(label, value, numericLabels.includes(label))}
					{/if}
				{/each}
			</dl>
		{:else}
			<p class="empty">No spouse details saved.</p>
		{/if}
	</section>
{/snippet}

<Page>
	<article class="taxpayer-details">
		<header class="detail-header">
			<div class="identity">
				<h1 data-record-text>{profile.taxpayerName || 'Selected taxpayer'}</h1>
				<dl class="identity-meta">
					{@render field('TIN', taxpayerTin || 'Not set', Boolean(taxpayerTin))}
					{@render field('Branch', branchCode || 'Not set', Boolean(branchCode))}
					{@render field('RDO', profile.rdoCode || 'Not set', Boolean(profile.rdoCode))}
				</dl>
			</div>
			<div class="actions">
				<ButtonLink href={editHref} variant="secondary" size="touch">
					<glyphs.pencil size={16} color="currentColor" aria-hidden="true" />
					Edit profile
				</ButtonLink>
				{#if checklistHref}
					<ButtonLink href={checklistHref} variant="secondary" size="touch">Filing checklist</ButtonLink>
				{/if}
				<ButtonLink href={recordsHref} size="touch">
					{recordsLabel}
					<glyphs.chevronRight size={16} color="currentColor" aria-hidden="true" />
				</ButtonLink>
			</div>
		</header>

		<div class="profile-details">
			<section class="detail-section" aria-labelledby="registration-details">
				<h2 id="registration-details">Registration</h2>
				<dl class="detail-rows">
					{@render field('Registered address', registeredAddress || 'Not set')}
					{@render field('Email', profile.email || 'Not set')}
				</dl>
			</section>

			{#if personalDetails.length}
				{@render details('personal-details', 'Personal details', personalDetails)}
			{/if}
			{#if spouseDetails.length || profile.civilStatus === 'Married'}
				{@render details('spouse-details', 'Spouse details', spouseDetails)}
			{/if}
		</div>

		{#if formFiles}
			<details class="files">
				<summary>
					<span class="files-chevron">
						<glyphs.chevronRight size={16} color="currentColor" aria-hidden="true" />
					</span>
					<span class="files-label">
						<strong>eBIRForms files</strong>
						<span>{formFiles.returnFilename ? '2 filenames' : '1 filename'}</span>
					</span>
				</summary>
				<div class="files-content">
					<dl class="detail-rows">
						{@render field('Profile filename', buildProfileFilename(profile), true)}
						{#if formFiles.returnFilename}
							{@render field('Return filename preview', formFiles.returnFilename, true)}
						{/if}
					</dl>
				</div>
			</details>
		{/if}
	</article>
</Page>

<style>
	.taxpayer-details {
		container: taxpayer-details / inline-size;
		width: 100%;
		max-width: 66.25rem;
		margin-inline: auto;
		padding-block-start: clamp(0.125rem, 1vw, 0.75rem);
	}

	.detail-header {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 1.125rem 1.75rem;
		margin-block-end: 1.375rem;
	}

	.identity {
		min-width: 0;
	}

	h1 {
		margin: 0 0 0.625rem;
		font-family: var(--font-sans);
		font-size: clamp(1.75rem, 4cqi, 2.5rem);
		font-weight: 700;
		letter-spacing: -0.032em;
		line-height: 1.12;
		overflow-wrap: anywhere;
	}

	.identity-meta,
	.identity-meta > div,
	.actions {
		display: flex;
	}

	.identity-meta,
	.identity-meta > div {
		align-items: baseline;
	}

	.identity-meta,
	.actions {
		flex-wrap: wrap;
		margin: 0;
	}

	.identity-meta {
		gap: 0.375rem 0;
		font-size: 0.8125rem;
	}

	.identity-meta > div {
		gap: 0.375rem;
		padding-inline: clamp(0.375rem, 1.4cqi, 1.125rem);
	}

	.identity-meta > div:first-child {
		padding-inline-start: 0;
	}

	.identity-meta > div + div {
		border-inline-start: 1px solid var(--border);
	}

	.identity-meta dd {
		font-weight: 650;
	}

	.actions {
		align-items: center;
		gap: 0.5rem;
		max-width: 100%;
	}

	.profile-details,
	.files {
		border: 1px solid var(--border);
		background: var(--bg-elev);
	}

	.profile-details {
		border-radius: var(--radius-xl);
	}

	.detail-section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.375rem 1.75rem;
		padding: 1rem clamp(0.875rem, 2.5cqi, 1.5625rem);
	}

	.detail-section + .detail-section {
		border-block-start: 1px solid var(--border-soft);
	}

	h2 {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.4;
	}

	.detail-rows {
		width: 100%;
		max-width: 45rem;
		margin: 0;
	}

	.detail-rows > div {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
		align-items: baseline;
		gap: 0.625rem 1.25rem;
		padding-block: 0.4375rem;
		font-size: 0.875rem;
		line-height: 1.4;
	}

	dt {
		color: var(--fg-muted);
	}

	dd {
		margin: 0;
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.empty {
		margin: 0;
		color: var(--fg-muted);
		font-size: 0.875rem;
	}

	.files {
		margin-block-start: 0.75rem;
		border-radius: var(--radius-md);
	}

	.files summary {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem 1rem;
		border-radius: calc(var(--radius-md) - 1px);
		color: var(--fg-muted);
		cursor: pointer;
		font-size: 0.8125rem;
		list-style: none;
	}

	.files summary::-webkit-details-marker {
		display: none;
	}

	.files summary:focus-visible {
		outline: none;
		box-shadow: none;
	}

	.files summary:focus-visible::after {
		position: absolute;
		inset: 2px;
		border: 2px solid var(--accent);
		border-radius: calc(var(--radius-md) - 2px);
		content: '';
		pointer-events: none;
	}

	.files-chevron {
		display: inline-flex;
		flex: none;
	}

	.files[open] .files-chevron {
		transform: rotate(90deg);
	}

	.files-label {
		display: flex;
		flex-wrap: wrap;
		gap: 0.125rem 0.5rem;
	}

	.files strong {
		color: var(--fg);
		font-weight: 650;
	}

	.files dl {
		padding: 0 1rem 0.75rem;
	}

	@media (forced-colors: active) {
		.files summary:focus-visible::after {
			border-color: Highlight;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.files-chevron {
			transition: transform 160ms var(--ease-ui);
		}

		@supports selector(::details-content) {
			.files {
				--files-duration: 170ms;
			}

			.files[open] {
				--files-duration: 230ms;
			}

			.files::details-content {
				/* Native content hiding snaps closed in WebKit. Hide the inner content after it contracts. */
				content-visibility: visible;
				display: grid;
				grid-template-rows: 0fr;
				transition: grid-template-rows var(--files-duration) var(--ease-ui);
			}

			.files[open]::details-content {
				grid-template-rows: 1fr;
			}

			.files-content {
				min-block-size: 0;
				overflow: clip;
				opacity: 0;
				visibility: hidden;
				transition: opacity 140ms var(--ease-ui), visibility 0s var(--files-duration);
			}

			.files[open] .files-content {
				opacity: 1;
				visibility: visible;
				transition-delay: 0s;
			}
		}
	}

	@container taxpayer-details (width >= 33rem) {
		.detail-rows > div {
			grid-template-columns: 11rem minmax(0, 1fr);
		}
	}

	@container taxpayer-details (width >= 50rem) {
		.detail-section {
			grid-template-columns: 11.875rem minmax(0, 1fr);
			padding-block: 1.375rem;
		}

		.detail-section h2,
		.detail-section .empty {
			padding-block-start: 0.25rem;
		}

		.detail-section .detail-rows > div:first-child {
			padding-block-start: 0.25rem;
		}

		.detail-section .detail-rows > div:last-child {
			padding-block-end: 0.25rem;
		}
	}

	@container taxpayer-details (width < 33rem) {
		.actions {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			width: 100%;
		}

		.actions :global(a:nth-child(3)) {
			grid-column: 1 / -1;
		}

		.detail-rows > div {
			column-gap: 0.75rem;
		}
	}
</style>

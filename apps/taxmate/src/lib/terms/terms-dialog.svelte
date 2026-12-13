<script lang="ts">
	import { exit } from '@tauri-apps/api/app';
	import { isTauri } from '@tauri-apps/api/core';
	import { Button, CheckboxInput, Dialog, ErrorState, Select } from '#lib/components/ui/index.ts';
	import InfoCircle from '@solar-icons/svelte/linear/info-circle';
	import UserCheck from '@solar-icons/svelte/linear/user-check';
	import BillList from '@solar-icons/svelte/linear/bill-list';
	import ShieldKeyhole from '@solar-icons/svelte/linear/shield-keyhole';
	import FileCheck from '@solar-icons/svelte/linear/file-check';
	import Book from '@solar-icons/svelte/linear/book';
	import { clauses, revision, saveAcceptance, termsUpdated, title } from './terms.ts';

	let { review = false, open = $bindable(true) }: { review?: boolean; open?: boolean } = $props();
	let agreed = $state(false);
	let declined = $state(false);
	let error = $state('');

	const topics = new Map([
		['Disclaimer', { label: 'Disclaimer', icon: InfoCircle }],
		['Your authority and responsibilities', { label: 'Responsibilities', icon: UserCheck }],
		['Filing and payment', { label: 'Filing and payment', icon: BillList }],
		['Protecting taxpayer data', { label: 'Taxpayer data', icon: ShieldKeyhole }],
		['Rights and remedies', { label: 'Rights and remedies', icon: Book }],
		['Acceptance and changes', { label: 'Acceptance', icon: FileCheck }]
	]);
	const contents = clauses.map(([heading], index) => ({
		value: String(index), ...(topics.get(heading) ?? { label: heading, icon: Book })
	}));
	// Markdown email autolinks are the only inline markup in the terms.
	const emailLink = /<([\w.+-]+@[\w.-]+\.[a-z]{2,})>/i;
	let reader = $state<HTMLElement>();
	let current = $state('0');

	function jumpTo(value: string) {
		if (!reader) return;
		const section = reader.children[Number(value)] as HTMLElement;
		reader.scrollTop = section.offsetTop;
	}

	function trackSection() {
		if (!reader) return;
		const sections = Array.from(reader.children) as HTMLElement[];
		const { scrollTop, clientHeight, scrollHeight } = reader;
		const atEnd = scrollTop + clientHeight >= scrollHeight - 1;
		const index = atEnd ? sections.length - 1
			: sections.findLastIndex(section => section.offsetTop <= scrollTop + 8);
		current = String(Math.max(index, 0));
	}

	function accept() {
		if (!agreed || declined) return;
		if (saveAcceptance()) {
			// Resolve the original deep link again, including its route loaders.
			window.location.reload();
			return;
		}
		error = 'Could not save your acceptance. Allow local storage or free up space, then try again.';
	}

	async function decline() {
		declined = true;
		error = '';
		if (!isTauri()) {
			window.close();
			return;
		}
		try {
			await exit(0);
		} catch {
			error = 'TaxMate could not close automatically. Please close the app manually.';
		}
	}
</script>

<Dialog
	bind:open
	size="2xl"
	class="terms-panel"
	{title}
	description={declined ? 'Terms declined. Please close this window.'
		: termsUpdated ? `${revision}. Review and accept the updated terms to continue.` : revision}
	closedByBackdrop={review}
	closedByEscape={review}
>
	{#if !declined}
		<div class="document">
			<nav aria-label="Terms sections">
				<div class="index">
					<span class="index-label">Contents</span>
					{#each contents as { value, label, icon: Icon } (value)}
						<button type="button" aria-current={current === value ? 'location' : undefined} onclick={() => jumpTo(value)}>
							<Icon size={17} color="currentColor" aria-hidden="true" />
							{label}
						</button>
					{/each}
				</div>
				<div class="picker">
					<Select value={current} options={contents} placeholder="Jump to section" onchange={jumpTo} />
				</div>
			</nav>
			<article bind:this={reader} onscroll={trackSection} aria-label="Terms text">
				{#each clauses as [heading, ...paragraphs] (heading)}
					<section>
						<h3>{heading}</h3>
						{#each paragraphs as paragraph (paragraph)}
							<p>
								{#each paragraph.split(emailLink) as text, i (i)}
									{#if i % 2 === 1}<a href={`mailto:${text}`} target="_blank" rel="noreferrer">{text}</a>{:else}{text}{/if}
								{/each}
							</p>
						{/each}
					</section>
				{/each}
			</article>
		</div>
	{/if}
	{#snippet footer()}
		{#if error}
			<ErrorState variant="inline" description={error} />
		{/if}
		{#if review}
			<span class="accepted">Accepted on this device</span>
			<Button variant="secondary" onclick={() => open = false}>Done</Button>
		{:else if !declined}
			<div class="agreement">
				<CheckboxInput bind:checked={agreed} label="I agree to the Terms and Conditions" />
			</div>
			<Button variant="secondary" onclick={decline}>Decline and exit</Button>
			<Button disabled={!agreed} onclick={accept}>Accept terms</Button>
		{:else if error}
			<Button variant="secondary" onclick={decline}>Retry exit</Button>
		{/if}
	{/snippet}
</Dialog>

<style>
	:global(dialog.taxmate-dialog:has(> .terms-panel)) {
		border-radius: var(--radius-md, 0.75rem);
		box-shadow: var(--shadow-ui-lg);
	}
	:global(dialog.taxmate-dialog > .terms-panel) {
		--modal-footer: var(--bg-elev);
	}
	@media (height >= 30rem) {
		:global(dialog.taxmate-dialog > .taxmate-modal-panel.terms-panel) {
			max-height: min(34rem, 80dvh);
		}
	}
	:global(.terms-panel > .taxmate-modal-heading) {
		position: relative;
		padding: 1.25rem 1.5rem 1.25rem 5.25rem;
		border-bottom: 1px solid var(--border-soft);
		background: linear-gradient(105deg, var(--bg-elev), color-mix(in srgb, var(--accent) 12%, var(--bg-elev)));
	}
	:global(.terms-panel > .taxmate-modal-heading)::before {
		content: '';
		position: absolute;
		inset: 50% auto auto 1.45rem;
		transform: translateY(-50%);
		width: 2.95rem;
		aspect-ratio: 1;
		border-radius: 24%;
		background: white url('/brand/taxmate-logo.png') center / cover;
		box-shadow: var(--shadow-ui-sm), 0 0 0 1px var(--border-soft);
	}
	:global(.terms-panel .taxmate-modal-title) {
		font: 650 1.55rem/1.2 var(--font-serif);
		letter-spacing: -0.025em;
	}
	:global(.terms-panel .taxmate-modal-title + .taxmate-modal-description) {
		margin-top: 0.25rem;
		font-size: 0.82rem;
		color: var(--fg-muted);
	}
	:global(.terms-panel > .taxmate-modal-body:has(.document)) {
		display: flex;
		padding: 0;
		overflow: hidden;
	}
	.document {
		display: grid;
		grid-template-columns: 13.5rem minmax(0, 1fr);
		width: 100%;
		min-height: 0;
	}
	nav {
		background: color-mix(in srgb, var(--bg-elev-2) 54%, var(--bg-elev));
		border-right: 1px solid var(--border-soft);
		overflow: auto;
	}
	.index {
		display: grid;
		gap: 0.25rem;
		padding: 1.4rem 0.7rem;
	}
	.index-label {
		margin: 0 0.7rem 0.5rem;
		font-size: 0.7rem;
		letter-spacing: 0.105em;
		font-weight: 650;
		text-transform: uppercase;
		color: var(--fg-muted);
	}
	.index button {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		text-align: left;
		color: var(--fg-muted);
		background: transparent;
		border: none;
		border-radius: var(--radius-field);
		padding: 0.7rem;
		font-size: 0.84rem;
		font-weight: 500;
		cursor: pointer;
	}
	.index button:hover {
		background: var(--bg-hover);
		color: var(--fg);
	}
	.index button[aria-current] {
		background: color-mix(in srgb, var(--accent) 12%, var(--bg-elev));
		color: var(--accent-hover);
		font-weight: 650;
	}
	.index button:focus-visible, article:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.picker { display: none; }
	article {
		position: relative;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding-inline: 1.6rem;
		scrollbar-width: thin;
		scrollbar-color: var(--border) transparent;
		font-size: 0.9rem;
		line-height: 1.6;
	}
	section {
		padding-block: 1.3rem;
	}
	section + section {
		border-top: 1px solid var(--border-soft);
	}
	h3 {
		font-size: 1.06rem;
		line-height: 1.35;
		font-weight: 650;
		letter-spacing: -0.02em;
		margin: 0 0 0.6rem;
	}
	p {
		margin: 0;
		color: color-mix(in srgb, var(--fg) 60%, var(--fg-muted));
	}
	p + p { margin-top: 0.7rem; }
	p a {
		color: var(--accent);
		text-decoration: underline;
		text-underline-offset: 0.18em;
		overflow-wrap: anywhere;
	}
	p a:hover { color: var(--accent-hover); }
	p a:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.accepted, .agreement { margin-right: auto; }
	.accepted {
		font-size: 0.8125rem;
		color: var(--fg-muted);
	}
	@media (width < 44rem), (height < 33rem) {
		.document {
			grid-template-columns: 1fr;
			grid-template-rows: auto minmax(0, 1fr);
		}
		.index { display: none; }
		.picker {
			display: block;
			padding: 0.5rem 1rem;
		}
		nav {
			border-right: 0;
			border-bottom: 1px solid var(--border-soft);
		}
		article { padding-inline: 1.1rem; }
		section { padding-block: 1rem; }
	}
	@media (width < 40rem) {
		:global(.terms-panel > .taxmate-modal-heading) {
			padding: 1rem 1rem 1rem 4rem;
		}
		:global(.terms-panel > .taxmate-modal-heading)::before {
			left: 1rem;
			width: 2.35rem;
		}
		:global(.terms-panel .taxmate-modal-title) { font-size: 1.15rem; }
		.agreement {
			flex-basis: 100%;
			margin-bottom: 0.25rem;
		}
	}
</style>

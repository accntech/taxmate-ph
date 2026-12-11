<script lang="ts">
	import { browser } from '$app/env';
	import { Button, Dialog, Field, PasswordInput } from '#lib/components/ui/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import { save } from '@tauri-apps/plugin-dialog';
	import { writeFile } from '@tauri-apps/plugin-fs';
	import { exportAppBackup, listRecoveredImports, readRecoveredImport, restoreAppBackup, type RecoveredImport } from '#lib/tauri/app-data-backup.ts';
	import { formatSubmissionError } from '#lib/tauri/submission.ts';
	import { settings } from '#lib/settings.svelte.ts';

	type Mode = 'backup' | 'restore';
	const formId = $props.id();
	let mode = $state<Mode>('backup');
	let dialogOpen = $state(false);
	let busy = $state(false);
	let passphrase = $state('');
	let passphraseVisible = $state(false);
	let feedback = $state('');
	let error = $state('');
	let recovery = $state<RecoveredImport[] | null>(null);
	let recoveryBusy = $state(false);
	let recoveryError = $state('');
	const recoveryLocationKey = 'taxmate.restore.recovery-location';
	const recoveryLocation = browser ? sessionStorage.getItem(recoveryLocationKey) : null;

	function begin(action: Mode) {
		mode = action;
		passphrase = '';
		passphraseVisible = false;
		feedback = '';
		error = '';
		dialogOpen = true;
	}

	async function perform() {
		if (busy || !passphrase) return;
		busy = true;
		error = '';
		try {
			if (mode === 'backup') {
				await settings.whenReady();
				if (!await exportAppBackup(passphrase)) return;
				feedback = 'Encrypted backup saved.';
				dialogOpen = false;
			} else {
				const receipt = await restoreAppBackup(passphrase);
				if (!receipt) return;
				sessionStorage.setItem(recoveryLocationKey, receipt.recoveryDirectory ?? '');
				window.location.reload();
			}
		} catch (cause) {
			error = formatSubmissionError(cause);
		} finally {
			passphrase = '';
			passphraseVisible = false;
			busy = false;
		}
	}

	async function showRecovery() {
		recoveryBusy = true;
		recoveryError = '';
		try {
			recovery = await listRecoveredImports();
		} catch (cause) {
			recoveryError = formatSubmissionError(cause);
		} finally {
			recoveryBusy = false;
		}
	}

	async function downloadRecovered(source: string) {
		recoveryBusy = true;
		recoveryError = '';
		feedback = '';
		try {
			const basename = source.split(/[\\/]/).at(-1)?.replace(/[^a-zA-Z0-9._-]/g, '-') || 'data';
			const path = await save({ defaultPath: `recovered-${basename}` });
			if (!path) return;
			await writeFile(path, new Uint8Array(await readRecoveredImport(source)));
			feedback = 'Recovered original saved.';
		} catch (cause) {
			recoveryError = formatSubmissionError(cause);
		} finally {
			recoveryBusy = false;
		}
	}
</script>

<div class="backup-actions">
	<Button variant="secondary" onclick={() => begin('backup')}>Create backup</Button>
	<Button variant="secondary" onclick={() => begin('restore')}>Restore backup</Button>
	<Button variant="secondary" disabled={recoveryBusy} onclick={() => void showRecovery()}>Review recovered data</Button>
	{#if feedback}
		<p role="status">{feedback}</p>
	{/if}
</div>
{#if recoveryLocation !== null}
	<p class="recovery-location" role="status">
		Backup restored.
		{#if recoveryLocation}The damaged database was preserved in <code>{recoveryLocation}</code>.{/if}
		Review filing history before sending. Filings made after the backup may be missing.
	</p>
{/if}
{#if recoveryError}
	<p role="alert">{recoveryError}</p>
{:else if recovery?.length}
	<ul class="recovery-list">
		{#each recovery as item (item.source)}
			<li>
				<p>{item.source}</p>
				{#if item.detail}
					<p>{item.detail}</p>
				{/if}
				<Button variant="secondary" data-agent-native-dialog disabled={recoveryBusy} onclick={() => void downloadRecovered(item.source)}>
					Download original
				</Button>
			</li>
		{/each}
	</ul>
{:else if recovery}
	<p role="status">No recovered imports.</p>
{/if}

<Dialog
	bind:open={dialogOpen}
	size="sm"
	closedByBackdrop={!busy}
	closedByEscape={!busy}
	hideCloseButton={busy}
	title={mode === 'backup' ? 'Create encrypted backup' : 'Restore TaxMate backup'}
	description={mode === 'backup'
		? 'Keep the passphrase. You need it to restore this backup.'
		: 'Restore replaces current workspace records and keeps available filing evidence. Review filing history before sending from restored data.'}
>
	<form id={formId} class="backup-form" onsubmit={(event) => { event.preventDefault(); void perform(); }}>
		<div data-agent-confirm="backup-passphrase">
			<Field id={`${formId}-passphrase`} label="Backup passphrase" required>
				{#snippet children(inputAttrs)}
					<PasswordInput
						{...inputAttrs}
						required
						autocomplete={mode === 'backup' ? 'new-password' : 'current-password'}
						bind:value={passphrase}
						bind:visible={passphraseVisible}
					/>
				{/snippet}
			</Field>
		</div>
		{#if error}
			<ErrorState variant="inline" description={error} />
		{/if}
	</form>
	{#snippet footer()}
		<Button variant="secondary" disabled={busy} onclick={() => { dialogOpen = false; passphrase = ''; }}>
			Cancel
		</Button>
		<Button type="submit" form={formId} data-agent-native-dialog disabled={busy || !passphrase}>
			{busy ? 'Working…' : mode === 'backup' ? 'Choose destination' : 'Choose backup and restore'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.backup-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.backup-form {
		display: grid;
		gap: 0.75rem;
	}

	.recovery-list {
		display: grid;
		gap: 0.75rem;
	}

	.recovery-location {
		overflow-wrap: anywhere;
	}
</style>

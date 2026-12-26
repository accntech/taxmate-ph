<script lang="ts">
	import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
	import TermsDialog from '#lib/terms/terms-dialog.svelte';
	import AppDataBackup from './app-data-backup.svelte';
	import DeviceSync from './device-sync.svelte';
	import ClaudeIcon from './claude-icon.svelte';
	import * as stylex from '@stylexjs/stylex';
	import { MenuSeparator, type MenuActionDetails } from '@ui-sdk/svelte/menu';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { styles } from './settings.styles';
	import { Badge, Button, Card, Dialog, Input, Menu, MenuItem, Page, PageHeader, Select, Tooltip } from '#lib/components/ui/index.ts';
	import { settings, type ColorTheme, type PaperSize, type Prefs } from '#lib/settings.svelte.ts';
	import { isBirClientVersion, isDispatcherAddress } from '#lib/ebirforms/bir-dispatcher-config.ts';
	import {
		clearSubmissionLog, createSubmissionLogClient, formatSubmissionError, formatSubmissionLog, getSubmissionPasswordStatus,
		saveSubmissionPasswords, testDispatcherConnection, type DispatcherConnection, type DispatcherConnectionTest,
		type SubmissionLog, type SubmissionPasswordStatus
	} from '#lib/tauri/submission.ts';
	import { connectAgentBridgeToClient, connectAgentBridgeToCodex, copyAgentAccessToken, copyAgentServerUrl, getAgentBridgeStatus, setAgentBridgeEnabled, type AgentBridgeStatus, type LocalMcpClient } from '#lib/tauri/agent-bridge.ts';
	import { getVersion } from '@tauri-apps/api/app';
	import { isTauri } from '@tauri-apps/api/core';
	import { version as packageVersion } from '../../../package.json';
	import Settings from '@solar-icons/svelte/linear/settings';
	import Palette from '@solar-icons/svelte/linear/palette';
	import Printer from '@solar-icons/svelte/linear/printer';
	import Database from '@solar-icons/svelte/linear/database';
	import InfoCircle from '@solar-icons/svelte/linear/info-circle';
	import TrashBin from '@solar-icons/svelte/linear/trash-bin-minimalistic';
	import Copy from '@solar-icons/svelte/linear/copy';
	import CodexIcon from './codex-icon.svelte';
	import Key from '@solar-icons/svelte/linear/key';
	import Sun from '@solar-icons/svelte/linear/sun';
	import Moon from '@solar-icons/svelte/linear/moon';
	import Monitor from '@solar-icons/svelte/linear/monitor';
	import Send from '@solar-icons/svelte/linear/plane';
	import Folder from '@solar-icons/svelte/linear/folder';
	import ChevronDown from '@solar-icons/svelte/linear/alt-arrow-down';
	import ChevronUp from '@solar-icons/svelte/linear/alt-arrow-up';
	import { onMount, tick, type Snippet, type Component } from 'svelte';

	let appVersion = $state(packageVersion);
	let termsOpen = $state(false);

	const colorThemes: { value: ColorTheme; label: string; description: string }[] = [
		{ value: 'ebirforms', label: 'eBIRForms', description: 'Classic blue / red' },
		{ value: 'teal', label: 'Teal', description: 'Original palette' },
		{ value: 'catppuccin', label: 'Catppuccin', description: 'Latte / Mocha accents' }
	];

	const themeOptions = [
		{ value: 'light', label: 'Light', description: 'A bright workspace', icon: Sun },
		{ value: 'system', label: 'System', description: 'Follow your device', icon: Monitor },
		{ value: 'dark', label: 'Dark', description: 'A softer glow', icon: Moon }
	] as const;

	const paperOptions: { value: PaperSize; label: string; meta: string }[] = [
		{ value: 'a4', label: 'A4', meta: '210 × 297 mm' },
		{ value: 'letter', label: 'Letter', meta: '8.5 × 11 in' },
		{ value: 'long', label: 'Long / Folio', meta: '8.5 × 13 in' },
		{ value: 'legal', label: 'Legal', meta: '8.5 × 14 in' }
	];

	const birLinks = [
		{ label: 'eBIRForms — official BIR page', href: 'https://www.bir.gov.ph/ebirforms' },
		{ label: 'Bureau of Internal Revenue', href: 'https://www.bir.gov.ph' }
	];

	let agentBridge = $state<AgentBridgeStatus | null>(null);
	let agentBridgePending = $state(false);
	let dispatcherTestAvailable = $state(false);
	let agentBridgeError = $state('');
	let clientConnecting = $state(false);
	let agentSetupNotice = $state('');
	let agentSetupError = $state('');
	type AgentSetupItem = 'url' | 'token';
	let agentSetupCopy = $state<{ item: AgentSetupItem; status: 'copying' | 'copied' | 'error' } | null>(null);
	const agentSetupCopyDisabled = $derived(!agentBridge?.mcp_url || agentBridgePending || clientConnecting || agentSetupCopy?.status === 'copying');

	onMount(() => {
		dispatcherTestAvailable = isTauri();
		if (dispatcherTestAvailable) {
			void getVersion().then(version => { appVersion = version; }).catch(() => {});
			void getAgentBridgeStatus().then(status => { agentBridge = status; }).catch(() => {});
		}
	});

	async function toggleAgentBridge() {
		if (!agentBridge || agentBridgePending || clientConnecting) return;
		agentBridgePending = true;
		agentBridgeError = '';
		agentSetupNotice = '';
		agentSetupError = '';
		agentSetupCopy = null;
		try {
			agentBridge = await setAgentBridgeEnabled(!agentBridge.enabled);
		} catch (error) {
			agentBridgeError = typeof error === 'string' ? error : 'Could not update the agent bridge setting.';
		} finally {
			agentBridgePending = false;
		}
	}

	const connectionNotices = {
		codex: 'TaxMate was added to Codex. Restart Codex to load the connection.',
		claude: 'TaxMate was added to Claude Desktop. Quit Claude Desktop completely, then reopen it.',
		clipboard: 'MCP configuration copied. Paste and save it in your client’s local MCP settings.'
	} satisfies Record<'codex' | LocalMcpClient, string>;

	const agentClientOptions = [
		{ client: 'codex', label: 'Connect to Codex', icon: CodexIcon },
		{ client: 'claude', label: 'Connect to Claude Desktop', icon: ClaudeIcon }
	] as const;

	function selectAgentMenuItem(
		event: Event,
		details: MenuActionDetails | undefined,
		close: () => void,
		action: 'codex' | LocalMcpClient | 'token'
	) {
		// The menu SDK forwards trusted keyboard activation through a synthesized click.
		if (!event.isTrusted && details?.source !== 'keyboard') {
			event.preventDefault();
			return;
		}
		close();
		if (action === 'token') void copyAgentSetup('token');
		else void connectLocalAgent(action);
	}

	async function connectLocalAgent(client: 'codex' | LocalMcpClient) {
		if (clientConnecting || agentBridgePending || agentSetupCopy?.status === 'copying') return;
		clientConnecting = true;
		agentSetupNotice = '';
		agentSetupError = '';
		agentSetupCopy = null;
		try {
			const status = await (client === 'codex' ? connectAgentBridgeToCodex() : connectAgentBridgeToClient(client));
			if (status) {
				agentBridge = status;
				agentBridgeError = '';
				agentSetupNotice = connectionNotices[client];
			}
		} catch (error) {
			agentSetupError = typeof error === 'string' ? error : 'Could not set up TaxMate. Try again.';
		} finally {
			clientConnecting = false;
		}
	}

	async function copyAgentSetup(item: AgentSetupItem) {
		if (agentSetupCopyDisabled) return;
		agentSetupCopy = { item, status: 'copying' };
		try {
			if (item === 'url') {
				await copyAgentServerUrl();
			} else {
				await copyAgentAccessToken();
			}
			agentSetupCopy = { item, status: 'copied' };
		} catch {
			agentSetupCopy = { item, status: 'error' };
		}
	}

	let resetOpen = $state(false);
	let resetting = $state(false);
	let resetError = $state('');
	let preferenceSaveError = $state('');
	let vatRateDraft = $state<string | null>(null);
	let vatRateSaving = false;
	let vatRateError = $state('');
	let primaryAddress = $derived(settings.prefs.birDispatcher.primaryAddress);
	let backupAddress = $derived(settings.prefs.birDispatcher.backupAddress);
	let clientVersion = $derived(settings.prefs.birDispatcher.clientVersion);
	let dispatcherSaved = $state(false);
	let dispatcherSaving = $state(false);
	let dispatcherError = $state('');
	let dispatcherTesting = $state(false);
	let dispatcherTestResult = $state<DispatcherConnectionTest | null>(null);
	const dispatcherAddresses = $derived({
		primaryAddress: primaryAddress.trim(),
		backupAddress: backupAddress.trim()
	});

	function readDispatcherAddresses() {
		const { primaryAddress, backupAddress } = dispatcherAddresses;
		if (!isDispatcherAddress(primaryAddress) || (backupAddress && !isDispatcherAddress(backupAddress))) {
			dispatcherError = 'Enter HTTP or HTTPS dispatcher addresses without credentials, queries, or fragments.';
			return;
		}
		return dispatcherAddresses;
	}

	async function saveDispatcher(event: SubmitEvent) {
		event.preventDefault();
		if (dispatcherSaving) return;
		const addresses = readDispatcherAddresses();
		if (!addresses) return;
		const config = { ...addresses, clientVersion: clientVersion.trim() };
		if (!isBirClientVersion(config.clientVersion)) {
			dispatcherError = 'Enter a client version such as 7.9.6.0.';
			return;
		}
		dispatcherSaving = true;
		dispatcherSaved = false;
		try {
			await settings.saveBirDispatcher(config);
			dispatcherError = '';
			dispatcherSaved = true;
		} catch {
			dispatcherError = 'Could not save dispatcher settings on this device.';
		} finally {
			dispatcherSaving = false;
		}
	}

	async function checkDispatcherConnection() {
		if (dispatcherTesting) return;
		const addresses = readDispatcherAddresses();
		if (!addresses) return;
		dispatcherTesting = true;
		dispatcherSaved = false;
		dispatcherError = '';
		dispatcherTestResult = null;
		try {
			const result = await testDispatcherConnection(addresses);
			if (addresses === dispatcherAddresses) dispatcherTestResult = result;
		} catch (error) {
			if (addresses === dispatcherAddresses) dispatcherError = formatSubmissionError(error);
		} finally {
			dispatcherTesting = false;
		}
	}

	function describeDispatcherConnection(role: string, result: DispatcherConnection) {
		return result.kind === 'http'
			? `${role} dispatcher returned HTTP ${result.status}.`
			: `${role} dispatcher could not be reached (${result.message}).`;
	}

	let dispatcherSecretPassword = $state('');
	let returnCopyPassword = $state('');
	let passwordStatus = $state<SubmissionPasswordStatus | null>(null);
	let passwordsLoading = $state(false);
	let passwordsSaving = $state(false);
	let passwordsSaved = $state(false);
	let passwordsError = $state('');
	const canSavePasswords = $derived(Boolean(dispatcherSecretPassword.trim() || returnCopyPassword.trim()));

	async function loadSubmissionPasswordStatus() {
		if (passwordsLoading || passwordsSaving) return;
		passwordsLoading = true;
		passwordsSaved = false;
		passwordsError = '';
		try {
			passwordStatus = await getSubmissionPasswordStatus();
		} catch {
			passwordsError = 'Could not read the status of saved passwords.';
		} finally {
			passwordsLoading = false;
		}
	}

	async function savePasswords(event: SubmitEvent) {
		event.preventDefault();
		if (passwordsLoading || passwordsSaving || !canSavePasswords) return;
		passwordsSaving = true;
		passwordsSaved = false;
		passwordsError = '';
		try {
			passwordStatus = await saveSubmissionPasswords({
				...(dispatcherSecretPassword.trim() && { dispatcherSecretPassword }),
				...(returnCopyPassword.trim() && { returnCopyPassword })
			});
			dispatcherSecretPassword = '';
			returnCopyPassword = '';
			passwordsSaved = true;
		} catch {
			passwordsError = 'Could not save submission passwords to the device credential store.';
		} finally {
			passwordsSaving = false;
		}
	}

	let logOpen = $state(false);
	let logLoading = $state(false);
	let submissionLog = $state<SubmissionLog | null>(null);
	let logError = $state('');
	let logCopied = $state(false);
	let logCopying = $state(false);
	let logCopyError = $state('');
	let clearLogOpen = $state(false);
	let logClearing = $state(false);
	let logCleared = $state(false);
	let clearLogError = $state('');
	const canClearLog = $derived(Boolean(submissionLog?.content || submissionLog?.truncated));
	const logContent = $derived(formatSubmissionLog(submissionLog?.content ?? ''));

	async function copySubmissionLog() {
		logCopied = false;
		logCopyError = '';
		logCopying = true;
		try {
			await navigator.clipboard.writeText(logContent);
			logCopied = true;
		} catch {
			logCopyError = 'Could not copy the log. Select the text and copy it manually.';
		} finally {
			logCopying = false;
		}
	}

	async function loadSubmissionLog() {
		if (logLoading || logClearing) return;
		logCleared = false;
		logError = '';
		logCopied = false;
		logCopyError = '';
		submissionLog = null;
		if (!isTauri()) {
			logError = 'Submission logs are available in the desktop app.';
			return;
		}
		logLoading = true;
		try {
			submissionLog = await createSubmissionLogClient()();
		} catch (error) {
			logError = `Could not read the submission log: ${formatSubmissionError(error)}`;
		} finally {
			logLoading = false;
		}
	}

	function showNewestLogEntries(entries: HTMLTextAreaElement) {
		entries.scrollTop = entries.scrollHeight;
	}

	async function confirmClearLog() {
		const log = submissionLog;
		if (!log || !canClearLog || logLoading || logClearing || logCopying) return;
		logClearing = true;
		clearLogError = '';
		try {
			await clearSubmissionLog();
			submissionLog = { ...log, content: '', truncated: false };
			logCopied = false;
			logCopyError = '';
			logCleared = true;
			clearLogOpen = false;
		} catch (error) {
			clearLogError = `Could not clear the submission log: ${formatSubmissionError(error)}`;
		} finally {
			logClearing = false;
		}
		if (logCleared) {
			await tick();
			document.getElementById('submission-log-refresh')?.focus({ preventScroll: true });
		}
	}

	function toggleSubmissionLog() {
		logOpen = !logOpen;
		if (logOpen) void loadSubmissionLog();
	}

	const themeNote = $derived(
		settings.themeMode === 'system'
			? `Matches your device — currently ${settings.resolvedTheme}.`
			: `${settings.themeMode === 'light' ? 'Light' : 'Dark'} appearance is always on.`
	);

	async function saveVatRate() {
		if (vatRateDraft === null || vatRateSaving) return;
		const draft = vatRateDraft;
		vatRateSaving = true;

		try {
			await settings.saveVatReliefRate(draft);
			if (vatRateDraft === draft) vatRateDraft = null;
			vatRateError = '';
		} catch (cause) {
			vatRateError = cause instanceof Error ? cause.message : 'Could not save the VAT rate.';
		} finally {
			vatRateSaving = false;
		}
	}

	async function savePreference(patch: Partial<Prefs>) {
		preferenceSaveError = '';
		try {
			await settings.updatePrefs(patch);
			return true;
		} catch {
			preferenceSaveError = 'Could not save the preference. Try again.';
			return false;
		}
	}

	async function changeSendingMode(value: Prefs['submissionMode'], input: HTMLInputElement) {
		if (await savePreference({ submissionMode: value })) return;
		const radios = input.closest('[role="radiogroup"]')?.querySelectorAll<HTMLInputElement>('input[name="sending-mode"]');
		for (const radio of radios ?? []) radio.checked = radio.value === settings.prefs.submissionMode;
	}

	async function confirmReset() {
		if (resetting) return;
		resetting = true;
		resetError = '';
		try {
			await settings.resetToDefaults();
			vatRateDraft = null;
			vatRateError = '';
			dispatcherSaved = false;
			dispatcherError = '';
			dispatcherTestResult = null;
			resetOpen = false;
		} catch {
			resetError = 'Could not reset preferences. Try again.';
		} finally {
			resetting = false;
		}
	}
</script>

{#snippet sectionTitle(label: string, desc: string, Icon: Component<{ size?: number; color?: string }>)}
	<div class={stylex.attrs(styles.sectionHeading).class}>
		<span
			class={stylex.attrs(styles.sectionIcon).class}
			aria-hidden="true"
		>
			<Icon size={17} color="currentColor" />
		</span>
		<div class={stylex.attrs(styles.copy).class}>
			<h2 class={stylex.attrs(styles.sectionTitle).class}>{label}</h2>
			{#if desc}<p class={stylex.attrs(styles.sectionDescription).class}>{desc}</p>{/if}
		</div>
	</div>
{/snippet}

{#snippet row(label: string, desc: string, control: Snippet, last = false)}
	<div
		class={(last ? stylex.attrs(styles.settingRow).class : stylex.attrs(styles.settingRow, styles.rowSeparator).class)}
	>
		<div class={stylex.attrs(styles.copy).class}>
			<p class={stylex.attrs(styles.settingLabel).class}>{label}</p>
			<p class={stylex.attrs(styles.settingDescription).class}>{desc}</p>
		</div>
		<div class={stylex.attrs(styles.settingControl).class}>
			{@render control()}
		</div>
	</div>
{/snippet}

{#snippet sendingOption(
	value: 'legacy_sftp' | 'dry_run',
	label: string,
	description: string,
	Icon: Component<{ size?: number; color?: string }>
)}
	<label class="sending-option">
		<span class="sending-icon" aria-hidden="true"><Icon size={19} color="currentColor" /></span>
		<span class="sending-copy">
			<span class="sending-name">{label}</span>
			<span id="sending-{value}-description" class="sending-description">{description}</span>
		</span>
		<input
			class="appearance-radio"
			type="radio"
			name="sending-mode"
			{value}
			checked={settings.prefs.submissionMode === value}
			aria-label={label}
			aria-describedby="sending-{value}-description"
			disabled={!!settings.preferencesLoadError}
			onchange={(event) => void changeSendingMode(value, event.currentTarget)}
		/>
	</label>
{/snippet}

{#snippet colorThemeControl()}
	<div class="palette-picker" role="radiogroup" aria-label="Color theme">
		{#each colorThemes as theme (theme.value)}
			<label class="palette-option" data-palette={theme.value} data-mode={settings.resolvedTheme}>
				<span class="palette-preview" aria-hidden="true">
					<span class="preview-rail">
						<span class="preview-mark"></span>
						<span class="preview-nav selected"></span>
						<span class="preview-nav"></span>
						<span class="preview-nav"></span>
					</span>
					<span class="preview-workspace">
						<span class="preview-toolbar"><span></span><span></span></span>
						<span class="preview-content">
							<span class="preview-heading"></span>
							<span class="preview-line"></span>
							<span class="preview-panel"><span></span><span></span><span></span></span>
						</span>
					</span>
				</span>
				<span class="palette-details">
					<span class="palette-name">{theme.label}</span>
					<span class="palette-description">{theme.description}</span>
				</span>
				<input
					class="appearance-radio palette-radio"
					type="radio"
					name="color-theme"
					value={theme.value}
					checked={settings.colorTheme === theme.value}
					onchange={() => settings.setColorTheme(theme.value)}
					aria-label={theme.label}
				/>
			</label>
		{/each}
	</div>
	<p role="status" class={stylex.attrs(styles.visuallyHidden).class}>
		{colorThemes.find(theme => theme.value === settings.colorTheme)?.label} color theme selected.
	</p>
{/snippet}

{#snippet themeControl()}
	<div class="mode-picker" role="radiogroup" aria-label="Color mode">
		{#each themeOptions as option (option.value)}
			{@const ModeIcon = option.icon}
			<label class="mode-option">
				<span class="mode-icon" aria-hidden="true"><ModeIcon size={22} color="currentColor" /></span>
				<input
					class="appearance-radio"
					type="radio"
					name="color-mode"
					value={option.value}
					checked={settings.themeMode === option.value}
					onchange={() => settings.setThemeMode(option.value)}
					aria-label={option.label}
				/>
				<span class="mode-details">
					<span class="mode-name">{option.label}</span>
					<span class="mode-description">{option.description}</span>
				</span>
			</label>
		{/each}
	</div>
	<p class="appearance-note" aria-live="polite">{themeNote}</p>
{/snippet}

{#snippet paperControl()}
	<Select
		value={settings.prefs.paperSize}
		options={paperOptions}
		placeholder="Paper size"
		onchange={(value) => void savePreference({ paperSize: value })}
		class={stylex.attrs(styles.select).class}
	/>
{/snippet}

{#snippet vatRateControl()}
	<div class={stylex.attrs(styles.select).class}>
		<Input
			aria-label="VAT rate (%)"
			value={vatRateDraft ?? settings.prefs.vatReliefRate}
			inputmode="decimal"
			error={vatRateError}
			oninput={(event) => {
				vatRateDraft = event.currentTarget.value;
				vatRateError = '';
			}}
			onblur={saveVatRate}
			onkeydown={(event) => {
				if (event.key === 'Enter' && !event.isComposing) {
					event.preventDefault();
					saveVatRate();
				}
			}}
		/>
	</div>
{/snippet}

{#snippet storageControl()}
	<Badge tone="success"><InfoCircle size={13} color="currentColor" />On this device only</Badge>
{/snippet}

{#snippet switchThumb()}
	<span class="settings-switch-track" aria-hidden="true">
		<SwitchThumb class="settings-switch-thumb" data-slot="switch-thumb" />
	</span>
{/snippet}

{#snippet pdfHeaderFooterControl()}
	<Switch
		class="settings-switch"
		aria-label="Show PDF header and footer"
		checked={settings.prefs.showPdfHeaderFooter}
		onCheckedChange={(checked) => void savePreference({ showPdfHeaderFooter: checked })}
	>
		{@render switchThumb()}
	</Switch>
{/snippet}

{#snippet recordTextCaseControl()}
	<Switch
		class="settings-switch"
		aria-label="Display saved text in uppercase"
		checked={settings.prefs.uppercaseRecordText}
		onCheckedChange={(checked) => void savePreference({ uppercaseRecordText: checked })}
	>
		{@render switchThumb()}
	</Switch>
{/snippet}

{#snippet agentBridgeControl()}
	<Switch
		class="settings-switch"
		aria-label="Enable agent bridge"
		checked={agentBridge?.enabled ?? false}
		disabled={agentBridgePending || clientConnecting || agentSetupCopy?.status === 'copying'}
		data-agent-confirm="agent-bridge"
		onCheckedChange={(_checked, details) => {
			details.cancel();
			if (details.event?.isTrusted) void toggleAgentBridge();
		}}
	>
		{@render switchThumb()}
	</Switch>
{/snippet}

{#snippet deviceSyncControl()}
	<DeviceSync />
{/snippet}

{#snippet resetControl()}
	<Button variant="danger" onclick={() => { resetError = ''; resetOpen = true; }}>
		<TrashBin size={16} color="currentColor" />
		Reset preferences
	</Button>
{/snippet}

<svelte:head>
	<title>Settings · TaxMate PH</title>
	<meta name="description" content="Appearance, defaults, data, and app information for TaxMate PH." />
</svelte:head>

<Page class="settings-page">
	<PageHeader
		eyebrow="Preferences"
		title="Settings"
		description="Tune how TaxMate PH looks and behaves. Everything here is stored locally on this device."
	>
		{#snippet icon()}
			<Settings size={22} color="currentColor" />
		{/snippet}
	</PageHeader>

	{#if settings.preferencesLoadError}
		<ErrorState variant="inline" description={settings.preferencesLoadError} onRetry={() => settings.whenReady().catch(() => {})} />
	{:else if preferenceSaveError}
		<ErrorState variant="inline" description={preferenceSaveError} />
	{/if}

	<Card variant="panel" padding="lg" class={stylex.attrs(styles.card).class}>
		{@render sectionTitle('Appearance', 'Make the workspace feel right for you.', Palette)}
		<div class="appearance-section">
			<div class="appearance-heading">
				<h3>Color theme</h3>
				<p>Choose a palette for the whole workspace.</p>
			</div>
			{@render colorThemeControl()}
		</div>
		<div class="appearance-section appearance-mode-section">
			<div class="appearance-heading">
				<h3>Color mode</h3>
				<p>Choose a light or dark workspace, or let your device decide.</p>
			</div>
			{@render themeControl()}
		</div>
		{@render row('Display saved text in uppercase', 'Show names, addresses, and other record text in uppercase. Saved text keeps its original case.', recordTextCaseControl, true)}
	</Card>

	<Card variant="panel" padding="lg" class={stylex.attrs(styles.card).class}>
		{@render sectionTitle('Defaults', 'Pre-filled values when you start new work.', Printer)}
		{@render row('Paper size', 'Default page size for printouts and PDF exports.', paperControl)}
		{@render row('Show PDF header and footer', 'Include the form number, page numbers, date, and temporary file path in exported PDFs.', pdfHeaderFooterControl)}
		{@render row('VAT rate (%)', 'Used to calculate VAT Relief entries automatically.', vatRateControl, true)}
	</Card>

	<Card variant="panel" padding="lg" class="submission-settings">
		{@render sectionTitle('eBIRForms submission', '', Send)}
		<div class="submission-group">
			<div class="submission-heading">
				<h3 id="submission-method-title" class={stylex.attrs(styles.subsectionTitle).class}>Submission method</h3>
				<p id="sending-mode-note" class="submission-note">
					Saved automatically. Applies the next time you send or prepare a return.
				</p>
			</div>
			<div
				role="radiogroup"
				aria-labelledby="submission-method-title"
				aria-describedby="sending-mode-note"
				class="submission-fields"
			>
				{@render sendingOption('legacy_sftp', 'Send to BIR', 'Upload the return when you submit.', Send)}
				{@render sendingOption('dry_run', 'Prepare locally', 'Save a package on this device without uploading it.', Folder)}
			</div>
		</div>
		<form
			aria-labelledby="dispatcher-settings-title"
			class="submission-group"
			onsubmit={saveDispatcher}
			oninput={() => {
				dispatcherSaved = false;
				dispatcherError = '';
				dispatcherTestResult = null;
			}}
		>
			<div class="submission-heading">
				<h3 id="dispatcher-settings-title" class={stylex.attrs(styles.subsectionTitle).class}>Dispatcher settings</h3>
			</div>
			<div class="submission-form-body">
				<div class="submission-fields dispatcher-fields">
					<Input label="Primary dispatcher address" type="url" required spellcheck={false} bind:value={primaryAddress} />
					<Input
						label="Backup dispatcher address"
						type="url"
						spellcheck={false}
						bind:value={backupAddress}
					/>
					<div class="dispatcher-version">
						<Input label="eBIRForms client version" required spellcheck={false} bind:value={clientVersion} />
					</div>
				</div>
				<div class={stylex.attrs(styles.settingsActions).class}>
					<Button type="submit" variant="primary" disabled={dispatcherSaving}>Save dispatcher settings</Button>
					{#if dispatcherTestAvailable}
						<Button
							type="button"
							variant="secondary"
							disabled={dispatcherTesting}
							onclick={checkDispatcherConnection}
						>
							Test dispatcher connection
						</Button>
					{/if}
				</div>
				{#if dispatcherError}
					<ErrorState variant="inline" description={dispatcherError} />
				{/if}
				{#if dispatcherSaved}
					<p role="status" class={stylex.attrs(styles.settingDescription).class}>Dispatcher settings saved.</p>
				{/if}
				{#if dispatcherTesting}
					<p role="status" class={stylex.attrs(styles.dispatcherFeedback).class}>Testing dispatcher connection…</p>
				{:else if dispatcherTestResult}
					<div role="status" class={stylex.attrs(styles.dispatcherFeedback).class}>
						<div>{describeDispatcherConnection('Primary', dispatcherTestResult.primary)}</div>
						{#if dispatcherTestResult.backup}
							<div>{describeDispatcherConnection('Backup', dispatcherTestResult.backup)}</div>
						{/if}
					</div>
				{/if}
			</div>
		</form>
		{#if dispatcherTestAvailable}
			<form
				aria-labelledby="submission-passwords-title"
				aria-describedby="submission-passwords-note submission-passwords-required"
				class="submission-group"
				onsubmit={savePasswords}
				oninput={() => {
					passwordsSaved = false;
					passwordsError = '';
				}}
			>
				<div class="submission-heading">
					<h3 id="submission-passwords-title" class={stylex.attrs(styles.subsectionTitle).class}>Submission passwords</h3>
					<p id="submission-passwords-note" class="submission-note">Leave a field blank to keep its saved password.</p>
				</div>
				<div class="submission-form-body">
					<div class="submission-fields">
						<Input
							label="Dispatcher secret password"
							type="password"
							autocomplete="new-password"
							disabled={passwordsLoading || passwordsSaving}
							help={passwordStatus
								? passwordStatus.dispatcherSecretPasswordSaved ? 'Saved on this device.' : 'No password saved on this device.'
								: ''}
							bind:value={dispatcherSecretPassword}
						/>
						<Input
							label="Return copy password"
							type="password"
							autocomplete="new-password"
							disabled={passwordsLoading || passwordsSaving}
							help={passwordStatus
								? passwordStatus.returnCopyPasswordSaved ? 'Saved on this device.' : 'No password saved on this device.'
								: ''}
							bind:value={returnCopyPassword}
						/>
					</div>
					<p id="submission-passwords-required" class="submission-note">
						Save both passwords before sending a return to BIR.
					</p>
					<div class={stylex.attrs(styles.settingsActions).class}>
						<Button
							type="submit"
							variant={canSavePasswords ? 'primary' : 'secondary'}
							disabled={passwordsLoading || passwordsSaving || !canSavePasswords}
						>
							{passwordsSaving ? 'Saving…' : 'Save submission passwords'}
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={passwordsLoading || passwordsSaving}
							onclick={loadSubmissionPasswordStatus}
						>
							{passwordsLoading ? 'Checking…' : 'Check saved passwords'}
						</Button>
					</div>
					{#if passwordsError}
						<ErrorState variant="inline" description={passwordsError} />
					{:else if passwordsSaved}
						<p role="status" class={stylex.attrs(styles.settingDescription).class}>Submission passwords saved.</p>
					{/if}
				</div>
			</form>
		{/if}
		<div class="submission-history">
			<div class="submission-history-heading">
				<div class="submission-heading">
					<h3 id="submission-log-title" class={stylex.attrs(styles.subsectionTitle).class}>Submission log</h3>
					<p class="submission-note">Preparation, connection, and upload history on this device.</p>
				</div>
				<Button
					variant="secondary"
					size="sm"
					aria-expanded={logOpen}
					aria-controls="submission-log"
					onclick={toggleSubmissionLog}
				>
					{logOpen ? 'Hide submission log' : 'Show submission log'}
					{#if logOpen}
						<ChevronUp size={15} color="currentColor" aria-hidden="true" />
					{:else}
						<ChevronDown size={15} color="currentColor" aria-hidden="true" />
					{/if}
				</Button>
			</div>
			<section
				id="submission-log"
				aria-labelledby="submission-log-title"
				hidden={!logOpen}
				class="submission-log"
			>
				{#if logOpen}
					<div class="submission-log-toolbar">
						<p class={stylex.attrs(styles.settingDescription).class}>
							Upload success does not confirm BIR receipt or acceptance.
						</p>
						<div class={stylex.attrs(styles.settingsActions).class}>
							<Button
								id="submission-log-refresh"
								variant="secondary"
								size="sm"
								disabled={logLoading || logClearing}
								onclick={() => void loadSubmissionLog()}
							>
								Refresh log
							</Button>
							{#if !logLoading && !logError && submissionLog?.content}
								<Button variant="secondary" size="sm" aria-label="Copy log" disabled={logCopying || logClearing} onclick={() => void copySubmissionLog()}>
									<Copy size={14} color="currentColor" aria-hidden="true" />
									{logCopying ? 'Copying…' : logCopied ? 'Copied' : 'Copy log'}
								</Button>
							{/if}
							{#if submissionLog}
								<Button
									variant="danger"
									size="sm"
									disabled={!canClearLog || logClearing || logCopying}
									onclick={(event) => {
										event.currentTarget.focus({ preventScroll: true });
										clearLogError = '';
										clearLogOpen = true;
									}}
								>
									<TrashBin size={14} color="currentColor" aria-hidden="true" />
									Clear submission log
								</Button>
							{/if}
						</div>
					</div>
					{#if logLoading}
						<ContentSkeleton label="Loading submission log…" rows={5} />
					{:else if logError}
						<ErrorState variant="inline" description={logError} />
					{:else if submissionLog}
						<p class={stylex.attrs(styles.logPath).class}>{submissionLog.path}</p>
						{#if submissionLog.truncated}
							<p class={stylex.attrs(styles.logTruncatedNote).class}>Showing the latest 128 KiB. Earlier entries have been discarded from this log.</p>
						{/if}
						{#if submissionLog.content}
							<textarea
								readonly
								rows="12"
								aria-label="Log entries"
								{@attach showNewestLogEntries}
								value={logContent}
								class={stylex.attrs(styles.logEntries).class}
							></textarea>
							{#if logCopied}
								<p role="status" class={stylex.attrs(styles.visuallyHidden).class}>Log copied to clipboard.</p>
							{/if}
							{#if logCopyError}
								<ErrorState variant="inline" description={logCopyError} />
							{/if}
						{:else}
							<p role="status" class={stylex.attrs(styles.logStatus).class}>
								{logCleared
									? 'Submission log cleared.'
									: 'No submission log entries yet. Prepare or submit a return to create an entry.'}
							</p>
						{/if}
					{/if}
				{/if}
			</section>
		</div>
	</Card>

	<Card variant="panel" padding="lg" class={stylex.attrs(styles.card).class}>
		{@render sectionTitle('Data & storage', 'Where your information lives.', Database)}
		{@render row(
			'Local-first',
			'Preferences and working copies are stored on this device. Returns are sent to BIR when you submit them.',
			storageControl
		)}
		{#if dispatcherTestAvailable}
			{@render row(
				'Device sync',
				'Pair and sync taxpayer profiles, saved drafts, and filing history with another device on your local network or Bluetooth.',
				deviceSyncControl
			)}
			<div class="storage-backup-row">
				<div class={stylex.attrs(styles.copy).class}>
					<p class={stylex.attrs(styles.settingLabel).class}>Encrypted backup</p>
					<p class={stylex.attrs(styles.settingDescription).class}>
						Export an encrypted copy of your workspace or restore from a previous backup file.
					</p>
				</div>
				<AppDataBackup />
			</div>
		{/if}
		{@render row(
			'Reset preferences',
			'Restore theme, sidebar, sending mode, and defaults to their original values.',
			resetControl,
			true
		)}
	</Card>

	{#if agentBridge}
		<Card variant="panel" padding="lg" class={stylex.attrs(styles.card).class}>
			<div class={stylex.attrs(styles.sectionHeading, styles.agentBridgeHeading, !agentBridge.mcp_url && styles.agentBridgeHeadingAlone).class}>
				<span class={stylex.attrs(styles.sectionIcon).class} aria-hidden="true">
					<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">
						<rect x="4" y="7" width="16" height="13" rx="3" />
						<path d="M12 3v4M2 12v3m20-3v3M9 16h6" />
						<circle cx="9" cy="11.5" r=".8" fill="currentColor" stroke="none" />
						<circle cx="15" cy="11.5" r=".8" fill="currentColor" stroke="none" />
					</svg>
				</span>
				<div class={stylex.attrs(styles.copy).class}>
					<h2 class={stylex.attrs(styles.sectionTitle).class}>Agent bridge</h2>
					<p class={stylex.attrs(styles.sectionDescription).class}>Connect an AI agent on this device while TaxMate is open.</p>
				</div>
				{@render agentBridgeControl()}
			</div>
			<div class={stylex.attrs(styles.agentSetup).class}>
				<Menu
					label="Connect an agent"
					align="left"
					disabled={agentBridgePending || clientConnecting || agentSetupCopy?.status === 'copying'}
					triggerClass="agent-connect-trigger"
					panelClass="agent-connect-menu"
				>
					{#snippet trigger()}
						Connect an agent
						<ChevronDown size={14} aria-hidden="true" />
					{/snippet}
					{#snippet content({ close })}
						{#each agentClientOptions as { client, label, icon: Icon } (client)}
							<MenuItem
								variant="ghost"
								size="compact"
								class="agent-connect-action"
								data-agent-confirm="connect-agent"
								onSelect={(event, details) => selectAgentMenuItem(event, details, close, client)}
							>
								<span class="agent-menu-icon" aria-hidden="true">
									<Icon />
								</span>
								<span class="agent-menu-label">{label}</span>
							</MenuItem>
						{/each}
						<MenuSeparator class="agent-menu-separator" />
						<MenuItem
							variant="ghost"
							size="compact"
							class="agent-connect-action"
							data-agent-confirm="connect-agent"
							onSelect={(event, details) => selectAgentMenuItem(event, details, close, 'clipboard')}
						>
							<Copy size={16} color="currentColor" aria-hidden="true" />
							Copy MCP configuration
						</MenuItem>
						{#if agentBridge?.mcp_url}
							<MenuItem
								variant="ghost"
								size="compact"
								class="agent-connect-action"
								data-agent-confirm="copy-agent-setup"
								onSelect={(event, details) => selectAgentMenuItem(event, details, close, 'token')}
							>
								<Key size={16} color="currentColor" aria-hidden="true" />
								Copy access token
							</MenuItem>
						{/if}
					{/snippet}
				</Menu>
				{#if agentBridge.mcp_url}
					<div class={stylex.attrs(styles.agentHttpSetup).class}>
						<h3 class={stylex.attrs(styles.settingLabel).class}>HTTP server URL</h3>
						<div class={stylex.attrs(styles.agentEndpoint).class}>
							<code class={stylex.attrs(styles.agentServerUrl).class}>{agentBridge.mcp_url}</code>
							<Tooltip label="Copy server URL with access token">
								<Button
									variant="ghost"
									size="icon"
									class={stylex.attrs(styles.agentCopyIcon).class}
									aria-label="Copy server URL"
									aria-describedby="agent-url-hint"
									disabled={agentSetupCopyDisabled}
									data-agent-confirm="copy-agent-setup"
									onclick={() => void copyAgentSetup('url')}
								>
									<Copy size={16} color="currentColor" aria-hidden="true" />
								</Button>
							</Tooltip>
						</div>
						<p id="agent-url-hint" class={stylex.attrs(styles.settingDescription).class}>
							The copied URL includes its access token.
						</p>
					</div>
				{:else if agentBridge.enabled && !agentBridge.error && !agentBridgeError}
					<p role="status" class={stylex.attrs(styles.logStatus).class}>The HTTP MCP server is unavailable.</p>
				{/if}
			</div>
			{#if clientConnecting}
				<p role="status" class={stylex.attrs(styles.logStatus).class}>Waiting for setup…</p>
			{:else if agentSetupNotice}
				<p role="status" class={stylex.attrs(styles.logStatus).class}>{agentSetupNotice}</p>
			{:else if agentSetupError}
				<ErrorState variant="inline" description={agentSetupError} />
			{/if}
			{#if agentSetupCopy?.status === 'copied'}
				<p role="status" class={stylex.attrs(styles.logStatus).class}>
					{agentSetupCopy.item === 'url' ? 'Server URL copied.' : 'Access token copied.'}
				</p>
			{:else if agentSetupCopy?.status === 'error'}
				<ErrorState variant="inline" description={`Could not copy the ${agentSetupCopy.item === 'url' ? 'server URL' : 'access token'}. Try again.`} />
			{/if}
			{#if agentBridgeError || agentBridge.error}
				<ErrorState variant="inline" description={agentBridgeError || agentBridge.error} />
			{/if}
		</Card>
	{/if}

	<Card variant="panel" padding="lg" class={stylex.attrs(styles.card).class}>
		{@render sectionTitle('About', 'App information and references.', InfoCircle)}

		<img class="about-logo" src="/brand/taxmate-logo.png" alt="TaxMate logo" width="80" height="80" />

		<div class={stylex.attrs(styles.aboutGrid).class}>
			<div class={stylex.attrs(styles.aboutRow).class}>
				<span class={stylex.attrs(styles.aboutLabel).class}>Application</span>
				<p class={stylex.attrs(styles.applicationValue).class}>TaxMate PH</p>
			</div>
			<div class={stylex.attrs(styles.aboutRow).class}>
				<span class={stylex.attrs(styles.aboutLabel).class}>Version</span>
				<p class={stylex.attrs(styles.versionValue).class}>v{appVersion}</p>
			</div>
		</div>

		<p class={stylex.attrs(styles.aboutDescription).class}>
			TaxMate PH is a cross-platform app for Philippine BIR tools. Not an official BIR application.
		</p>

		<div class={stylex.attrs(styles.links).class}>
			<Button size="sm" variant="secondary" onclick={() => termsOpen = true}>Terms and Conditions</Button>
			{#each birLinks as link (link.href)}
				<a
					href={link.href}
					target="_blank"
					rel="noreferrer"
					class={stylex.attrs(styles.externalLink).class}
				>
					{link.label}
				</a>
			{/each}
		</div>

		<section class="about-author" aria-labelledby="about-author-title">
			<img class="author-logo" src="/brand/accountech-logo.png" alt="AccounTech logo" width="48" height="48" />
			<div>
				<h3 id="about-author-title" class={stylex.attrs(styles.subsectionTitle).class}>About the author</h3>
				<p class={stylex.attrs(styles.sectionDescription).class}>
					TaxMate PH was created and is brought to you by
					<a
						href="https://accountech.dev/"
						target="_blank"
						rel="noreferrer"
						class={stylex.attrs(styles.externalLink).class}>AccounTech</a>.
				The team also created
					<a
						href="https://libro-app.com/"
						target="_blank"
						rel="noreferrer"
						class={stylex.attrs(styles.externalLink).class}>Libro</a>, the Philippine bookkeeping app founded by AccounTech owner and CEO Ogie Galicia.
				</p>
			</div>
		</section>

		<section class="about-support" aria-labelledby="about-support-title">
			<h3 id="about-support-title" class={stylex.attrs(styles.subsectionTitle).class}>
				Bug reports and questions
			</h3>
			<p class={stylex.attrs(styles.sectionDescription).class}>
				Report a bug or ask a question on
				<a
					href="https://github.com/accntech/taxmate-ph/issues"
					target="_blank"
					rel="noreferrer"
					class={stylex.attrs(styles.externalLink).class}
				>GitHub Issues</a>.
				If you don’t have a GitHub account, email
				<a
					href="mailto:accntech.dev@gmail.com"
					target="_blank"
					rel="noreferrer"
					class={stylex.attrs(styles.externalLink).class}
				>accntech.dev@gmail.com</a>.
			</p>
		</section>
	</Card>
</Page>

<TermsDialog review bind:open={termsOpen} />

<Dialog
	bind:open={resetOpen}
	size="sm"
	title="Reset preferences?"
	description="Theme, sidebar, sending settings, and default values return to their originals. Taxpayer records are not affected."
	closedByBackdrop={!resetting}
	closedByEscape={!resetting}
>
	{#if resetError}
		<ErrorState variant="inline" description={resetError} />
	{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={resetting} onclick={() => (resetOpen = false)}>Cancel</Button>
		<Button variant="danger" disabled={resetting} onclick={confirmReset}>{resetting ? 'Resetting…' : 'Reset'}</Button>
	{/snippet}
</Dialog>

<Dialog
	bind:open={clearLogOpen}
	size="sm"
	title="Clear submission log?"
	description="Permanently delete all submission log entries on this device. Your saved returns and filing records will be kept."
	closedByBackdrop={!logClearing}
	closedByEscape={!logClearing}
>
	{#if clearLogError}
		<ErrorState variant="inline" description={clearLogError} />
	{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={logClearing} onclick={() => (clearLogOpen = false)}>Cancel</Button>
		<Button variant="danger" data-agent-confirm="delete" disabled={logClearing} onclick={confirmClearLog}>
			{logClearing ? 'Clearing…' : 'Clear log'}
		</Button>
	{/snippet}
</Dialog>

<style>
	:global(.settings-page) {
		grid-template-columns: minmax(0, min(100%, var(--container-4xl)));
		justify-content: center;
	}

	:global(.menu-trigger.agent-connect-trigger) {
		min-block-size: var(--control-height-md, 2.125rem);
		padding-inline: .75rem;
		font-size: .875rem;
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-fg);
	}

	:global(.menu-trigger.agent-connect-trigger:hover) {
		background: var(--accent-hover);
	}

	:global(.menu-trigger.agent-connect-trigger:active) {
		scale: 1;
		background: color-mix(in oklch, var(--accent-hover) 94%, var(--accent-fg));
	}

	:global(.menu-panel.agent-connect-menu) {
		inline-size: 14.5rem;
		max-inline-size: calc(100vw - 1rem);
	}

	:global(.sdk-menu-panel.agent-connect-menu) {
		transform-origin: left top;
	}

	:global(.sdk-menu-panel.agent-connect-menu[data-side='top']) {
		transform-origin: left bottom;
	}

	:global(.agent-connect-menu .agent-connect-action[data-button-size='compact']) {
		inline-size: 100%;
		min-height: 32px;
		justify-content: flex-start;
		gap: .5rem;
		padding-inline: .625rem;
	}

	.agent-menu-icon {
		display: grid;
		flex: none;
		inline-size: 1rem;
		block-size: 1rem;
		place-items: center;
	}

	.agent-menu-icon :global(svg) {
		inline-size: 100%;
		block-size: 100%;
	}

	.agent-menu-label {
		white-space: nowrap;
		text-align: start;
	}

	:global(.agent-connect-menu .agent-menu-separator) {
		margin: .25rem;
		border-block-start: 1px solid var(--border-soft);
	}

	:global(.submission-settings) {
		container: submission-settings / inline-size;
		min-width: 0;
	}

	.submission-group {
		display: grid;
		gap: .75rem;
		padding-block: 1.125rem;
		border-bottom: 1px solid var(--border-soft);
	}

	.storage-backup-row {
		display: grid;
		gap: .75rem;
		padding-block: 1rem;
		border-bottom: 1px solid var(--border-soft);
	}

	.submission-heading {
		display: grid;
		gap: .25rem;
	}

	.submission-form-body,
	.submission-fields {
		display: grid;
		min-width: 0;
		gap: .875rem;
	}

	.submission-fields {
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
	}

	.submission-note {
		font-size: .8125rem;
		line-height: 1.25rem;
		color: var(--fg-muted);
	}

	.dispatcher-version {
		min-inline-size: 0;
		max-inline-size: 13rem;
	}

	.dispatcher-version :global([data-slot='form-item']) {
		grid-template-columns: minmax(0, 1fr);
	}

	.sending-option {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: start;
		align-self: stretch;
		gap: .625rem;
		padding: .75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-input);
		cursor: pointer;
	}

	.sending-option:hover {
		border-color: var(--fg-muted);
	}

	.sending-option:has(input:checked) {
		border-color: var(--accent);
		background: var(--accent-soft);
	}

	.sending-option:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}

	.sending-option input {
		margin-block-start: .125rem;
	}

	.sending-icon {
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: var(--radius-sm);
		background: var(--bg-elev-2);
		color: var(--fg-muted);
	}

	.sending-option:has(input:checked) .sending-icon {
		background: var(--bg-elev);
		color: var(--accent);
	}

	.sending-copy {
		display: grid;
		gap: .125rem;
	}

	.sending-name {
		font-size: .875rem;
		font-weight: 600;
		line-height: 1.25rem;
		color: var(--fg);
	}

	.sending-description {
		font-size: .8125rem;
		line-height: 1.125rem;
		color: var(--fg-muted);
	}

	.submission-history {
		padding-top: 1.125rem;
	}

	.submission-history-heading,
	.submission-log-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: .625rem 1rem;
	}

	.submission-log {
		min-width: 0;
		margin-top: .875rem;
		padding: .875rem;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-md);
		background: var(--bg-input);
	}

	@container submission-settings (width >= 32rem) {
		.submission-fields {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@container submission-settings (width >= 43rem) {
		.dispatcher-fields {
			grid-template-columns: repeat(2, minmax(0, 1fr)) 11rem;
		}
	}

	:global(.settings-switch) {
		display: grid;
		place-items: center;
		inline-size: 2.75rem;
		block-size: 2.75rem;
		border: 0;
		padding: 0;
		background: transparent;
		cursor: pointer;
	}
	:global(.settings-switch):disabled {
		cursor: wait;
		opacity: .65;
	}
	.settings-switch-track {
		--switch-thumb-size: 1.125rem;
		--switch-thumb-inset: .1875rem;
		position: relative;
		inline-size: 100%;
		block-size: calc(var(--switch-thumb-size) + 2 * var(--switch-thumb-inset));
		border-radius: 999px;
		background: var(--bg-elev-2);
		box-shadow: inset 0 0 0 1px var(--fg-subtle);
		transition: background-color 150ms ease;
	}
	.settings-switch-track :global(.settings-switch-thumb) {
		position: absolute;
		inset-block-start: var(--switch-thumb-inset);
		inset-inline-start: var(--switch-thumb-inset);
		inline-size: var(--switch-thumb-size);
		block-size: var(--switch-thumb-size);
		border-radius: 50%;
		background: var(--fg-muted);
		transition: inset-inline-start 150ms ease, background-color 150ms ease;
	}
	:global(.settings-switch[aria-checked='true']) .settings-switch-track {
		background: var(--accent);
		box-shadow: none;
	}
	:global(.settings-switch[aria-checked='true']) .settings-switch-track :global(.settings-switch-thumb) {
		background: var(--accent-fg);
		inset-inline-start: calc(100% - var(--switch-thumb-size) - var(--switch-thumb-inset));
	}
	:global(.settings-switch):focus-visible {
		outline: none;
	}
	:global(.settings-switch):focus-visible .settings-switch-track {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}
	@media (prefers-reduced-motion: reduce) {
		.settings-switch-track, .settings-switch-track :global(.settings-switch-thumb) {
			transition: none;
		}
	}

	.about-logo {
		display: block;
		margin-top: 1rem;
		border-radius: .75rem;
		background: #fff;
	}

	.about-author {
		display: flex;
		align-items: flex-start;
		gap: calc(var(--spacing) * 3);
	}

	.about-author,
	.about-support {
		margin-top: calc(var(--spacing) * 4);
		padding-top: calc(var(--spacing) * 4);
		border-top: 1px solid var(--border-soft);
	}

	.author-logo {
		display: block;
		flex-shrink: 0;
	}

	.appearance-section {
		display: grid;
		gap: 1rem;
		min-width: 0;
		padding-block: 1.25rem .25rem;
	}
	.appearance-mode-section {
		margin-top: 1rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--border-soft);
	}
	.appearance-heading { display: grid; gap: .25rem; }
	.appearance-heading h3 { font-size: .875rem; font-weight: 600; color: var(--fg); }
	.appearance-heading p { font-size: .8125rem; line-height: 1.5; color: var(--fg-muted); }
	.palette-picker, .mode-picker {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: .875rem;
		min-width: 0;
		width: 100%;
	}
	.palette-option, .mode-option {
		position: relative;
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-panel);
		background: var(--bg-input);
		cursor: pointer;
	}
	.palette-option:hover, .mode-option:hover { border-color: var(--fg-muted); }
	.palette-option:has(input:checked), .mode-option:has(input:checked) {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
		background: var(--accent-soft);
	}
	:global(html[data-theme='dark']:is([data-palette='teal'], [data-palette='catppuccin'])) :is(.palette-option, .mode-option):has(input:checked) {
		border-color: color-mix(in oklch, var(--accent) 50%, var(--field-border));
		box-shadow: none;
	}
	.palette-option:has(input:focus-visible), .mode-option:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}
	.appearance-radio {
		width: 1rem;
		height: 1rem;
		margin: 0;
		accent-color: var(--accent);
		cursor: pointer;
	}
	.palette-option { display: grid; padding: .5rem .5rem 0; }
	.palette-radio { position: absolute; right: 1rem; bottom: 1.5rem; }
	.palette-details { display: grid; gap: .25rem; padding: .875rem 2rem 1rem .5rem; }
	.palette-name, .mode-name { font-size: .875rem; line-height: 1.25rem; font-weight: 600; color: var(--fg); }
	.palette-description, .mode-description { font-size: .75rem; line-height: 1.25rem; color: var(--fg-muted); }
	.palette-preview {
		display: grid;
		grid-template-columns: 23% 1fr;
		height: 7rem;
		overflow: hidden;
		border: 1px solid var(--preview-border);
		border-radius: var(--radius-md);
		background: var(--preview-bg);
	}
	.preview-rail { display: flex; flex-direction: column; gap: .5rem; padding: .75rem .5rem; background: var(--preview-rail); border-right: 1px solid var(--preview-border); }
	.preview-mark { width: .75rem; height: .75rem; margin-bottom: .375rem; border-radius: .25rem; background: var(--preview-accent); }
	.preview-nav { width: 100%; height: .25rem; border-radius: .125rem; background: var(--preview-line); }
	.preview-nav.selected { height: .5rem; background: var(--preview-accent); opacity: .6; }
	.preview-workspace { min-width: 0; }
	.preview-toolbar { display: flex; align-items: center; justify-content: space-between; height: 1.5rem; padding-inline: .625rem; border-bottom: 1px solid var(--preview-border); background: var(--preview-surface); }
	.preview-toolbar span:first-child { width: 34%; height: .25rem; border-radius: .125rem; background: var(--preview-line); }
	.preview-toolbar span:last-child { width: .5rem; height: .5rem; border-radius: 50%; background: var(--preview-accent); }
	.preview-content { display: grid; gap: .4rem; padding: .75rem; }
	.preview-heading { width: 45%; height: .35rem; border-radius: .125rem; background: var(--preview-accent); }
	.preview-line { width: 72%; height: .2rem; border-radius: .125rem; background: var(--preview-line); }
	.preview-panel { display: grid; gap: .3rem; padding: .5rem; border: 1px solid var(--preview-border); border-radius: .25rem; background: var(--preview-surface); }
	.preview-panel span { height: .2rem; background: var(--preview-line); border-radius: .125rem; }
	.preview-panel span:last-child { width: 68%; }
	[data-palette='ebirforms'] {
		--preview-bg: linear-gradient(180deg, #a6c8ee, #e0f6fc 30%, #ffffff 50%, #fde1e5 70%, #f2aeba);
		--preview-rail: #f1f8fc; --preview-surface: #ffffff; --preview-border: #bfd2e5; --preview-line: #c6d5e5; --preview-accent: #2269b5;
	}
	[data-palette='teal'] {
		--preview-bg: #f5f7f3; --preview-rail: #edf2ea; --preview-surface: #ffffff; --preview-border: #d7e0d1; --preview-line: #c6d5c5; --preview-accent: #00796b;
	}
	[data-palette='catppuccin'] {
		--preview-bg: #eff1f5; --preview-rail: #e6e9ef; --preview-surface: #ffffff; --preview-border: #ccd0da; --preview-line: #ccd0da; --preview-accent: #8839ef;
	}
	[data-mode='dark'] {
		--preview-line: var(--preview-border);
		--preview-rail: var(--preview-bg);
	}
	[data-palette='ebirforms'][data-mode='dark'] {
		--preview-bg: var(--dark-ebirforms-bg);
		--preview-surface: var(--dark-ebirforms-panel);
		--preview-accent: var(--dark-ebirforms-accent);
		--preview-border: var(--dark-ebirforms-border);
	}
	[data-palette='teal'][data-mode='dark'] {
		--preview-bg: var(--dark-teal-bg);
		--preview-surface: var(--dark-teal-panel);
		--preview-accent: var(--dark-teal-accent);
		--preview-border: var(--dark-teal-border);
	}
	[data-palette='catppuccin'][data-mode='dark'] {
		--preview-bg: var(--dark-catppuccin-bg);
		--preview-surface: var(--dark-catppuccin-panel);
		--preview-accent: var(--dark-catppuccin-accent);
		--preview-border: var(--dark-catppuccin-border);
	}
	.mode-option { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: .75rem; padding: 1rem; }
	.mode-icon { display: flex; color: var(--fg-muted); }
	.mode-option:has(input:checked) .mode-icon { color: var(--accent); }
	.mode-details { display: grid; grid-column: 1 / -1; gap: .125rem; }
	.appearance-note { margin-top: -.25rem; font-size: .75rem; line-height: 1.25rem; color: var(--fg-muted); }
	@media (width <= 30rem) {
		.palette-picker, .mode-picker { grid-template-columns: minmax(0, 1fr); gap: .625rem; }
		.palette-option { grid-template-columns: 6rem 1fr; align-items: center; padding: .5rem; }
		.palette-preview { height: 5rem; }
		.preview-rail { padding: .5rem .25rem; gap: .375rem; }
		.preview-mark { width: .5rem; height: .5rem; margin-bottom: .25rem; }
		.preview-toolbar { height: 1.125rem; padding-inline: .375rem; }
		.preview-content { padding: .5rem .375rem; gap: .3rem; }
		.preview-panel { padding: .375rem; gap: .2rem; }
		.palette-details { padding: .5rem 1.5rem .5rem .75rem; }
		.palette-radio { right: .75rem; bottom: auto; top: calc(50% - .5rem); }
		.mode-option { grid-template-columns: auto 1fr auto; gap: .875rem; padding: .875rem 1rem; }
		.mode-details { grid-column: 2; grid-row: 1; }
		.mode-option input { grid-column: 3; grid-row: 1; }
	}
</style>

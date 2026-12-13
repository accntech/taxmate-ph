import { expect, type Locator, type Page } from '@playwright/test';
import type { TaxpayerProfileInput } from '../../src/lib/profiles/profile';
import type { CreatedReturn, CreatedReturnsData } from '../../src/lib/ebirforms/created-returns';

export const taxpayerId = '0012345630008';
export const formPath = `/ebirforms/taxpayers/${taxpayerId}/forms/1601EQ?return=review-return`;
export const captureTestPdfs = process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1';

export async function seedFiledWithholdingReturn(page: Page, tin: string, branch: string) {
	await page.evaluate(({ tin, branch }) => {
		const key = 'ebirforms-created-returns-v1';
		const data: CreatedReturnsData = JSON.parse(localStorage.getItem(key) ?? 'null')
			?? { version: 1, returns: [], archivedTaxpayerIds: [] };
		data.externalFilings = [...(data.externalFilings ?? []), {
			id: 'fixture-1601eq', workingCopyId: 'fixture-return', previousUpdatedAt: 1767225599000,
			formCode: '1601EQ', returnPeriod: '2026Q1', amended: false, submittedAt: 1775001600000,
			source: 'external', channel: 'legacy-ebirforms', tin, branch
		}];
		localStorage.setItem(key, JSON.stringify(data));
	}, { tin, branch });
}

export async function returnRowMenuItem(scope: Page | Locator, name = /^Edit BIR Form /) {
	const menuName = new RegExp(name.source.replace(/(?:Edit|View) BIR Form/, 'More actions for BIR Form'), name.flags);
	const trigger = scope.getByRole('button', { name: menuName });
	await expect(trigger).toBeVisible({ timeout: 15_000 });
	if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
	return scope.getByRole('menu', { name: menuName }).getByRole('menuitem', { name });
}

export async function openSavedReturn(scope: Page | Locator, name?: RegExp) {
	await (await returnRowMenuItem(scope, name)).click();
}

export async function openDesignSystemFixture(page: Page) {
	await page.goto('/');
	await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
	await page.evaluate(async () => {
		const fixtureModule = '/src/tests/fixtures/mount-design-system.ts';
		(await import(/* @vite-ignore */ fixtureModule)).mountDesignSystem();
	});
}

export async function goToReturnPage(page: Page, target: number) {
	const pager = page.getByRole('navigation', { name: 'Return pages' });
	const current = pager.locator('[aria-current="page"]');
	const targetButton = pager.getByRole('button', { name: `Page ${target}`, exact: true });
	let index = Number(await current.textContent());
	while (index !== target) {
		const direction = target > index ? 1 : -1;
		if (await targetButton.isVisible()) {
			await targetButton.click();
			index = target;
		} else {
			await pager.getByRole('button', { name: direction === 1 ? 'Next page' : 'Previous page' }).click();
			index += direction;
		}
		await expect(current).toHaveText(String(index));
	}
}

/** Isolated browser data: native calls never reach the user's saved profiles. */
export async function seedWorkspace(page: Page, theme = 'light', profileState: 'loaded' | 'empty' | 'error' | 'error-once' = 'loaded', profileOverrides: Partial<TaxpayerProfileInput> = {}, returns?: CreatedReturn[], options: { persistProfile?: boolean; persistReturns?: boolean; uiAgent?: boolean; defaultReturnValues?: CreatedReturn['values'] } = {}) {
	await page.addInitScript(({ taxpayerId, theme, profileState, profileOverrides, returns, persistProfile, persistReturns, uiAgent, defaultReturnValues }) => {
		localStorage.setItem('taxmate-ph-theme', theme);
		const profile = {
			id: taxpayerId, tin1: '001', tin2: '234', tin3: '563', branchCode: '0008',
			rdoCode: '040', taxpayerName: 'Example Services Corporation',
			address: '123 Example Street', address2: 'Example City', zipCode: '0123',
			contactNumber: '09171234567', category: 'P', email: 'example@example.com', ...profileOverrides
		};
		const values = {
			'frm1601EQ:txtTIN1': profile.tin1, 'frm1601EQ:txtTIN2': profile.tin2,
			'frm1601EQ:txtTIN3': profile.tin3, 'frm1601EQ:txtBranchCode': profile.branchCode,
			'frm1601EQ:txtRDOCode': profile.rdoCode, 'frm1601EQ:txtTaxpayerName': profile.taxpayerName,
			'frm1601EQ:txtAddress': profile.address, 'frm1601EQ:txtAddress2': profile.address2,
			'frm1601EQ:txtZipCode': profile.zipCode, 'frm1601EQ:txtTelNum': profile.contactNumber,
			'frm1601EQ:optCategory': 'P', txtEmail: profile.email,
			'frm1601EQ:txtYear': '2026', 'frm1601EQ:optQuarter': 'Q2',
			'frm1601EQ:optAmendedReturn': 'N', 'frm1601EQ:optTaxesWithheld': 'Y',
			'frm1601EQ:txtSheetsAttached': '0', 'frm1601EQ:txtATC13': 'WI120',
			'frm1601EQ:txtTaxBase13': '100000', 'frm1601EQ:txtRemittanceFirstMonth': '1234.56',
			...defaultReturnValues
		};
		if (!persistReturns || !localStorage.getItem('ebirforms-created-returns-v1')) {
			localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
				version: 1, archivedTaxpayerIds: [], returns: returns ?? [{
					id: 'review-return', taxpayerId, formCode: '1601EQ', returnPeriod: '2026Q2',
					status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values
				}]
			}));
		}
		let profileLoadAttempts = 0;
		let agentListener: ((event: unknown) => unknown) | undefined;
		let pairingListener: ((event: unknown) => unknown) | undefined;
		let syncListener: ((event: unknown) => unknown) | undefined;
		let closeListener: ((event: unknown) => unknown) | undefined;
		const callbacks: Array<(event: unknown) => unknown> = [];
		let agentReply: ((response: unknown) => void) | undefined;
		if (uiAgent) {
			Object.assign(window, {
				isTauri: true,
				sendUiAgentRequest: (request: unknown, session?: string) => new Promise(resolve => {
					agentReply = resolve;
					agentListener?.({ payload: { id: 'test-request', session, request } });
				})
			});
			Object.assign(window, {
				emitPairingChange: () => pairingListener?.({ id: 4, event: 'taxmate-pairing-changed', payload: null }),
				emitSyncChange: () => syncListener?.({ id: 3, event: 'taxmate-sync-changed', payload: null }),
				requestTestWindowClose: () => closeListener?.({ id: 2, event: 'tauri://close-requested' }),
				__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (event: string) => {
					if (event === 'taxmate-pairing-changed') pairingListener = undefined;
					if (event === 'taxmate-sync-changed') syncListener = undefined;
					if (event === 'tauri://close-requested') closeListener = undefined;
				} }
			});
			Object.defineProperty(window, 'uiAgentReady', { get: () => !!agentListener });
		}
		Object.assign(window, { __TAURI_INTERNALS__: {
			...(uiAgent && { metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } } }),
			...(uiAgent && { transformCallback: (callback: (event: unknown) => unknown) => callbacks.push(callback) - 1 }),
			invoke: async (command: string, args?: { profile?: typeof profile; data?: unknown; record?: CreatedReturn; event?: string; handler?: number; response?: unknown; taxpayerId?: string; confirmedIds?: string[] }) => {
				if (uiAgent && command === 'desktop_platform') return 'browser';
				if (uiAgent && ['load_app_settings', 'save_app_setting', 'patch_operational_preferences'].includes(command)) {
					const settingsKey = 'taxmate-test-native-settings';
					const raw = sessionStorage.getItem(settingsKey);
					const values = JSON.parse(raw ?? '{}') as Record<string, string>;
					if (command === 'load_app_settings') {
						if (raw !== null) return values;
						const legacy = Reflect.get(args ?? {}, 'legacy');
						if (legacy === null) return null;
						const settings = Object.fromEntries(Object.entries(legacy).filter(([key]) =>
							key === 'taxmate-ph-prefs' || /^(?:taxmate|pcsti)-print-settings(?:$|:)/.test(key)));
						sessionStorage.setItem(settingsKey, JSON.stringify(settings));
						return settings;
					}
					if (command === 'patch_operational_preferences') {
						const prefs = { ...JSON.parse(values['taxmate-ph-prefs'] ?? '{}'), ...Reflect.get(args ?? {}, 'patch') };
						values['taxmate-ph-prefs'] = JSON.stringify(prefs);
						sessionStorage.setItem(settingsKey, JSON.stringify(values));
						return values['taxmate-ph-prefs'];
					}
					const key = Reflect.get(args ?? {}, 'key') as string;
					const value = Reflect.get(args ?? {}, 'value') as string | null;
					if (value === null) delete values[key];
					else values[key] = value;
					sessionStorage.setItem(settingsKey, JSON.stringify(values));
					return;
				}
				if (command === 'taxmate_ui_agent_enabled') return !!uiAgent;
			if (uiAgent && command === 'taxmate_ui_agent_status') {
				const enabled = sessionStorage.getItem('taxmate-test-agent-enabled') === 'true';
				return { enabled, running: enabled, mcp_url: enabled ? 'http://127.0.0.1:42171/mcp' : null };
			}
			if (uiAgent && command === 'taxmate_ui_agent_set_enabled') {
				const enabled = Reflect.get(args ?? {}, 'enabled') === true;
				sessionStorage.setItem('taxmate-test-agent-enabled', String(enabled));
				return { enabled, running: enabled, mcp_url: enabled ? 'http://127.0.0.1:42171/mcp' : null };
			}
				if (uiAgent && command === 'taxmate_ui_agent_copy_access_token') {
					Reflect.set(window, 'agentTokenCopyCount', (Reflect.get(window, 'agentTokenCopyCount') ?? 0) + 1);
					if (Reflect.get(window, 'failAgentTokenCopy')) throw 'Clipboard unavailable';
					return;
				}
				if (uiAgent && command === 'plugin:event|listen' && args?.event === 'taxmate-pairing-changed' && args.handler !== undefined) {
					pairingListener = callbacks[args.handler];
					return 4;
				}
				if (uiAgent && command === 'plugin:event|listen' && args?.event === 'taxmate-sync-changed' && args.handler !== undefined) {
					syncListener = callbacks[args.handler];
					return 3;
				}
				if (uiAgent && command === 'plugin:event|listen' && args?.event === 'taxmate-ui-agent-request' && args.handler !== undefined) {
					agentListener = callbacks[args.handler];
					return 1;
				}
				if (uiAgent && command === 'plugin:event|listen' && args?.event === 'tauri://close-requested' && args.handler !== undefined) {
				closeListener = callbacks[args.handler];
				return 2;
			}
			if (uiAgent && command === 'plugin:event|unlisten') return;
			if (uiAgent && command === 'plugin:window|destroy') { Reflect.set(window, 'testWindowClosed', true); return; }
			if (uiAgent && command === 'taxmate_ui_agent_reply') { agentReply?.(args?.response); return; }
				if (command === 'load_working_returns') return JSON.parse(localStorage.getItem('ebirforms-created-returns-v1') || 'null');
				if (command === 'load_filing_checklist') {
					const revision = localStorage.getItem(`taxmate.filing-checklist.v1.${args?.taxpayerId}`) ?? 'null';
					return { data: JSON.parse(revision), revision };
				}
				if (command === 'query_filing_history') return [];
				if (command === 'save_working_returns') { localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify(args?.data)); return; }
				if (command === 'save_working_return') {
					const record = args?.record;
					if (!record) throw new Error('Missing working return.');
					const key = 'ebirforms-created-returns-v1';
					const data: CreatedReturnsData = JSON.parse(localStorage.getItem(key) ?? 'null')
						?? { version: 1, returns: [], archivedTaxpayerIds: [] };
					const index = data.returns.findIndex(item => item.id === record.id);
					if (index < 0) data.returns.push(record);
					else data.returns[index] = record;
					localStorage.setItem(key, JSON.stringify(data));
					return;
				}
				if (command === 'delete_draft_working_returns') {
					if (!args?.taxpayerId || !args.confirmedIds) throw new Error('Missing draft deletion scope.');
					const modulePath = '/src/lib/ebirforms/created-returns.ts';
					const { deleteStoredDrafts } = await import(/* @vite-ignore */ modulePath);
					return deleteStoredDrafts(args.taxpayerId, args.confirmedIds);
				}
				if (command === 'device_sync_records') return {
					connected: false, synced: false, profiles: 0, drafts: 0, skipped: 0, sent: 0, received: 0,
					pending: 0, reviews: [], jobs: [], warn: false, revision: 0
				};
				if (command === 'submit_return') return { status: 'drafted', finalFlag: '2', savePath: 'test.xml', sendPath: '', message: 'Package prepared locally.' };
				if (command === 'list_taxpayer_profiles') {
					profileLoadAttempts += 1;
					if (profileState === 'error' || (profileState === 'error-once' && profileLoadAttempts === 1)) {
						throw new Error('Disk unavailable for review');
					}
					const saved = persistProfile && sessionStorage.getItem('ebirforms-test-profile');
					if (saved) return [JSON.parse(saved)];
					return profileState === 'empty' ? [] : [profile];
				}
				if (command === 'list_submitted_returns') return [];
				if (command === 'save_taxpayer_profile') {
					if (persistProfile && args?.profile) sessionStorage.setItem('ebirforms-test-profile', JSON.stringify(args.profile));
					return { profile: args?.profile, path: 'test-profile.xml' };
				}
				if (command === 'delete_taxpayer_profile') return undefined;
				throw new Error(`Unexpected native command in browser review: ${command}`);
			}
		} });
	}, { taxpayerId, theme, profileState, profileOverrides, returns, ...options });
}

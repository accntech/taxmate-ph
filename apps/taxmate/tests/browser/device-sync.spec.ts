import makeQr from 'qrcode-generator';
import { expect, test, type Page } from '@playwright/test';
import type { DeviceSyncConnection } from '../../src/lib/tauri/device-sync';
import { seedWorkspace, taxpayerId } from './fixtures';

async function pairingChanged(page: Page, key: string, value: boolean) {
	await page.evaluate(({ key, value }) => {
		Reflect.set(window, key, value);
		Reflect.get(window, 'emitPairingChange')();
	}, { key, value });
}

test('nearby discovery stays idle, coalesces changes and stops listening on close', async ({ page }) => {
	await page.clock.install();
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let calls = 0;
		let visible = false;
		native.invoke = async (command: string, args: { action?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'advertise') visible = true;
			const peers = Reflect.get(window, 'nearby') ? [{ id: 'peer', label: 'Office Laptop' }] : [];
			if (args.action === 'status') {
				Reflect.set(window, 'statusCalls', ++calls);
				if (calls === 2) await new Promise<void>(resolve => Reflect.set(window, 'finishStatus', resolve));
			}
			return {
				phase: 'idle', peers, trusted: [], label: visible ? 'TaxMate 123ABC' : null,
				visibilityRemaining: visible ? 90 : null
			};
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByRole('button', { name: 'Find nearby devices' }).click();
	await expect(page.getByText(/No devices found/)).toBeVisible();
	const calls = () => page.evaluate(() => Reflect.get(window, 'statusCalls') ?? 0);
	await page.clock.runFor(3_000);
	expect(await calls()).toBe(0);
	await page.getByRole('button', { name: 'Make discoverable' }).click();
	await expect(page.getByText('Visibility ends in 90 s.')).toBeVisible();
	await page.clock.runFor(2_000);
	await expect(page.getByText('Visibility ends in 88 s.')).toBeVisible();
	expect(await calls()).toBe(0);
	const select = page.getByRole('button', { name: 'Select Office Laptop' });
	await pairingChanged(page, 'nearby', true);
	await expect(select).toBeVisible();
	await pairingChanged(page, 'nearby', true);
	await expect.poll(calls).toBe(2);
	await page.evaluate(() => {
		Reflect.set(window, 'nearby', false);
		for (let i = 0; i < 10; i++) Reflect.get(window, 'emitPairingChange')();
		Reflect.get(window, 'finishStatus')();
	});
	await expect(select).toBeHidden();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toBeHidden();
	await pairingChanged(page, 'nearby', true);
	await page.clock.runFor(2_000);
	expect(await calls()).toBe(3);
});

test('a change during opening survives a transient status failure and resume catches missed changes', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let reads = 0;
		native.invoke = async (command: string, args: { action?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'open') Reflect.get(window, 'emitPairingChange')();
			if (args.action === 'status' && ++reads === 1) throw 'Temporary read failure';
			return {
				phase: 'idle', trusted: [],
				peers: reads === 2 ? [{ id: 'peer', label: 'Office Laptop' }] : []
			};
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByRole('button', { name: 'Find nearby devices' }).click();
	await expect(page.getByRole('button', { name: 'Select Office Laptop' })).toBeVisible();
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await expect(page.getByText(/No devices found/)).toBeVisible();
	await expect(page.getByText('Temporary read failure')).toBeHidden();
});

test('requests nearby sync after comparing codes and finishes when the other device accepts', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const peer = { id: 'nearby-device', label: 'Office Laptop' };
		let phase = 'idle';
		native.invoke = (command: string, args: { action?: string; id?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'pair' && args.id === peer.id) phase = 'confirm';
			if (args.action === 'confirm' && args.id === 'test-session') phase = 'waiting';
			if (args.action === 'status' && phase === 'waiting' && Reflect.get(window, 'syncPeerConfirmed')) phase = 'connected';
			if (args.action === 'disconnect' && args.id === 'test-session') phase = 'idle';
			return Promise.resolve({
				phase, requesting: true, peers: [peer], trusted: phase === 'connected' ? [peer] : [],
				label: null, peer: phase === 'idle' ? null : peer.label,
				code: phase === 'confirm' || phase === 'waiting' ? '042719' : null,
				session: phase === 'idle' ? null : 'test-session', error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByRole('button', { name: 'Find nearby devices' }).click();
	await page.getByRole('button', { name: 'Select Office Laptop' }).click();
	const dialog = page.getByRole('dialog', { name: 'Sync devices' });
	await expect(dialog.getByText('042 719')).toHaveAttribute('data-agent-hidden', '');
	await dialog.getByText('What syncs', { exact: true }).click();
	await expect(dialog.getByText(/filing checklists, supported saved drafts/)).toBeVisible();
	const request = dialog.getByRole('button', { name: 'Request sync' });
	await request.dispatchEvent('click');
	await expect(request).toBeVisible();
	await request.click();
	await expect(dialog.getByText('Waiting for the other device to accept.')).toBeVisible();
	await expect(dialog.getByText('042 719')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Accept and sync' })).toBeHidden();
	await expect(dialog.getByText('Connected to Office Laptop.')).toBeHidden();
	await pairingChanged(page, 'syncPeerConfirmed', true);
	await expect(dialog.getByText('Connected to Office Laptop.')).toBeVisible();
	await dialog.getByRole('button', { name: 'Disconnect' }).click();
	await expect(dialog.getByText('Connected to Office Laptop.')).toBeHidden();
});

test('accepts a nearby request on the receiving device after the requester sends it', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let phase = 'idle';
		native.invoke = (command: string, args: { action?: string; id?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'advertise') phase = 'waiting';
			if (args.action === 'status' && phase === 'waiting' && Reflect.get(window, 'syncRequested')) phase = 'confirm';
			if (args.action === 'confirm' && args.id === 'received-session') phase = 'connected';
			return Promise.resolve({
				phase, requesting: false, peers: [], trusted: [], label: null, peer: 'Android Phone',
				code: phase === 'waiting' || phase === 'confirm' ? '042719' : null,
				session: phase === 'idle' ? null : 'received-session', error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByRole('button', { name: 'Find nearby devices' }).click();
	await page.getByRole('button', { name: 'Make discoverable' }).click();
	await expect(page.getByText('042 719')).toBeVisible();
	const accept = page.getByRole('button', { name: 'Accept and sync' });
	await expect(accept).toBeHidden();
	await pairingChanged(page, 'syncRequested', true);
	await accept.click();
	await expect(page.getByText('Connected to Android Phone.')).toBeVisible();
});

test('shows automatic reconnect and can stop retries or close the dialog', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let phase = 'idle';
		native.invoke = (command: string, args: { action?: string; id?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'reconnect') phase = 'connected';
			if (args.action === 'status' && Reflect.get(window, 'syncInterrupted') && phase === 'connected') phase = 'reconnecting';
			if (args.action === 'status' && !Reflect.get(window, 'syncInterrupted') && phase === 'reconnecting') phase = 'connected';
			if (args.action === 'disconnect' && args.id === 'trusted-session') phase = 'idle';
			if (args.action === 'close') Reflect.set(window, 'syncDiscoveryClosed', true);
			return Promise.resolve({
				phase, peers: [{ id: 'nearby', label: 'TaxMate 8193' }], trusted: [{ id: 'trusted-peer', label: 'Android Phone' }],
				label: null, peer: 'Android Phone', code: null, session: 'trusted-session', error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	const dialog = page.getByRole('dialog', { name: 'Sync devices' });
	const connect = dialog.getByRole('button', { name: 'Connect to Android Phone' });
	const stop = dialog.getByRole('button', { name: 'Stop reconnecting' });
	const connected = dialog.getByText('Connected to Android Phone.');
	await connect.click();
	await expect(connected).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Accept and sync' })).toBeHidden();
	await pairingChanged(page, 'syncInterrupted', true);
	await expect(dialog.getByText('Reconnecting to Android Phone…')).toBeVisible();
	await pairingChanged(page, 'syncInterrupted', false);
	await expect(connected).toBeVisible();
	await pairingChanged(page, 'syncInterrupted', true);
	await stop.click();
	await expect(connect).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'syncDiscoveryClosed'))).toBe(true);
});

for (const [width, theme] of [[375, 'dark'], [1366, 'light']] as const) {
	test(`manages independent connections and adds a new peer at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 667 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { uiAgent: true });
		await page.addInitScript(() => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			const laptop: DeviceSyncConnection = { id: 'laptop', peer: 'Office Laptop', session: 'session-a', phase: 'connected' };
			const phone: DeviceSyncConnection = { id: 'phone', peer: 'Office Phone', session: 'session-b', phase: 'connected' };
			const trusted = [{ id: laptop.id, label: laptop.peer }, { id: 'tablet', label: 'Office Tablet' }];
			let connections = [laptop];
			let invitation: string | null = null;
			let approved = false;
			native.invoke = (command: string, args: { action?: string; id?: string }) => {
				if (command === 'device_sync_records') return Promise.resolve({
					connected: connections.length > 0, synced: Boolean(Reflect.get(window, 'allChangesSynced')),
					profiles: 0, drafts: 0, skipped: 0, sent: 0, received: 0, pending: 0,
					reviews: [], jobs: [], warn: false, revision: 0
				});
				if (command !== 'device_sync') return invoke(command, args);
				if (args.action === 'showQr') invitation = 'taxmate-test-invitation';
				if (args.action === 'hideQr') invitation = null;
				if (args.action === 'confirm' && args.id === phone.session) {
					approved = true;
					connections.push(phone);
					trusted.push({ id: phone.id, label: phone.peer });
				}
				if (args.action === 'disconnect') {
					connections = connections.filter(({ session }) => args.id !== session);
					const sessions = Reflect.get(window, 'disconnectedSessions') ?? [];
					Reflect.set(window, 'disconnectedSessions', [...sessions, args.id]);
				}
				const pending = Reflect.get(window, 'pendingPhone') && !approved;
				const reported = connections.map((connection) => {
					const interruption = connection.id === phone.id ? 'interruptedPhone' : 'interruptedLaptop';
					if (!Reflect.get(window, interruption)) return connection;
					return { ...connection, phase: 'reconnecting' };
				});
				const latest = reported.at(-1);
				return Promise.resolve({
					phase: pending ? 'confirm' : latest?.phase ?? 'idle',
					session: pending ? phone.session : latest?.session,
					peer: pending ? phone.peer : latest?.peer,
					code: pending ? '123456' : null,
					trusted, invitation, peers: [], connections: reported
				});
			};
		});
		await page.goto('/settings');
		await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
		const overview = page.getByRole('dialog', { name: 'Sync devices' });
		const paired = overview.getByRole('list', { name: 'Paired devices' });
		const laptop = paired.getByRole('listitem').filter({ hasText: 'Office Laptop' });
		const phone = paired.getByRole('listitem').filter({ hasText: 'Office Phone' });
		await expect(laptop.getByRole('status')).toHaveText('Connected');
		await expect(overview.getByText('Syncing saved records…', { exact: true })).toBeVisible();
		await page.evaluate(() => {
			Reflect.set(window, 'allChangesSynced', true);
			Reflect.get(window, 'emitSyncChange')();
		});
		await expect(overview.getByText('Synced', { exact: true })).toBeVisible();
		await expect(laptop.getByRole('button', { name: 'More actions for Office Laptop' })).toHaveCount(0);
		await expect(paired.getByRole('button', { name: 'Connect to Office Tablet' })).toBeVisible();
		await overview.getByRole('button', { name: 'Add device' }).click();
		const add = page.getByRole('dialog', { name: 'Add device' });
		await expect(add.getByText(/Changes can also reach other paired devices/)).toBeVisible();
		await add.getByRole('button', { name: 'Show QR code' }).click();
		const invitation = page.getByRole('dialog', { name: 'Pair with QR code' });
		await expect(invitation.getByRole('img', { name: 'TaxMate pairing invitation QR code' })).toBeVisible();
		await pairingChanged(page, 'interruptedLaptop', true);
		await expect(invitation.getByRole('img', { name: 'TaxMate pairing invitation QR code' })).toBeVisible();
		await pairingChanged(page, 'interruptedLaptop', false);
		await invitation.getByRole('button', { name: 'Back to sync options' }).click();
		const nearby = add.getByRole('button', { name: 'Find nearby devices' });
		await expect(nearby).toBeVisible();
		await nearby.click();
		await expect(page.getByRole('dialog', { name: 'Nearby devices' })).toBeVisible();
		await pairingChanged(page, 'pendingPhone', true);
		await expect(overview.getByText('123 456')).toBeVisible();
		await overview.getByRole('button', { name: 'Accept and sync' }).click();
		await expect(laptop.getByRole('status')).toHaveText('Connected');
		await expect(phone.getByRole('status')).toHaveText('Connected');
		await pairingChanged(page, 'interruptedPhone', true);
		await expect(phone.getByRole('status')).toHaveText('Reconnecting…');
		await expect(laptop.getByRole('status')).toHaveText('Connected');
		await expect(overview.getByText('Waiting for a device to reconnect…', { exact: true })).toBeVisible();
		await phone.getByRole('button', { name: 'Stop reconnecting to Office Phone' }).click();
		await expect(phone.getByRole('button', { name: 'Connect to Office Phone' })).toBeFocused();
		await expect(laptop.getByRole('status')).toHaveText('Connected');
		await laptop.getByRole('button', { name: 'Disconnect from Office Laptop' }).click();
		await expect(laptop.getByRole('button', { name: 'Connect to Office Laptop' })).toBeFocused();
		expect(await page.evaluate(() => Reflect.get(window, 'disconnectedSessions'))).toEqual(['session-b', 'session-a']);
	});
}

test('lets users pick the visible destination of a saved device when several are nearby', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const peers = [
			{ id: 'visible-unrelated', label: 'TaxMate 4827' },
			{ id: 'visible-phone', label: 'TaxMate 8193' }
		];
		const trusted = [{ id: 'trusted-phone', label: 'Android Phone' }];
		let connected = false;
		native.invoke = (command: string, args: { action?: string; id?: string; target?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'reconnect') {
				Reflect.set(window, 'reconnectRequest', args);
				connected = args.id === trusted[0].id && args.target === peers[1].id;
			}
			return Promise.resolve({
				phase: connected ? 'connected' : 'idle', peers, trusted, code: null, label: null,
				peer: connected ? 'Android Phone' : null, session: connected ? 'test-session' : null, error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	const dialog = page.getByRole('dialog', { name: 'Sync devices' });
	await dialog.getByRole('button', { name: 'Connect to Android Phone' }).click();
	const picker = page.getByRole('dialog', { name: 'Connect to Android Phone' });
	await expect(picker).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'reconnectRequest'))).toBeUndefined();
	await picker.getByRole('button', { name: 'Connect to TaxMate 8193' }).click();
	await expect(dialog.getByText('Connected to Android Phone.')).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'reconnectRequest'))).toEqual({
		action: 'reconnect', id: 'trusted-phone', target: 'visible-phone'
	});
});

test('restricts a saved device connection to the intended peer and stops discovery on Back', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let label: string | null = null;
		native.invoke = (command: string, args: { action?: string; id?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'advertise') {
				Reflect.set(window, 'advertisedFor', args.id);
				label = 'TaxMate 123ABC';
			}
			if (args.action === 'stopAdvertising') {
				Reflect.set(window, 'discoveryStopped', true);
				label = null;
			}
			return Promise.resolve({
				phase: 'idle', label, peers: [], trusted: [{ id: 'saved-phone', label: 'Android Phone' }]
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
	await page.getByRole('button', { name: 'Connect to Android Phone' }).click();
	const picker = page.getByRole('dialog', { name: 'Connect to Android Phone' });
	await picker.getByRole('button', { name: 'Make discoverable' }).click();
	await expect(picker.getByText('Visible as TaxMate 123ABC')).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'advertisedFor'))).toBe('saved-phone');
	await picker.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByRole('list', { name: 'Paired devices' })).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'discoveryStopped'))).toBe(true);
});

test('keeps discovery retry available when opening fails', async ({ page }) => {
	await page.clock.install();
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let opened = false;
		native.invoke = (command: string, args: { action?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'open' && !opened) {
				opened = true;
				return Promise.reject('Local network permission was denied.');
			}
			return Promise.resolve({
				phase: 'idle', peers: [], trusted: [], code: null, label: null,
				peer: null, session: null, error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	const dialog = page.getByRole('dialog', { name: 'Sync devices' });
	const retry = dialog.getByRole('button', { name: 'Retry discovery' });
	await expect(retry).toBeVisible();
	await page.clock.runFor(1_200);
	await expect(retry).toBeVisible();
	await retry.click();
	await expect(dialog.getByRole('button', { name: 'Show QR code' })).toBeVisible();
	await expect(dialog.getByText('Local network permission was denied.')).toBeHidden();
});

for (const width of [375, 1366]) {
	test(`keeps a paired-device overview compact at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: width === 375 ? 667 : 768 });
		await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
		await page.addInitScript(() => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			let trusted = [{ id: 'phone', label: 'TaxMate A17132' }];
			native.invoke = (command: string, args: { action?: string; id?: string }) => {
				if (command === 'device_sync') {
					if (args.action === 'forget') {
						Reflect.set(window, 'forgotDevice', args.id);
						trusted = [];
					}
					return Promise.resolve({ phase: 'idle', peers: [], trusted, canShowBluetooth: true });
				}
				if (command === 'device_sync_records') {
					return Promise.resolve({
						connected: false, synced: false, profiles: 1, drafts: 1, skipped: 119, sent: 0, received: 0,
						pending: 0, reviews: [], jobs: [], warn: false, revision: 0
					});
				}
				return invoke(command, args);
			};
		});
		await page.goto('/settings');
		await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: 'Sync devices' });
		await expect(dialog.getByRole('list', { name: 'Paired devices' })).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Connect to TaxMate A17132' })).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Add device' })).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Show QR code' })).toBeHidden();
		await expect(dialog.getByRole('button', { name: 'Make discoverable' })).toBeHidden();
		await expect(dialog.getByRole('menuitem', { name: 'Forget TaxMate A17132' })).toBeHidden();
		const activity = dialog.getByText('Sync activity', { exact: true });
		await expect(activity).toBeInViewport({ ratio: 1 });
		const height = (await dialog.boundingBox())?.height;
		expect(height).toBeLessThan(280);
		await page.screenshot({ path: testInfo.outputPath(`paired-${width}.png`), animations: 'disabled' });
		await activity.click();
		await expect(dialog.getByText('119', { exact: true })).toBeVisible();
		await activity.click();

		await dialog.getByRole('button', { name: 'Add device' }).click();
		const add = page.getByRole('dialog', { name: 'Add device' });
		await expect(add.getByRole('button', { name: 'Show QR code' })).toBeFocused();
		await expect(add.getByRole('button', { name: 'Scan QR code' })).toBeVisible();
		await expect(add.getByRole('button', { name: 'Choose QR image' })).toBeHidden();
		await expect(add.getByRole('button', { name: 'Show Bluetooth QR' })).toBeHidden();
		await expect(add.getByRole('button', { name: 'Find nearby devices' })).toBeInViewport({ ratio: 1 });
		await page.screenshot({ path: testInfo.outputPath(`add-device-${width}.png`), animations: 'disabled' });

		await add.getByRole('button', { name: 'Paired devices' }).click();
		const more = dialog.getByRole('button', { name: 'More actions for TaxMate A17132' });
		const forgetMenuItem = dialog.getByRole('menuitem', { name: 'Forget TaxMate A17132' });
		if (width === 375) {
			await more.click();
			await forgetMenuItem.click();
		} else {
			await more.focus();
			await page.keyboard.press('Enter');
			await expect(forgetMenuItem).toBeFocused();
			await page.keyboard.press('Enter');
		}
		const forgetDialog = page.getByRole('dialog', { name: 'Forget device' });
		const forget = forgetDialog.getByRole('button', { name: 'Forget device' });
		await expect(forgetDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
		await forget.dispatchEvent('click');
		expect(await page.evaluate(() => Reflect.get(window, 'forgotDevice'))).toBeUndefined();
		if (width === 375) await forget.click();
		else await forget.press('Enter');
		await expect.poll(() => page.evaluate(() => Reflect.get(window, 'forgotDevice'))).toBe('phone');
	});
}

test('reviews saved conflicts while disconnected and sends the explicit field choice', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let unresolved = true;
		native.invoke = (command: string, args: { action?: string; id?: string; choices?: Record<string, string> }) => {
			if (command === 'device_sync') return Promise.resolve({
				phase: 'idle', peers: [], trusted: [], code: null, label: null, peer: null, session: null, error: null
			});
			if (command !== 'device_sync_records') return invoke(command, args);
			if (args?.action === 'resolve') {
				Reflect.set(window, 'resolutionRequest', args);
				unresolved = false;
				Reflect.get(window, 'emitSyncChange')();
			}
			return Promise.resolve({
				connected: false, synced: false, profiles: 0, drafts: 1, skipped: 0, sent: 0, received: 0,
				pending: Number(!unresolved), jobs: [], warn: false, revision: Number(!unresolved),
				reviews: unresolved ? [{
					id: 'review-1', keys: ['draft:draft-a'], title: 'BIR Form 1601-EQ · First Quarter 2026',
					kind: 'fields', left: 'This device', right: 'Office Laptop', canMerge: true, canSplit: false,
					preview: args?.action === 'review' ? { formCode: '1601EQ', values: { 'frm1601EQ:txtSurcharge': '100.00', 'frm1601EQ:txtInterest': '50.00' } } : null,
					fields: args?.action === 'review' ? [{
						path: 'Surcharge', members: ['frm1601EQ:txtSurcharge'], base: '0.00', left: '100.00', right: '200.00'
					}] : []
				}] : []
			});
		};
		Reflect.get(window, 'emitSyncChange')();
	});
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByText('Sync activity', { exact: true }).click();
	await page.getByRole('button', { name: 'Review BIR Form 1601-EQ · First Quarter 2026' }).click();
	const review = page.getByRole('dialog', { name: 'Review sync conflict' });
	await expect(review.getByRole('button', { name: 'Apply resolution' })).toBeDisabled();
	await review.getByRole('radio', { name: /Office Laptop.*200.00/ }).check();
	await expect(review.getByRole('group', { name: 'Recalculated totals' })).toContainText(/Total penalties.*₱250.00/);
	await review.getByRole('button', { name: 'Apply resolution' }).click();
	await expect(review).toBeHidden();
	await expect(page.getByText('1 pending', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Review BIR Form 1601-EQ · First Quarter 2026' })).toBeHidden();
	expect(await page.evaluate(() => Reflect.get(window, 'resolutionRequest'))).toEqual({
		action: 'resolve', id: 'review-1', choices: { $action: 'merge', Surcharge: 'right' }
	});
});

test('asks before filing a shared return while disconnected and cancels without uploading', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: { action?: string }) => {
			if (command === 'device_sync_records' && args?.action === 'filing') {
				return Promise.resolve({ reviews: [], warn: true, lastSyncAt: 1_795_894_239_000 });
			}
			if (command === 'submit_return') Reflect.set(window, 'didAttemptFiling', true);
			return invoke(command, args);
		};
	});
	const more = page.getByRole('button', { name: /^More actions for BIR Form/ });
	await more.click();
	await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
	const warning = page.getByRole('dialog', { name: 'Send this return to BIR?' });
	await expect(warning.getByRole('button', { name: 'Cancel' })).toBeFocused();
	await warning.getByRole('button', { name: 'Cancel' }).click();
	await expect(warning).toBeHidden();
	expect(await page.evaluate(() => Reflect.get(window, 'didAttemptFiling'))).toBeUndefined();
	await more.click();
	await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
	await warning.getByRole('button', { name: 'Send anyway' }).click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'didAttemptFiling'))).toBe(true);
});

test('refreshes saved returns when a peer update arrives outside Settings', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect(page.getByRole('cell', { name: '2026Q2', exact: true })).toBeVisible();
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const key = 'ebirforms-created-returns-v1';
		const data = JSON.parse(localStorage.getItem(key) ?? '{}');
		data.returns[0].returnPeriod = '2026Q3';
		localStorage.setItem(key, JSON.stringify(data));
		let failLoad = true;
		native.invoke = async (command: string, args: unknown) => {
			if (command === 'load_working_returns' && failLoad) {
				failLoad = false;
				Reflect.set(window, 'failedSyncLoad', true);
				throw new Error('Database temporarily busy');
			}
			const result = await invoke(command, args);
			return command === 'device_sync_records' ? { ...result, revision: 1 } : result;
		};
		Reflect.get(window, 'emitSyncChange')();
	});
	await expect(page.getByRole('cell', { name: '2026Q3', exact: true })).toBeVisible();
	await expect(page.getByRole('cell', { name: '2026Q2', exact: true })).toBeHidden();
	expect(await page.evaluate(() => Reflect.get(window, 'failedSyncLoad'))).toBe(true);
});

for (const [method, width, height] of [['LAN', 375, 667], ['Bluetooth', 1366, 768]] as const) {
	test(`shows the ${method} QR code as the entire sync dialog step at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
		await page.goto('/settings');
		await page.evaluate((method) => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			let label: string | null = null;
			let invitation: string | null = null;
			let accepted = false;
			native.invoke = (command: string, args: { action?: string; id?: string }) => {
				if (command !== 'device_sync') return invoke(command, args);
				if (args.action === 'advertise') label = 'TaxMate 4827';
				if (args.action === 'showQr' && args.id === method.toLowerCase()) {
					label = null;
					invitation = 'synthetic-invitation';
				}
				if (Reflect.get(window, 'qrScanned')) {
					if (args.action === 'confirm' && args.id === 'qr-session') accepted = true;
					return Promise.resolve({
						phase: accepted ? 'connected' : 'confirm', requesting: false, session: 'qr-session',
						code: accepted ? null : '048921', peer: 'My phone', peers: [],
						trusted: accepted ? [{ id: 'phone', label: 'My phone' }] : []
					});
				}
				if (args.action === 'hideQr' || Reflect.get(window, 'qrExpired')) invitation = null;
				return Promise.resolve({
					phase: 'idle', label, invitation, visibilityRemaining: label || invitation ? 90 : null,
					canShowBluetooth: method === 'Bluetooth', trusted: [{ id: 'phone', label: 'My phone' }],
					peers: [], code: null, peer: null, session: null, error: null
				});
			};
		}, method);
		await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
		const dialog = page.getByRole('dialog', { name: 'Sync devices' });
		await dialog.getByRole('button', { name: 'Add device' }).click();
		const add = page.getByRole('dialog', { name: 'Add device' });
		const show = add.getByRole('button', { name: method === 'LAN' ? 'Show QR code' : 'Show Bluetooth QR' });
		const otherOptions = add.getByText('Other QR options', { exact: true });
		if (method === 'Bluetooth') await otherOptions.click();
		await show.click();
		const pairing = page.getByRole('dialog', { name: 'Pair with QR code' });
		const code = pairing.getByRole('img', { name: 'TaxMate pairing invitation QR code' });
		await expect(code).toBeInViewport({ ratio: 1 });
		await expect(code).toHaveAttribute('data-agent-hidden', '');
		await expect(pairing.getByText('Invitation expires in 90 seconds.')).toBeVisible();
		await expect(pairing.getByRole('region', { name: /Nearby devices|QR pairing|Paired devices|Sync activity/ })).toHaveCount(0);
		const back = pairing.getByRole('button', { name: 'Back to sync options' });
		await expect(back).toBeFocused();
		await back.click();
		await expect(method === 'LAN' ? show : otherOptions).toBeFocused();
		await expect(add.getByRole('button', { name: 'Scan QR code' })).toBeVisible();
		await show.click();
		await expect(code).toBeVisible();
		await pairingChanged(page, 'qrExpired', true);
		await expect(method === 'LAN' ? show : otherOptions).toBeFocused();
		await expect(code).toBeHidden();

		await pairingChanged(page, 'qrExpired', false);
		await show.click();
		await expect(code).toBeVisible();
		await pairingChanged(page, 'qrScanned', true);
		await expect(dialog.getByText('048 921')).toBeVisible();
		await expect(code).toBeHidden();
		await dialog.getByRole('button', { name: 'Accept and sync' }).click();
		await expect(dialog.getByText('Connected to My phone.')).toBeVisible();
	});
}

for (const width of [375, 1366]) {
	test(`scans in a dedicated camera step and stops video on exit at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: width === 375 ? 667 : 768 });
		await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
		await page.goto('/settings');
		const qr = makeQr(0, 'M');
		qr.addData('synthetic-camera-invitation', 'Byte');
		qr.make();
		await page.evaluate(async (src) => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			let confirmed = false;
			native.invoke = (command: string, args: { action?: string; id?: string }) => {
				if (command !== 'device_sync') return invoke(command, args);
				if (args.action === 'scanQr' && args.id === 'synthetic-camera-invitation') confirmed = true;
				return Promise.resolve({
					phase: confirmed ? 'waiting' : 'idle', requesting: true, code: confirmed ? '123456' : null,
					session: confirmed ? 'camera-session' : null, peer: 'My phone', peers: [],
					trusted: [{ id: 'phone', label: 'My phone' }]
				});
			};

			const image = new Image();
			image.src = src;
			await image.decode();
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = image.width;
			const context = canvas.getContext('2d')!;
			Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
				const stream = canvas.captureStream(15);
				Reflect.set(window, 'cameraTrack', stream.getVideoTracks()[0]);
				context.fillRect(0, 0, canvas.width, canvas.height);
				return stream;
			} });
			Reflect.set(window, 'presentCode', () => context.drawImage(image, 0, 0));
		}, qr.createDataURL(6, 24));

		await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: 'Sync devices' });
		await dialog.getByRole('button', { name: 'Add device' }).click();
		const add = page.getByRole('dialog', { name: 'Add device' });
		const scan = add.getByRole('button', { name: 'Scan QR code' });
		const camera = page.getByRole('dialog', { name: 'Scan QR code' });
		const back = camera.getByRole('button', { name: 'Back to sync options' });
		const trackState = () => page.evaluate(() => Reflect.get(window, 'cameraTrack')?.readyState);
		await scan.click();
		await expect(camera.locator('video')).toBeInViewport({ ratio: 1 });
		await expect(camera.getByRole('region', { name: /Nearby devices|QR pairing|Paired devices|Sync activity/ })).toHaveCount(0);
		await expect(back).toBeFocused();
		await expect.poll(trackState).toBe('live');
		await back.click();
		await expect(scan).toBeFocused();
		await expect.poll(trackState).toBe('ended');

		await scan.click();
		await expect.poll(trackState).toBe('live');
		await page.keyboard.press('Escape');
		await expect.poll(trackState).toBe('ended');
		await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
		await dialog.getByRole('button', { name: 'Add device' }).click();
		await scan.click();
		await expect.poll(trackState).toBe('live');
		await page.evaluate(() => Reflect.get(window, 'presentCode')());
		await expect(dialog.getByText('123 456')).toBeVisible();
		await expect(dialog.getByText('Waiting for the other device to accept.')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Accept and sync' })).toBeHidden();
		await expect.poll(trackState).toBe('ended');
		await expect(camera).toBeHidden();
	});
}

test('releases a late camera stream and keeps image import available after permission denial', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => command === 'device_sync'
			? Promise.resolve({ phase: 'idle', peers: [], trusted: [] })
			: invoke(command, args);
		Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => {
			if (Reflect.has(window, 'allowCamera')) throw new DOMException('Denied', 'NotAllowedError');
			return new Promise(resolve => Reflect.set(window, 'allowCamera', () => {
				const stream = document.createElement('canvas').captureStream();
				Reflect.set(window, 'lateTrack', stream.getVideoTracks()[0]);
				resolve(stream);
			}));
		} });
	});
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
	const scan = page.getByRole('button', { name: 'Scan QR code' });
	await scan.click();
	await page.waitForFunction(() => Reflect.has(window, 'allowCamera'));
	await page.getByRole('button', { name: 'Back to sync options' }).click();
	await page.evaluate(() => Reflect.get(window, 'allowCamera')());
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'lateTrack').readyState)).toBe('ended');
	await scan.click();
	await expect(page.getByText('Allow camera access or choose a QR image.')).toBeVisible();
	await expect(scan).toBeFocused();
	await expect(page.getByRole('button', { name: 'Choose QR image' })).toBeEnabled();
});

test('defers an offline deletion and requires confirmation before discarding the edit', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: { action?: string; choices?: Record<string, string> }) => {
			if (command === 'device_sync') return Promise.resolve({ phase: 'idle', peers: [], trusted: [] });
			if (command !== 'device_sync_records') return invoke(command, args);
			if (args.action === 'resolve') {
				Reflect.set(window, 'deletionAction', args.choices?.$action);
				Reflect.get(window, 'emitSyncChange')();
			}
			return Promise.resolve({
				connected: false, synced: false, profiles: 1, drafts: 1, skipped: 0, sent: 0, received: 0,
				pending: 0, jobs: [], warn: false, revision: 1,
				reviews: Reflect.get(window, 'deletionAction') ? [] : [{
					id: 'deletion', keys: ['draft:one'], title: '1601EQ · 2025Q1', kind: 'delete',
					left: 'This device', right: 'Tablet', canMerge: false, canSplit: false,
					fields: [{ path: 'Surcharge', left: null, right: '25.00' }]
				}]
			});
		};
		Reflect.get(window, 'emitSyncChange')();
	});
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByText('Sync activity', { exact: true }).click();
	const open = page.getByRole('button', { name: 'Review 1601EQ · 2025Q1' });
	await open.click();
	const dialog = page.getByRole('dialog', { name: 'Review sync conflict' });
	await expect(dialog.getByText('Tablet · 25.00')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Keep edited draft' })).toBeEnabled();
	await dialog.getByRole('button', { name: 'Review later' }).click();
	await open.click();
	await dialog.getByRole('button', { name: 'Confirm deletion' }).click();
	expect(await page.evaluate(() => Reflect.get(window, 'deletionAction'))).toBeUndefined();
	await dialog.getByRole('button', { name: 'Delete draft' }).click();
	await expect(dialog).toBeHidden();
	expect(await page.evaluate(() => Reflect.get(window, 'deletionAction'))).toBe('delete');
});

test('incoming checklist revisions refresh deadlines and reminders without replacing an open edit', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-12T05:00:00Z'));
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(id => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const key = 'taxmate.filing-checklist.v1.' + id;
		let revision = 0;
		Reflect.set(window, 'receiveDates', (day: string, submitted: string) => {
			localStorage.setItem(key, JSON.stringify({ version: 1, years: { 2026: [
				{ code: '1601EQ', months: { 12: { deadline: '2026-12-' + day, submitted } } }
			] } }));
			revision++;
			Reflect.get(window, 'emitSyncChange')();
		});
		native.invoke = async (command: string, args: unknown) => {
			if (command === 'list_active_filing_checklists') {
				const document = localStorage.getItem(key);
				return document ? [{ id, taxpayerName: 'Example Services', document }] : [];
			}
			const result = await invoke(command, args);
			return command === 'device_sync_records' ? { ...result, revision, received: revision } : result;
		};
	}, taxpayerId);

	const receive = (day: string, submitted = '') =>
		page.evaluate(([day, submitted]) => Reflect.get(window, 'receiveDates')(day, submitted), [day, submitted]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const card = page.getByRole('region', { name: 'Filing deadlines' });
	const bell = page.getByRole('button', { name: /^Notifications/ });
	await expect(card).toContainText('Add deadlines');
	await receive('13');
	await expect(card).toContainText('Tomorrow');
	await expect(bell).toHaveAccessibleName(/1 filing deadline/);
	await card.getByRole('link', { name: 'Open checklist' }).click();
	const cell = page.getByRole('button', { name: /^1601EQ, December 2026/ });
	await expect(cell).toHaveAccessibleName(/Deadline 2026-12-13/);
	await receive('14');
	await expect(cell).toHaveAccessibleName(/Deadline 2026-12-14/);
	await cell.click();
	const editor = page.getByRole('dialog', { name: 'December 2026' });
	const day = editor.getByRole('textbox', { name: 'Deadline day' });
	await day.fill('17');
	await receive('15', '2026-12-12');
	await expect(bell).toHaveAccessibleName('Notifications');
	await expect(day).toHaveValue('17');
	await editor.getByRole('button', { name: 'Cancel' }).click();
	await expect(cell).toHaveAccessibleName(/Deadline 2026-12-15. Submission date 2026-12-12/);
});

test('the sync summary stays idle and coalesces events during a refresh', async ({ page }) => {
	await page.clock.install();
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let calls = 0;
		native.invoke = async (command: string, args: { action?: string }) => {
			if (command === 'device_sync_records' && args?.action === 'summary') {
				Reflect.set(window, 'summaryCalls', ++calls);
				if (calls === 2) await new Promise<void>(resolve => Reflect.set(window, 'finishRefresh', resolve));
			}
			return invoke(command, args);
		};
	});
	await page.goto('/settings');
	const calls = () => page.evaluate(() => Reflect.get(window, 'summaryCalls'));
	await expect.poll(calls).toBe(1);
	await page.clock.fastForward(6_000);
	expect(await calls()).toBe(1);
	await page.evaluate(() => Reflect.get(window, 'emitSyncChange')());
	await expect.poll(calls).toBe(2);
	await page.evaluate(() => {
		for (let n = 0; n < 5; n++) Reflect.get(window, 'emitSyncChange')();
	});
	expect(await calls()).toBe(2);
	await page.evaluate(() => Reflect.get(window, 'finishRefresh')());
	await expect.poll(calls).toBe(3);
	await page.clock.fastForward(6_000);
	expect(await calls()).toBe(3);
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await expect.poll(calls).toBe(4);
});

test('a pending merge retries after transient failures and stops once saved', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let attempts = 0;
		native.invoke = async (command: string, args: { action?: string }) => {
			const result = await invoke(command, args);
			if (command !== 'device_sync_records') return result;
			if (args.action === 'project') {
				Reflect.set(window, 'mergeAttempts', ++attempts);
				if (attempts < 3) throw new Error('Temporarily busy');
				Reflect.get(window, 'emitSyncChange')();
			}
			if (args.action === 'summary' && attempts === 3) Reflect.set(window, 'mergeComplete', true);
			return { ...result, jobs: attempts === 3 ? [] : [
				{ id: 'merge', value: { formCode: '1601EQ', values: { 'frm1601EQ:txtSurcharge': '10.00' } } }
			] };
		};
	});
	await page.goto('/settings');
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'mergeComplete'))).toBe(true);
	expect(await page.evaluate(() => Reflect.get(window, 'mergeAttempts'))).toBe(3);
});

for (const [width, theme, outcome] of [[390, 'dark', 'not_filed'], [1366, 'light', 'filed']] as const) {
	test(`reviews synced filing attempts without submitting at ${width}px`, async ({ page }, info) => {
		await page.setViewportSize({ width, height: 844 });
		await seedWorkspace(page, theme, 'loaded', {}, undefined, { uiAgent: true });
		await page.goto('/settings');
		await page.evaluate(() => {
			const native = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = native.invoke;
			const calls: unknown[] = [];
			Reflect.set(window, 'filingCalls', calls);
			let saved = false;
			native.invoke = (command: string, args: { action?: string }) => {
				if (command === 'device_sync') return Promise.resolve({ phase: 'idle', peers: [], trusted: [] });
				if (command === 'submit_return') calls.push(command);
				if (command !== 'device_sync_records') return invoke(command, args);
				if (args.action === 'resolve') {
					calls.push(args);
					if (calls.length === 1) return Promise.reject('The device is busy. Try again.');
					saved = true;
					Reflect.get(window, 'emitSyncChange')();
				}
				const attempt = { identity: '001234563:00008:1601EQ:2026Q2', decisions: [], confirmed: false, remoteReservation: false };
				return Promise.resolve({
					connected: false, synced: false, profiles: 1, drafts: 1, skipped: 0, sent: 0, received: 0,
					pending: Number(saved), jobs: [], warn: false, revision: Number(saved),
					reviews: saved ? [] : [{
						id: 'attempts', keys: ['draft:review-return'], title: '00123456300008 · 1601EQ · 2026Q2',
						kind: 'filing', left: '', right: '', fields: [], canMerge: false, canSplit: false,
						attempts: args.action === 'review' ? [
							{ ...attempt, attempt: 'ab1234567890', states: ['reserved', 'failed_before_send'], pending: false },
							{ ...attempt, attempt: 'cd1234567890', recordedAt: 1794441600000, states: ['reserved', 'uncertain'], pending: true }
						] : []
					}]
				});
			};
			Reflect.get(window, 'emitSyncChange')();
		});
		await page.getByRole('button', { name: 'Sync devices', exact: true }).click();
		await page.getByText('Sync activity', { exact: true }).click();
		const open = page.getByRole('button', { name: /Review 00123456300008/ });
		await open.click();
		const dialog = page.getByRole('dialog', { name: 'Review filing evidence' });
		await expect(dialog).toContainText('Failed before sending');
		await expect(dialog).toContainText('Delivery uncertain');
		await expect(dialog).toContainText(/Started .*2026.*PHT/);
		const save = dialog.getByRole('button', { name: 'Save review' });
		const reference = dialog.getByRole('textbox', { name: 'Evidence reference' });
		await expect(save).toBeDisabled();
		await reference.fill('Discard me');
		await dialog.getByRole('button', { name: 'Review later' }).click();
		await open.click();
		await expect(reference).toHaveValue('');
		await dialog.getByRole('radio', { name: 'Filed', exact: true }).focus();
		await page.keyboard.press('Space');
		if (outcome === 'not_filed') await page.keyboard.press('ArrowRight');
		await reference.fill('   ');
		await expect(save).toBeDisabled();
		await reference.fill('  channel log 42  ');
		await expect(save).toBeEnabled();
		await expect.poll(() => dialog.evaluate(el => getComputedStyle(el).opacity)).toBe('1');
		expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
		await page.screenshot({ path: info.outputPath('filing-review.png'), animations: 'disabled' });
		await save.click();
		await expect(dialog).toContainText('Try again.');
		await expect(reference).toHaveValue('  channel log 42  ');
		await save.click();
		await expect(dialog).toBeHidden();
		await expect(open).toBeHidden();
		const request = { action: 'resolve', id: 'attempts', choices: { $action: 'filing', '1': outcome, reference: 'channel log 42' } };
		expect(await page.evaluate(() => Reflect.get(window, 'filingCalls'))).toEqual([request, request]);
	});
}

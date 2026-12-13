import makeQr from 'qrcode-generator';
import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('requires a deliberate match confirmation and waits for the peer before showing a connection', async ({ page }) => {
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
				phase, peers: [peer], trusted: phase === 'connected' ? [peer] : [],
				label: null, peer: phase === 'idle' ? null : peer.label, code: phase === 'confirm' ? '042719' : null,
				session: phase === 'idle' ? null : 'test-session', error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	const dialog = page.getByRole('dialog', { name: 'Sync devices' });
	await dialog.getByRole('button', { name: 'Pair with Office Laptop' }).click();
	await expect(dialog).toHaveAccessibleDescription(/supported saved drafts/);
	await expect(dialog.getByText('042 719')).toHaveAttribute('data-agent-hidden', '');
	const confirm = dialog.getByRole('button', { name: 'Codes match' });
	await confirm.dispatchEvent('click');
	await expect(confirm).toBeVisible();
	await confirm.click();
	await expect(dialog.getByText('Waiting for the other device to confirm.')).toBeVisible();
	await expect(dialog.getByText('Connected to Office Laptop.')).toBeHidden();
	await page.evaluate(() => Reflect.set(window, 'syncPeerConfirmed', true));
	await expect(dialog.getByText('Connected to Office Laptop.')).toBeVisible();
	await dialog.getByRole('button', { name: 'Disconnect' }).click();
	await expect(dialog.getByText('Connected to Office Laptop.')).toBeHidden();
});

test('accepts a verified reconnect without a code and closes discovery when dismissed', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let phase = 'idle';
		native.invoke = (command: string, args: { action?: string; id?: string }) => {
			if (command !== 'device_sync') return invoke(command, args);
			if (args.action === 'advertise') phase = 'confirm';
			if (args.action === 'confirm' && args.id === 'trusted-session') phase = 'connected';
			if (args.action === 'close') Reflect.set(window, 'syncDiscoveryClosed', true);
			return Promise.resolve({
				phase, peers: [], trusted: [{ id: 'trusted-peer', label: 'Android Phone' }],
				label: null, peer: 'Android Phone', code: null, session: 'trusted-session', error: null
			});
		};
	});
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	const dialog = page.getByRole('dialog', { name: 'Sync devices' });
	await dialog.getByRole('button', { name: 'Make discoverable' }).click();
	await expect(dialog.getByRole('button', { name: 'Codes match' })).toBeHidden();
	await dialog.getByRole('button', { name: 'Accept connection' }).click();
	await expect(dialog.getByText('Connected to Android Phone.')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'syncDiscoveryClosed'))).toBe(true);
});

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
	await expect(dialog.getByRole('heading', { name: 'Connect to Android Phone' })).toBeVisible({ timeout: 3_000 });
	expect(await page.evaluate(() => Reflect.get(window, 'reconnectRequest'))).toBeUndefined();
	await dialog.getByRole('button', { name: 'Connect to TaxMate 8193' }).click();
	await expect(dialog.getByText('Connected to Android Phone.')).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'reconnectRequest'))).toEqual({
		action: 'reconnect', id: 'trusted-phone', target: 'visible-phone'
	});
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
	await expect(dialog.getByRole('button', { name: 'Make discoverable' })).toBeVisible();
	await expect(dialog.getByText('Local network permission was denied.')).toBeHidden();
});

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
	});
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
	await page.getByRole('button', { name: 'Review BIR Form 1601-EQ · First Quarter 2026' }).click();
	const review = page.getByRole('dialog', { name: 'Review sync conflict' });
	await expect(review.getByRole('button', { name: 'Apply resolution' })).toBeDisabled();
	await review.getByRole('radio', { name: /Office Laptop.*200.00/ }).check();
	await expect(review.getByRole('group', { name: 'Recalculated totals' })).toContainText(/Total penalties.*₱250.00/);
	await review.getByRole('button', { name: 'Apply resolution' }).click();
	await expect(review).toBeHidden();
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
		native.invoke = async (command: string, args: unknown) => {
			const result = await invoke(command, args);
			return command === 'device_sync_records' ? { ...result, revision: 1 } : result;
		};
	});
	await expect(page.getByRole('cell', { name: '2026Q3', exact: true })).toBeVisible();
	await expect(page.getByRole('cell', { name: '2026Q2', exact: true })).toBeHidden();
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
			native.invoke = (command: string, args: { action?: string; id?: string }) => {
				if (command !== 'device_sync') return invoke(command, args);
				if (args.action === 'advertise') label = 'TaxMate 4827';
				if (args.action === 'showQr' && args.id === method.toLowerCase()) {
					label = null;
					invitation = 'synthetic-invitation';
				}
				if (Reflect.get(window, 'qrScanned')) {
					return Promise.resolve({
						phase: 'confirm', session: 'qr-session', code: '048921', peer: 'My phone', peers: [], trusted: []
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
		await dialog.getByRole('button', { name: 'Make discoverable' }).click();
		await expect(dialog.getByText('Visibility ends in 90 s.')).toBeVisible();
		const show = dialog.getByRole('button', { name: `Show ${method} QR` });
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
		await expect(show).toBeFocused();
		await expect(dialog.getByText('My phone')).toBeVisible();
		await show.click();
		await expect(code).toBeVisible();
		await page.evaluate(() => Reflect.set(window, 'qrExpired', true));
		await expect(show).toBeFocused();
		await expect(code).toBeHidden();

		await page.evaluate(() => Reflect.set(window, 'qrExpired', false));
		await show.click();
		await expect(code).toBeVisible();
		await page.evaluate(() => Reflect.set(window, 'qrScanned', true));
		await expect(dialog.getByText('048 921')).toBeVisible();
		await expect(code).toBeHidden();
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
					phase: confirmed ? 'confirm' : 'idle', code: confirmed ? '123456' : null,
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
		const scan = dialog.getByRole('button', { name: 'Scan QR code' });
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
		await scan.click();
		await expect.poll(trackState).toBe('live');
		await page.evaluate(() => Reflect.get(window, 'presentCode')());
		await expect(dialog.getByText('123 456')).toBeVisible();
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
			if (args.action === 'resolve') Reflect.set(window, 'deletionAction', args.choices?.$action);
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
	});
	await page.getByRole('button', { name: 'Sync devices', exact: true }).click({ timeout: 15_000 });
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

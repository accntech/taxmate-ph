import { expect, test } from '@playwright/test';
import { seedWorkspace } from './fixtures';

test('backup waits for a selected destination and reports a successful export', async ({ page }, testInfo) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const create = page.getByRole('button', { name: 'Create backup', exact: true });
	await expect(create).toBeVisible({ timeout: 15_000 });
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let chooserCount = 0;
		Reflect.set(window, 'backupRequests', []);
		native.invoke = (command: string, args: unknown) => {
			if (command === 'plugin:dialog|save') {
				chooserCount += 1;
				Reflect.set(window, 'backupChooserCount', chooserCount);
				return Promise.resolve(chooserCount === 1 ? null : '/synthetic/taxmate.taxmate');
			}
			if (command === 'export_app_backup') {
				Reflect.get(window, 'backupRequests').push(args);
				return Promise.resolve();
			}
			return invoke(command, args);
		};
	});
	await create.click();
	const dialog = page.getByRole('dialog', { name: 'Create encrypted backup' });
	const password = dialog.getByLabel('Backup passphrase');
	const choose = dialog.getByRole('button', { name: 'Choose destination' });
	await expect(choose).toBeDisabled();
	await password.fill('synthetic-test-phrase');
	await choose.click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'backupChooserCount'))).toBe(1);
	await expect(password).toHaveValue('');
	expect(await page.evaluate(() => Reflect.get(window, 'backupRequests'))).toEqual([]);

	await password.fill('synthetic-test-phrase');
	await choose.click();
	await expect(dialog).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: 'Encrypted backup saved.' })).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'backupRequests'))).toEqual([
		{ destination: '/synthetic/taxmate.taxmate', passphrase: 'synthetic-test-phrase' },
	]);
	await page.screenshot({ path: testInfo.outputPath('backup-confirmed.png'), fullPage: true });
});

test('failed restore stays on Settings and a later explicit retry reloads after success', async ({ page }) => {
	await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const restore = page.getByRole('button', { name: 'Restore backup', exact: true });
	await expect(restore).toBeVisible({ timeout: 15_000 });
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		Reflect.set(window, 'restoreHarnessLoaded', true);
		native.invoke = (command: string, args: unknown) => {
			if (command === 'plugin:dialog|open') return Promise.resolve('/synthetic/older.taxmate');
			if (command === 'restore_app_backup') {
				const requests = JSON.parse(sessionStorage.getItem('restoreRequests') ?? '[]');
				requests.push(args);
				sessionStorage.setItem('restoreRequests', JSON.stringify(requests));
				if (requests.length === 1) return Promise.reject('Could not authenticate TaxMate data.');
				return Promise.resolve();
			}
			return invoke(command, args);
		};
	});
	await restore.click();
	const dialog = page.getByRole('dialog', { name: 'Restore TaxMate backup' });
	await expect(dialog).toHaveAccessibleDescription(/replaces current workspace records.*Review filing history/);
	const password = dialog.getByLabel('Backup passphrase');
	const choose = dialog.getByRole('button', { name: 'Choose backup and restore' });
	await password.fill('synthetic-wrong-phrase');
	await choose.click();
	await expect(dialog.getByRole('alert')).toContainText('Could not authenticate TaxMate data.');
	await expect(password).toHaveValue('');
	expect(await page.evaluate(() => Reflect.get(window, 'restoreHarnessLoaded'))).toBe(true);

	await password.fill('synthetic-right-phrase');
	await choose.click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'restoreHarnessLoaded'))).toBeUndefined();
	await expect(restore).toBeVisible();
	expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('restoreRequests') ?? '[]'))).toEqual([
		{ source: '/synthetic/older.taxmate', passphrase: 'synthetic-wrong-phrase' },
		{ source: '/synthetic/older.taxmate', passphrase: 'synthetic-right-phrase' },
	]);
});

test('recovery from a damaged database shows where the original was preserved after reload', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 840 });
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const restore = page.getByRole('button', { name: 'Restore backup', exact: true });
	await expect(restore).toBeVisible({ timeout: 15_000 });
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => {
			if (command === 'plugin:dialog|open') return Promise.resolve('/synthetic/good.taxmate');
			if (command === 'restore_app_backup') return Promise.resolve('/synthetic/TaxMate/damaged-database-123');
			return invoke(command, args);
		};
	});
	await restore.click();
	const dialog = page.getByRole('dialog', { name: 'Restore TaxMate backup' });
	await dialog.getByLabel('Backup passphrase').fill('synthetic-right-phrase');
	await dialog.getByRole('button', { name: 'Choose backup and restore' }).click();

	await expect(dialog).toHaveCount(0);
	const notice = page.getByRole('status').filter({ hasText: 'The damaged database was preserved' });
	await expect(notice).toContainText('/synthetic/TaxMate/damaged-database-123');
	await expect(notice).toContainText('Review filing history before sending');
});

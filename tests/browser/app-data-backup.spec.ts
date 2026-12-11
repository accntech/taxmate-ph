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
		const requests: unknown[] = [];
		Reflect.set(window, 'backupRequests', requests);
		native.invoke = (command: string, args: unknown) => {
			if (command === 'export_app_backup') {
				requests.push(args);
				return Promise.resolve(requests.length > 1);
			}
			return invoke(command, args);
		};
	});
	await create.click();
	const dialog = page.getByRole('dialog', { name: 'Create encrypted backup' });
	const password = dialog.getByLabel('Backup passphrase');
	const choose = dialog.getByRole('button', { name: 'Choose destination' });
	await expect(choose).toBeDisabled();
	await expect(password).toHaveAttribute('autocomplete', 'new-password');
	await expect(password).toHaveAttribute('type', 'password');
	await password.fill('synthetic-test-phrase');
	await password.press('Tab');
	const showPassword = dialog.getByRole('button', { name: 'Show password' });
	await expect(showPassword).toBeFocused({ timeout: 1_000 });
	await showPassword.press('Space');
	await expect(password).toHaveAttribute('type', 'text');
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await create.click();
	await expect(password).toHaveAttribute('type', 'password');
	await expect(password).toHaveValue('');
	await password.fill('synthetic-test-phrase');
	await password.press('Enter');
	await expect(password).toHaveValue('');
	await expect(dialog).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'backupRequests'))).toEqual([{ passphrase: 'synthetic-test-phrase' }]);

	await password.fill('synthetic-test-phrase');
	await choose.click();
	await expect(dialog).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: 'Encrypted backup saved.' })).toBeVisible();
	expect(await page.evaluate(() => Reflect.get(window, 'backupRequests'))).toEqual([
		{ passphrase: 'synthetic-test-phrase' },
		{ passphrase: 'synthetic-test-phrase' },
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
			if (command === 'restore_app_backup') {
				const requests = JSON.parse(sessionStorage.getItem('restoreRequests') ?? '[]');
				requests.push(args);
				sessionStorage.setItem('restoreRequests', JSON.stringify(requests));
				if (requests.length === 1) return Promise.reject('Could not authenticate TaxMate data.');
				return Promise.resolve({ recoveryDirectory: null });
			}
			return invoke(command, args);
		};
	});
	await restore.click();
	const dialog = page.getByRole('dialog', { name: 'Restore TaxMate backup' });
	await expect(dialog).toHaveAccessibleDescription(/replaces current workspace records.*Review filing history/);
	const password = dialog.getByLabel('Backup passphrase');
	const choose = dialog.getByRole('button', { name: 'Choose backup and restore' });
	await expect(password).toHaveAttribute('autocomplete', 'current-password');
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
		{ passphrase: 'synthetic-wrong-phrase' },
		{ passphrase: 'synthetic-right-phrase' },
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
			if (command === 'restore_app_backup') return Promise.resolve({ recoveryDirectory: '/synthetic/TaxMate/damaged-database-123' });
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

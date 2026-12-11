import { expect, test } from '@playwright/test';
import { seedWorkspace } from './fixtures';

test('native Settings keeps its imported submission preference authoritative across edits and reset', async ({ page }) => {
	await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
	await page.addInitScript(() => {
		if (sessionStorage.getItem('seed-legacy-preferences')) return;
		localStorage.setItem('taxmate-ph-prefs', JSON.stringify({ submissionMode: 'dry_run' }));
		localStorage.setItem('taxmate-ph-sidebar-collapsed', '1');
		sessionStorage.setItem('seed-legacy-preferences', '1');
	});
	await page.goto('/settings');

	const send = page.getByRole('radio', { name: 'Send to BIR', exact: true });
	const prepare = page.getByRole('radio', { name: 'Prepare locally', exact: true });
	await expect(prepare).toBeChecked({ timeout: 15_000 });
	expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('taxmate-test-native-settings') ?? '{}')))
		.toEqual({ 'taxmate-ph-prefs': '{"submissionMode":"dry_run"}' });

	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		let rejectNextPatch = true;
		native.invoke = (command: string, args: unknown) => {
			if (command === 'patch_operational_preferences' && rejectNextPatch) {
				rejectNextPatch = false;
				return Promise.reject('The test database is temporarily locked.');
			}
			return invoke(command, args);
		};
	});
	await send.click();
	await expect(page.getByRole('alert').filter({ hasText: 'Could not save the preference.' })).toBeVisible();
	await expect(prepare).toBeChecked();

	await send.check();
	await expect.poll(() => page.evaluate(() => {
		const values = JSON.parse(sessionStorage.getItem('taxmate-test-native-settings') ?? '{}');
		return values['taxmate-ph-prefs'];
	})).toBe('{"submissionMode":"legacy_sftp"}');
	expect(await page.evaluate(() => localStorage.getItem('taxmate-ph-prefs'))).toBe('{"submissionMode":"dry_run"}');

	await page.getByRole('button', { name: 'Reset preferences', exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await page.reload();
	await expect(send).toBeChecked();
	expect(await page.evaluate(() => localStorage.getItem('taxmate-ph-prefs'))).toBe('{"submissionMode":"dry_run"}');
});

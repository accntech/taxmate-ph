import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('saving restored filing evidence leaves the next send as a separate action', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const calls: unknown[] = [];
		Reflect.set(window, 'restoredFilingCalls', calls);
		native.invoke = (command: string, args: unknown) => {
			if (command === 'submit_return') {
				calls.push([command, args]);
				return Promise.reject({ message: 'Review filing history before sending.' });
			}
			if (command === 'review_restored_filing') {
				calls.push([command, args]);
				return Promise.resolve();
			}
			return invoke(command, args);
		};
	});
	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'restoredFilingCalls')?.length), { timeout: 10_000 }).toBe(1);
	await page.getByRole('button', { name: 'Review filing history', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Review filing history' });
	await expect(dialog).toBeVisible();
	await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).opacity)).toBe('1');
	await page.screenshot({ path: testInfo.outputPath('filing-review-desktop.png'), animations: 'disabled' });
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(dialog).toBeVisible();
	const frame = await dialog.boundingBox();
	expect(frame!.x + frame!.width).toBeLessThanOrEqual(390);
	await page.screenshot({ path: testInfo.outputPath('filing-review-390px.png'), animations: 'disabled' });
	await dialog.getByRole('textbox', { name: 'Evidence reference', exact: true }).fill('Applicable filing channel log reviewed through 2026-12-09');
	await dialog.getByRole('radio', { name: 'Verified a prior filing', exact: true }).check();
	const saveReview = dialog.getByRole('button', { name: 'Save review', exact: true });
	const amendment = dialog.getByLabel(/Highest amendment number/);
	await expect(amendment).toHaveAttribute('inputmode', 'numeric', { timeout: 1_000 });
	await expect(saveReview).toBeDisabled();
	await amendment.fill('4294967296');
	await expect(amendment).toHaveAttribute('aria-invalid', 'true');
	await expect(saveReview).toBeDisabled();
	await amendment.fill('0');
	await expect(saveReview).toBeEnabled();
	await dialog.getByRole('radio', { name: 'Verified no prior filing', exact: true }).check();
	await saveReview.click();
	await expect(page.getByRole('status').filter({ hasText: 'Filing review saved.' })).toBeVisible();
	const calls = await page.evaluate(() => Reflect.get(window, 'restoredFilingCalls'));
	expect(calls.map(([command]: [string]) => command)).toEqual(['submit_return', 'review_restored_filing']);
	expect(calls[1][1]).toMatchObject({
		request: { workingCopyId: 'review-return', workingCopyUpdatedAt: 1794441600000 },
		evidence: { outcome: 'not_filed', reference: expect.stringContaining('channel log'), highestAmendment: 0 }
	});
});

test('an uncertain upload offers reconciliation before any retry', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => {
			if (command !== 'submit_return') return invoke(command, args);
			return Promise.resolve({
				status: 'failed', finalFlag: '2', workingCopyCommitted: false,
				message: 'Delivery uncertain. Review filing history before sending again.'
			});
		};
	});
	await page.getByRole('button', { name: /^More actions for BIR Form / }).click();
	await page.getByRole('menuitem', { name: 'Submit to BIR', exact: true }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'Delivery uncertain.' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Review filing history', exact: true })).toBeVisible({ timeout: 3_000 });
});

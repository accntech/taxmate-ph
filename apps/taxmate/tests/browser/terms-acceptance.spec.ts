import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { acceptanceRecord, termsKey } from '../../src/lib/terms/acceptance';
import { seedWorkspace } from './fixtures';

test.use({ storageState: { cookies: [], origins: [] } });

test('the desktop terms stay compact while the entire text scrolls independently', async ({ page }) => {
	await page.setViewportSize({ width: 1728, height: 1075 });
	await page.goto('/');
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText(/^Version /)).toHaveText(/^Version [0-9.]+ · Last updated [A-Za-z]+ \d{4}$/);
	expect((await dialog.boundingBox())!.height).toBeLessThanOrEqual(550);
	const lastClause = dialog.getByText(/For questions, contact/);
	await expect(lastClause).not.toBeInViewport();
	const contents = dialog.getByRole('navigation', { name: 'Terms sections' });
	await contents.getByRole('button', { name: 'Taxpayer data' }).click();
	await expect(dialog.getByRole('heading', { name: 'Protecting taxpayer data' })).toBeInViewport();
	await expect(contents.getByRole('button', { name: 'Taxpayer data' })).toHaveAttribute('aria-current', 'location');
	await lastClause.scrollIntoViewIfNeeded();
	await expect(contents.getByRole('button', { name: 'Acceptance' })).toHaveAttribute('aria-current', 'location');
	await expect(lastClause).toBeInViewport();
	const email = lastClause.getByRole('link', { name: 'accntech.dev@gmail.com' });
	await expect(email).toHaveAttribute('href', 'mailto:accntech.dev@gmail.com');
	await expect(email).toBeInViewport();
	await expect(dialog.getByRole('heading', { name: 'TaxMate PH Terms and Conditions' })).toBeInViewport();
	await expect(dialog.getByRole('button', { name: 'Accept terms' })).toBeInViewport();
});

test('narrow screens can jump to a clause without accepting', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 640 });
	await page.goto('/');
	const menu = page.getByRole('combobox', { name: 'Jump to section' });
	await menu.click();
	await page.getByRole('option', { name: 'Filing and payment' }).click();
	await expect(page.getByRole('heading', { name: 'Filing and payment' })).toBeInViewport();
	await expect(page.getByRole('checkbox')).not.toBeChecked();
	await expect(page.getByRole('button', { name: 'Accept terms' })).toBeDisabled();
});

test('a fresh launch requires explicit acceptance and remembers it on reload', async ({ page }) => {
	await page.goto('/');
	const dialog = page.getByRole('dialog', { name: 'TaxMate PH Terms and Conditions' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('heading', { name: 'Protecting taxpayer data' })).toBeAttached();
	await expect(page.locator('.app-shell')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await page.mouse.click(4, 4);
	await expect(dialog).toBeVisible();

	const agreement = dialog.getByRole('checkbox');
	const proceed = dialog.getByRole('button', { name: 'Accept terms' });
	await expect(agreement).not.toBeChecked();
	await expect(proceed).toBeDisabled();
	await agreement.press('Space');
	await expect(proceed).toBeEnabled();
	expect(await page.evaluate(key => localStorage.getItem(key), termsKey)).toBeNull();
	await proceed.click();
	await expect(page.getByRole('heading', { name: 'Tax workspaces' })).toBeVisible();
	const record = await page.evaluate(key => localStorage.getItem(key), termsKey);
	expect(JSON.parse(record!)).toMatchObject({ terms: expect.stringContaining('## Disclaimer'), acceptedAt: expect.any(String) });
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Tax workspaces' })).toBeVisible();
	await expect(dialog).toHaveCount(0);

	await page.goto('/settings');
	const review = page.getByRole('button', { name: 'Terms and Conditions', exact: true });
	await review.click();
	await expect(dialog.getByRole('heading', { name: 'Disclaimer' })).toBeVisible();
	await expect(dialog.getByText('Accepted on this device', { exact: true })).toBeVisible();
	await expect(dialog.getByRole('checkbox')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(review).toBeFocused();
	expect(await page.evaluate(key => localStorage.getItem(key), termsKey)).toBe(record);
});

test('outdated acceptance blocks deep-link data loads until the new terms are accepted', async ({ page }) => {
	await seedWorkspace(page);
	const terms = readFileSync(new URL('../../src/lib/terms/terms-and-conditions.md', import.meta.url), 'utf8');
	// Keep the version and month identical. A wording change alone requires fresh acceptance.
	const previous = acceptanceRecord(terms.replace('without your prior approval', 'with your prior approval'));
	await page.addInitScript(({ key, previous }) => {
		if (!localStorage.getItem(key)) localStorage.setItem(key, previous);
	}, { key: termsKey, previous });
	const requests: string[] = [];
	page.on('request', request => {
		if (request.url().includes('/ebirforms/list-data.ts')) requests.push(request.url());
	});
	await page.goto('/ebirforms/taxpayers?from=terms');
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText(/Review and accept the updated terms/)).toBeVisible();
	await expect(dialog.getByText(/without your prior approval/)).toBeAttached();
	await expect(dialog.getByRole('checkbox')).not.toBeChecked();
	await expect(dialog.getByRole('button', { name: 'Accept terms' })).toBeDisabled();
	expect(await page.evaluate(key => localStorage.getItem(key), termsKey)).toBe(previous);
	expect(requests).toEqual([]);
	await page.getByRole('checkbox').check();
	await page.getByRole('button', { name: 'Accept terms' }).click();
	await expect(page.getByText('Example Services Corporation', { exact: true }).first()).toBeVisible();
	await expect(page).toHaveURL(/\/ebirforms\/taxpayers\?from=terms$/);
	expect(requests.length).toBeGreaterThan(0);
	const saved = await page.evaluate(key => localStorage.getItem(key), termsKey);
	expect(JSON.parse(saved!).terms).toBe(terms.trim().replaceAll('\r\n', '\n'));
	await page.reload();
	await expect(page.locator('.app-shell')).toBeVisible();
	await expect(dialog).toHaveCount(0);
});

test('decline requests native exit and never unlocks the workspace', async ({ page }) => {
	await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
	await page.setViewportSize({ width: 360, height: 640 });
	await page.goto('/');
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.evaluate(() => {
		const api = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = api.invoke;
		api.invoke = (command: string, args: { code?: number }) => {
			if (command === 'plugin:app|exit') {
				document.documentElement.dataset.exit = String(args.code);
				return Promise.resolve();
			}
			return invoke(command, args);
		};
	});
	await page.getByRole('button', { name: 'Decline and exit' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-exit', '0');
	await expect(page.locator('.app-shell')).toHaveCount(0);
	expect(await page.evaluate(key => localStorage.getItem(key), termsKey)).toBeNull();
	await page.reload();
	await expect(page.getByRole('checkbox')).not.toBeChecked();
});

test('a browser that cannot close stays blocked on decline', async ({ page }) => {
	await page.addInitScript(() => { window.close = () => { document.documentElement.dataset.close = 'requested'; }; });
	await page.goto('/');
	await page.getByRole('button', { name: 'Decline and exit' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-close', 'requested');
	await expect(page.getByText(/Terms declined/)).toBeVisible();
	await expect(page.locator('.app-shell, input, button')).toHaveCount(0);
});

test('failed storage writes leave the app locked and allow retry', async ({ page }) => {
	await page.addInitScript(key => {
		const save = Storage.prototype.setItem;
		Storage.prototype.setItem = function (name, value) {
			if (name === key) {
				Storage.prototype.setItem = save;
				throw new DOMException('Storage is full', 'QuotaExceededError');
			}
			save.call(this, name, value);
		};
	}, termsKey);
	await page.goto('/');
	await page.getByRole('checkbox').check();
	const proceed = page.getByRole('button', { name: 'Accept terms' });
	await proceed.click();
	await expect(page.getByText(/Could not save your acceptance/)).toBeVisible();
	await expect(page.locator('.app-shell')).toHaveCount(0);
	await proceed.click();
	await expect(page.getByRole('heading', { name: 'Tax workspaces' })).toBeVisible();
});

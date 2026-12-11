import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

test('PSIC keyboard navigation exposes a mounted option as the active descendant', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', { psicCode: '82221' });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);

	const trigger = page.getByRole('combobox', { name: 'PSIC code', exact: true });
	await trigger.press('Enter');
	const search = page.getByPlaceholder('Search code or industry');
	await expect(search).toBeFocused();
	await search.fill('retail');
	await expect(search).toHaveAccessibleName('Search code or industry');
	await expect(search).toHaveAttribute('role', 'combobox');
	await expect(search).toHaveAttribute('aria-activedescendant', /\S/);
	const firstId = await search.getAttribute('aria-activedescendant');
	await search.press('ArrowDown');
	await expect(search).not.toHaveAttribute('aria-activedescendant', firstId!);
	const activeId = await search.getAttribute('aria-activedescendant');
	const option = page.getByRole('option').and(page.locator(`[id="${activeId}"]`));
	await expect(option).toBeVisible();

	await search.press('Enter');
	await expect(trigger).toBeFocused();
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('PSIC search retains its controlled listbox when there are no matches', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', { psicCode: '82221' });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);

	const trigger = page.getByRole('combobox', { name: 'PSIC code', exact: true });
	await trigger.click();
	const search = page.getByPlaceholder('Search code or industry');
	await search.fill('zzzzzzzzzzzzzz');
	await expect(page.getByText('No matching industries.', { exact: true })).toBeVisible();

	const listboxId = await trigger.getAttribute('aria-controls');
	expect(listboxId).toBeTruthy();
	const listbox = page.locator(`[id="${listboxId}"]`);
	await expect(listbox).toHaveAttribute('role', 'listbox');
	await expect(listbox).toHaveAccessibleName('Search code or industry');
	await expect(search).toHaveAttribute('aria-controls', listboxId!);
	await expect(search).not.toHaveAttribute('aria-activedescendant', /\S/);

	await search.press('Escape');
	await expect(trigger).toBeFocused();
	await expect(trigger).toContainText('82221');
});

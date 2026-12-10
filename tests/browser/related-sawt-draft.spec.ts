import { expect, test } from '@playwright/test';
import type { CreatedReturn } from '../../src/lib/ebirforms/created-returns';
import { seedWorkspace, taxpayerId } from './fixtures';

test('saves a new return before opening its SAWT and returns to the saved draft', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'light', 'loaded', {}, [], { persistReturns: true });
	const route = `/ebirforms/taxpayers/${taxpayerId}/forms/1701A`;
	await page.goto(`${route}?new=true`);

	const year = page.locator('[id="frm1701A:txtYear"]');
	const openSawt = page.getByRole('button', { name: 'Save draft and open SAWT', exact: true });
	await expect(year).toBeVisible({ timeout: 15_000 });
	await year.fill('');
	await openSawt.click();
	await expect(page.getByRole('alert')).toContainText('Check the filing period before opening the related SAWT.');
	await expect(page).toHaveURL(`${route}?new=true`);
	const savedReturns = () => page.evaluate(() => {
		const storage = localStorage.getItem('ebirforms-created-returns-v1');
		return (storage ? JSON.parse(storage).returns : []) as CreatedReturn[];
	});
	expect(await savedReturns()).toHaveLength(0);

	await year.fill('2025');
	await openSawt.click();
	await expect(page.getByRole('heading', { name: 'Filing totals' })).toBeVisible();
	const drafts = await savedReturns();
	expect(drafts).toHaveLength(1);
	expect(drafts[0]).toMatchObject({ taxpayerId, formCode: '1701A', returnPeriod: '2025', status: 'Draft' });
	const savedUrl = `${route}?return=${drafts[0].id}`;
	expect(new URL(page.url()).searchParams.get('returnTo')).toBe(savedUrl);

	await page.getByRole('link', { name: 'Back to return', exact: true }).click();
	await expect(page).toHaveURL(savedUrl);
	await expect(year).toHaveValue('2025');
	await expect(page.getByRole('button', { name: 'Open related SAWT', exact: true })).toBeVisible();
});

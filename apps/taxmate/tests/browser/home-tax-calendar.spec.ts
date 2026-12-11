import { expect, test } from '@playwright/test';

test('Home shows BIR deadlines for the selected date and filters individual entries', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-09T02:00:00Z'));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });

	await expect(calendar.getByRole('heading', { name: 'December 2026' })).toBeVisible({ timeout: 15_000 });
	await expect(calendar.getByRole('button', { name: /December 9, 2026/ })).toHaveAttribute('aria-current', 'date');
	await expect(calendar.getByRole('button', { name: 'Next month' })).toBeDisabled();
	await expect(calendar.getByText(/Accountech/i)).toHaveCount(0);
	await expect(calendar.getByRole('link', { name: 'Official BIR reminders' })).toHaveAttribute('href', 'https://www.bir.gov.ph/Tax-Reminder');

	await calendar.getByRole('button', { name: /^December 10, 2026/ }).click();
	await expect(calendar.getByRole('heading', { name: 'Thursday, December 10' })).toBeVisible();
	await expect(page).toHaveURL(/\?date=2026-12-10$/);
	await page.reload();
	await expect(calendar.getByRole('heading', { name: 'Thursday, December 10' })).toBeVisible();
	await calendar.getByRole('searchbox', { name: 'Search deadlines' }).fill('1601-C');
	await expect(calendar.getByText('1601-C', { exact: true })).toHaveCount(2);
	await calendar.getByRole('button', { name: 'All actions' }).click();
	await page.getByRole('dialog', { name: 'All actions', exact: true }).getByRole('button', { name: 'Deadline action' }).click();
	await page.getByRole('dialog', { name: 'All actions', exact: true }).getByRole('checkbox', { name: 'Submission', exact: true }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(calendar.getByText('No deadlines match your filters.')).toBeVisible();
	await expect(calendar.getByRole('button', { name: /^December 10, 2026/ })).toHaveAccessibleName(/0 matching deadlines/);

	await calendar.getByRole('button', { name: 'Clear filters' }).click();
	await calendar.getByRole('button', { name: 'Previous month' }).click();
	await expect(calendar.getByRole('heading', { name: 'November 2026' })).toBeVisible();
	await calendar.getByRole('button', { name: 'Today', exact: true }).click();
	await expect(calendar.getByRole('button', { name: /December 9, 2026/ })).toHaveAttribute('aria-pressed', 'true');
});

test('Home labels the 2026 archive outside its supported year', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-31T16:30:00Z'));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });

	await expect(calendar.getByText(/2026 archive/)).toBeVisible();
	await expect(calendar.getByText('2027 deadlines are unavailable in this version of TaxMate PH.')).toBeVisible();
	await expect(calendar.getByRole('button', { name: 'Today', exact: true })).toBeHidden();
	await expect(calendar.locator('[aria-current="date"]')).toHaveCount(0);
});

test('July 30 includes deadlines from both source records', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-07-30T02:00:00Z'));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	await expect(calendar.getByRole('button', { name: /July 30, 2026.*5 deadlines/ })).toHaveAttribute('aria-pressed', 'true');
	await expect(calendar.getByText(/eAFS/).first()).toBeVisible();
});

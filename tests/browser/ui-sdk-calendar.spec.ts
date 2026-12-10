import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test.use({ timezoneId: 'Asia/Manila' });

test('the due date calendar exposes named dates in week rows', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
	const draftId = 'calendar-draft';
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: draftId, taxpayerId, formCode: '0619E', returnPeriod: '2026-12',
		status: 'Draft', updatedAt: 1794441600000, finalFlag: '0',
		values: { 'frm0619E:txtMonth': '12', 'frm0619E:txtYear': '2026', 'frm0619E:dueDate': '2026-12-09' }
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/0619E?return=${draftId}`);

	const field = page.getByRole('group', { name: 'Due date', exact: true });
	const trigger = field.getByRole('button', { name: 'Open calendar', exact: true });
	await trigger.press('Enter');
	const grid = page.getByRole('dialog', { name: 'Choose date', exact: true }).getByRole('grid', { name: 'December 2026' });
	await expect(grid.getByRole('row')).toHaveCount(7);
	await expect(grid.getByRole('columnheader', { name: 'Thursday', exact: true })).toHaveCount(1);
	const selected = grid.getByRole('gridcell', { name: 'Wednesday, December 9, 2026', exact: true });
	await expect(selected).toHaveAttribute('aria-selected', 'true');
	await expect(selected).toBeFocused();
	const today = grid.getByRole('gridcell', { name: 'Thursday, December 10, 2026', exact: true });
	await expect(today).toHaveAttribute('aria-current', 'date');
	await expect(grid.getByRole('gridcell', { name: 'Sunday, November 29, 2026', exact: true })).toBeVisible();

	await page.keyboard.press('ArrowRight');
	await expect(today).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(grid).toBeHidden();
	await expect(field.getByRole('spinbutton', { name: 'Day', exact: true })).toHaveValue('10');
	await expect(trigger).toBeFocused();

	await trigger.press('Enter');
	await expect(today).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(grid).toBeHidden();
	await expect(field.getByRole('spinbutton', { name: 'Day', exact: true })).toHaveValue('10');
});

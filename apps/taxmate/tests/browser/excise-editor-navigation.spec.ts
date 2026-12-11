import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const forms = `/ebirforms/taxpayers/${taxpayerId}/forms`;
const prefix = 'frm2200Av2020:';

test('switching to prepayment removes inactive excise schedule steps and switching back restores the saved row', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'alcohol-schedules', taxpayerId, formCode: '2200Av2020',
		returnPeriod: '2024-01-31', status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			[prefix + 'returnDate']: '2024-01-31',
			[prefix + 'paymentManner']: 'actual',
			[prefix + 'schedule1-3:count']: '1',
			[prefix + 'schedule1-3:1:atc']: 'XA056',
			[prefix + 'schedule1-3:1:taxableQuantity']: '10',
		},
	}]);
	await page.goto(forms + '/2200Av2020?return=alcohol-schedules');
	const method = page.getByRole('combobox', { name: /manner of payment/i });
	const pager = page.getByRole('navigation', { name: 'Return pages' });
	const next = pager.getByRole('button', { name: 'Next page' });
	const fermented = page.getByRole('button', { name: /Schedule 1.*Additional fermented liquor/i });

	await expect(method).toBeVisible({ timeout: 20_000 });
	await expect(next).toBeEnabled();
	await method.click();
	await page.getByRole('option', { name: /prepayment or advance deposit/i }).click();
	await expect(fermented).toHaveCount(0);
	await expect(next).toBeHidden();

	await method.click();
	await page.getByRole('option', { name: /payment on actual removal/i }).click();
	await expect(next).toBeEnabled();
	await fermented.first().click();
	const schedule = page.getByRole('region', { name: 'Schedule 1 — Additional fermented liquor' });
	await expect(schedule.getByRole('button', { name: 'Add alcohol removal', exact: true })).toBeVisible();
	await expect(schedule.getByRole('listitem')).toContainText('Fermented liquor — upper price bracket');
	await expect(schedule.getByRole('listitem')).toContainText('10');
});

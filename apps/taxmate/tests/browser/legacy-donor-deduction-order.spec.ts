import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

test('legacy Form 1800 places deduction entry between gross gifts and total deductions', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1800?new=true`);
	await goToReturnPage(page, 2);

	const add = page.getByRole('button', { name: 'Add deduction', exact: true });
	const grossGifts = page.locator('[id="frm1800:txt20A"]');
	const totalDeductions = page.locator('[id="frm1800:txt21K"]');
	await expect(grossGifts).toBeVisible();
	await expect(totalDeductions).toBeVisible();
	const order = await add.evaluate(button => {
		const gross = document.getElementById('frm1800:txt20A');
		const subtotal = document.getElementById('frm1800:txt21K');
		return {
			entryFollowsGrossGifts: !!gross && !!(gross.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING),
			subtotalFollowsEntry: !!subtotal && !!(button.compareDocumentPosition(subtotal) & Node.DOCUMENT_POSITION_FOLLOWING)
		};
	});
	expect(order).toEqual({ entryFollowsGrossGifts: true, subtotalFollowsEntry: true });

	await add.click();
	const drawer = page.getByRole('dialog', { name: 'Add deduction' });
	await drawer.getByRole('textbox', { name: 'Deduction description' }).fill('Allowed deduction');
	await drawer.getByRole('textbox', { name: 'Stranger deduction' }).fill('100');
	await drawer.getByRole('button', { name: 'Add deduction', exact: true }).click();
	await expect(drawer).toBeHidden();
	await expect(totalDeductions).toHaveText('100.00');
});

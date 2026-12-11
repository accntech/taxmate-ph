import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const recordPages = [
	['/vat-relief', 'Taxpayers'],
	['/ebirforms/taxpayers', 'Taxpayers'],
	['/alphalist', 'Taxpayers'],
	['/tin-library', 'TIN Library'],
	[`/ebirforms/taxpayers/${taxpayerId}/forms`, 'Tax returns']
] as const;

for (const [route, label] of recordPages) {
	test(`${route} keeps mobile record table headings on one line`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		if (route !== '/vat-relief') await seedWorkspace(page);
		await page.goto(route);

		const panel = page.getByRole('region', { name: label, exact: true });
		await panel.getByRole('button', { name: 'Show table view' }).click({ timeout: 15_000 });
		const table = panel.getByRole('table');
		await expect(table).toBeVisible({ timeout: 15_000 });
		const headers = table.getByRole('columnheader');
		await expect(headers.first()).toBeVisible();
		const wrapped = await headers.evaluateAll(headers =>
			headers.flatMap(header => {
				const label = [...(header.querySelector('button') ?? header).childNodes]
					.find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
				if (!label) return [];
				const range = document.createRange();
				range.selectNodeContents(label);
				return range.getClientRects().length > 1 ? [label.textContent?.trim()] : [];
			})
		);
		expect.soft(wrapped).toEqual([]);
		expect.soft(await panel.evaluate(element =>
			parseFloat(getComputedStyle(element).borderRadius)
		)).toBeGreaterThan(0);
		expect.soft(await page.locator('.app-shell').evaluate(shell =>
			getComputedStyle(shell, '::after').borderTopLeftRadius
		)).toBe('0px');
	});
}

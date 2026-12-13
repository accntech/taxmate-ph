import { expect, test } from '@playwright/test';
import { seedWorkspace } from './fixtures';

test('Home loads the return workspace only when entering Tax Returns', async ({ page }) => {
	await seedWorkspace(page);
	const workspaceRequests: string[] = [];
	page.on('request', request => {
		const { pathname } = new URL(request.url());
		if (pathname.endsWith('/ebirforms-workspace.svelte.ts')) workspaceRequests.push(pathname);
	});

	await page.goto('/');
	const entry = page.getByRole('link', { name: 'Open Tax Returns', exact: true });
	await expect(entry).toBeVisible({ timeout: 20_000 });
	expect(workspaceRequests).toEqual([]);

	await entry.click();
	await expect(page.getByRole('heading', { name: 'Tax Returns', exact: true })).toBeVisible();
	await expect(page.getByText('Example Services Corporation', { exact: true }).first()).toBeVisible();
	expect(workspaceRequests).not.toHaveLength(0);
});
